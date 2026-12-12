import { Quaternion, Vector3 } from 'three'

// Hull-space order is fore, aft, port, starboard, dorsal, ventral, then reserve.
export const RESERVE = 6
export const TRANSFER_FEE = 5
export const TRANSFER_LIMIT = 10
export const priorities = ['balanced', 'approach', 'escape']

const inverse = new Quaternion()
const local = new Vector3()

// Facing depends only on the hull, including roll, never the current camera.
// On seams choose longitudinal before lateral before vertical. An exact overlap
// counts as fore, so two hits at the same position always resolve identically.
export function faceIndex(player, worldDirection) {
  const { x, y, z } = local.copy(worldDirection).applyQuaternion(inverse.copy(player.q).invert())
  if (Math.abs(z) >= Math.max(Math.abs(x), Math.abs(y))) return z > 0 ? 1 : 0
  if (Math.abs(x) >= Math.abs(y)) return x < 0 ? 2 : 3
  return y > 0 ? 4 : 5
}

export function absorb(s, amount) {
  const p = s.player
  const i = (p.lastFace = faceIndex(p, p.hitDir))
  if (!p.shields || p.energy <= 0) return 0
  const local = Math.min(p.faces[i], amount)
  const reserve = Math.min(p.faces[RESERVE], amount - local)
  p.faces[i] -= local
  p.faces[RESERVE] -= reserve
  const blocked = local + reserve
  s.stats.absorbed[i] += blocked
  s.stats.reserveSpent += reserve
  return blocked
}

// One generator budget for the whole ship. A priority fills its face before
// allocating the remainder in proportion to each bank's missing charge.
export function recharge(p, amount) {
  const caps = p.fit.faces
  const charge = p.faces
  const priority = priorities.indexOf(p.priority) - 1
  if (priority >= 0) {
    const routed = Math.min(caps[priority] - charge[priority], amount)
    charge[priority] += routed
    amount -= routed
  }
  if (amount <= 0) return
  const deficit = 100 - p.shield
  if (amount + 1e-10 >= deficit) {
    charge.splice(0, charge.length, ...caps)
    return
  }
  const fraction = amount / deficit
  for (let i = 0; i < caps.length; i++) charge[i] += (caps[i] - charge[i]) * fraction
}

function donors(p, index) {
  let sum = 0
  for (let i = 0; i < RESERVE; i++) if (i !== index) sum += p.faces[i]
  return sum
}

export function transferAmount(p, index) {
  if (!Number.isInteger(index) || index < 0 || index >= RESERVE || !p.shields || p.energy < TRANSFER_FEE)
    return 0
  const space = p.fit.faces[index] - p.faces[index]
  const amount = Math.min(space, TRANSFER_LIMIT, donors(p, index))
  return amount > 1e-8 ? amount : 0
}

// Charge is redirected, never created. Only local faces can donate, so an
// emergency transfer keeps the common reserve available to every incoming hit.
export function transfer(p, index, amount) {
  const keep = 1 - amount / donors(p, index)
  for (let i = 0; i < RESERVE; i++) if (i !== index) p.faces[i] *= keep
  p.faces[index] += amount
}
