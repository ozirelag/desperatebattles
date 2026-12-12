import * as T from 'three'
import { enemyShip } from './Models.js'

const templates = new Map()
const point = new T.Vector3()
const spin = new T.Quaternion()

// Split the original armor into radial sectors and fore/aft sections once per
// hull class. Shards start at the exact position and attitude of the ship.
function fracture(type) {
  if (templates.has(type)) return templates.get(type)
  const hull = enemyShip(type).getObjectByName('armor')
  if (!hull) return []
  const source = hull.geometry.attributes
  const bins = Array.from({ length: 16 }, () => [])
  for (let i = 0; i < source.position.count; i += 3) {
    const p = source.position
    const x = p.getX(i) + p.getX(i + 1) + p.getX(i + 2)
    const y = p.getY(i) + p.getY(i + 1) + p.getY(i + 2)
    const z = p.getZ(i) + p.getZ(i + 1) + p.getZ(i + 2)
    const index = (Math.floor((Math.atan2(y, x) * 4) / Math.PI + 8.5) % 8) + (z > 0 ? 8 : 0)
    bins[index].push(i, i + 1, i + 2)
  }
  const pieces = bins
    .filter((bin) => bin.length)
    .map((bin) => {
      const geo = new T.BufferGeometry()
      for (const [key, attr] of Object.entries(source)) {
        const data = new Float32Array(bin.length * 3)
        bin.forEach((id, i) => data.set(attr.array.subarray(id * 3, id * 3 + 3), i * 3))
        geo.setAttribute(key, new T.BufferAttribute(data, 3))
      }
      geo.computeBoundingBox()
      const center = geo.boundingBox.getCenter(new T.Vector3())
      geo.translate(-center.x, -center.y, -center.z)
      return { center, geometry: geo, material: hull.material }
    })
  templates.set(type, pieces)
  return pieces
}

export class Breakup {
  constructor(scene) {
    this.scene = scene
    this.active = []
  }
  removeFirst() {
    const old = this.active.shift()
    this.scene.remove(old.group)
  }
  reset() {
    while (this.active.length) this.removeFirst()
  }
  add(e, time) {
    if (this.active.length >= 6) this.removeFirst()
    const group = new T.Group()
    this.scene.add(group)
    const radius = e.radius || 65
    const scale = radius / 5
    const shards = e.craft
      ? fracture(e.craft).map((piece) => {
          const mesh = new T.Mesh(piece.geometry, piece.material)
          group.add(mesh)
          const start = piece.center.clone().multiplyScalar(scale).applyQuaternion(e.rotation)
          const velocity = start
            .clone()
            .normalize()
            .addScaledVector(new T.Vector3().randomDirection(), 0.43)
            .multiplyScalar((32 + radius * 1.1) * (0.6 + Math.random()))
          return {
            mesh,
            start,
            velocity,
            axis: new T.Vector3().randomDirection(),
            rate: 1 + Math.random() * 4,
          }
        })
      : []
    const clouds = Array.from({ length: 16 }, (_, i) => ({
      dir: new T.Vector3().randomDirection(),
      delay: i === 0 ? 0 : 0.025 + Math.random() * 0.46,
      radius: (0.68 + Math.random() * 0.78) * radius,
      life: 1.17 + Math.random() * 1.04,
    }))
    this.active.push({ e, time, radius, group, shards, clouds })
  }
  draw(time, settings, light, smoke) {
    while (this.active.length && time - this.active[0].time >= 3.4) this.removeFirst()
    for (const { e, time: birth, radius, group, shards, clouds } of this.active) {
      const age = time - birth
      group.position.copy(e.pos)
      if (e.velocity) group.position.addScaledVector(e.velocity, age * 0.65)
      const center = group.position
      for (const piece of shards) {
        const { mesh, axis, rate, start, velocity } = piece
        mesh.position.copy(start).addScaledVector(velocity, age)
        mesh.quaternion.copy(spin.setFromAxisAngle(axis, age * rate)).multiply(e.rotation)
        mesh.scale.setScalar((radius / 5) * (1 - T.MathUtils.smoothstep(age, 1.65, 3.4)))
        if (age < 1.25 && rate > 2.5) {
          point.copy(center).add(mesh.position)
          light.flare(point, Math.max(3, radius * 0.48), age, (1 - age / 1.25) * 0.92, 1)
        }
      }
      const span = radius * 2.5 + 32
      const intensity = settings.flashes ? 1 : 0.36
      if (age < 0.65) light.flare(center, span * (2.7 + age * 2), age, Math.exp(-age * 5) * intensity, 1)
      if (age < 1.24)
        light.flare(
          center,
          span * (0.17 + 2.9 * Math.pow(age, 0.72)),
          age,
          (1 - age / 1.24) ** 2 * intensity,
          2
        )
      const count = settings.quality === 'low' ? 8 : clouds.length
      for (let i = 0; i < count; i++) {
        const c = clouds[i]
        const t = (age - c.delay) / c.life
        if (t < 0 || t > 1) continue
        point.copy(center).addScaledVector(c.dir, i === 0 ? 0 : (radius + 14) * (0.2 + 1.8 * Math.sqrt(t)))
        const size = (c.radius + 12) * (0.21 + 1.07 * Math.sqrt(t) + 0.49 * t)
        smoke.flare(point, size, t, (1 - t * t) * (settings.flashes ? 1 : 0.68), 3 + i)
        if (i % 3 === 0 && t < 0.24) light.flare(point, size * 2.8, t, (1 - t / 0.24) * 0.78 * intensity, 1)
      }
    }
  }
}
