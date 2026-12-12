import { Vector3, Quaternion, MathUtils } from 'three'
import { physics } from '../configuration/balance.js'

const localVelocity = new Vector3()
const change = new Vector3()
const rotation = new Quaternion()
const inverse = new Quaternion()
const rate = new Vector3()
const axis = new Vector3()
const nose = new Vector3(0, 0, -1)

function approach(error, limit) {
  return MathUtils.clamp(error, -limit, limit)
}

// Body-frame rate control. Torque is limited by the fitted jets and the
// hull's moment of inertia. With the gyros off, no input means no torque.
// A symmetric inertia model permits body-frame integration without precession.
export function rotateShip(p, dt, input, aim, power) {
  const f = p.fit
  const jets = (0.45 + 0.0055 * p.systems.thrusters) * power
  const alpha = f.angularAccel * jets
  const rollAlpha = f.rollAccel * jets
  const turn = f.turn * jets
  const roll = f.roll * jets
  rate.set(input.pitch || 0, -(input.yaw || 0), -(input.roll || 0))
  if (input.brake) rate.setScalar(0)
  else if (aim) {
    // Stop turning before crossing the lead point. Express the shortest
    // rotation in local coordinates, preserving the current roll.
    axis.copy(aim).sub(p.pos).normalize().applyQuaternion(inverse.copy(p.q).invert())
    rotation.setFromUnitVectors(nose, axis)
    const error = 2 * Math.acos(MathUtils.clamp(rotation.w, -1, 1))
    rate.set(rotation.x, rotation.y, rotation.z)
    rate.setLength(Math.min(turn, Math.sqrt(2 * alpha * error), error / (2 * dt)))
  } else if (input.freeSpin) {
    // A deflection commands torque. A speed governor limits *additional*
    // torque, never existing spin on an unpowered or damaged ship.
    for (const k of ['x', 'y', 'z']) {
      const max = k === 'z' ? roll : turn
      const requested = rate[k]
      const limit = (k === 'z' ? rollAlpha : alpha) * dt
      const room = Math.max(0, max - Math.sign(requested) * p.spin[k])
      rate[k] = p.spin[k] + Math.sign(requested) * Math.min(room, Math.abs(requested) * limit)
    }
  } else rate.multiply(axis.set(turn, turn, roll))
  change.subVectors(rate, p.spin)
  change.z = approach(change.z, rollAlpha * dt)
  const use = Math.hypot(change.x, change.y)
  if (use > alpha * dt) {
    change.x *= (alpha * dt) / use
    change.y *= (alpha * dt) / use
  }
  axis.copy(p.spin).addScaledVector(change, 0.5)
  const angle = axis.length() * dt
  if (angle > 0) p.q.multiply(rotation.setFromAxisAngle(axis.normalize(), angle)).normalize()
  p.spin.add(change)
  return (
    physics.steeringCost * Math.hypot(Math.hypot(change.x, change.y) / f.angularAccel, change.z / f.rollAccel)
  )
}

export function brakeRate(p, power) {
  return p.fit.brakeAccel * power * (0.3 + 0.007 * p.systems.thrusters)
}

// Compute the change of velocity in m/s, not a displacement. Without
// assistance the thrust levers request forces. With assistance the computer
// uses the same acceleration limits to approach the requested local speed.
export function translateShip(p, dt, input, power) {
  const f = p.fit
  const drive = (0.38 + 0.0062 * p.systems.engines) * power
  const jets = (0.3 + 0.007 * p.systems.thrusters) * power
  const lateral = f.lateralAccel * jets
  const main = (p.boosting ? f.boostAccel : f.acceleration) * drive
  const x = input.strafe || 0,
    y = input.lift || 0
  const throttle = p.boosting ? 1 : p.throttle
  let burn = dt,
    cost
  if (input.brake) {
    const speed = p.vel.length(),
      decel = brakeRate(p, power)
    burn = decel > 0 ? Math.min(dt, speed / decel) : 0
    change
      .copy(p.vel)
      .negate()
      .clampLength(0, decel * dt)
    cost = speed > 0 ? burn * f.thrustCost : 0
  } else {
    if (input.advanced) {
      change.set(x * lateral, y * lateral, -throttle * main).multiplyScalar(dt)
    } else {
      localVelocity.copy(p.vel).applyQuaternion(inverse.copy(p.q).invert())
      change
        .set(
          x * f.translation * jets,
          y * f.translation * jets,
          -(p.boosting ? f.boostSpeed : p.throttle * f.speed) * drive
        )
        .sub(localVelocity)
      change.z = approach(change.z, main * dt)
    }
    // Shared lateral thrust budget prevents a diagonal acceleration bonus.
    const cross = Math.hypot(change.x, change.y)
    if (cross > lateral * dt) {
      change.x *= (lateral * dt) / cross
      change.y *= (lateral * dt) / cross
    }
    const command = Math.hypot(p.throttle, Math.min(1, Math.hypot(x, y)))
    const applied = Math.hypot(
      p.boosting ? 0 : change.z / (main * dt || 1),
      Math.min(1, cross / (lateral * dt || 1))
    )
    cost = dt * (f.thrustCost * Math.max(command, applied) + (p.boosting ? f.boostCost : 0))
    change.applyQuaternion(p.q)
  }
  p.previousPos = (p.previousPos ?? new Vector3()).copy(p.pos)
  // Exact constant-acceleration displacement for a fixed tick. A retro
  // burn ending partway through the tick spends the remaining time at rest.
  p.pos.addScaledVector(p.vel, dt).addScaledVector(change, dt - burn * 0.5)
  p.acceleration.copy(change).divideScalar(dt)
  p.vel.add(change)
  return cost
}
