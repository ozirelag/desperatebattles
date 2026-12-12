import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { integrity, radar, telemetry } from '../ui/Instruments.js'

const DARK = 0x0a1019,
  GRAPHITE = 0x1e2b3b,
  STEEL = 0x536477,
  LIGHT = 0x96a9b3,
  EDGE = 0x394b60
const CYAN = 0x62e4ff,
  AMBER = 0xffa641
const BASE = 16 / 9

// Physical surfaces share a tiny tiled grain map, randomly scratched across
// the rolling direction. Lighting still follows the bevel normals in 3D.
function grain() {
  const bytes = new Uint8Array(256 * 256 * 4)
  let seed = 191
  const rand = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
  for (let y = 0; y < 256; y++) {
    const row = 218 + rand() * 20
    let scratch = 0
    for (let x = 0; x < 256; x++) {
      if (rand() < 0.0009) scratch = 24
      const v = Math.min(255, row + (rand() - 0.5) * 39 + scratch)
      const k = (y * 256 + x) * 4
      bytes[k] = bytes[k + 1] = bytes[k + 2] = v
      bytes[k + 3] = 255
      scratch *= 0.94
    }
  }
  const texture = new T.DataTexture(bytes, 256, 256)
  texture.wrapS = texture.wrapT = T.RepeatWrapping
  texture.minFilter = T.LinearMipmapLinearFilter
  texture.magFilter = T.LinearFilter
  texture.generateMipmaps = true
  texture.needsUpdate = true
  return texture
}

function shell(points, d, b) {
  const shape = new T.Shape(points.map(([x, y]) => new T.Vector2(x, y)))
  const g = new T.ExtrudeGeometry(shape, {
    depth: d,
    bevelEnabled: b > 0,
    bevelSize: b,
    bevelThickness: b,
    bevelSegments: 1,
  })
  return g.translate(0, 0, -d)
}
function plate(w, h, d, c = 0.018, b = 0.004) {
  const x = w / 2,
    y = h / 2
  return shell(
    [
      [-x + c, y],
      [x - c, y],
      [x, y - c],
      [x, -y + c],
      [x - c, -y],
      [-x + c, -y],
      [-x, -y + c],
      [-x, y - c],
    ],
    d,
    b
  )
}

function displayTexture(w, h) {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  const map = new T.CanvasTexture(c)
  map.colorSpace = T.SRGBColorSpace
  map.minFilter = T.LinearFilter
  map.generateMipmaps = false
  return map
}

export class Cockpit {
  constructor(rearTexture) {
    this.scene = new T.Scene()
    this.camera = new T.PerspectiveCamera((2 * Math.atan(0.5) * 180) / Math.PI, BASE, 0.1, 6)
    this.rig = new T.Group()
    this.scene.add(this.rig)
    this.scene.add(new T.HemisphereLight(0xe1f2ff, 0x56667e, 1.95))
    const sun = new T.DirectionalLight(0xfff0da, 2.85)
    sun.position.set(-4, 5, 1.5)
    this.scene.add(sun)
    const rim = new T.DirectionalLight(0x81d6ff, 2.45)
    rim.position.set(2, 3, -2)
    this.scene.add(rim)
    this.light = new T.PointLight(0x56d8ff, 0.2, 2)
    this.light.position.set(0, -0.25, -1.5)
    this.scene.add(this.light)
    this.lamps = []
    this.screens = []
    this.last = -10

    const painted = [],
      luminous = []
    // Bake every fixed part in rig coordinates. Over 400 distinct components
    // resolve to just two batches for the canopy, consoles and struts.
    const part = (group, g, color, x, y, z, rz = 0, lit = false) => {
      group.updateWorldMatrix(true, false)
      const geo = g.index ? g.toNonIndexed() : g
      geo.rotateZ(rz).translate(x, y, z).applyMatrix4(group.matrixWorld)
      const pos = geo.getAttribute('position')
      const tint = new Float32Array(pos.count * 3)
      const uv = new Float32Array(pos.count * 2)
      const col = new T.Color(color)
      for (let i = 0; i < pos.count; i++) {
        col.toArray(tint, i * 3)
        uv[i * 2] = (pos.getX(i) + pos.getZ(i)) / 0.5
        uv[i * 2 + 1] = (pos.getY(i) + pos.getZ(i) * 0.45) / 0.5
      }
      geo.setAttribute('color', new T.BufferAttribute(tint, 3))
      geo.setAttribute('uv', new T.BufferAttribute(uv, 2))
      ;(lit ? luminous : painted).push(geo)
      if (geo !== g) g.dispose()
    }
    const box = (g, w, h, d, color, x, y, z, rz = 0, lit = false) =>
      part(g, new T.BoxGeometry(w, h, d), color, x, y, z, rz, lit)
    const bolt = (g, x, y, z) => {
      part(g, new T.CylinderGeometry(0.012, 0.013, 0.006, 8).rotateX(Math.PI / 2), STEEL, x, y, z)
      box(g, 0.012, 0.003, 0.002, DARK, x, y, z + 0.003, Math.sin(170 * x) * 1.5)
    }
    const chassis = (x, y, z, yaw = 0, pitch = 0) => {
      const g = new T.Group()
      g.position.set(x, y, z)
      g.rotation.set(pitch, yaw, 0, 'YXZ')
      this.rig.add(g)
      return g
    }
    const plateDisplay = (g, w, h, map, z) => {
      const plane = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ map, toneMapped: false }))
      plane.position.z = z
      g.add(plane)
    }
    const panel = (g, w, h, draw) => {
      part(g, plate(w + 0.135, h + 0.154, 0.118, 0.053, 0.014), DARK, 0, -0.011, -0.032)
      part(g, plate(w + 0.115, h + 0.115, 0.105, 0.047, 0.01), EDGE, 0, 0, -0.009)
      part(g, plate(w + 0.091, h + 0.09, 0.025, 0.036, 0.006), GRAPHITE, 0, 0, 0.001)
      part(g, plate(w + 0.05, h + 0.048, 0.01, 0.015, 0.005), DARK, 0, 0, 0.008)
      part(g, plate(w + 0.037, h + 0.032, 0.008, 0.012, 0.003), STEEL, 0, 0, 0.012)
      part(g, plate(w + 0.022, h + 0.02, 0.008, 0.009, 0.002), 0x030708, 0, 0, 0.014)
      for (const sign of [-1, 1]) {
        for (const side of [-1, 1]) bolt(g, sign * (w / 2 + 0.032), side * (h / 2 + 0.022), 0.009)
        // Protective lips stand proud of each glass surface.
        box(g, 0.011, h * 0.77, 0.04, EDGE, sign * (w / 2 + 0.036), 0, 0.011)
      }
      box(g, w - 0.03, 0.013, 0.065, GRAPHITE, 0, h / 2 + 0.035, 0.005)
      if (draw) {
        const map = displayTexture(512, draw === radar ? 288 : 240)
        this.screens.push({ map, draw, ctx: map.image.getContext('2d', { alpha: false }) })
        plateDisplay(g, w, h, map, 0.017)
      } else plateDisplay(g, w, h, rearTexture, 0.017)
    }
    // Band of connected structural firewall panels.
    const frame = chassis(0, 0, -2.25)
    part(
      frame,
      shell(
        [
          [-2.5, -1.5],
          [-2.5, -0.32],
          [-1.28, -0.63],
          [-0.55, -0.61],
          [-0.36, -0.5],
          [0.36, -0.5],
          [0.55, -0.61],
          [1.28, -0.63],
          [2.5, -0.32],
          [2.5, -1.5],
        ],
        0.12,
        0.02
      ),
      DARK,
      0,
      0,
      0
    )
    const mid = chassis(0, -0.695, -2, 0, -0.19)
    panel(mid, 0.612, 0.344, radar)
    for (const s of [-1, 1]) {
      const g = chassis(0.79 * s, -0.71, -2, -s * 0.198, -0.175)
      panel(g, 0.644, 0.302, s < 0 ? integrity : telemetry)
      const lower = chassis(0.737 * s, -0.974, -1.957, -s * 0.198, -0.34)
      part(lower, plate(0.8, 0.19, 0.06, 0.025), DARK, 0, 0, 0)
      part(lower, plate(0.731, 0.147, 0.04, 0.015), GRAPHITE, 0, 0, 0.004)
      for (let i = -6; i <= 6; i++) box(lower, 0.018, 0.078, 0.005, DARK, 0.046 * i, 0, 0.01, -0.24)
      const side = chassis(1.416 * s, -0.714, -2, -s * 0.416, -0.14)
      part(side, plate(0.477, 0.63, 0.11, 0.05, 0.018), DARK, 0, 0, -0.02)
      part(side, plate(0.423, 0.56, 0.07, 0.04, 0.008), EDGE, 0, 0, -0.01)
      part(side, plate(0.392, 0.525, 0.025, 0.032, 0.006), GRAPHITE, 0, 0, 0)
      for (const v of [-1, 1]) {
        bolt(side, 0.155 * v, 0.215, 0.004)
        bolt(side, 0.155 * v, -0.215, 0.004)
      }
      // Each rocker is an annunciator coupled to one of the eight systems.
      const names =
        s < 0 ? ['engines', 'thrusters', 'navigation', 'drive'] : ['shield', 'scanner', 'targeting', 'comms']
      for (let i = 0; i < 4; i++) {
        const y = 0.141 - i * 0.092
        part(side, plate(0.317, 0.077, 0.01, 0.012, 0.002), DARK, 0, y, 0.005)
        for (const k of [-1, 1]) box(side, 0.015, 0.054, 0.025, STEEL, 0.034 * k, y, 0.021)
        const toggle = new T.Mesh(
          new T.BoxGeometry(0.051, 0.041, 0.045),
          new T.MeshStandardMaterial({ color: LIGHT, metalness: 0.45 })
        )
        toggle.position.set(0, y, 0.034)
        side.add(toggle)
        const lamp = new T.Mesh(
          new T.BoxGeometry(0.073, 0.019, 0.01),
          new T.MeshBasicMaterial({ color: CYAN, toneMapped: false })
        )
        lamp.position.set(0.097 * s, y, 0.014)
        side.add(lamp)
        this.lamps.push({ lamp, toggle, system: names[i] })
      }
      const labels = displayTexture(128, 512)
      const ctx = labels.image.getContext('2d')
      ctx.fillStyle = '#111923'
      ctx.fillRect(0, 0, 128, 512)
      ctx.fillStyle = '#cadbe4'
      ctx.font = 'bold 48px monospace'
      ctx.textAlign = 'center'
      const tags = s < 0 ? ['ENG', 'THR', 'NAV', 'DRV'] : ['SHD', 'SCN', 'TGT', 'COM']
      tags.forEach((str, i) => ctx.fillText(str, 64, 80 + i * 128))
      const decal = new T.Mesh(
        new T.PlaneGeometry(0.096, 0.368),
        new T.MeshBasicMaterial({ map: labels, toneMapped: false })
      )
      decal.position.set(-s * 0.101, 0.003, 0.011)
      side.add(decal)

      // Canopy load paths extend from the seat rail to the forward dashboard.
      const sill = chassis(1.675 * s, -0.211, -2.104)
      sill.rotation.z = s * 0.55
      // Inner canopy liner bridges each rail back to the pressure hull.
      part(sill, plate(1.27, 0.35, 0.13, 0.047, 0.009), DARK, 0, -0.155, -0.22)
      part(sill, plate(1.24, 0.057, 0.065, 0.019, 0.008), EDGE, 0, -0.166, -0.141)
      part(sill, plate(1.02, 0.212, 0.168, 0.046, 0.018), GRAPHITE, 0, 0, 0)
      part(sill, plate(0.98, 0.149, 0.085, 0.036, 0.009), EDGE, 0, 0, 0.039)
      part(sill, plate(0.96, 0.118, 0.028, 0.032, 0.006), DARK, 0, 0, 0.055)
      box(sill, 0.87, 0.019, 0.02, STEEL, 0, 0.056, 0.06)
      box(sill, 0.54, 0.006, 0.018, 0x3a879e, 0, 0.031, 0.062, 0, true)
      for (const k of [-1, 1]) {
        bolt(sill, 0.427 * k, 0, 0.061)
        for (let i = 0; i < 3; i++)
          box(sill, 0.011, 0.06, 0.006, AMBER, (0.292 + 0.031 * i) * k, -0.006, 0.062, -0.31, false)
      }
      for (let i = -4; i <= 4; i++) box(sill, 0.029, 0.054, 0.012, GRAPHITE, i * 0.051, -0.009, 0.063, 0.32)

      const arch = chassis(s * 1.681, 0.693, -2)
      arch.rotation.z = s * 0.555
      part(arch, plate(1.91, 0.281, 0.152, 0.052, 0.015), DARK, 0.168 * s, 0, -0.066, Math.PI / 2)
      box(arch, 0.023, 1.66, 0.041, EDGE, 0.17 * s, 0, -0.037)
      part(arch, plate(1.735, 0.222, 0.16, 0.062, 0.018), DARK, 0, 0, -0.035, Math.PI / 2)
      part(arch, plate(1.685, 0.163, 0.125, 0.04, 0.012), GRAPHITE, 0, 0, 0.045, Math.PI / 2)
      part(arch, plate(1.6, 0.096, 0.032, 0.04, 0.008), EDGE, 0, 0, 0.063, Math.PI / 2)
      box(arch, 0.017, 1.57, 0.018, DARK, -s * 0.039, 0, 0.075)
      box(arch, 0.007, 1.44, 0.018, 0x36617a, -s * 0.059, 0, 0.072, 0, true)
      for (let i = -2; i <= 2; i++) {
        box(arch, 0.14, 0.056, 0.037, GRAPHITE, 0, i * 0.251, 0.084)
        bolt(arch, 0, i * 0.251, 0.107)
      }
    }

    // Aft monitor suspended from the starboard arch.
    const aft = chassis(1.18, 0.804, -2, -0.21, 0.117)
    part(aft, plate(0.204, 0.264, 0.086, 0.026, 0.01), GRAPHITE, 0.099, 0.172, -0.051)
    panel(aft, 0.385, 0.181, null)
    const tag = displayTexture(128, 64)
    const label = tag.image.getContext('2d')
    label.fillStyle = '#071016'
    label.fillRect(0, 0, 128, 64)
    label.fillStyle = '#95f5ff'
    label.font = 'bold 54px monospace'
    label.textAlign = 'center'
    label.fillText('AFT', 64, 50)
    const caption = new T.Mesh(
      new T.PlaneGeometry(0.078, 0.039),
      new T.MeshBasicMaterial({ map: tag, toneMapped: false })
    )
    caption.position.set(-0.15, -0.064, 0.024)
    aft.add(caption)
    box(aft, 0.008, 0.008, 0.012, CYAN, 0.161, -0.068, 0.026, 0, true)

    this.skin = grain()
    const batch = (items, material) => {
      const mesh = new T.Mesh(mergeGeometries(items), material)
      this.rig.add(mesh)
      for (const g of items) g.dispose()
    }
    batch(
      painted,
      new T.MeshStandardMaterial({ vertexColors: true, map: this.skin, metalness: 0.36, roughness: 0.5 })
    )
    batch(luminous, new T.MeshBasicMaterial({ vertexColors: true, toneMapped: false }))
    this.away = new T.Vector3()
  }

  render(renderer, sim, aspect, time, motion) {
    if (this.camera.aspect !== aspect) {
      this.camera.aspect = aspect
      this.camera.updateProjectionMatrix()
      // Frame the central radar on narrow displays without crushing each instrument.
      this.rig.scale.x = Math.max(0.72, aspect / BASE)
    }
    if (time - this.last > 1 / 24 || this.last > time || this.current !== sim) {
      for (const { map, ctx, draw } of this.screens) {
        draw(ctx, sim)
        const glass = ctx.createLinearGradient(0, 0, 126, 265)
        glass.addColorStop(0, '#b3f5ff13')
        glass.addColorStop(0.5, '#b3f5ff08')
        glass.addColorStop(0.51, '#b3f5ff00')
        ctx.fillStyle = glass
        ctx.fillRect(0, 0, map.image.width, map.image.height)
        map.needsUpdate = true
      }
      this.last = time
      this.current = sim
    }
    const p = sim.player
    for (const { lamp, toggle, system } of this.lamps) {
      const value = p.systems[system]
      const off = system === 'shield' && (!p.shields || p.energy <= 0)
      lamp.material.color.setHex(off ? 0x384554 : value < 40 ? 0xff3b25 : value < 100 ? AMBER : CYAN)
      toggle.rotation.x = off ? 0.55 : (value / 100 - 0.5) * -1.05
    }
    this.away.copy(p.acceleration).applyQuaternion(p.q.clone().invert())
    const shake = motion ? (p.boosting ? 0.005 : 0.0008) * Math.min(1, this.away.length() / 100) : 0
    this.rig.position.y = shake * (Math.sin(time * 60) + 0.65 * Math.sin(time * 7))
    this.rig.rotation.z = motion ? T.MathUtils.clamp(this.away.x * 0.000085, -0.018, 0.018) : 0
    const damage = Math.max(0, 1 - (sim.time - p.hitTime) * 2.5) || 0
    this.light.color.setHex(p.hull < 25 ? 0xff4121 : p.boosting ? 0xff942d : 0x55d7ff)
    this.light.intensity = 0.12 + (p.boosting ? 0.26 : 0) + (motion ? 0.28 * damage : 0)
    const prev = renderer.autoClear
    renderer.autoClear = false
    renderer.clearDepth()
    renderer.render(this.scene, this.camera)
    renderer.autoClear = prev
  }

  dispose() {
    this.scene.traverse((o) => {
      if (!o.isMesh) return
      o.geometry.dispose()
      if (o.material.map?.isCanvasTexture) o.material.map.dispose()
      o.material.dispose()
    })
    this.skin.dispose()
    this.current = null
  }
}
