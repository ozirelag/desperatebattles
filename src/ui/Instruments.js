// Shared by the physical display textures and the canopy-only HUD.
import { Vector3 } from 'three'

export const ink = {
  cyan: '#68ecff',
  white: '#eafaff',
  muted: '#86afbf',
  amber: '#ffb75d',
  red: '#ff6057',
  teal: '#6afbd7',
  line: '#244a58',
  black: '#031117',
}

export function legend(ctx, str, x, y, size, color = ink.white, align = 'left', maxWidth) {
  ctx.textAlign = align
  ctx.textBaseline = 'middle'
  ctx.font = '600 ' + size + 'px "Rajdhani", "Arial Narrow", sans-serif'
  ctx.fillStyle = color
  if (maxWidth) ctx.fillText(str, x, y, maxWidth)
  else ctx.fillText(str, x, y)
}
export function line(ctx, x, y, X, Y, color, width = 1) {
  ctx.beginPath()
  ctx.moveTo(x, y)
  ctx.lineTo(X, Y)
  ctx.lineWidth = width
  ctx.strokeStyle = color
  ctx.stroke()
}
export function ring(ctx, x, y, r, color, width = 1) {
  ctx.lineWidth = width
  ctx.strokeStyle = color
  ctx.beginPath()
  ctx.arc(x, y, r, 0, Math.PI * 2)
  ctx.stroke()
}
export function distance(d) {
  return d > 1500 ? (d / 1000).toFixed(2) + ' KM' : Math.round(d) + ' M'
}

// Positive fractions should never read as an empty shield or battery.
export function chargeText(value) {
  return value > 1e-6 && value < 0.999999 ? '<1' : String(Math.floor(value + 1e-6))
}

function header(ctx, title, right, col) {
  ctx.fillStyle = ink.black
  ctx.fillRect(0, 0, 512, 240)
  ctx.fillStyle = '#0e2b36'
  ctx.fillRect(0, 0, 512, 47)
  ctx.fillStyle = col
  ctx.fillRect(0, 0, 6, 47)
  legend(ctx, title, 20, 26, 30, col)
  legend(ctx, right, 492, 26, 28, ink.white, 'right')
}

function bar(ctx, x, y, w, h, r, co, count = 19) {
  for (let i = 0; i < count; i++) {
    ctx.fillStyle = i < count * r ? co : ink.line
    ctx.fillRect(x + (i * w) / count, y, w / count - 4, h)
  }
}

export function integrity(ctx, sim) {
  const p = sim.player
  const dmg = Object.values(p.systems).filter((v) => v < 100).length
  header(ctx, 'SYSTEMS', dmg ? dmg + ' DAMAGED' : p.power.toUpperCase(), dmg ? ink.amber : ink.cyan)
  function row(name, y, amount, max, col, off = false) {
    if (amount / max < 0.2 && !off) col = ink.red
    if (off) col = ink.muted
    legend(ctx, name, 20, y, 30, col)
    bar(ctx, 147, y - 12, 243, 21, off ? 0 : amount / max, col)
    legend(
      ctx,
      off ? 'OFF' : (name === 'HULL' ? Math.ceil(amount) : chargeText(amount)) + (max === 100 ? '%' : ''),
      491,
      y,
      35,
      off ? ink.amber : ink.white,
      'right'
    )
  }
  row('ENERGY', 85, p.energy, p.fit.energy, ink.amber)
  row('SHIELD', 141, p.shield, 100, ink.cyan, !p.shields || p.energy <= 0)
  row('HULL', 197, p.hull, 100, ink.white)
}

export function telemetry(ctx, sim) {
  const p = sim.player
  if (sim.jump) {
    const { phase, progress, cost, to } = sim.jump
    header(ctx, 'TRANSIT', sim.galaxy.sectors[to].code, ink.cyan)
    legend(ctx, phase.toUpperCase(), 20, 91, 44)
    legend(ctx, Math.round(progress * 100) + '%', 492, 91, 37, ink.cyan, 'right')
    bar(ctx, 20, 122, 476, 11, progress, ink.cyan, 32)
    legend(ctx, Math.ceil(cost) + ' ENERGY COMMITTED', 20, 186, 28, ink.muted)
    return
  }
  const enemy = sim.target
  const t = enemy || sim.station
  if (!t) {
    const sector = sim.galaxy.sectors[sim.sector]
    const destination = sim.galaxy.sectors[sim.destination]
    const cost = destination ? sim.cost(sim.destination) : 0
    header(ctx, 'NAVIGATION', sector.code, ink.cyan)
    legend(ctx, sector.type.toUpperCase(), 20, 98, 47)
    legend(ctx, cost ? 'COURSE  /  ' + destination.code : 'NO COURSE', 20, 153, 30, ink.muted)
    legend(ctx, cost ? cost + ' ENERGY' : 'STANDBY', 20, 198, 30, cost > p.energy ? ink.red : ink.cyan)
    return
  }
  if (enemy && p.systems.targeting < 45 && Math.sin(sim.time * 7) < -0.35) {
    header(ctx, 'TRACKING', 'FAULT', ink.red)
    legend(ctx, 'LINK UNSTABLE', 256, 143, 37, ink.red, 'center')
    return
  }
  const co = enemy ? ink.amber : ink.teal
  const relative = t.pos.clone().sub(p.pos)
  const d = relative.length()
  const dv = (t.vel || new Vector3()).clone().sub(p.vel).dot(relative.normalize())
  header(
    ctx,
    enemy ? 'TRACK' : 'OUTPOST',
    enemy ? enemy.state.toUpperCase() : t.threat ? 'DISTRESS' : 'LINKED',
    co
  )
  legend(ctx, (enemy ? t.type : t.name).toUpperCase(), 20, 91, 44, co)
  legend(ctx, Math.ceil((100 * t.hp) / (t.maxHp || 100)) + '%', 492, 89, 37, ink.white, 'right')
  bar(ctx, 20, 122, 476, 11, t.hp / (t.maxHp || 100), co, 32)
  legend(ctx, 'RANGE', 20, 164, 26, ink.muted)
  legend(ctx, 'RELATIVE', 492, 164, 26, ink.muted, 'right')
  legend(ctx, distance(d), 20, 203, 39)
  legend(ctx, (dv > 0.5 ? '+' : '') + Math.round(dv) + ' M/S', 492, 203, 39, ink.white, 'right')
}

const inverseOffset = new Vector3()
export function radar(ctx, sim) {
  const p = sim.player
  ctx.fillStyle = ink.black
  ctx.fillRect(0, 0, 512, 288)
  const c = sim.galaxy.sectors[sim.sector]
  const dest = sim.galaxy.sectors[sim.destination]
  const cost = dest ? sim.cost(sim.destination) : 0
  const sensor = p.systems.scanner
  const scale = (p.power === 'sensors' ? 3000 : 2000) * (0.5 + 0.005 * sensor)
  const faulty = sensor < 55
  const axis = p.q.clone().invert()
  ctx.save()
  ctx.translate(256, 145)
  ctx.save()
  ctx.scale(1, 0.57)
  for (let i = 1; i <= 4; i++) ring(ctx, 0, 0, i * 49, i === 4 ? '#468697' : ink.line, i === 4 ? 3 : 2)
  for (let i = 0; i < 24; i++) {
    line(ctx, 0, -194, 0, i % 3 === 0 ? -20 : -182, ink.line, 2)
    ctx.rotate(Math.PI / 12)
  }
  ctx.beginPath()
  ctx.moveTo(0, 0)
  ctx.arc(0, 0, 196, -2, -1.14)
  ctx.fillStyle = '#24637855'
  ctx.fill()
  ctx.rotate(sim.time * 1.2)
  const sweep = ctx.createLinearGradient(0, 0, 0, -86)
  sweep.addColorStop(0, '#41d7eb32')
  sweep.addColorStop(1, '#41d7eb00')
  ctx.beginPath()
  ctx.moveTo(0, 0)
  ctx.arc(0, 0, 196, -0.55, 0)
  ctx.fillStyle = sweep
  ctx.fill()
  line(ctx, 0, 0, 196, 0, '#4bb8ce77', 2)
  ctx.restore()
  ctx.beginPath()
  ctx.moveTo(0, -14)
  ctx.lineTo(-10, 9)
  ctx.lineTo(0, 5)
  ctx.lineTo(10, 9)
  ctx.closePath()
  ctx.fillStyle = ink.white
  ctx.fill()

  function contact(t, color, size) {
    const v = inverseOffset.copy(t.pos).sub(p.pos).applyQuaternion(axis)
    const d = v.length()
    if (d > scale && t !== sim.target && t !== sim.station) return
    if (faulty) v.x += Math.sin(d * 0.31 + sim.time * 9) * (55 - sensor) * 2
    v.multiplyScalar(184 / Math.max(scale, v.length()))
    const x = v.x,
      y = 0.57 * v.z,
      h = y - 0.62 * v.y
    line(ctx, x, y, x, h, color, 2)
    line(ctx, x - 4, y, x + 4, y, color, 2)
    ctx.fillStyle = color
    if (t === sim.station) {
      ctx.strokeStyle = color
      ctx.lineWidth = 3
      ctx.strokeRect(x - size / 2, y - 0.62 * v.y - size / 2, size, size)
    } else {
      ctx.fillRect(x - size / 2, h - size / 2, size, size)
    }
    if (t === sim.target) ring(ctx, x, h, 13, color, 3)
  }
  if (sim.jump?.phase === 'warp') {
    legend(ctx, 'TRANSIT', 0, -76, 24, ink.cyan, 'center')
    ctx.restore()
    legend(ctx, c.code + '  →  ' + dest.code, 14, 265, 26, ink.cyan)
    return
  }
  for (const rock of sim.rocks) contact(rock, ink.muted, 4)
  if (sim.station) contact(sim.station, ink.teal, 14)
  for (const e of sim.enemies) contact(e, ink.amber, 11)
  ctx.restore()
  legend(ctx, c.code, 14, 24, 33, ink.cyan)
  legend(
    ctx,
    faulty ? 'NOISE' : (scale / 1000).toFixed(1) + ' KM',
    498,
    24,
    26,
    faulty ? ink.amber : ink.muted,
    'right'
  )
  legend(ctx, sim.enemies.length + ' HOSTILE', 14, 265, 26, sim.enemies.length ? ink.amber : ink.muted)
  legend(
    ctx,
    cost ? '→ ' + dest.code + '  /  ' + cost : 'NO COURSE',
    498,
    265,
    26,
    cost > p.energy ? ink.amber : ink.cyan,
    'right'
  )
}
