import { Vector3, MathUtils } from 'three'
import { distance, enter } from './Galaxy.js'
import { spend, align, collide, FORWARD, createPlayer } from './Flight.js'
import { travel as cfg } from '../configuration/balance.js'

const dir = new Vector3(),
  axis = new Vector3(),
  waypoint = new Vector3()
const separation = new Vector3()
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
  p.boosting = false
  p.throttle = 0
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
  p.vel.multiplyScalar(Math.exp(-dt * 3))
  p.pos.addScaledVector(p.vel, dt)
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
    j.progress += (dt * gain) / (cfg.charge + (100 - p.systems.drive) * 0.014)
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
  s.emit('arrival', 'Arrived · ' + s.current.code)
}

export function toggleDock(s) {
  if (!s.station) return s.emit('warning', 'No operational relay here')
  if (s.docked) {
    s.docked = false
    return s.emit('radio', 'Released from dock')
  }
  s.docking = !s.docking
  s.player.throttle = 0
  s.player.boosting = false
  s.emit('radio', s.docking ? s.station.name + ' · clearance granted' : 'Docking cancelled')
}

export function service(s) {
  const p = s.player,
    station = s.station
  const { power, priority } = p
  Object.assign(p, createPlayer(s.design), { power, priority })
  p.pos.copy(station.pos).add(axis.set(0, 0, station.radius + 83))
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

export function docking(s, dt) {
  const p = s.player,
    station = s.station
  if (!station || s.docked) return
  // The besieged trial relay is solid but cannot receive ships.
  if (s.rescue) return collide(s, station)
  const dist = dir.subVectors(station.pos, p.pos).length()
  dir.normalize()
  const alignment = axis.copy(FORWARD).applyQuaternion(p.q).dot(dir)
  if (
    dist <= station.radius + cfg.dockingMargin &&
    p.vel.length() <= cfg.dockingSpeed &&
    alignment > 0.951 &&
    dir.z < -0.819
  )
    return berth(s)
  if (s.docking) {
    // Approach via a tangent if the station blocks the direct line to its bay.
    waypoint.copy(station.pos)
    const lateral = Math.hypot(dir.x, dir.y)
    if (dir.z > -0.819) {
      if (dir.z > 0.4) {
        axis.set(-dir.x, -dir.y, 0)
        if (lateral < 0.01) axis.set(1, 0, 0)
        waypoint.add(axis.setLength(station.radius + 150))
      }
      waypoint.z += station.radius + 160
    } else waypoint.z += station.radius + 20
    const step = axis.subVectors(waypoint, p.pos)
    const range = step.length()
    step.normalize()
    for (const e of s.enemies) {
      separation.subVectors(e.pos, p.pos)
      const ahead = separation.dot(step)
      if (ahead < 0 || ahead > Math.min(range, 260)) continue
      separation.addScaledVector(step, -ahead)
      const margin = e.radius + 40
      if (separation.length() > margin) continue
      if (!separation.lengthSq()) separation.set(0, 1, 0)
      step.addScaledVector(separation.normalize(), -margin / Math.max(20, ahead)).normalize()
    }
    const speed =
      dist > station.radius + 120 ? Math.min(450, range * 0.8 + 30) : Math.min(35, range * 0.7 + 5)
    p.vel.copy(step.setLength(speed))
    p.pos.addScaledVector(p.vel, dt)
    align(p, dir, dt * 2.45)
  }
  collide(s, station)
}
