import { Vector3, Quaternion, MathUtils } from 'three'
import { weapons, travel } from '../configuration/balance.js'
import { faceTags, shieldDisplay, clearShieldPanel } from './ShieldDisplay.js'
import { CanopyDamage } from './CanopyDamage.js'
import { canAssist } from '../simulation/Combat.js'
import { brakeRate } from '../simulation/Dynamics.js'
import { focus, FORWARD } from '../simulation/Flight.js'
import { distance, ink, legend, line, ring, integrity, radar, telemetry } from './Instruments.js'

const dir = new Vector3(),
  local = new Vector3(),
  forward = new Vector3()
const inverse = new Quaternion()
const cyan = ink.cyan,
  amber = ink.amber

function corners(ctx, x, y, r, color) {
  ctx.save()
  ctx.translate(x, y)
  ctx.strokeStyle = color
  ctx.lineWidth = 1.7
  for (let i = 0; i < 4; i++) {
    ctx.beginPath()
    ctx.moveTo(r * 0.47, r)
    ctx.lineTo(r, r)
    ctx.lineTo(r, r * 0.47)
    ctx.stroke()
    ctx.rotate(Math.PI * 0.5)
  }
  ctx.restore()
}

function pointer(ctx, x, y, angle, color) {
  ctx.save()
  ctx.translate(x, y)
  ctx.rotate(angle)
  ctx.beginPath()
  ctx.moveTo(10, 0)
  ctx.lineTo(-6, -8)
  ctx.lineTo(-2, 0)
  ctx.lineTo(-6, 8)
  ctx.fillStyle = color
  ctx.fill()
  ctx.restore()
}

function badge(ctx, str, x, y, size, col) {
  const w = str.length * size * 0.54 + 12
  const edge = ctx.canvas?.width / (2 * (ctx.getTransform?.().a || 1)) - w / 2 - 4
  if (edge > 0) x = MathUtils.clamp(x, -edge, edge)
  ctx.fillStyle = 'rgba(1,11,20,.76)'
  ctx.fillRect(x - w / 2, y - size * 0.68, w, size * 1.32)
  legend(ctx, str, x, y + 1, size, col, 'center')
}

function reticle(ctx, p, locked) {
  const color = p.overheated ? ink.red : locked ? amber : cyan
  ctx.strokeStyle = color
  ctx.lineWidth = 1.3
  for (const s of [-1, 1]) {
    ctx.beginPath()
    ctx.arc(0, 0, 18, Math.PI * s * 0.5 - 0.99, Math.PI * s * 0.5 + 0.99)
    ctx.stroke()
    line(ctx, 12 * s, 0, 33 * s, 0, color, 1.4)
    line(ctx, 29 * s, -3, 29 * s, 3, color, 1.4)
  }
  ring(ctx, 0, 0, 2, ink.white, 1.7)
  if (p.heat > 0) {
    ctx.beginPath()
    ctx.strokeStyle = p.heat > 80 ? ink.red : amber
    ctx.lineWidth = 3
    ctx.arc(0, 0, 24, 0.52, 0.52 + 2.1 * p.heat * 0.01)
    ctx.stroke()
  }
}

// Screen-space vectors use the same camera FOV as the scene. Positions stay
// player-relative so a floating-origin world need not transform its UI.
function project(v, focal) {
  local.copy(v).applyQuaternion(inverse)
  if (local.z >= 0) return false
  local.x *= focal / -local.z
  local.y *= focal / local.z
  return true
}
function cue(ctx, w, h, focal, vec, text, col) {
  const on = project(vec, focal)
  const a = Math.atan2(on ? local.y : -local.y, local.x || 0.00001)
  const rx = Math.min(w * 0.32, h * 0.44)
  const ry = Math.min(h * 0.194, 170)
  const r = Math.hypot(local.x, local.y)
  const edge = Math.min(rx / Math.abs(Math.cos(a)), ry / Math.abs(Math.sin(a)))
  if (on && r < edge) return
  const x = edge * Math.cos(a),
    y = edge * Math.sin(a)
  const by = y + (y > 0 ? -21 : 21)
  pointer(ctx, clearShieldPanel(x, y, w, h, 12), y, a, col)
  badge(ctx, text, clearShieldPanel(x, by, w, h, 92), by, 15, col)
}

// Project actual travel independently of the nose. Crossed wings mark
// retrograde when the travel vector falls behind the current camera.
function velocityMarker(ctx, p, w, h, focal, assisted, rear) {
  const speed = p.vel.length()
  if (speed < 1) return
  local.copy(p.vel).applyQuaternion(inverse)
  const aft = local.z > 0
  const sign = aft ? -1 : 1
  const scale = Math.min(
    focal / Math.max(1e-6, Math.abs(local.z)),
    (w * 0.245) / Math.max(1e-6, Math.abs(local.x)),
    (h * 0.115) / Math.max(1e-6, Math.abs(local.y))
  )
  const x = sign * local.x * scale,
    y = -sign * local.y * scale
  if (assisted && Math.hypot(x, y) < 35 && !aft) return
  const color = aft ? ink.amber : ink.teal
  ctx.save()
  ctx.translate(x, y)
  ring(ctx, 0, 0, 7, color, 1.5)
  if (aft) ctx.rotate(Math.PI / 4)
  for (const side of [-1, 1]) {
    line(ctx, 7 * side, 0, 14 * side, 0, color, 2)
    if (aft || side < 0) line(ctx, 0, 7 * side, 0, 14 * side, color, 2)
  }
  ctx.restore()
  if (!assisted && !rear) {
    const stop = speed ** 2 / (2 * brakeRate(p, focus(p, 'engines')))
    badge(ctx, 'STOP  ' + distance(stop), 0, h * 0.102, 15, ink.teal)
  }
}

function contacts(ctx, sim, w, h, focal, rear) {
  const p = sim.player
  const target = sim.target
  const station = sim.station
  let locked = false
  if (station && !sim.docked) {
    dir.subVectors(station.pos, p.pos)
    const d = dir.length()
    const name = station.name.toUpperCase()
    const col = station.threat ? amber : ink.teal
    if (project(dir, focal) && Math.abs(local.x) < w * 0.43 && local.y > -h * 0.3 && local.y < h * 0.181) {
      const x = local.x,
        y = local.y
      const size = MathUtils.clamp((focal * station.radius) / d, 32, h * 0.17)
      if (!target) {
        const aligned =
          dir.z / d < -Math.cos(35 * MathUtils.DEG2RAD) &&
          forward.dot(dir) / d > Math.cos(18 * MathUtils.DEG2RAD)
        const close = !sim.rescue && d < station.radius + 160
        const slow = p.vel.length() <= travel.dockingSpeed
        const dock = close ? (!aligned ? 'ALIGN' : !slow ? 'BRAKE' : 'ALIGNED') : ''
        corners(ctx, x, y, size, close && (!slow || !aligned) ? amber : col)
        const fy = Math.max(-h * 0.3, y - size - 16)
        badge(ctx, name + '   ' + distance(d), clearShieldPanel(x, fy, w, h, 90), fy, 16, col)
        if (close)
          badge(
            ctx,
            dock + '  /  ≤ ' + travel.dockingSpeed + ' M/S',
            clearShieldPanel(x, y + size + 15, w, h, 90),
            Math.min(y + size + 15, h * 0.19),
            16,
            slow && aligned ? col : amber
          )
      } else {
        ring(ctx, x, y, 10, col, 1)
        badge(ctx, name, clearShieldPanel(x, y - 21, w, h, 48), y - 21, 14, col)
      }
    } else if (!target) cue(ctx, w, h, focal, dir, name, col)
  }

  for (const e of sim.enemies) {
    if (e === target) continue
    dir.subVectors(e.pos, p.pos)
    if (!project(dir, focal)) continue
    const x = local.x,
      y = local.y
    if (Math.abs(x) > w * 0.44 || y > h * 0.19 || y < -0.32 * h) continue
    const top = y - MathUtils.clamp((focal * e.radius) / dir.length(), 10, h * 0.1) - 7
    line(ctx, x - 6, top - 5, x, top, amber, 1.6)
    line(ctx, x, top, x + 6, top - 5, amber, 1.6)
  }
  if (!target) return false

  const lead = sim.lead()
  const d = dir.subVectors(target.pos, p.pos).length()
  const assist = sim.tier.assist * (0.22 + 0.0078 * p.systems.targeting) * focus(p, 'sensors')
  const threshold = Math.cos(assist * MathUtils.DEG2RAD)
  const leadRelative = lead && lead.clone().sub(p.pos)
  locked = !rear && canAssist(forward, dir, leadRelative, threshold)
  if (!project(dir, focal) || Math.abs(local.x) > w * 0.43 || local.y > h * 0.18 || local.y < -0.31 * h) {
    cue(ctx, w, h, focal, dir, target.type.toUpperCase() + '  ' + distance(d), amber)
    return locked
  }
  const x = local.x,
    y = local.y
  const r = MathUtils.clamp(((target.radius * focal) / d) * 1.45, 19, h * 0.12)
  corners(ctx, x, y, r, sim.time - target.lastHit < 0.18 ? ink.white : amber)
  if (
    leadRelative &&
    !rear &&
    project(leadRelative, focal) &&
    Math.hypot(x - local.x, y - local.y) > 9 &&
    local.y < h * 0.194 &&
    local.y > -h * 0.32
  ) {
    const X = local.x,
      Y = local.y
    ctx.setLineDash([3, 5])
    line(ctx, x, y, X, Y, 'rgba(255,210,148,.8)', 1.3)
    ctx.setLineDash([])
    ring(ctx, X, Y, 6, ink.white, 1.4)
    ring(ctx, X, Y, 1, amber)
  }
  const by = Math.max(y - r - 18, -h * 0.308)
  const bx = MathUtils.clamp(clearShieldPanel(x, by, w, h, 90), -w * 0.5 + 90, w * 0.5 - 90)
  const label =
    (rear
      ? 'AFT'
      : !leadRelative && d > weapons.range
        ? 'FAR'
        : locked
          ? 'LOCK'
          : target.type.toUpperCase()) +
    '   ' +
    distance(d)
  badge(ctx, label, bx, by, 15, locked ? ink.white : amber)
  line(ctx, bx - 27, by + 11, bx + 27, by + 11, ink.line, 3)
  line(ctx, bx - 27, by + 11, bx - 27 + (54 * target.hp) / target.maxHp, by + 11, amber, 3)
  return locked
}

function gauge(ctx, sign, x, y, value, unit, fraction, lower, secondary, col) {
  ctx.save()
  ctx.translate(sign * x, y)
  ctx.fillStyle = 'rgba(0,14,27,.48)'
  ctx.fillRect(-41, -23, 82, 47)
  line(ctx, -41, -23, 41, -23, '#6ca4b888')
  line(ctx, -41, 24, 41, 24, '#6ca4b888')
  legend(ctx, unit, 0, -10, 14, col, 'center')
  legend(ctx, value, 0, 11, 23, ink.white, 'center')
  legend(ctx, lower, 0, 43, 15, col, 'center')
  const side = -sign * 52
  for (let i = 0; i <= 20; i++) {
    const h = 67 - i * 6.7
    const tick = i % 5 === 0 ? 13 : 7
    line(ctx, side, h, side + tick * sign, h, i <= fraction * 20 ? col : '#7ca0b277', i % 5 === 0 ? 2 : 1)
  }
  pointer(ctx, side - 11 * sign, 67 - fraction * 134, sign === 1 ? 0 : Math.PI, col)
  line(ctx, -36, 59, 36, 59, '#51748777', 3)
  if (secondary > 0) line(ctx, -36, 59, -36 + 72 * secondary, 59, col, 3)
  ctx.restore()
}

function damage(ctx, p, time, w, h, flashes, breach) {
  const elapsed = time - p.hitTime
  if (elapsed >= 0 && elapsed < 0.7) {
    const v = dir.copy(p.hitDir).applyQuaternion(inverse)
    const angle = Math.atan2(-v.y, v.x)
    const color = breach ? ink.red : cyan
    ctx.save()
    ctx.globalAlpha = 1 - elapsed / 0.7
    if (flashes) {
      const r = Math.hypot(w, h) / 2
      const edge = ctx.createRadialGradient(0, 0, h * 0.27, 0, 0, r)
      edge.addColorStop(0, 'transparent')
      edge.addColorStop(1, breach ? '#ff451785' : '#44cef976')
      ctx.fillStyle = edge
      ctx.fillRect(-w / 2, -h / 2, w, h)
    }
    ctx.beginPath()
    ctx.strokeStyle = color
    ctx.lineWidth = 4
    ctx.arc(0, 0, 72, angle - 0.57, angle + 0.57)
    ctx.stroke()
    const label = (faceTags[p.lastFace] ?? '') + (breach ? ' HULL HIT' : ' SHIELD HIT')
    badge(ctx, label, 118 * Math.cos(angle), 98 * Math.sin(angle), 15, color)
    ctx.restore()
  }
  const warning = p.overheated
    ? 'OVERHEAT  /  COOLING'
    : p.hull < 25
      ? 'HULL CRITICAL'
      : p.energy < 100
        ? 'RESERVE POWER'
        : p.shields && p.shield <= 1e-6
          ? 'SHIELD DEPLETED'
          : ''
  if (warning) badge(ctx, warning, 0, h * 0.16, 17, ink.red)
}

function compact(ctx, w, h, sim) {
  const panel = Math.min(w * 0.305, h * 0.414)
  const cy = h * 0.48 - panel * 0.545
  for (const [i, draw] of [integrity, radar, telemetry].entries()) {
    ctx.save()
    ctx.translate((i - 1) * panel * 1.05 - panel * 0.5, cy)
    ctx.scale(panel / 512, panel / 512)
    ctx.globalAlpha = 0.89
    draw(ctx, sim)
    ctx.restore()
  }
}

export class HUD {
  constructor(canvas) {
    this.canvas = canvas
    this.ctx = canvas.getContext('2d')
    this.damage = new CanopyDamage()
  }

  impact(event, time) {
    this.damage.impact(event, time)
  }

  reset() {
    this.damage.reset()
  }

  draw(
    sim,
    camera,
    {
      minimal,
      rear,
      touch = false,
      advanced = false,
      freeSpin = false,
      flashes = true,
      reduced = false,
      shieldKey = 'B',
      priorityKey = 'I',
      time = sim.time,
    }
  ) {
    const g = this.ctx
    const width = this.canvas.clientWidth || window.innerWidth
    const height = this.canvas.clientHeight || window.innerHeight
    const dpi = Math.min(2, window.devicePixelRatio || 1)
    if (this.canvas.width !== Math.round(width * dpi) || this.canvas.height !== Math.round(height * dpi)) {
      this.canvas.width = Math.round(width * dpi)
      this.canvas.height = Math.round(height * dpi)
    }
    const scale = MathUtils.clamp(Math.min(width / 1366, height / 810), 0.77, 1.7)
    const w = width / scale,
      h = height / scale
    const focal = (h * camera.projectionMatrix.elements[5]) / 2
    const p = sim.player
    forward.copy(FORWARD).applyQuaternion(p.q)
    inverse.copy(camera.quaternion).invert()
    g.setTransform(dpi * scale, 0, 0, dpi * scale, dpi * width * 0.5, dpi * height * 0.5)
    g.clearRect(-w * 0.5, -h * 0.5, w, h)
    this.damage.draw(g, sim, w, h, { minimal, rear, flashes, reduced, time })
    g.save()
    g.shadowColor = '#010b13'
    g.shadowBlur = 3 * dpi
    if (sim.jump) {
      const d = sim.jump.dir
      if (sim.jump.phase === 'align' && d) {
        if (project(d, focal) && Math.abs(local.x) < w * 0.4 && Math.abs(local.y) < h * 0.2)
          ring(g, local.x, local.y, 36, cyan, 2)
        else cue(g, w, h, focal, d, 'VECTOR', cyan)
      }
      reticle(g, p, false)
    } else if (!sim.docked) {
      velocityMarker(g, p, w, h, focal, !advanced, rear)
      const locked = contacts(g, sim, w, h, focal, rear)
      if (!rear) reticle(g, p, locked)
    }
    // The touch console already carries live vitals, shield banks and ammunition.
    if (!touch && (advanced || freeSpin) && !sim.jump)
      badge(
        g,
        [advanced ? 'NEWTONIAN' : '', freeSpin ? 'FREE SPIN' : ''].filter(Boolean).join('  /  '),
        0,
        -h * 0.215,
        16,
        ink.teal
      )
    if (touch) {
      if (rear) badge(g, 'AFT CAMERA', 0, h * 0.09, 18, cyan)
      damage(g, p, time, w, h, flashes, this.damage.breach)
      g.restore()
      return
    }
    const gap = Math.min(w * 0.33, h * 0.43)
    const heat = p.heat > 78 ? ink.red : amber
    gauge(
      g,
      -1,
      gap,
      -h * 0.028,
      Math.round(p.vel.length()),
      'M/S',
      (p.throttle + 0.4) / 1.4,
      (p.boosting ? 'BOOST ' : 'THR ') + Math.round(p.throttle * 100) + '%',
      p.boost / 100,
      cyan
    )
    gauge(
      g,
      1,
      gap,
      -h * 0.028,
      Math.round(p.heat) + '%',
      'HEAT',
      p.heat / 100,
      'TORP ' + p.special + '/' + p.fit.special,
      p.special ? 1 - p.specialDelay / 0.85 : 0,
      heat
    )
    if (rear) badge(g, 'AFT CAMERA', 0, -h * 0.275, 18, cyan)
    damage(g, p, time, w, h, flashes, this.damage.breach)
    shieldDisplay(g, sim, w, h, shieldKey, priorityKey, time)
    g.restore()
    if (rear || minimal) compact(g, w, h, sim)
  }
}
