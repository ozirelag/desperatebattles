import { Vector3, Quaternion, MathUtils } from 'three'
import { craft, weapons as cfg } from '../configuration/balance.js'
import { FORWARD, focus, spend, hurt } from './Flight.js'
import { resolveSectorCollisions } from './Collisions.js'

const right = new Vector3(1, 0, 0),
  up = new Vector3(0, 1, 0)
const offset = new Vector3(),
  direction = new Vector3(),
  side = new Vector3()
const targetPosition = new Vector3(),
  desiredVelocity = new Vector3(),
  normal = new Vector3()
const look = new Quaternion()
const stationary = new Vector3(),
  relativeVelocity = new Vector3(),
  enemyOrigin = new Vector3()
const directAssistLimit = Math.cos(cfg.directAssistLimit * MathUtils.DEG2RAD)

// Strategic ship records persist across retreat and travel. Only local ships are integrated.
export function deploy(s, fleet) {
  const p = s.player
  const base = FORWARD.clone().applyQuaternion(p.q)
  const lateral = right.clone().applyQuaternion(p.q)
  const vertical = up.clone().applyQuaternion(p.q)
  for (const ship of fleet.ships) {
    const i = s.enemies.length
    const variant = craft[ship.type]
    const spacing = 1 + s.difficulty * 0.18
    const pos = p.pos
      .clone()
      .addScaledVector(base, 420 + 130 * s.random() + i * 40)
      .addScaledVector(lateral, i ? (i % 2 ? 1 : -1) * (150 + i * 38) * spacing : 30)
      .addScaledVector(vertical, i ? 110 * spacing * Math.sin(i * 4.3) : 6)
    const baseStation = s.station
    // Incoming formations split around the approach lane. A ship dropping
    // behind the relay should not be hidden inside its superstructure.
    if (baseStation) {
      normal.subVectors(baseStation.pos, p.pos)
      direction.subVectors(pos, p.pos)
      const t = MathUtils.clamp(normal.dot(direction) / direction.lengthSq(), 0, 1)
      if (normal.addScaledVector(direction, -t).length() < baseStation.radius + variant.radius + 50) {
        pos
          .copy(baseStation.pos)
          .addScaledVector(lateral, (i % 2 ? 1 : -1) * (300 + i * 50))
          .addScaledVector(vertical, 100 * Math.sin(4.3 * i))
          .addScaledVector(base, -220)
      }
    }
    s.enemies.push({
      ...ship,
      maxHp: variant.hp,
      radius: variant.radius,
      fleet: fleet.id,
      pos,
      vel: new Vector3(),
      q: new Quaternion().setFromUnitVectors(FORWARD, direction.subVectors(p.pos, pos).normalize()),
      state: 'Patrol',
      phase: s.random() * Math.PI * 2,
      side: i % 2 ? -1 : 1,
      cooldown: (0.65 + i * 0.14 + s.random()) * s.tier.tempo,
      lastHit: -100,
      lastSeen: -100,
      contact: p.pos.clone(),
    })
  }
  if (s.target == null) s.action('nearest')
}

// Solve in the launcher's inertial frame. The returned point is where the
// pilot should aim. Both the projectile and impact point drift after launch.
export function intercept(origin, entity, speed, out, launchVelocity = stationary, lifetime = Infinity) {
  offset.subVectors(entity.pos, origin)
  const v = relativeVelocity.subVectors(entity.vel, launchVelocity)
  const a = speed * speed - v.lengthSq(),
    b = offset.dot(v),
    c = offset.lengthSq()
  const discriminant = b * b + a * c
  if (!c || discriminant < 0 || (a <= 0 && b >= 0)) return null
  // The rationalized root avoids cancellation on fast approaches and also
  // handles equal speeds and the earlier of two positive crossing times.
  const root = Math.sqrt(discriminant)
  const t = b < 0 ? c / (root - b) : (b + root) / a
  return t <= lifetime ? out.copy(entity.pos).addScaledVector(v, t) : null
}

// Retain the direct capture cone on ordinary passes. At high lateral speeds
// the required lead can approach 90 degrees, so the pilot must turn first.
export function canAssist(forward, relativeTarget, relativeLead, threshold) {
  if (!relativeLead) return false
  const lead = forward.dot(relativeLead) / relativeLead.length()
  return (
    lead >= threshold ||
    (lead >= directAssistLimit && forward.dot(relativeTarget) / relativeTarget.length() >= threshold)
  )
}

function spawnShot(s, pos, launchVelocity, vel, friendly, damage, special = false) {
  const shot = s.pool.pop() || { pos: new Vector3(), vel: new Vector3() }
  shot.pos.copy(pos)
  shot.launchVelocity ??= new Vector3()
  shot.launchVelocity.copy(launchVelocity)
  shot.vel.addVectors(launchVelocity, vel)
  shot.friendly = friendly
  shot.damage = damage
  shot.special = special
  shot.seek = special ? s.target?.id : null
  shot.life = special ? 4 : friendly ? cfg.range / cfg.speed : cfg.enemyRange / cfg.enemySpeed
  s.shots.push(shot)
  s.emit(!friendly ? 'enemyFire' : special ? 'special' : 'fire', null, pos)
}

function fire(s, input) {
  const p = s.player
  const target = s.target
  const origin = p.previousPos ?? p.pos
  if (input.special && p.special > 0 && p.specialDelay <= 0 && target && spend(s, 10)) {
    p.special--
    p.specialDelay = 0.85
    direction.subVectors(target.pos, origin).setLength(cfg.seekerSpeed)
    spawnShot(s, origin, p.vel, direction, true, cfg.seekerDamage, true)
    s.stats.shots++
  }
  if (!input.fire || p.overheated || p.cooldown > 0 || !spend(s, p.fit.shotCost)) return
  direction.copy(FORWARD).applyQuaternion(p.q)
  if (target && p.systems.targeting >= 12) {
    const assist = s.tier.assist * (0.22 + 0.0078 * p.systems.targeting) * focus(p, 'sensors')
    const aim = intercept(origin, target, cfg.speed, targetPosition, p.vel, cfg.range / cfg.speed)
    const lead = aim?.sub(origin)
    if (
      canAssist(direction, normal.subVectors(target.pos, origin), lead, Math.cos(assist * MathUtils.DEG2RAD))
    )
      direction.copy(lead).normalize()
  }
  spawnShot(s, origin, p.vel, direction.multiplyScalar(cfg.speed), true, p.fit.damage * focus(p, 'combat'))
  s.stats.shots++
  p.cooldown = p.fit.delay
  p.heat = Math.min(100, p.heat + p.fit.heat)
  if (p.heat >= 100) {
    p.overheated = true
    s.emit('warning', 'Emitter hot · cycling coolant')
  }
}

function steerEnemy(s, e, dt, leader) {
  const p = s.player,
    variant = craft[e.type]
  const distance = p.pos.distanceTo(e.pos)
  const attack = distance < (s.current.type === 'Nebula' ? 1050 : 1780)
  if (attack) {
    e.contact.copy(p.pos)
    e.lastSeen = s.time
  }
  const t = s.time + e.phase
  direction.subVectors(e.contact, e.pos).normalize()
  side.crossVectors(direction, Math.abs(direction.y) < 0.98 ? up : right).normalize()
  const flyby = Math.sin(t * 0.88)
  const range = variant.range * (1 + 0.24 * flyby)
  const evade = e.hp < e.maxHp && s.time - e.lastHit < 0.85 && variant.speed > 70
  const flanker = e.type === 'Interceptor' && s.difficulty > 0
  const wounded = e.hp < e.maxHp * 0.32 && s.difficulty >= 2
  // Separate movement and fire control. Loss of sensor contact leads to a sweep of
  // the last observed position, never a perfect pursuit of an unseen ship.
  if (!attack) {
    e.state = s.time - e.lastSeen < 12 ? 'Investigate' : 'Patrol'
    desiredVelocity.subVectors(e.contact, e.pos).multiplyScalar(0.44)
    desiredVelocity.addScaledVector(side, variant.speed * flyby)
  } else if (e.type === 'Weaver' && leader && leader !== e) {
    e.state = 'Escort'
    desiredVelocity
      .subVectors(leader.pos, e.pos)
      .addScaledVector(side, 140 * e.side)
      .addScaledVector(direction, -115)
      .multiplyScalar(0.6)
    if (leader.pos.distanceToSquared(e.pos) < 340 ** 2) {
      leader.hp = Math.min(leader.maxHp, leader.hp + dt * 5)
      const fleet = s.galaxy.fleets.find((f) => f.id === leader.fleet)
      fleet.ships.find((unit) => unit.id === leader.id).hp = leader.hp
    }
  } else if (evade && !wounded) {
    e.state = 'Evade'
    desiredVelocity
      .copy(side)
      .multiplyScalar(variant.speed * e.side)
      .addScaledVector(up, 55 * Math.cos(t * 2))
  } else {
    e.state = wounded
      ? 'Retreat'
      : distance > range * 1.35
        ? 'Intercept'
        : flanker
          ? 'Flank'
          : e.type === 'Titan'
            ? 'Command'
            : 'Strafe'
    desiredVelocity.copy(direction).multiplyScalar((distance - (wounded ? range + 380 : range)) * 0.57)
    desiredVelocity
      .addScaledVector(side, e.side * variant.speed * (flanker ? 1 : 0.56))
      .addScaledVector(up, variant.speed * (flanker ? 0.72 : 0.37) * Math.sin(t * 0.71))
  }
  for (const other of s.enemies) {
    if (other === e) continue
    normal.subVectors(e.pos, other.pos)
    if (normal.lengthSq() < 105 ** 2) desiredVelocity.addScaledVector(normal.normalize(), 95)
  }
  if (s.station) {
    normal.subVectors(e.pos, s.station.pos)
    if (normal.lengthSq() < (s.station.radius + e.radius + 30) ** 2)
      desiredVelocity.addScaledVector(normal.normalize(), 230)
  }
  for (const rock of s.rocks) {
    normal.subVectors(e.pos, rock.pos)
    if (normal.lengthSq() < (rock.radius + e.radius + 60) ** 2)
      desiredVelocity.addScaledVector(normal.normalize(), 245)
  }
  desiredVelocity.clampLength(0, variant.speed * (evade ? 1.2 : 1))
  e.vel.lerp(desiredVelocity, 1 - Math.exp(-dt * 2))
  enemyOrigin.copy(e.pos)
  e.pos.addScaledVector(e.vel, dt)
  if (s.station) {
    normal.subVectors(e.pos, s.station.pos)
    if (normal.lengthSq() < (s.station.radius + e.radius) ** 2)
      e.pos.copy(s.station.pos).add(normal.setLength(s.station.radius + e.radius))
  }
  e.q.rotateTowards(look.setFromUnitVectors(FORWARD, direction), dt * 2.7)
  e.cooldown -= dt
  if (!attack || distance > cfg.enemyRange || e.cooldown > 0 || s.docked || evade) return
  const commanded = leader?.type === 'Regent' || leader?.type === 'Titan'
  const accuracy = s.tier.aim * (commanded ? 0.85 : 1)
  const player = { pos: p.previousPos ?? p.pos, vel: p.vel }
  const aim = intercept(
    enemyOrigin,
    player,
    cfg.enemySpeed,
    targetPosition,
    e.vel,
    cfg.enemyRange / cfg.enemySpeed
  )
  // Deliberately fallible gunnery. A pilot can dodge every incoming shot.
  direction
    .subVectors(aim ?? player.pos, enemyOrigin)
    .normalize()
    .addScaledVector(side, (s.random() - 0.5) * accuracy)
    .addScaledVector(up, (s.random() - 0.5) * accuracy)
    .setLength(cfg.enemySpeed)
  spawnShot(s, enemyOrigin, e.vel, direction, false, variant.damage * s.tier.damage)
  e.cooldown = variant.delay * s.tier.tempo * (0.9 + s.random() * 0.26) * (commanded ? 0.91 : 1)
}

function hitEnemy(s, e, shot) {
  e.hp -= shot.damage
  e.lastHit = s.time
  s.stats.hits++
  s.emit('hit', null, shot.pos)
  if (shot.special) s.emit('torpedoImpact', null, shot.pos)
  const fleet = s.galaxy.fleets.find((f) => f.id === e.fleet)
  const ship = fleet.ships.find((unit) => unit.id === e.id)
  ship.hp = e.hp
  if (e.hp > 0) return
  s.emit('explosion', e.type + ' destroyed', e.pos, {
    craft: e.type,
    radius: e.radius,
    velocity: e.vel.clone(),
    rotation: e.q.clone(),
  })
  s.stats.kills++
  s.enemies.splice(s.enemies.indexOf(e), 1)
  fleet.ships.splice(fleet.ships.indexOf(ship), 1)
  if (s.targetId === e.id) s.action('nearest')
  if (!fleet.ships.length) {
    s.galaxy.fleets.splice(s.galaxy.fleets.indexOf(fleet), 1)
    s.stats.fleets++
    s.emit('radio', 'Fleet neutralized · ' + s.current.code)
    if (!s.enemies.length) s.suggest()
  }
}

// Bodies have already advanced this step. Sweep the pulse and each hull over
// the same interval, selecting first entry even if several hulls were crossed.
function contactTime(shot, body, radius, dt) {
  if (body.previousPos) {
    offset.subVectors(body.previousPos, shot.pos)
    relativeVelocity
      .subVectors(body.previousPos, body.pos)
      .multiplyScalar(1 / dt)
      .add(shot.vel)
  } else {
    const velocity = body.vel ?? stationary
    offset.subVectors(body.pos, shot.pos).addScaledVector(velocity, -dt)
    relativeVelocity.subVectors(shot.vel, velocity)
  }
  const gap = offset.lengthSq() - radius * radius
  if (gap <= 0) return 0
  const closing = offset.dot(relativeVelocity)
  if (closing <= 0 || gap > 2 * closing * dt) return Infinity
  const discriminant = closing * closing - gap * relativeVelocity.lengthSq()
  return discriminant < 0 ? Infinity : gap / (closing + Math.sqrt(discriminant))
}

function integrateShot(s, shot, dt) {
  if (shot.special) {
    const enemy = s.enemies.find((e) => e.id === shot.seek)
    if (enemy) {
      // Guidance turns the motor's velocity in its launch frame. Later
      // changes of the player's velocity cannot steer an existing seeker.
      const frame = shot.launchVelocity ?? stationary
      const pos = enemyOrigin.copy(enemy.pos).addScaledVector(enemy.vel, -dt)
      const aim = intercept(
        shot.pos,
        { pos, vel: enemy.vel },
        cfg.seekerSpeed,
        targetPosition,
        frame,
        shot.life
      )
      shot.vel
        .subVectors(aim ?? pos, shot.pos)
        .setLength(cfg.seekerSpeed)
        .add(frame)
    }
  }
  let first = s.station ? contactTime(shot, s.station, s.station.radius, dt) : Infinity
  for (const rock of s.rocks) first = Math.min(first, contactTime(shot, rock, rock.radius, dt))
  let target = null
  if (shot.friendly) {
    for (const e of s.enemies) {
      const t = contactTime(shot, e, e.radius + 4, dt)
      if (t < first) {
        target = e
        first = t
      }
    }
  } else {
    const t = contactTime(shot, s.player, 11, dt)
    if (t < first) {
      target = s.player
      first = t
    }
  }
  if (first <= Math.min(dt, shot.life)) {
    shot.pos.addScaledVector(shot.vel, first)
    if (target === s.player) hurt(s, shot.damage, shot.pos, relativeVelocity.subVectors(shot.vel, target.vel))
    else if (target) hitEnemy(s, target, shot)
    return false
  }
  shot.pos.addScaledVector(shot.vel, dt)
  shot.life -= dt
  return shot.life > 0
}

export function combat(s, dt, input) {
  if (s.docked || s.jump?.phase === 'warp') return
  if (!s.docking && !s.jump) fire(s, input)
  const leader = s.enemies.reduce((best, e) => (!best || best.maxHp < e.maxHp ? e : best), null)
  for (const e of s.enemies) steerEnemy(s, e, dt, leader)
  resolveSectorCollisions(s, dt, hurt)
  for (let i = s.shots.length - 1; i >= 0; i--) {
    const shot = s.shots[i]
    if (integrateShot(s, shot, dt)) continue
    s.shots[i] = s.shots[s.shots.length - 1]
    s.shots.pop()
    s.pool.push(shot)
  }
}
