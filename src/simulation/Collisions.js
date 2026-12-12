import { Vector3 } from 'three'

const hullRadius = 6
const restitution = 0.42
const maxContacts = 4
const start = new Vector3()
const offset = new Vector3()
const travel = new Vector3()
const cross = new Vector3()
const center = new Vector3()
const normal = new Vector3()

// Intersect the centers' relative motion with the sum of the two radii.
// Enemy positions already include this step's velocity integration.
function entryTime(end, body, seconds) {
  const radius = body.radius + hullRadius
  offset.subVectors(start, body.pos)
  if (body.vel) offset.addScaledVector(body.vel, seconds)
  travel.subVectors(end, body.pos).sub(offset)
  const gap = offset.lengthSq() - radius * radius
  if (gap < -1e-8) return 0 // Already inside, including a coincident spawn.
  const approach = -offset.dot(travel)
  if (approach <= 0) return Infinity
  const distanceSq = travel.lengthSq()
  if (approach >= distanceSq && end.distanceToSquared(body.pos) > radius * radius) return Infinity
  // Cross product form avoids subtracting two large, nearly equal squares
  // on a long, fast approach. The first root gives the entry side of the hull.
  const discriminant = radius * radius * distanceSq - cross.crossVectors(offset, travel).lengthSq()
  if (discriminant <= 0) return Infinity
  return Math.max(0, gap) / (approach + Math.sqrt(discriminant))
}

function impact(s, body, fraction, remaining, damage) {
  const p = s.player
  center.copy(body.pos)
  if (body.vel) center.addScaledVector(body.vel, -remaining)
  normal.lerpVectors(start, p.pos, fraction).sub(center)
  if (!normal.lengthSq()) {
    normal.copy(p.vel).negate()
    if (body.vel) normal.add(body.vel)
    if (!normal.lengthSq()) normal.set(0, 0, 1)
  }
  normal.normalize()
  p.pos.copy(center).addScaledVector(normal, body.radius + hullRadius)

  // Resolve the closing component in the obstacle frame, preserving the
  // tangential component. A sustained push should not deal damage every tick.
  const speed = (body.vel ? body.vel.dot(normal) : 0) - p.vel.dot(normal)
  if (speed > 0) p.vel.addScaledVector(normal, speed * (1 + restitution))
  if (speed > 35 && s.time - p.impactTime >= 1) {
    p.impactTime = s.time
    damage(s, Math.min(30, speed * 0.085), center)
  }
}

// Single-body callers stop at the contact surface. With no recorded motion
// (e.g. a sector arrival), only resolve overlaps at the current position.
export function resolveCollision(s, body, damage) {
  const p = s.player
  start.copy(p.previousPos ?? p.pos)
  const fraction = entryTime(p.pos, body, 0)
  if (fraction <= 1) impact(s, body, fraction, 0, damage)
}

export function resolveSectorCollisions(s, dt, damage) {
  const p = s.player
  const station = s.station
  start.copy(p.previousPos ?? p.pos)
  let remaining = p.previousPos ? dt : 0
  // A single step can cross several bodies. Hit the nearest one first and
  // sweep the reflected path over the unused time. Bound work in tight gaps.
  for (let pass = 0; pass < maxContacts; pass++) {
    let hit = station
    let first = station ? entryTime(p.pos, station, remaining) : Infinity
    for (const body of s.enemies) {
      const t = entryTime(p.pos, body, remaining)
      if (t < first) {
        first = t
        hit = body
      }
    }
    for (const body of s.rocks) {
      const t = entryTime(p.pos, body, remaining)
      if (t < first) {
        first = t
        hit = body
      }
    }
    if (first > 1) return
    remaining *= 1 - first
    impact(s, hit, first, remaining, damage)
    if (!remaining || pass + 1 === maxContacts) return
    start.copy(p.pos)
    p.pos.addScaledVector(p.vel, remaining)
  }
}
