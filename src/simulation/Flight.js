import { Quaternion, Vector3, Euler, MathUtils } from 'three'
import { flight as cfg, weapons } from '../configuration/balance.js'

export const FORWARD = new Vector3(0, 0, -1)
export function createPlayer() {
  return {
    pos: new Vector3(),
    vel: new Vector3(),
    q: new Quaternion(),
    hitTime: -99,
    impactTime: -99,
    hitDir: new Vector3(),
    throttle: 0,
    boost: 100,
    boosting: false,
    heat: 0,
    overheated: false,
    cooldown: 0,
    specialDelay: 0,
    special: 5,
    energy: 1000,
    shield: 100,
    shields: true,
    hull: 100,
    repairs: 3,
    power: 'balanced',
    systems: {
      engines: 100,
      thrusters: 100,
      navigation: 100,
      drive: 100,
      shield: 100,
      scanner: 100,
      targeting: 100,
      comms: 100,
    },
  }
}

export function focus(p, key) {
  return p.power === 'balanced' ? 1 : p.power === key ? 1.45 : 0.85
}
export function spend(s, amount) {
  if (amount > s.player.energy) return false
  s.player.energy -= amount
  s.stats.energy += amount
  return true
}

export function hurt(s, amount, source) {
  const p = s.player
  if (s.docked || p.hull <= 0 || s.jump?.phase === 'warp') return
  p.hitDir.subVectors(source, p.pos).normalize()
  p.hitTime = s.time
  const blocked = p.shields && p.energy > 0 ? Math.min(p.shield, amount) : 0
  p.shield -= blocked
  const breach = amount - blocked
  s.stats.damage += blocked + Math.min(p.hull, breach)
  s.emit(breach > 0 ? 'damage' : 'shield', null, source)
  if (breach <= 0) return
  p.hull = Math.max(s.mode === 'training' ? 10 : 0, p.hull - breach)
  const keys = Object.keys(p.systems)
  const key = keys[Math.floor(s.random() * keys.length)]
  p.systems[key] = Math.max(0, p.systems[key] - 22 - breach * 1.75)
  s.emit('warning', key.toUpperCase() + ' hit · ' + Math.ceil(p.systems[key]) + '% integrity')
}

export function repair(s, key) {
  const p = s.player
  if (p.repairs === 0) return s.emit('warning', 'No repair kits · return to relay')
  if (!Object.hasOwn(p.systems, key))
    key = Object.keys(p.systems).sort((a, b) => p.systems[a] - p.systems[b])[0]
  if (p.systems[key] >= 100 && p.hull >= 100) return s.emit('radio', 'No damage detected')
  if (!spend(s, cfg.repairCost)) return s.emit('warning', 'Repair requires 45 energy')
  p.repairs--
  p.systems[key] = 100
  p.hull = Math.min(100, p.hull + cfg.hullRepair)
  s.emit('repair', key.toUpperCase() + ' restored · hull ' + Math.ceil(p.hull) + '%')
}

export function systems(s, dt, input) {
  const p = s.player
  p.cooldown = Math.max(0, p.cooldown - dt)
  p.specialDelay = Math.max(0, p.specialDelay - dt)
  p.heat = Math.max(0, p.heat - dt * weapons.cooling * focus(p, 'combat'))
  if (p.heat < 32) p.overheated = false
  if (s.docked || s.jump) return
  if (p.shields) {
    spend(s, dt * cfg.shieldCost)
    if (p.shield < 100 && s.time - p.hitTime > cfg.regenDelay) {
      const amount = Math.min(
        100 - p.shield,
        (dt * cfg.shieldRegen * focus(p, 'shields') * p.systems.shield) / 100
      )
      if (spend(s, amount * 0.52)) p.shield += amount
    }
  }
  if (input.scanner) spend(s, (dt * cfg.scannerCost) / focus(p, 'sensors'))
  // Lifeboat mode sustains one return jump at the cost of strategic time.
  if (p.energy < 100 && !input.fire && !p.boosting && !input.scanner)
    p.energy = Math.min(100, p.energy + dt * 10)
}

const spin = new Quaternion(),
  rotation = new Euler(),
  facing = new Vector3()
const desired = new Vector3(),
  delta = new Vector3()

// Shortest arc in world space retains the pilot's roll and works at either pole.
export function align(p, dir, step) {
  facing.copy(FORWARD).applyQuaternion(p.q)
  spin.setFromUnitVectors(facing, dir).multiply(p.q)
  p.q.rotateTowards(spin, step).normalize()
  return facing.copy(FORWARD).applyQuaternion(p.q).dot(dir)
}
export function throttle(p, change) {
  p.throttle = MathUtils.clamp(p.throttle + change, -0.4, 1)
}

export function fly(s, dt, input) {
  const p = s.player
  const turn = cfg.turn * (0.45 + 0.0055 * p.systems.thrusters)
  if (input.track && s.target && spend(s, (dt * cfg.trackingCost) / focus(p, 'sensors'))) {
    const point = s.lead() || s.target.pos
    align(p, delta.subVectors(point, p.pos).normalize(), turn * dt)
  } else {
    rotation.set(
      (input.pitch || 0) * turn * dt,
      -(input.yaw || 0) * turn * dt,
      -(input.roll || 0) * cfg.roll * dt,
      'YXZ'
    )
    p.q.multiply(spin.setFromEuler(rotation)).normalize()
  }
  throttle(p, (input.thrust || 0) * dt * 0.69)
  if (input.brake) p.throttle = 0
  p.boosting = !!input.boost && p.boost > 0.5 && p.energy > 1 && !input.brake
  p.boost = MathUtils.clamp(p.boost + dt * (p.boosting ? -26 : input.boost ? 0 : 13), 0, 100)
  const effort = Math.hypot(p.throttle, input.strafe || 0, input.lift || 0)
  spend(s, dt * (cfg.thrustCost * effort + (p.boosting ? cfg.boostCost : 0)))
  const force = (0.38 + 0.0062 * p.systems.engines) * focus(p, 'engines') * (p.energy > 0.1 ? 1 : 0.28)
  const lateral = cfg.translation * (0.3 + 0.007 * p.systems.thrusters)
  desired
    .set(
      (input.strafe || 0) * lateral,
      (input.lift || 0) * lateral,
      -(p.boosting ? cfg.boostSpeed : p.throttle * cfg.speed)
    )
    .multiplyScalar(force)
    .applyQuaternion(p.q)
  if (input.brake) desired.setScalar(0)
  p.vel.lerp(desired, 1 - Math.exp(-dt * (input.brake ? 8 : input.advanced ? 0.72 : 3.8)))
  p.pos.addScaledVector(p.vel, dt)
}

export function collide(s, body) {
  const p = s.player
  delta.subVectors(p.pos, body.pos)
  if (delta.lengthSq() >= (body.radius + 6) ** 2) return
  if (!delta.lengthSq()) delta.set(0, 0, 1)
  delta.normalize()
  p.pos.copy(body.pos).addScaledVector(delta, body.radius + 6)
  const speed = -p.vel.dot(delta)
  if (speed > 0) p.vel.addScaledVector(delta, speed * 1.42)
  // One impact per second. Continuous contact while a thruster is held
  // against a surface is not a fresh collision every fixed simulation step.
  if (speed > 35 && s.time - p.impactTime >= 1) {
    p.impactTime = s.time
    hurt(s, Math.min(30, speed * 0.085), body.pos)
  }
}
