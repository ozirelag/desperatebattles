import { Vector3 } from 'three'
import { faceIndex, RESERVE } from '../simulation/Shields.js'
import { ink, legend, line, chargeText } from './Instruments.js'

// The instrument always shows the hull from above, even with the aft camera.
export const faceTags = ['FWD', 'AFT', 'PORT', 'STBD', 'TOP', 'BTM']
const positions = [
  [81, 46],
  [81, 110],
  [34, 78],
  [128, 78],
  [202, 59],
  [202, 97],
]
const bearing = new Vector3()
const tints = { offline: ink.muted, open: ink.red, low: ink.amber, ready: ink.cyan }

// An empty face can still block a hit if its shared reserve has charge left.
export function bankState(p, i) {
  if (!p.shields || p.energy <= 0) return 'offline'
  if (i !== RESERVE && p.faces[i] <= 1e-6 && p.faces[RESERVE] <= 1e-6) return 'open'
  return p.faces[i] <= p.fit.faces[i] * 0.25 ? 'low' : 'ready'
}

// Track the bearing of a known contact. An actual impact can arrive on another face.
export function targetFace(s) {
  const contact = s.target
  if (!contact || s.docked || s.jump) return -1
  return faceIndex(s.player, bearing.subVectors(contact.pos, s.player.pos))
}

export function recentHit(s, time = s.time) {
  const age = time - s.player.hitTime
  return age >= 0 && age < 1.4 ? s.player.lastFace : -1
}

function panelScale(w, h) {
  return Math.min(1.05, (w * 0.23) / 246, (h * 0.245) / 179)
}

// Keep navigation cues and target range labels readable behind the instrument.
export function clearShieldPanel(x, y, w, h, margin) {
  const scale = panelScale(w, h)
  return y < -h * 0.378 + 179 * scale + 15 ? Math.max(x, -w * 0.478 + 246 * scale + margin) : x
}

function meter(g, x, y, width, fraction, color) {
  g.fillStyle = ink.line
  g.fillRect(x, y, width, 3.5)
  g.fillStyle = color
  g.fillRect(x, y, width * fraction, 3.5)
}

function shortcut(g, key, x, y) {
  const width = Math.min(52, Math.max(21, key.length * 8 + 7))
  g.lineWidth = 1
  g.strokeStyle = '#87aec5a8'
  g.strokeRect(x, y, width, 19)
  legend(g, key, x + width / 2, y + 10, 15, ink.white, 'center', width - 4)
  return width
}

function outline(g, x, y, color) {
  g.strokeStyle = color
  g.lineWidth = 1.5
  g.strokeRect(x - 30, y - 13, 60, 27)
}

export function shieldDisplay(g, sim, w, h, key, priorityKey, time) {
  const p = sim.player
  const online = p.shields && p.energy > 0
  const tracked = targetFace(sim)
  const struck = recentHit(sim, time)
  const hitColor = p.lastBreach ? ink.red : ink.white
  const level = p.shield
  const color = !p.shields ? ink.amber : level < 20 || !online ? ink.red : ink.cyan
  const scale = panelScale(w, h)
  g.save()
  g.translate(-w * 0.478, -h * 0.378)
  g.scale(scale, scale)
  g.shadowBlur = 0
  g.fillStyle = '#02111ee0'
  g.fillRect(0, 0, 246, 179)
  g.fillStyle = '#102734'
  g.fillRect(0, 0, 246, 30)
  g.fillStyle = color
  g.fillRect(0, 0, 3, 30)
  const status = !p.shields ? 'SHIELDS OFF' : !online ? 'NO POWER' : level <= 1e-6 ? 'DEPLETED' : 'SHIELDS ON'
  legend(g, status, 12, 16, 18, color)
  legend(g, chargeText(level) + '%', 177, 16, 17, ink.white, 'right')
  shortcut(g, key, 185, 5)
  line(g, 163, 38, 163, 119, ink.line)

  // Fixed orientation gives an immediate visual reference for port and starboard.
  g.beginPath()
  g.moveTo(81, 61)
  g.lineTo(95, 92)
  g.lineTo(81, 85)
  g.lineTo(67, 92)
  g.closePath()
  g.fillStyle = online ? ink.white : ink.muted
  g.fill()
  line(g, 81, 75, 81, 87, ink.black, 2)
  for (let i = 0; i < RESERVE; i++) {
    const [x, y] = positions[i]
    const charge = p.faces[i]
    const capacity = p.fit.faces[i]
    const ratio = capacity ? charge / capacity : 0
    const state = bankState(p, i)
    const tint = tints[state]
    const hit = i === struck
    if (hit) {
      g.fillStyle = hitColor
      g.fillRect(x - 29, y - 12, 58, 25)
    }
    if (i === tracked) outline(g, x, y, ink.amber)
    const value = state === 'open' ? '!' : chargeText(charge)
    legend(g, faceTags[i] + ' ' + value, x, y - 2, 15, hit ? ink.black : tint, 'center', 55)
    meter(g, x - 24, y + 6, 48, ratio, hit ? '#136889' : tint)
  }
  line(g, 9, 128, 237, 128, ink.line)
  const reserve = p.faces[RESERVE]
  const max = p.fit.faces[RESERVE]
  const reserveState = bankState(p, RESERVE)
  const reserveTint = reserveState === 'ready' ? ink.teal : tints[reserveState]
  legend(g, 'RES ' + chargeText(reserve) + '/' + max, 10, 141, 15, reserveTint, 'left', 78)
  meter(g, 94, 139, 142, max ? reserve / max : 0, reserveTint)

  const labelX = shortcut(g, priorityKey, 9, 154) + 15
  legend(g, p.priority.toUpperCase(), labelX, 164, 15, ink.white, 'left', 145 - labelX)
  if (struck >= 0) {
    legend(g, 'HIT ' + faceTags[struck], 236, 164, 15, hitColor, 'right')
  } else if (tracked >= 0) {
    const exposed = !online || bankState(p, tracked) === 'open'
    legend(
      g,
      (exposed ? 'OPEN ' : 'TGT ') + faceTags[tracked],
      236,
      164,
      15,
      exposed ? ink.red : ink.amber,
      'right'
    )
  }
  g.restore()
}
