import { Quaternion, Vector3, MathUtils } from 'three'
import { flight as cfg } from '../configuration/balance.js'
import { performanceOf, stock } from '../configuration/Design.js'
import { absorb, recharge } from './Shields.js'
import { rotateShip, translateShip } from './Dynamics.js'
import { resolveCollision } from './Collisions.js'

export const FORWARD = new Vector3(0, 0, -1)
export function createPlayer(design = stock) {
  const fit = performanceOf(design)
  return {
    fit,
    pos: new Vector3(),
    vel: new Vector3(),
    previousPos: null,
    acceleration: new Vector3(),
    spin: new Vector3(),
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
    special: fit.special,
    energy: fit.energy,
    faces: fit.faces.slice(),
    lastFace: -1,
    lastBreach: false,
    priority: 'balanced',
    // Keep the existing scalar readout and support older saves. Live charge
    // belongs to the seven banks, so totals cannot drift during a transfer.
    get shield() {
      return this.faces.reduce((sum, value) => sum + value, 0)
    },
    set shield(total) {
      const ratio = MathUtils.clamp(total, 0, 100) / 100
      this.faces = this.fit.faces.map((cap) => cap * ratio)
    },
    shields: true,
    hull: 100,
    repairs: fit.repairs,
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

export function hurt(s, amount, source, velocity) {
  const p = s.player
  if (s.docked || p.hull <= 0 || s.jump?.phase === 'warp') return
  // A swept bolt can already be beside the canopy on the frame that it hits.
  // Use its incoming bearing. Physical collisions use the point of contact.
  if (velocity?.lengthSq()) p.hitDir.copy(velocity).normalize().negate()
  else p.hitDir.subVectors(source, p.pos).normalize()
  p.hitTime = s.time
  const blocked = absorb(s, amount)
  const breach = amount - blocked > 1e-8 ? (amount - blocked) * (1 - p.fit.armor) : 0
  p.lastBreach = breach > 0
  const loss = Math.min(p.hull - (s.mode === 'training' ? 10 : 0), breach)
  s.stats.damage += blocked + loss
  s.stats.leaks[p.lastFace] += loss
  if (loss > 0 && s.stats.firstBreach === null) s.stats.firstBreach = { time: s.time, face: p.lastFace }
  s.emit(breach > 0 ? 'damage' : 'shield', null, source, { face: p.lastFace, blocked, loss })
  if (breach <= 0) return
  p.hull -= loss
  const keys = Object.keys(p.systems)
  const key = keys[Math.floor(s.random() * keys.length)]
  // Small leaks scale continuously up to the original severity at 8 hull.
  const impairment = Math.min(4.5 * breach, 22 + breach * 1.75)
  p.systems[key] = Math.max(0, p.systems[key] - impairment)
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
  p.heat = Math.max(0, p.heat - dt * p.fit.cooling * focus(p, 'combat'))
  if (p.heat < 32) p.overheated = false
  if (s.docked || s.jump) return
  if (p.shields) {
    spend(s, dt * p.fit.shieldCost)
    if (p.shield < 100 && s.time - p.hitTime > cfg.regenDelay) {
      const amount = Math.min(
        100 - p.shield,
        (dt * p.fit.shieldRegen * focus(p, 'shields') * p.systems.shield) / 100
      )
      if (spend(s, amount * 0.52)) recharge(p, amount)
    }
  }
  if (input.scanner) spend(s, (dt * cfg.scannerCost) / focus(p, 'sensors'))
  // Lifeboat mode sustains one return jump at the cost of strategic time.
  if (p.energy < 100 && !input.fire && !p.boosting && !input.scanner)
    p.energy = Math.min(100, p.energy + dt * 10)
}

const spin = new Quaternion(),
  facing = new Vector3()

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
  const aim =
    !input.brake && input.track && s.target && spend(s, (dt * cfg.trackingCost) / focus(p, 'sensors'))
      ? s.lead() || s.target.pos
      : null
  throttle(p, (input.thrust || 0) * dt * 0.69)
  if (input.brake) p.throttle = 0
  p.boosting = !!input.boost && p.boost > 0.5 && p.energy > 1 && !input.brake
  p.boost = MathUtils.clamp(p.boost + dt * (p.boosting ? -26 : input.boost ? 0 : 13), 0, 100)
  // Limit the impulse before debiting a nearly empty supply. No free
  // acceleration when a single tick would cost more than remains.
  const supply = Math.min(1, p.energy / (dt * (2 * p.fit.thrustCost + 1)))
  const steering = rotateShip(p, dt, input, aim, supply)
  const thrust = translateShip(p, dt, input, focus(p, 'engines') * supply)
  spend(s, Math.min(p.energy, steering + thrust))
}

export function collide(s, body) {
  return resolveCollision(s, body, hurt)
}
