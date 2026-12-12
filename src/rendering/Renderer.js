import { CreditScene } from './CreditScene.js'
import { buildShip } from './Hulls.js'
import * as T from 'three'
import { Sky } from './Sky.js'
import { Effects } from './Effects.js'
import { heroShip, enemyShip, stationModel, salvageModel, animateModel } from './Models.js'
import { Cockpit } from './Cockpit.js'
import { keyCap } from '../core/Input.js'
import { HUD } from '../ui/HUD.js'

function stone(detail) {
  const geo = new T.IcosahedronGeometry(1, detail)
  const attr = geo.attributes.position
  for (let i = 0; i < attr.count; i++) {
    const v = new T.Vector3().fromBufferAttribute(attr, i)
    v.multiplyScalar(0.92 + 0.17 * Math.sin(v.x * 12 + v.y * 7) * Math.sin(v.z * 11)).multiply(
      new T.Vector3(1, 0.72, 0.86)
    )
    attr.setXYZ(i, v.x, v.y, v.z)
  }
  geo.computeVertexNormals()
  return geo
}
const zAxis = new T.Vector3(0, 1, 0)
const shipAngle = new T.Quaternion()
  .setFromRotationMatrix(new T.Matrix4().lookAt(new T.Vector3(-9, 7, -7), new T.Vector3(), zAxis))
  .invert()

export class Renderer {
  constructor() {
    const gl = (this.gl = new T.WebGLRenderer({
      canvas: document.querySelector('#space'),
      antialias: true,
      powerPreference: 'high-performance',
    }))
    gl.toneMapping = T.ACESFilmicToneMapping
    gl.toneMappingExposure = 1.12
    gl.autoClear = false
    gl.info.autoReset = false
    const scene = (this.scene = new T.Scene())
    this.camera = new T.PerspectiveCamera(60, 1, 0.18, 32000)
    this.aft = new T.PerspectiveCamera(74, 2, 0.18, 14000)
    this.monitor = new T.WebGLRenderTarget(384, 192)
    this.cockpit = new Cockpit(this.monitor.texture)
    this.hud = new HUD(document.querySelector('#hud'))
    this.sky = new Sky()
    this.hero = heroShip()
    this.effects = new Effects(scene)
    this.dynamic = new T.Group()
    this.stones = [stone(0), stone(3)]
    this.rockFinish = new T.MeshStandardMaterial({ color: 0x877f78, roughness: 1, flatShading: true })
    this.pool = new Map()
    const key = new T.DirectionalLight(0xffe8cc, 3.2),
      rim = new T.DirectionalLight(0x7abaff, 4.5)
    key.position.set(-3, 7, -6).applyQuaternion(shipAngle)
    rim.position.set(5, 3, 7).applyQuaternion(shipAngle)
    this.flash = new T.PointLight(0xff9039, 0, 500)
    scene.add(
      this.hero,
      this.dynamic,
      this.sky,
      key,
      rim,
      new T.HemisphereLight(0xb4cdff, 0x554053, 1.45),
      this.flash
    )
    this.frame = 0
  }
  setHero(design) {
    if (this.design === design) return
    this.design = design
    this.scene.remove(this.hero)
    this.hero = buildShip(design)
    this.scene.add(this.hero)
  }
  event(e, time) {
    this.effects.event(e, time)
    this.hud.impact(e, time)
    if (e.type === 'explosion' && e.pos) {
      this.flash.position.copy(e.pos)
      this.flash.intensity = 76000 + (e.radius || 25) * 2100
      this.burstAt = time
    }
  }
  sync(s) {
    if (this.sim !== s || s?.sector !== this.sector) {
      this.dynamic.clear()
      this.sim = s
      this.sector = s?.sector
      this.effects.reset()
      this.hud.reset()
      this.burstAt = -100
      this.flash.intensity = 0
      this.index = new Map()
      for (const group of this.pool.values()) for (const o of group) o.visible = false
    }
    if (!s) return
    const active = new Set([...s.enemies, ...s.rocks])
    if (s.station?.hp > 0) active.add(s.station)
    for (const [e, o] of this.index)
      if (!active.has(e)) {
        this.dynamic.remove(o)
        o.visible = false
        this.index.delete(e)
      }
    for (const e of active) {
      const rock = !e.type && e !== s.station
      let o = this.index.get(e)
      if (!o) {
        const kind = rock ? e.site || 'rock' : e.type || 'relay'
        if (!this.pool.has(kind)) this.pool.set(kind, [])
        const pool = this.pool.get(kind)
        o = pool.find((item) => !item.visible)
        if (!o) {
          o = e.site
            ? salvageModel(e.site === 'Salvage')
            : rock
              ? new T.Mesh(this.stones[0], this.rockFinish)
              : e === s.station
                ? stationModel()
                : enemyShip(kind)
          pool.push(o)
        }
        o.visible = true
        this.dynamic.add(o)
        this.index.set(e, o)
        o.scale.setScalar(
          e.radius / (e.site ? (e.site === 'Cache' ? 3 : 5.5) : rock ? 1 : e === s.station ? 50 : 5)
        )
      }
      o.position.copy(e.pos)
      if (rock) {
        if (!e.site) o.geometry = this.stones[+(e.pos.distanceTo(s.player.pos) < e.radius * 18)]
        if (e.site) o.rotation.set(0.4, 1.18 + s.time * 0.035, 0.23 + s.time * 0.027)
        else o.rotation.set(e.radius, s.time * 0.04 + e.radius, e.pos.x)
      } else {
        if (e.q) o.quaternion.copy(e.q)
        animateModel(o, s.time, 1, e.siege || e.hp < (e.maxHp || 100) * 0.65)
      }
    }
  }
  draw(s, view, settings, time, dt, credits, touch = false) {
    const { gl, camera, sky, hero, scene, aft } = this
    const w = innerWidth,
      h = innerHeight,
      aspect = w / h
    const ratio = { low: 0.7, medium: 1, high: Math.min(devicePixelRatio, 1.6) }[settings.quality]
    if (w !== this.w || h !== this.h || this.ratio !== ratio) {
      this.w = w
      this.h = h
      this.ratio = ratio
      gl.setPixelRatio(ratio)
      gl.setSize(w, h, false)
    }
    if (credits) {
      document.querySelector('#hud').hidden = true
      this.cinema ??= new CreditScene(gl)
      this.cinema.draw(credits.chapter, credits.progress, settings.reduced)
      return
    }
    const rich = settings.quality !== 'low',
      motion = !settings.reduced,
      rear = view === 'rear',
      minimal = settings.minimal
    const warp = s?.jump?.phase === 'warp' ? Math.min(1, s.jump.progress * 6, (1 - s.jump.progress) * 8) : 0
    this.sync(s)
    this.effects.update(s, warp, settings, time)
    this.flash.intensity = settings.flashes ? this.flash.intensity * Math.exp(-6 * dt) : 0
    hero.visible = !s
    camera.aspect = aspect
    if (!s) {
      camera.position.set(0, 0, 0)
      camera.quaternion.identity()
      camera.fov = 55
      hero.quaternion.copy(shipAngle)
      const size = Math.min(aspect <= 1 ? Math.min(0.68 * aspect, 0.43) : 0.46 * aspect, 0.91),
        z = 10.85 / size
      hero.position.set(
        z * (aspect <= 1 ? 0.065 : 0.148) * aspect,
        z * ((aspect <= 1 ? 0.062 : -0.03) + (motion ? Math.sin(time * 0.34) * 0.015 : 0)),
        -z
      )
      const off = new T.Quaternion().setFromUnitVectors(
        new T.Vector3(0, 0, -1),
        hero.position.clone().normalize()
      )
      hero.quaternion.premultiply(off)
      if (motion) {
        hero.rotateY(Math.sin(time * 0.19) * 0.15)
        hero.rotateZ(Math.sin(time * 0.3) * 0.083)
      }
      animateModel(hero, time, 0.86, false)
    } else {
      const p = s.player
      camera.position.copy(p.pos)
      camera.quaternion.copy(p.q)
      if (rear) camera.rotateY(Math.PI)
      camera.fov = 68 + Math.max(0, 1 - aspect) * 20
      const blastAge = time - this.burstAt
      const impulse =
        motion && blastAge >= 0
          ? Math.exp(-5 * blastAge) * Math.min(1, 360 / p.pos.distanceTo(this.flash.position))
          : 0
      camera.rotateY(Math.sin(blastAge * 39) * impulse * 0.007)
      camera.fov += impulse * 2.1
      if (motion) {
        const strength =
          (p.boosting ? 0.0018 : 0.00048) * Math.min(1, p.acceleration.length() / 100) +
          Math.max(0, 0.22 - s.time + p.hitTime) * 0.04
        camera.rotateX(Math.sin(time * 64) * strength)
        camera.rotateZ(Math.sin(time * 82) * strength)
        camera.fov += Math.min(9, p.vel.length() * 0.023) + warp * 24
      }
    }
    camera.updateProjectionMatrix()
    camera.updateMatrixWorld()
    gl.info.reset()
    this.dynamic.visible = warp < 0.7
    const cockpit = s && !minimal && !rear && view === 'flight'
    if (cockpit && this.frame++ % (rich ? (touch ? 4 : 2) : 5) === 0) {
      aft.position.copy(s.player.pos)
      aft.quaternion.copy(s.player.q)
      aft.rotateY(Math.PI)
      aft.updateMatrixWorld()
      gl.setRenderTarget(this.monitor)
      gl.clear()
      sky.update(aft, s, time, warp, false)
      gl.render(scene, aft)
      gl.setRenderTarget(null)
    }
    gl.clear()
    sky.update(camera, s, time, warp, rich)
    gl.render(scene, camera)
    if (cockpit) this.cockpit.render(gl, s, aspect, s.time, motion)
    const visible = s && (view === 'flight' || rear)
    document.querySelector('#hud').hidden = !visible
    if (visible)
      this.hud.draw(s, camera, {
        minimal,
        touch,
        advanced: settings.advanced,
        freeSpin: settings.freeSpin,
        rear,
        flashes: settings.flashes,
        reduced: settings.reduced,
        shieldKey: keyCap(settings.keys.shield),
        priorityKey: keyCap(settings.keys.priority || 'KeyI'),
        time,
      })
  }
}
