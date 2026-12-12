import { Vector3, Quaternion, MathUtils } from 'three'
import { craft, weapons as cfg } from '../configuration/balance.js'
import { FORWARD, focus, spend, hurt, collide } from './Flight.js'

const right = new Vector3(1, 0, 0),
  up = new Vector3(0, 1, 0)
const offset = new Vector3(),
  direction = new Vector3(),
  side = new Vector3()
const targetPosition = new Vector3(),
  desiredVelocity = new Vector3(),
  normal = new Vector3()
const look = new Quaternion()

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

// Intercept constant velocity target. Bolts have fixed world speed in every frame.
export function intercept(origin, entity, speed, out) {
  offset.subVectors(entity.pos, origin)
  const v = entity.vel
  const a = speed * speed - v.lengthSq(),
    b = offset.dot(v),
    c = offset.lengthSq()
  const t = a > 0 ? (b + Math.sqrt(b * b + a * c)) / a : 0
  return out.copy(entity.pos).addScaledVector(v, t)
}

function spawnShot(s, pos, vel, friendly, damage, special = false) {
  const shot = s.pool.pop() || { pos: new Vector3(), vel: new Vector3() }
  shot.pos.copy(pos)
  shot.vel.copy(vel)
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
  if (input.special && p.special > 0 && p.specialDelay <= 0 && target && spend(s, 10)) {
    p.special--
    p.specialDelay = 0.85
    direction.subVectors(target.pos, p.pos).setLength(cfg.seekerSpeed)
    spawnShot(s, p.pos, direction, true, cfg.seekerDamage, true)
    s.stats.shots++
  }
  if (!input.fire || p.overheated || p.cooldown > 0 || !spend(s, p.fit.shotCost)) return
  direction.copy(FORWARD).applyQuaternion(p.q)
  if (target) {
    const assist = s.tier.assist * (0.22 + 0.0078 * p.systems.targeting) * focus(p, 'sensors')
    const lead = intercept(p.pos, target, cfg.speed, targetPosition).sub(p.pos).normalize()
    // A ship in the capture cone remains hittable through lateral passes.
    if (
      direction.dot(lead) >= Math.cos(assist * MathUtils.DEG2RAD) ||
      direction.dot(normal.subVectors(target.pos, p.pos).normalize()) >= Math.cos(assist * MathUtils.DEG2RAD)
    )
      direction.copy(lead)
  }
  spawnShot(s, p.pos, direction.multiplyScalar(cfg.speed), true, p.fit.damage * focus(p, 'combat'))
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
  intercept(e.pos, p, cfg.enemySpeed, targetPosition)
  // Deliberately fallible gunnery. A pilot can dodge every incoming shot.
  direction
    .subVectors(targetPosition, e.pos)
    .normalize()
    .addScaledVector(side, (s.random() - 0.5) * accuracy)
    .addScaledVector(up, (s.random() - 0.5) * accuracy)
    .setLength(cfg.enemySpeed)
  spawnShot(s, e.pos, direction, false, variant.damage * s.tier.damage)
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

// Closest point on the swept segment prevents tunneling through small craft.
function contact(shot, body, radius, dt) {
  offset.subVectors(body.pos, shot.pos)
  const t = MathUtils.clamp(offset.dot(shot.vel) / shot.vel.lengthSq(), 0, dt)
  return offset.addScaledVector(shot.vel, -t).lengthSq() < radius * radius
}

function integrateShot(s, shot, dt) {
  if (shot.special) {
    const enemy = s.enemies.find((e) => e.id === shot.seek)
    if (enemy) shot.vel.subVectors(enemy.pos, shot.pos).setLength(cfg.seekerSpeed)
  }
  if (s.station && contact(shot, s.station, s.station.radius, dt)) return false
  for (const rock of s.rocks) if (contact(shot, rock, rock.radius, dt)) return false
  if (shot.friendly) {
    for (const e of s.enemies) {
      if (contact(shot, e, e.radius + 4, dt)) {
        hitEnemy(s, e, shot)
        return false
      }
    }
  } else if (contact(shot, s.player, 11, dt)) {
    hurt(s, shot.damage, shot.pos, shot.vel)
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
  for (const e of s.enemies) {
    steerEnemy(s, e, dt, leader)
    collide(s, e)
  }
  for (const rock of s.rocks) collide(s, rock)
  for (let i = s.shots.length - 1; i >= 0; i--) {
    const shot = s.shots[i]
    if (integrateShot(s, shot, dt)) continue
    s.shots[i] = s.shots[s.shots.length - 1]
    s.shots.pop()
    s.pool.push(shot)
  }
}
