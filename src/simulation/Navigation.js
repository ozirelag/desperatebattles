import { Vector3, MathUtils } from 'three'
import { distance, enter } from './Galaxy.js'
import { spend, align, FORWARD, createPlayer } from './Flight.js'
import { brakeRate } from './Dynamics.js'
import { travel as cfg, physics } from '../configuration/balance.js'

const dir = new Vector3(),
  axis = new Vector3(),
  waypoint = new Vector3(),
  separation = new Vector3(),
  impulse = new Vector3()

function recordPosition(p) {
  p.previousPos = (p.previousPos ?? new Vector3()).copy(p.pos)
}

function handover(p) {
  p.throttle = 0
  p.boosting = false
  p.spin.setScalar(0)
}

// A sector can lose one route while still covered by a second live relay.
// The map and the debit must use exactly the same endpoint weights.
export function coverage(s, id) {
  let linked = false,
    losses = 0
  for (const sector of s.galaxy.sectors) {
    if (!sector.station || distance(sector.id, id) > cfg.relayRadius) continue
    if (sector.station.hp > 0) linked = true
    else losses++
  }
  return { linked, losses }
}
export function adjustment(s, id) {
  const a = coverage(s, s.sector),
    b = coverage(s, id)
  return -(Number(a.linked) + Number(b.linked)) * cfg.relayDiscount + (a.losses + b.losses) * cfg.lossPenalty
}
export function cost(s, id) {
  if (!s.galaxy.sectors[id]) return Infinity
  if (s.sector === id) return 0
  const factor = 1 + adjustment(s, id)
  const damage = (100 - s.player.systems.drive) * 0.005
  return Math.ceil(
    (cfg.base + cfg.perSector * distance(s.sector, id)) * (factor + damage) * s.player.fit.jumpFactor
  )
}

export function begin(s) {
  if (s.mode === 'skirmish') return s.emit('warning', 'Skirmish · jump drive offline')
  if (s.jump || s.docking) return false
  const from = s.current,
    to = s.galaxy.sectors[s.destination]
  if (!to || from === to) return s.emit('warning', 'Select another sector on the map')
  const fee = cost(s, to.id)
  const emergency = fee > s.player.energy
  if (emergency && !to.station?.hp) return s.emit('warning', 'Low energy · select a relay for emergency tow')
  const p = s.player
  s.docked = false
  handover(p)
  const direction = new Vector3((to.x - from.x) * 0.22, (from.y - to.y) * 0.22, -1).normalize()
  const angle = dir.copy(FORWARD).applyQuaternion(p.q).angleTo(direction)
  s.jump = {
    phase: 'align',
    progress: 0,
    dir: direction,
    angle,
    cost: emergency ? p.energy : fee,
    to: to.id,
    emergency,
  }
  spend(s, s.jump.cost)
  s.emit('radio', emergency ? 'Emergency tow · extended transit' : 'Aligning · ' + to.code)
  return true
}

export function jump(s, dt, input = {}) {
  const j = s.jump,
    p = s.player
  // Coupling the targeting computer to the departure beacon accelerates alignment.
  const gain = input.track && !j.emergency ? 1 + p.systems.targeting * 0.007 : 1
  // Brake opposite the full drift vector. Integrate only the moving part
  // of the final step so the drive neither reverses nor overshoots the stop.
  recordPosition(p)
  const stopTime = p.vel.length() / brakeRate(p, 1)
  if (stopTime > 0) {
    const moving = Math.min(dt, stopTime)
    const remaining = Math.max(0, 1 - dt / stopTime)
    p.pos.addScaledVector(p.vel, 0.5 * moving * (1 + remaining))
    p.vel.multiplyScalar(remaining)
  }
  if (j.phase === 'align') {
    const match = align(p, j.dir, dt * 1.85 * gain)
    j.progress = MathUtils.clamp(1 - Math.acos(MathUtils.clamp(match, -1, 1)) / (j.angle || 1), 0, 1)
    if (match > 0.9999) {
      j.progress = 0
      j.phase = 'charge'
      s.emit('charge', 'Drive charging')
    }
    return
  }
  if (j.phase === 'charge') {
    const charge = (cfg.charge + (100 - p.systems.drive) * 0.014) / gain
    // Synchronize the countdown with the braking burn. Excess drift can
    // add at most one normal charge cycle before the corridor takes over.
    const advance = stopTime > 0 ? ((1 - j.progress) * dt) / stopTime : dt / charge
    j.progress += MathUtils.clamp(advance, dt / (charge + cfg.charge), dt / charge)
    if (j.progress >= 1) {
      j.phase = 'warp'
      j.progress = 0
      s.emit('warp', 'Corridor entered · ' + s.galaxy.sectors[j.to].code)
    }
    return
  }
  j.progress += dt / (j.emergency ? 10 : cfg.warp)
  if (j.progress < 1) return
  s.jump = null
  s.stats.jumps++
  enter(s, j.to)
  if (j.emergency) p.energy = Math.max(p.energy, 80)
  if (p.systems.navigation < 100) {
    // A damaged solution misses the arrival beacon, never the selected sector.
    const error = (100 - p.systems.navigation) * 4.5
    p.pos.set((s.random() - 0.5) * error, 0, error)
    p.q.setFromAxisAngle(axis.set(0, 1, 0), (s.random() - 0.5) * error * 0.0015)
    s.emit('warning', 'Navigation drift · ' + Math.round(error) + ' m')
  }
  // The arrival is a new frame of reference, never a swept collision path.
  recordPosition(p)
  s.emit('arrival', 'Arrived · ' + s.current.code)
}

export function toggleDock(s) {
  if (!s.station) return s.emit('warning', 'No operational relay here')
  if (s.docked) {
    s.docked = false
    return s.emit('radio', 'Released from dock')
  }
  s.docking = !s.docking
  if (s.docking) handover(s.player)
  s.emit('radio', s.docking ? s.station.name + ' · clearance granted' : 'Docking cancelled')
}

export function service(s) {
  const p = s.player,
    station = s.station
  const { power, priority } = p
  Object.assign(p, createPlayer(s.design), { power, priority })
  p.pos.copy(station.pos).add(axis.set(0, 0, station.radius + 83))
  recordPosition(p)
  s.shots.length = 0
}

function berth(s) {
  service(s)
  s.docking = false
  s.docked = true
  s.stats.docks++
  s.suggest()
  s.emit('dock', s.station.name + ' · fully serviced · ' + s.galaxy.fleets.length + ' fleets left')
}

// Lead the ship around the relay on a moving waypoint. The arc shrinks
// into the lit bay once the ship has reached the front of the habitat.
function approach(s, dist, dt) {
  const p = s.player,
    station = s.station
  const polar = Math.acos(MathUtils.clamp(-dir.z, -1, 1))
  const turn = Math.max(0, polar - 0.58)
  const berthRadius = station.radius + cfg.dockingMargin * 0.7
  const radius = MathUtils.lerp(berthRadius, station.radius + 155, MathUtils.smoothstep(polar, 0.28, 0.95))
  axis.set(-dir.x, -dir.y, 0)
  if (axis.lengthSq() < 1e-8) axis.set(1, 0, 0)
  waypoint.copy(station.pos).add(axis.setLength(radius * Math.sin(turn)))
  waypoint.z += radius * Math.cos(turn)

  const heading = axis.subVectors(waypoint, p.pos)
  const range = heading.length()
  heading.normalize()
  // v² = 2 a d, reserving thrust to correct lateral drift. Near the
  // waypoint, cap the distance covered per step to prevent oscillation.
  const speed = Math.min(p.fit.boostSpeed, Math.sqrt(1.5 * physics.dockingAccel * range), range / (2 * dt))
  for (const e of s.enemies) {
    separation.subVectors(e.pos, p.pos)
    const ahead = separation.dot(heading)
    if (ahead < 0 || ahead > Math.min(range, 260)) continue
    const closing = Math.max(1, speed - e.vel.dot(heading))
    separation.addScaledVector(e.vel, Math.min(1, ahead / closing))
    separation.addScaledVector(heading, -separation.dot(heading))
    const margin = e.radius + 40
    if (separation.lengthSq() > margin * margin) continue
    if (!separation.lengthSq()) separation.set(0, 1, 0)
    heading.addScaledVector(separation.normalize(), -margin / Math.max(20, ahead)).normalize()
  }
  // All steering axes share one acceleration budget, including reversals.
  const budget = physics.dockingAccel * dt
  impulse.copy(heading).multiplyScalar(speed).sub(p.vel).clampLength(0, budget)
  // If a sideways pass would cut across the habitat, reserve enough
  // radial thrust to stop outside its surface before spending any on turns.
  const clearance = Math.max(0, dist - station.radius - cfg.dockingMargin * 0.45)
  const limit = Math.sqrt(2 * physics.dockingAccel * clearance) - budget
  const radial = impulse.dot(dir)
  const allowed = Math.max(-budget, limit - p.vel.dot(dir))
  if (radial > allowed) {
    impulse.addScaledVector(dir, -radial)
    impulse.clampLength(0, Math.sqrt(Math.max(0, budget * budget - allowed * allowed)))
    impulse.addScaledVector(dir, allowed)
  }
  recordPosition(p)
  p.pos.addScaledVector(p.vel, dt).addScaledVector(impulse, dt * 0.5)
  p.vel.add(impulse)
  align(p, dir, dt * 2.45)
}

export function docking(s, dt) {
  const p = s.player,
    station = s.station
  if (!station || s.docked || s.rescue) return
  const dist = dir.subVectors(station.pos, p.pos).length()
  dir.normalize()
  const alignment = axis.copy(FORWARD).applyQuaternion(p.q).dot(dir)
  const captureSpeed = s.docking ? Math.min(cfg.dockingSpeed, physics.dockingAccel * dt) : cfg.dockingSpeed
  if (
    dist <= station.radius + cfg.dockingMargin &&
    p.vel.length() <= captureSpeed &&
    alignment > 0.951 &&
    dir.z < -0.819
  )
    return berth(s)
  if (s.docking && dt > 0) approach(s, dist, dt)
}
