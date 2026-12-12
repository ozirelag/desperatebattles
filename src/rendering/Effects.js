import * as T from 'three'
import { weapons } from '../configuration/balance.js'
import { Radiance } from './Radiance.js'
import { Breakup } from './Breakup.js'
import { Slipstream } from './Slipstream.js'

const muzzle = new T.Vector3(),
  head = new T.Vector3(),
  tail = new T.Vector3(),
  wake = new T.Vector3()
const axis = new T.Vector3(0, 0, 1),
  temp = new T.Object3D(),
  direction = new T.Vector3()
const color = new T.Color()
export class Effects {
  constructor(scene) {
    this.travel = new Slipstream(scene)
    this.trails = new Radiance(scene, 'trail', 512)
    this.flare = new Radiance(scene, 'flare', 256)
    this.smoke = new Radiance(scene, 'vapor', 96)
    this.breakup = new Breakup(scene)
    this.particles = []
    this.impacts = []
    this.bolts = new T.InstancedMesh(new T.BoxGeometry(), new T.MeshBasicMaterial({ toneMapped: false }), 160)
    this.bolts.frustumCulled = false
    scene.add(this.bolts)
  }
  reset() {
    this.particles.length = this.impacts.length = 0
    this.breakup.reset()
  }
  event(e, time) {
    if (!e.pos || !['hit', 'explosion', 'torpedoImpact'].includes(e.type)) return
    const big = e.type === 'explosion',
      torpedo = e.type === 'torpedoImpact'
    if (big) this.breakup.add(e, time)
    else {
      if (this.impacts.length >= 24) this.impacts.shift()
      this.impacts.push({ pos: e.pos, time, torpedo })
    }
    const speed = big ? 150 + (e.radius || 20) * 2 : torpedo ? 170 : 72
    for (let i = 0; i < (big ? 108 : torpedo ? 30 : 8); i++) {
      if (this.particles.length >= 420) this.particles.shift()
      const vel = new T.Vector3().randomDirection().multiplyScalar((0.15 + Math.random()) * speed)
      if (e.velocity) vel.addScaledVector(e.velocity, 0.65)
      this.particles.push({ pos: e.pos, vel, time, life: Math.random() * (big ? 1.86 : 0.37) + 0.13 })
    }
  }
  // Both visual paths terminate at the live shot. These offsets only separate
  // the emitters from the eye point as the pulse crosses the canopy.
  playerShot(shot, p, settings) {
    const dist = shot.pos.distanceTo(p.pos)
    if (dist < 6) return
    const flash = settings.flashes ? 1 : 0.66
    // The wake shares the launcher's original drift. A later burn or rebound
    // must not drag a detached pulse around with the current muzzle.
    direction.copy(shot.vel)
    if (shot.launchVelocity) direction.sub(shot.launchVelocity)
    if (shot.special) {
      const age = 4 - shot.life
      head
        .set(-1.5, -4, 0)
        .applyQuaternion(p.q)
        .multiplyScalar(Math.max(0, 1 - dist / 270))
        .add(shot.pos)
      const width = Math.min(dist * 0.145, Math.max(26, dist * 0.052))
      tail.set(-1.5, -4, -7).applyQuaternion(p.q).add(p.pos)
      if (age > 0.18 || dist > 165) tail.copy(head).addScaledVector(direction, -Math.min(age, 0.17))
      this.trails.segment(tail, head, 0.007, 1.85, 0.95, true)
      this.flare.flare(head, width, age * 3.9, flash, 0)
      return
    }
    const age = weapons.range / weapons.speed - shot.life
    muzzle.set(3.45, -2.15, -5.3).applyQuaternion(p.q).add(p.pos)
    // At normal cadence the next pulse rises just as this one leaves the rail.
    const drift = wake.copy(shot.pos).addScaledVector(direction, -age).distanceTo(p.pos)
    const detach = Math.max(T.MathUtils.smoothstep(age, 0.15, 0.22), T.MathUtils.smoothstep(drift, 6, 24))
    wake.copy(shot.pos).addScaledVector(direction, -Math.min(age, 135 / weapons.speed))
    tail.copy(muzzle).lerp(wake, detach)
    const intensity = flash * (1 - 0.65 * detach)
    this.trails.segment(tail, shot.pos, 0.025 - 0.019 * detach, 0.34 + detach * 0.48, intensity)
    this.flare.flare(shot.pos, Math.min(dist * 0.053, 19), age, intensity, 1)
    if (age < 0.15) this.flare.flare(muzzle, 2, age, (1 - age / 0.15) * flash, 1)
  }
  update(s, warp, settings, time) {
    this.travel.update(s, warp, settings)
    let count = 0
    if (s && warp < 0.1) {
      if (!s.result)
        for (const shot of s.shots) {
          if (shot.friendly) {
            this.playerShot(shot, s.player, settings)
            continue
          }
          const dist = shot.pos.distanceTo(s.player.pos)
          if (dist < 10 || count >= 160) continue
          temp.position.copy(shot.pos)
          temp.quaternion.setFromUnitVectors(axis, direction.subVectors(shot.vel, s.player.vel).normalize())
          temp.scale.set(0.76, 0.76, Math.min(dist * 0.5, 10))
          temp.updateMatrix()
          this.bolts.setMatrixAt(count, temp.matrix)
          this.bolts.setColorAt(count++, color.setHex(0xff5136))
          this.flare.flare(shot.pos, Math.min(dist * 0.12, 8), 0, 0.68, 0)
        }
      this.breakup.draw(time, settings, this.flare, this.smoke)
      this.impacts = this.impacts.filter((a) => time - a.time < 0.42)
      for (const a of this.impacts) {
        const age = (time - a.time) / 0.42
        const strength = (1 - age) ** 2 * (settings.flashes ? 1 : 0.45)
        this.flare.flare(a.pos, a.torpedo ? 105 : 40, age, strength, a.torpedo ? 0 : 1)
        if (a.torpedo) this.flare.flare(a.pos, 98 * Math.sqrt(age), age, strength, 2)
      }
      this.particles = this.particles.filter((a) => time - a.time < a.life)
      for (const a of this.particles) {
        const age = time - a.time
        head.copy(a.pos).addScaledVector(a.vel, age)
        tail.copy(a.pos).addScaledVector(a.vel, Math.max(0, age - 0.066))
        this.trails.segment(tail, head, 0.0028, 2, (1 - age / a.life) * 0.95, true)
      }
    }
    this.flare.flush(settings.bloom)
    this.trails.flush(settings.bloom)
    this.smoke.flush(settings.bloom)
    this.bolts.count = count
    this.bolts.visible = count > 0
    this.bolts.instanceMatrix.needsUpdate = true
    if (count) this.bolts.instanceColor.needsUpdate = true
  }
}
