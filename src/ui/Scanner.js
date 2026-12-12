import { Vector3, MathUtils } from 'three'
import { focus } from '../simulation/Flight.js'
import { distance as sectorDistance } from '../simulation/Galaxy.js'
import { ink, distance, legend, line, ring } from './Instruments.js'

const turn = Math.PI * 2
const tilt = 0.68
const { cyan, white, amber, teal, muted } = ink
const fine = '#244857'
function type(ctx, str, x, y, size, color = white, align = 'left') {
  ctx.fillStyle = color
  ctx.font = '500 ' + size + 'px "IBM Plex Mono", monospace'
  ctx.textAlign = align
  ctx.textBaseline = 'middle'
  ctx.fillText(str, x, y)
}

// Sensor errors are repeatable visual samples, never written back to the
// simulation. A selected contact can stay tracked beyond reliable range.
function observe(sim) {
  const p = sim.player
  const axis = p.q.clone().invert()
  const gain = focus(p, 'sensors')
  const health = p.systems.scanner * 0.01
  const maxRange = Math.floor(gain * (900 + 7100 * health))
  const noise = (1 - health) ** 2 * 0.23
  const contacts = []
  const target = sim.target
  let furthest = 0,
    beyond = 0
  function record(body, kind, id) {
    const v = body.pos.clone().sub(p.pos).applyQuaternion(axis)
    const velocity = (body.vel || new Vector3()).clone().sub(p.vel).applyQuaternion(axis)
    const d = v.length()
    if (d > maxRange) {
      if (kind !== 'rock') beyond++
      return
    }
    if (noise > 0) {
      const seed = sim.time * 1.9 + id * 93.6
      v.x += d * noise * Math.sin(seed)
      v.y += d * noise * Math.sin(seed * 1.4)
      v.z += d * noise * Math.sin(seed * 0.76)
    }
    const r = v.length()
    const bearing = (Math.round(Math.atan2(v.x, -v.z) * MathUtils.RAD2DEG) + 360) % 360
    const elevation = Math.round(Math.atan2(v.y, Math.hypot(v.x, v.z)) * MathUtils.RAD2DEG)
    const speed = velocity.dot(v) / (r || 1)
    const selected = body === target
    contacts.push({ kind, v, r, speed, velocity, bearing, elevation, selected, body, id })
    furthest = Math.max(r, furthest)
  }
  sim.rocks.forEach((rock, i) => record(rock, 'rock', i))
  if (sim.station) record(sim.station, 'station', 0)
  sim.enemies.forEach((enemy, i) => record(enemy, 'enemy', i + 1))
  const range = Math.min(maxRange, Math.max(1000, Math.ceil((furthest * 1.12) / 500) * 500))
  const band = 1 + Math.floor(6 * gain * health)
  const fleets = sim.galaxy.fleets
    .filter((f) => f.sector !== sim.sector && sectorDistance(sim.sector, f.sector) <= band)
    .sort(
      (a, b) =>
        Number(b.next === sim.sector) - Number(a.next === sim.sector) ||
        Number(b.sector === b.next) - Number(a.sector === a.next) ||
        a.eta - b.eta
    )
  return { contacts, range, maxRange, band, fleets, health, beyond }
}

function sweep(ctx, r, time) {
  ctx.save()
  ctx.scale(1, tilt)
  const aura = ctx.createRadialGradient(0, 0, 0, 0, 0, r)
  aura.addColorStop(0, '#0b2c3e')
  aura.addColorStop(0.72, '#092331')
  aura.addColorStop(1, '#0d374a')
  ctx.beginPath()
  ctx.arc(0, 0, r, 0, turn)
  ctx.fillStyle = aura
  ctx.fill()
  for (let i = 0; i < 180; i++) {
    const a = (i * turn) / 180,
      c = Math.cos(a),
      s = Math.sin(a)
    const tick = i % 15 === 0 ? 0 : i % 5 === 0 ? 0.956 : 0.982
    line(ctx, c * r * tick, s * r * tick, c * r, s * r, i % 5 === 0 ? '#6194a6' : fine, 1.3)
  }
  for (let i = 1; i <= 4; i++) ring(ctx, 0, 0, (r * i) / 4, i === 4 ? '#55a7bb' : fine, 1.5)
  ring(ctx, 0, 0, r + 6, '#2087a465', 2)
  ctx.beginPath()
  ctx.moveTo(0, 0)
  ctx.arc(0, 0, r, -1.96, -1.18)
  ctx.closePath()
  ctx.fillStyle = '#1d78974d'
  ctx.fill()
  ctx.rotate(time * 1.35)
  const gradient = ctx.createLinearGradient(0, 0, 0, -r * 0.62)
  gradient.addColorStop(0, '#55eeff55')
  gradient.addColorStop(1, '#55eeff00')
  ctx.fillStyle = gradient
  ctx.beginPath()
  ctx.moveTo(0, 0)
  ctx.arc(0, 0, r, -0.8, 0)
  ctx.closePath()
  ctx.fill()
  line(ctx, 0, 0, r, 0, '#6ef5ffce', 1.6)
  ctx.restore()
}

function beacon(ctx, c, scale, r) {
  const x = c.v.x * scale
  const y = c.v.z * scale * tilt
  const h = y - c.v.y * scale * 0.46
  if (c.kind === 'rock') {
    line(ctx, x, y, x, h, '#63818d55')
    ring(ctx, x, h, MathUtils.clamp(c.body.radius * scale, 1.4, 4), '#92a6b3af')
    return
  }
  const friendly = c.kind === 'station'
  const color = friendly ? teal : amber
  const v = c.velocity
  const vx = v.x * scale,
    vy = (v.z * tilt - v.y * 0.46) * scale
  ctx.save()
  ctx.beginPath()
  ctx.rect(-r, -r * 0.84, 2 * r, r * 1.68)
  ctx.clip()
  ctx.setLineDash([3, 3])
  line(ctx, x, h, x + vx, h + vy, color + 'aa')
  ctx.restore()
  line(ctx, x, y, x, h, color + 'bf', 1.4)
  ring(ctx, x, y, 3, color + 'ae')
  ctx.fillStyle = c.selected ? white : color
  ctx.save()
  ctx.translate(x, h)
  if (!friendly) ctx.rotate(Math.PI * 0.25)
  ctx.fillRect(-4, -4, 8, 8)
  ctx.restore()
  if (c.selected) ring(ctx, x, h, 12, amber, 1.5)
  if (friendly) {
    ctx.strokeStyle = color
    ctx.strokeRect(x - 8, h - 8, 16, 16)
  }
  type(ctx, friendly ? 'R' : String(c.id).padStart(2, '0'), x + 11, h - 13, 13, color)
}

function scope(ctx, sim, s, w, h) {
  const r = Math.max(20, Math.min(w * 0.412, w / 2 - 46, (h - 120) * 0.603))
  const cx = w / 2,
    cy = h / 2
  const name = sim.current.code + '  /  ' + sim.current.type.toUpperCase()
  legend(ctx, name, 16, 22, 19, white, 'left', w - 152)
  type(ctx, 'ZOOM  ' + distance(s.range), w - 16, 22, 13, cyan, 'right')
  ctx.save()
  ctx.translate(cx, cy)
  sweep(ctx, r, sim.time)
  type(ctx, '000°  FWD', 0, -r * tilt - 20, 13, cyan, 'center')
  type(ctx, '180°  AFT', 0, r * tilt + 20, 13, muted, 'center')
  type(ctx, '270°', -r - 12, 0, 12, muted, 'right')
  type(ctx, '090°', r + 12, 0, 12, muted)
  if (r > 125) {
    for (let i = 0; i < 12; i++) {
      if (i % 3 === 0) continue
      const a = (i * turn) / 12
      type(
        ctx,
        String(i * 30).padStart(3, '0') + '°',
        Math.sin(a) * (r + 27),
        -Math.cos(a) * (r * tilt + 19),
        11,
        muted,
        'center'
      )
    }
  }
  // Center vector points along the camera axis. Altitude stalks are drawn
  // normal to the plane, dashed vectors extrapolate one second of drift.
  ctx.fillStyle = white
  ctx.beginPath()
  ctx.moveTo(0, -12)
  ctx.lineTo(8, 8)
  ctx.lineTo(0, 4)
  ctx.lineTo(-8, 8)
  ctx.closePath()
  ctx.fill()
  for (const c of s.contacts) if (!c.selected) beacon(ctx, c, r / s.range, r)
  for (const c of s.contacts) if (c.selected) beacon(ctx, c, r / s.range, r)
  ctx.restore()
  const health = Math.round(s.health * 100)
  type(
    ctx,
    (health < 100 ? 'NOISE · ' : 'SENSOR ') + health + '%',
    16,
    h - 19,
    12,
    health < 100 ? amber : cyan
  )
  if (w > 430) type(ctx, 'LIMIT  ' + distance(s.maxRange), cx, h - 19, 12, muted, 'center')
  ctx.setLineDash([3, 3])
  line(ctx, w - 120, h - 19, w - 94, h - 19, amber)
  ctx.setLineDash([])
  type(ctx, '1 S DRIFT', w - 16, h - 19, 12, muted, 'right')
}

function summary(ctx, sim, s, w, h) {
  const list = s.contacts.filter((c) => c.kind !== 'rock')
  const enemies = list.filter((c) => c.kind === 'enemy')
  const tracked = list.find((c) => c.selected) || (!sim.target && list.find((c) => c.kind === 'station'))
  const rocks = s.contacts.length - list.length
  const count = enemies.length
  ctx.fillStyle = '#0b1826'
  ctx.fillRect(0, 0, w, h)
  const fs = w < 342 ? 12 : 13
  const step = MathUtils.clamp((h - 115) / 10, 23, 36)
  const fleetRows = Math.min(4, Math.max(1, Math.floor(h / 115)))
  let y = 22
  legend(ctx, count + ' HOSTILE' + (count !== 1 ? 'S' : ''), 16, y, 19, count ? amber : cyan)
  type(ctx, rocks + ' ROCKS', w - 16, y, fs, muted, 'right')
  line(ctx, 16, y + 18, w - 16, y + 18, fine)
  y += 36
  type(ctx, 'CONTACT', 16, y, fs, muted)
  type(ctx, 'AZ', w * 0.535, y, fs, muted, 'right')
  type(ctx, 'EL', w * 0.71, y, fs, muted, 'right')
  type(ctx, 'RANGE', w - 16, y, fs, muted, 'right')
  const room = Math.max(1, Math.floor((h - y - 78) / step) - fleetRows)
  if (!list.length) {
    y += step
    legend(ctx, s.beyond ? 'Contacts beyond scanner range' : 'Local space clear', 16, y, 17, white)
  }
  const rows =
    list.length > room
      ? list
          .slice()
          .sort((a, b) => Number(b.selected) - Number(a.selected) || a.r - b.r)
          .slice(0, room)
      : list
  for (const c of rows) {
    y += step
    const linked = c === tracked
    const color = c.kind === 'station' ? teal : amber
    if (linked) {
      ctx.fillStyle = color + '16'
      ctx.fillRect(0, y - step * 0.45, w, step * 0.9)
      ctx.fillStyle = color
      ctx.fillRect(0, y - step * 0.45, 3, step * 0.9)
    }
    const name =
      c.kind === 'station' ? 'R   ' + c.body.name : String(c.id).padStart(2, '0') + '  ' + c.body.type
    legend(ctx, name, 16, y, fs + 3, color, 'left', w * 0.535 - 56)
    type(ctx, String(c.bearing).padStart(3, '0') + '°', w * 0.535, y, fs, white, 'right')
    type(ctx, (c.elevation > 0 ? '+' : '') + c.elevation + '°', w * 0.71, y, fs, white, 'right')
    type(ctx, distance(c.r), w - 16, y, fs, white, 'right')
  }
  if (tracked) {
    y += step
    const speed = Math.round(tracked.speed)
    const motion = speed > 0 ? 'OPENING' : speed < 0 ? 'CLOSING' : 'STEADY'
    type(ctx, motion + '  ' + Math.abs(speed) + ' M/S', 16, y, fs, white)
    const hp = Math.ceil((tracked.body.hp / (tracked.body.maxHp || 100)) * 100)
    type(ctx, 'HULL ' + hp + '%', w - 16, y, fs, white, 'right')
  } else if (sim.target && list.length) {
    y += step
    type(ctx, 'TRACK BEYOND SCANNER RANGE', 16, y, fs, amber)
  }
  if (y + step + 40 >= h) return
  y += step
  line(ctx, 16, y - step * 0.55, w - 16, y - step * 0.55, fine)
  legend(ctx, 'FLEET TRAFFIC', 16, y, 17, cyan)
  type(ctx, s.band + ' SECTOR RANGE', w - 16, y, fs, muted, 'right')
  if (!s.fleets.length) {
    legend(ctx, 'No distant fleets detected', 16, y + step, 16, muted)
  }
  const sectors = sim.galaxy.sectors
  for (const f of s.fleets.slice(0, fleetRows)) {
    y += step
    if (y > h - 9) break
    const fixed = sim.mode === 'training'
    const incoming = !fixed && f.next === sim.sector
    const siege = !fixed && f.sector === f.next
    const route = sectors[f.sector].code + (fixed ? '' : siege ? ' SIEGE' : ' → ' + sectors[f.next].code)
    type(ctx, route, 16, y, fs, siege || incoming ? amber : white)
    type(ctx, f.ships.length + ' SHIP' + (f.ships.length !== 1 ? 'S' : ''), w * 0.58, y, fs, muted, 'right')
    type(
      ctx,
      fixed ? 'HOLDING' : siege ? 'ACTIVE' : (incoming ? 'INBOUND ' : '') + Math.ceil(f.eta) + ' S',
      w - 16,
      y,
      fs,
      incoming ? amber : white,
      'right'
    )
  }
}

export function drawScanner(canvas, sim) {
  const width = canvas.clientWidth,
    height = canvas.clientHeight
  if (!width || !height) return
  const dpi = Math.min(window.devicePixelRatio || 1, 2)
  if (canvas.width !== Math.round(width * dpi)) canvas.width = Math.round(width * dpi)
  if (canvas.height !== Math.round(height * dpi)) canvas.height = Math.round(height * dpi)
  const g = canvas.getContext('2d')
  // Reserve room for the contact table in landscape and place it below the
  // scope on narrow portrait screens. Keep the small labels near 12 CSS px.
  const stack = width < 680 && height > width * 0.84
  const scale = stack
    ? MathUtils.clamp(Math.min(width / 320, height / 560), 0.9, 1.3)
    : MathUtils.clamp(Math.min(width / 890, height / 485), Math.min(1, width / 635, height / 330), 1.6)
  const w = width / scale,
    h = height / scale
  const s = observe(sim)
  g.setTransform(dpi * scale, 0, 0, dpi * scale, 0, 0)
  g.fillStyle = '#04111d'
  g.fillRect(0, 0, w, h)
  const split = stack ? w : Math.min(w - 310, w * 0.62)
  const bottom = stack ? h * 0.505 : h
  scope(g, sim, s, split, bottom)
  g.save()
  g.translate(stack ? 0 : split, stack ? bottom : 0)
  summary(g, sim, s, stack ? w : w - split, stack ? h - bottom : h)
  g.restore()
}
