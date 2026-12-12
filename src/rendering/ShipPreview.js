import * as T from 'three'
import { animateModel } from './Models.js'
import { buildShip } from './Hulls.js'
export { buildShip } from './Hulls.js'

// Orbit about the origin. A little extra vertical headroom for a top view
// keeps the craft comfortably within even a short, wide viewport.
export function frameShip(camera, yaw, pitch, aspect) {
  const half = Math.max(6.95 / aspect, 4.05 + 2.9 * Math.abs(Math.sin(pitch)))
  camera.left = -(camera.right = half * aspect)
  camera.bottom = -(camera.top = half)
  camera.updateProjectionMatrix()
  camera.position.setFromSphericalCoords(24, Math.PI / 2 - pitch, yaw)
  camera.lookAt(0, 0, 0)
  camera.updateMatrixWorld()
}

export class ShipPreview {
  constructor(canvas) {
    this.canvas = canvas
    if (!canvas.hasAttribute('aria-label'))
      canvas.setAttribute(
        'aria-label',
        'Ship preview. Drag or use arrow keys to rotate. Home resets the view.'
      )
    canvas.tabIndex = 0
    canvas.style.cursor = 'grab'
    canvas.style.touchAction = 'pan-y pinch-zoom'
    this.visible = true
    this.clock = 0
    this.camera = new T.OrthographicCamera(-1, 1, 1, -1, 0.1, 100)
    this.scene = new T.Scene()
    const context = canvas.getContext('webgl2', { antialias: true, alpha: true })
    if (!context) {
      canvas.setAttribute('aria-label', 'Ship preview unavailable. Enable hardware acceleration.')
      return
    }
    const renderer = (this.renderer = new T.WebGLRenderer({ canvas, context, alpha: true }))
    this.materials = new Map()
    renderer.toneMapping = T.ACESFilmicToneMapping
    renderer.toneMappingExposure = 1.2
    renderer.setPixelRatio(Math.min(devicePixelRatio, 1.8))
    const sun = (color, intensity, x, y, z) => {
      const light = new T.DirectionalLight(color, intensity)
      light.position.set(x, y, z)
      this.scene.add(light)
    }
    sun(0xffead3, 3.18, -4, 8, -4)
    sun(0x6acaff, 6.1, 4, 2, 6)
    sun(0xff955c, 2.45, -6, -1, 6)
    this.scene.add(new T.HemisphereLight(0xd5edff, 0x8d95ba, 1.28))
    this.motion = matchMedia('(prefers-reduced-motion: reduce)')
    this.rotating = !this.motion.matches
    const handlers = (this.handlers = new AbortController())
    const on = (target, name, handler) => target.addEventListener(name, handler, { signal: handlers.signal })
    on(this.motion, 'change', () => this.setRotating(!this.motion.matches))
    on(canvas, 'pointerdown', (e) => {
      if (!e.isPrimary || e.button !== 0) return
      this.pointer = e
      this.dragging = e.pointerType !== 'touch'
      if (this.dragging) this.setRotating(false)
      canvas.setPointerCapture(e.pointerId)
      canvas.style.cursor = 'grabbing'
    })
    on(canvas, 'pointermove', (e) => {
      if (this.pointer?.pointerId !== e.pointerId) return
      const dx = e.clientX - this.pointer.clientX
      const dy = e.clientY - this.pointer.clientY
      // Touch scrolling through the preview should not stop its auto-spin.
      // Start with a horizontal swipe, then drag freely to tilt and rotate.
      if (!this.dragging && Math.abs(dx) < Math.max(6, Math.abs(dy))) return
      this.dragging = true
      this.orbit(dx * 0.012, dy * 0.012)
      this.pointer = e
    })
    const release = (e) => {
      if (this.pointer?.pointerId !== e.pointerId) return
      this.pointer = null
      this.dragging = false
      canvas.style.cursor = 'grab'
    }
    for (const name of ['pointerup', 'pointercancel', 'lostpointercapture']) on(canvas, name, release)
    on(canvas, 'keydown', (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return
      if (e.key === 'Home') this.reset()
      else if (e.code === 'Space') this.setRotating(!this.rotating)
      else if (e.key.startsWith('Arrow'))
        this.orbit(
          (Number(e.key === 'ArrowRight') - Number(e.key === 'ArrowLeft')) * 0.15,
          (Number(e.key === 'ArrowUp') - Number(e.key === 'ArrowDown')) * 0.15
        )
      else return
      e.stopPropagation()
      e.preventDefault()
    })
    on(canvas, 'webglcontextrestored', this.refresh)
    on(document, 'visibilitychange', this.refresh)
    this.visibility = new IntersectionObserver(([entry]) => {
      this.visible = entry.isIntersecting
      this.refresh()
    })
    this.visibility.observe(canvas)
    this.resize = new ResizeObserver(this.refresh)
    this.resize.observe(canvas)
    this.reset()
  }
  setDesign(design) {
    if (!this.renderer) return
    const key = JSON.stringify([design.hull, design.paint, design.modules])
    if (this.key === key) return
    this.key = key
    if (this.ship) this.scene.remove(this.ship)
    this.ship = buildShip(design)
    // Material dispose listeners retain their renderer. Keep the four
    // finishes local to this short-lived context and reuse them across refits.
    this.ship.traverse((node) => {
      if (!node.isMesh) return
      const source = node.material
      if (!this.materials.has(source)) {
        const finish = source.clone()
        finish.onBeforeCompile = source.onBeforeCompile
        this.materials.set(source, finish)
      }
      node.material = this.materials.get(source)
    })
    this.scene.add(this.ship)
    this.refresh()
  }
  orbit(x, y) {
    this.setRotating(false)
    this.yaw -= x
    this.pitch = T.MathUtils.clamp(this.pitch + y, -1.48, 1.48)
    this.draw()
  }
  reset() {
    this.yaw = -2.25
    this.pitch = 0.53
    this.refresh()
  }
  setRotating(enabled) {
    if (this.rotating === enabled) return
    this.rotating = enabled
    this.canvas.dispatchEvent(new Event('spinchange'))
    this.refresh()
  }
  refresh = () => {
    cancelAnimationFrame(this.frame)
    if (!this.renderer || !this.ship || !this.visible || document.hidden) return
    this.width = this.canvas.clientWidth
    this.height = this.canvas.clientHeight
    if (!this.width || !this.height) return
    this.renderer.setSize(this.width, this.height, false)
    this.draw()
    if (this.rotating) {
      this.last = performance.now()
      this.frame = requestAnimationFrame(this.tick)
    }
  }
  tick = (now) => {
    this.frame = requestAnimationFrame(this.tick)
    if (now - this.last < 1000 / 36) return
    const dt = Math.min(0.05, (now - this.last) / 1000)
    this.last = now
    this.clock += dt
    this.yaw -= dt * 0.19
    this.draw()
  }
  draw() {
    if (!this.renderer || !this.ship || !this.width || !this.height) return
    frameShip(this.camera, this.yaw, this.pitch, this.width / this.height)
    animateModel(this.ship, this.clock, 0.02)
    this.renderer.render(this.scene, this.camera)
  }
  dispose() {
    cancelAnimationFrame(this.frame)
    this.handlers?.abort()
    this.visibility?.disconnect()
    this.resize?.disconnect()
    this.scene.clear()
    this.materials?.forEach((finish) => finish.dispose())
    this.materials?.clear()
    // The shared geometry templates are also in use on the title screen.
    this.renderer?.dispose()
    this.renderer?.forceContextLoss()
    this.renderer = null
  }
}
