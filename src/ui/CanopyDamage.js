// Local random streams keep the simulation replayable. The laminate pattern
// depends on the campaign seed and hull, so it survives loading and resizing.
function randomStream(seed) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 4294967296
  }
}

function stroke(g, color, width) {
  g.strokeStyle = color
  g.lineWidth = width
  g.stroke()
}

function path(g, points) {
  g.beginPath()
  g.moveTo(...points[0])
  for (let i = 1; i < points.length; i++) g.lineTo(...points[i])
}

// Opposite dark and bright edges remain visible against both nebulae and stars.
function fissure(g, points, width, alpha) {
  path(g, points)
  g.globalAlpha = alpha
  stroke(g, '#001124', width + 1.1)
  g.save()
  g.translate(-0.5, -0.75)
  path(g, points)
  stroke(g, '#d5f8ff', width)
  g.restore()
}

function impactStar(g, x, y, radius, seed) {
  const rand = randomStream(seed)
  const rays = []
  const count = 16
  g.save()
  g.translate(x, y)
  g.lineJoin = 'round'
  for (let i = 0; i < count; i++) {
    const a = ((i + rand() * 0.72) * Math.PI * 2) / count
    const length = radius * (0.35 + rand() * 0.7 + (i % 4 === 0 ? 0.62 : 0))
    const ray = [[0, 0]]
    let heading = a
    for (let j = 1; j <= 18; j++) {
      const [u, v] = ray[j - 1]
      const step = (j < 4 ? 0.022 : 0.062) * length * (0.68 + rand() * 0.64)
      const angle = heading + (rand() - 0.5) * 0.38
      ray.push([u + step * Math.cos(angle), v + step * Math.sin(angle)])
      if (j % 4 === 0) heading += (rand() - 0.5) * 0.56
      if (j >= 4 && j < 14 && rand() < 0.23) {
        const fork = [ray[j]]
        const branch = angle + (rand() > 0.5 ? 1 : -1) * (0.34 + rand() * 0.72)
        const extent = (0.01 + rand() * 0.035) * radius
        for (let s = 0; s < 5; s++) {
          const b = branch + (rand() - 0.5) * 0.5
          fork.push([fork[s][0] + Math.cos(b) * extent, fork[s][1] + Math.sin(b) * extent])
        }
        fissure(g, fork, 0.52 + rand() * 0.36, 0.28 + rand() * 0.36)
      }
    }
    rays.push(ray)
    const thick = i % 4 === 0 ? 1.4 : 0.95
    fissure(g, ray.slice(0, 6), thick * 1.2, 0.85)
    fissure(g, ray.slice(5, 13), thick, 0.64)
    fissure(g, ray.slice(12), 0.63, 0.38)
  }

  // Arcuate cross-fractures join the radial breaks. Individual facets catch
  // different amounts of light, strongest around the pulverized impact point.
  for (let i = 0; i < count; i++) {
    const a = rays[i],
      b = rays[(i + 1) % count]
    for (const j of [1, 2, 4, 7, 11]) {
      if (j > 2 && rand() < j * 0.07) continue
      const from = a[j],
        to = b[j]
      const mid = [(from[0] + to[0]) * 0.54, (from[1] + to[1]) * 0.54]
      const light = g.createLinearGradient(...from, ...to)
      light.addColorStop(0, '#17344a')
      light.addColorStop(0.9, '#98d1e8')
      light.addColorStop(1, '#e2f8ff')
      path(g, [a[Math.floor(j * 0.6)], from, mid, to, b[Math.floor(j * 0.6)]])
      g.closePath()
      g.globalAlpha = (0.15 + rand() * 0.7) / Math.sqrt(j)
      g.fillStyle = light
      g.fill()
      fissure(g, [from, mid, to], 0.6, 0.84 - j * 0.05)
    }
  }
  g.fillStyle = '#ebfdff'
  for (let i = 0; i < 185; i++) {
    const a = rand() * Math.PI * 2
    const d = radius * 0.09 * rand() ** 2
    g.globalAlpha = 0.24 + 0.66 * rand()
    g.fillRect(Math.cos(a) * d, Math.sin(a) * d, 0.45 + rand(), 0.35 + rand() * 2)
  }
  g.restore()
}

// Anchors in the glazing between the struts. Stop at the dash and mask out
// the rear monitor and central aiming area, even for a badly breached hull.
const stars = [
  [70, -0.237, -0.217, 0.255],
  [48, 0.253, 0.068, 0.348],
  [28, 0.17, -0.323, 0.325],
  [12, -0.194, 0.121, 0.283],
]

function laminate(canvas, w, h, stage, seed) {
  const resolution = Math.min(1.4, 2050 / w, 1400 / h)
  canvas.width = Math.round(w * resolution)
  canvas.height = Math.round(h * resolution)
  const g = canvas.getContext('2d')
  g.setTransform(canvas.width / w, 0, 0, canvas.height / h, canvas.width / 2, canvas.height / 2)
  const boundary = [
    [-0.335, -0.5],
    [0.335, -0.5],
    [0.421, -0.14],
    [0.46, 0.03],
    [0.308, 0.2],
    [0, 0.211],
    [-0.308, 0.2],
    [-0.46, 0.03],
    [-0.421, -0.14],
  ]
  path(
    g,
    boundary.map(([x, y]) => [x * w, y * h])
  )
  g.closePath()
  g.clip()
  let hash = 78967
  for (const c of String(seed)) hash = Math.imul(hash ^ c.charCodeAt(0), 16777619)
  for (let i = 0; i < stage; i++) {
    const [, x, y, r] = stars[i]
    impactStar(g, x * w, y * h, Math.min(w * 0.72, h) * r, hash ^ (i * 1557))
  }
  const mask = g.createRadialGradient(0, 0, h * 0.078, 0, 0, h * 0.24)
  mask.addColorStop(0, '#000')
  mask.addColorStop(1, 'transparent')
  g.globalCompositeOperation = 'destination-out'
  g.fillStyle = mask
  g.fillRect(-w / 2, -h / 2, w, h)
  g.clearRect(0.24 * w, -0.5 * h, 0.2 * w, 0.214 * h)
}

function burst(time, hull, serial, direction) {
  const rand = randomStream(Math.round(time * 3000) ^ Math.imul(serial, 1234567))
  const side = Math.abs(direction) > 0.24 ? Math.sign(direction) : rand() > 0.5 ? 1 : -1
  const sideRail = rand() < 0.39
  const x = side * (sideRail ? 0.318 + rand() * 0.046 : 0.085 + rand() * 0.192)
  const y = sideRail ? 0.176 - (Math.abs(x) - 0.318) * 1.1 : 0.248
  const sparks = []
  for (let i = 0; i < (hull ? 62 : 31); i++) {
    const quick = rand() > 0.68
    sparks.push({
      delay: rand() ** 2 * 0.135,
      life: (0.26 + rand() * 0.55) * (hull ? 1.2 : 1),
      vx: -side * (0.26 + (rand() - 0.5) * 1.21),
      vy: (0.4 + rand() * 1.08 + (quick ? 0.48 : 0)) * (hull ? 1.17 : 1),
      vz: 0.21 + rand() * 0.96,
      weight: 0.64 + rand() ** 2 * 1.31,
      hot: quick,
    })
  }
  return { time, hull, x, y, sparks }
}

function shower(g, b, age, w, h, flashes, reduced) {
  const sourceX = w * b.x,
    sourceY = h * b.y
  if (flashes && age < 0.19) {
    const radius = h * (b.hull ? 0.178 : 0.115)
    const light = g.createRadialGradient(sourceX, sourceY, 0, sourceX, sourceY, radius)
    light.addColorStop(0, '#fffbd8')
    light.addColorStop(0.11, b.hull ? '#ffb228cf' : '#95ecffff')
    light.addColorStop(0.39, b.hull ? '#ff531452' : '#30a9ff52')
    light.addColorStop(1, 'transparent')
    g.globalAlpha = (1 - age / 0.19) ** 2 * (reduced ? 0.3 : 0.87)
    g.fillStyle = light
    g.fillRect(sourceX - radius, sourceY - radius, radius * 2, radius * 2)
  }
  const speed = reduced ? 0.39 : 1
  const count = reduced ? 10 : b.sparks.length
  for (let i = 0; i < count; i++) {
    const s = b.sparks[i]
    const t = age - s.delay
    if (t < 0 || t > s.life) continue
    // Ballistic position and previous shutter sample. Increasing perspective
    // throws the hot fragments toward the pilot before they drop below view.
    const past = Math.max(0, t - (s.hot ? 0.019 : 0.012))
    const z = 1 / Math.max(0.22, 1 - t * s.vz * speed)
    const z0 = 1 / Math.max(0.22, 1 - past * s.vz * speed)
    const x = z * (sourceX + h * s.vx * t * speed)
    const y = z * (sourceY + h * t * (1.73 * t - s.vy) * speed)
    if (Math.abs(x) > w * 0.52 || Math.abs(y) > h * 0.54) continue
    const x0 = z0 * (sourceX + h * s.vx * past * speed)
    const y0 = z0 * (sourceY + h * past * (1.73 * past - s.vy) * speed)
    const heat = 1 - t / s.life
    const width = s.weight * Math.sqrt(z)
    g.beginPath()
    g.moveTo(x0, y0)
    g.lineTo(x, y)
    const alpha = (flashes ? 1 : 0.53) * Math.min(1, heat * 2)
    g.globalAlpha = 0.22 * alpha
    stroke(g, b.hull ? '#ff5510' : '#36c9ff', width * 3.8)
    g.globalAlpha = alpha
    stroke(g, heat < 0.35 ? '#ff7931' : b.hull || !s.hot ? '#ffcc65' : '#abf9ff', width)
    if (s.hot && heat > 0.4) {
      g.fillStyle = '#fffcea'
      g.fillRect(x - width, y - width, width * 2, width * 2)
    }
  }
}

export class CanopyDamage {
  constructor() {
    this.reset()
  }

  reset() {
    this.pending = []
    this.bursts = []
    this.serial = 0
    this.lastHit = -99
    this.breach = false
    this.layer = null
    this.pattern = ''
  }

  impact(e, time) {
    if (e.type !== 'damage' && e.type !== 'shield') return
    this.pending.push({ time, hull: e.type === 'damage', source: e.pos })
    if (this.pending.length > 12) this.pending.shift()
  }

  draw(g, sim, w, h, { minimal, rear, flashes, reduced, time = sim.time }) {
    const p = sim.player
    const visible = !minimal && !rear && !sim.docked
    if (!this.pending.length && p.hitTime !== this.lastHit && time - p.hitTime < 1) {
      this.pending.push({ time: p.hitTime, hull: !(p.shields && p.shield > 0) })
    }
    this.lastHit = p.hitTime
    for (const hit of this.pending) {
      this.breach = hit.hull
      if (!visible || time - hit.time > 1.2 || hit.time > time) continue
      const relative = hit.source ? hit.source.clone().sub(p.pos).normalize() : p.hitDir.clone()
      const side = relative.applyQuaternion(p.q.clone().invert()).x
      this.bursts.push(burst(hit.time, hit.hull, ++this.serial, side))
      if (this.bursts.length > 8) this.bursts.shift()
    }
    this.pending.length = 0
    if (!visible) {
      this.bursts.length = 0
      return
    }
    const stage = stars.filter(([threshold]) => p.hull <= threshold).length
    if (stage) {
      const pattern = [w, h, stage, sim.seed].join('/')
      if (this.pattern !== pattern) {
        this.layer ??= document.createElement('canvas')
        laminate(this.layer, w, h, stage, sim.seed)
        this.pattern = pattern
      }
      g.drawImage(this.layer, -w / 2, -h / 2, w, h)
    }
    if (!this.bursts.length) return
    g.save()
    g.globalCompositeOperation = 'lighter'
    g.lineCap = 'round'
    for (let i = this.bursts.length - 1; i >= 0; i--) {
      const b = this.bursts[i]
      const age = time - b.time
      if (age > 1.2 || age < 0) this.bursts.splice(i, 1)
      else shower(g, b, age + 0.015, w, h, flashes, reduced)
    }
    g.restore()
  }
}
