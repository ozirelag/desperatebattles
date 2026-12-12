import { buildShip } from '../rendering/Hulls.js'
import { presets } from '../configuration/Design.js'
import * as T from 'three'
import { enemyShip, animateModel } from '../rendering/Models.js'
import './hangar.css'

const roster = [
  [
    'Kestrel',
    'VX–07',
    'Interceptor',
    'Your first command. Twin engines carry you from one distress call to the next. Divert power to shields before you fly into a siege.',
  ],
  [
    'Vigil',
    'GD–12',
    'Guardian',
    'A plated hull and stronger flank shields let you hold position between a besieged relay and incoming Veyr wings.',
  ],
  [
    'Solstice',
    'DN–31',
    'Dreadnought',
    'Six photon torpedoes and reinforced forward shields give you the advantage on the first pass. Watch your tail on the slower turn home.',
  ],
  [
    'Scout',
    'Veyr',
    'Reconnaissance',
    'The smallest contact on your radar changes direction the moment you clip its wings. Watch for the turn.',
  ],
  [
    'Interceptor',
    'Veyr',
    'Pursuit',
    'Follow one across your canopy and its partner may slip beneath you. Keep an eye on the aft camera.',
  ],
  [
    'Bulwark',
    'Veyr',
    'Heavy assault',
    'Four armored blades frame a heavy emitter. The Bulwark keeps its distance and takes its time between shots.',
  ],
  [
    'Weaver',
    'Veyr',
    'Support',
    'That luminous ring marks a repair ship. As long as the Weaver stays close, its escort target can recover from your last pass.',
  ],
  [
    'Regent',
    'Veyr',
    'Command',
    'A five-pointed silhouette means the formation has a commander. Its presence makes the whole squadron more accurate.',
  ],
  [
    'Titan',
    'Veyr',
    'Capital ship',
    'Two rings. Six armored blades. The Titan moves slowly, but its hull can take as much punishment as six Scouts.',
  ],
]
const pad = (n) => String(n).padStart(2, '0')
const icon = (path) => `<svg aria-hidden="true" viewBox="0 0 24 24"><path d="${path}"/></svg>`

const layout = `
  <div class="bay-copy">
    <h2>Ship hangar</h2>
    <div aria-live="polite" aria-atomic="true">
      <h3></h3>
      <div class="bay-role"></div>
      <p></p>
    </div>
    <div class="bay-picker">
      <button type="button" aria-label="Previous ship">${icon('M21 12H3 M11 4l-8 8 8 8')}</button>
      <span><strong></strong> / ${pad(roster.length)}</span>
      <button type="button" aria-label="Next ship">${icon('M3 12h18 M13 4l8 8-8 8')}</button>
    </div>
    <a href="./play/?shipyard=1" class="manual-link">Open the Shipyard <span aria-hidden="true">→</span></a>
  </div>
  <div class="bay-model">
    <div class="bay-stage">
      <canvas tabindex="0" aria-describedby="bay-help" aria-keyshortcuts="ArrowLeft ArrowRight ArrowUp ArrowDown Home"></canvas>
      <p class="bay-fallback" hidden>Enable WebGL 2 to inspect the ships in 3D.</p>
    </div>
    <div class="bay-tools">
      <div id="bay-help">
        ${icon('M4 8 1 11 4 14 M1 11C2 3 23 4 23 12 23 19 4 20 2 15')}
        Drag to rotate
        <span> or use the arrow keys. Press Home to reset the view.</span>
      </div>
      <button type="button" title="Reset view" aria-label="Reset view">${icon('M3 4v6h6 M3 10a9 9 0 1 1 1.5 7')}</button>
      <button type="button" class="bay-motion"></button>
    </div>
  </div>`

export function mountHangar(el) {
  el.innerHTML = layout
  const get = (selector) => el.querySelector(selector)
  const canvas = get('canvas')
  const [prev, next, reset, motion] = el.querySelectorAll('button')
  const preference = matchMedia('(prefers-reduced-motion: reduce)')
  const idle = () => !preference.matches
  let index = 0,
    auto = idle(),
    visible = false,
    frame = 0,
    last = 0,
    time = 0
  let model, yaw, pitch, pointer
  const camera = new T.OrthographicCamera(-1, 1, 1, -1, 0.1, 80)
  const scene = new T.Scene()
  const light = (color, intensity, x, y, z) => {
    const source = new T.DirectionalLight(color, intensity)
    source.position.set(x, y, z)
    scene.add(source)
  }
  light(0xffecdb, 3.4, -3, 7, -6)
  light(0x75caff, 5.6, 5, 3, 7)
  light(0xff905a, 2, 3, -2, -3)
  scene.add(new T.HemisphereLight(0xcde4ff, 0x6c536a, 1.4))

  let renderer
  try {
    const context = canvas.getContext('webgl2', { alpha: true, antialias: true })
    if (context) {
      renderer = new T.WebGLRenderer({ canvas, context, alpha: true })
      renderer.toneMapping = T.ACESFilmicToneMapping
      renderer.toneMappingExposure = 1.12
      renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75))
    }
  } catch {
    // The class profiles and ship selector remain usable without a GPU.
  }
  function profile(offset) {
    index = (index + offset + roster.length) % roster.length
    const [name, code, role, text] = roster[index]
    get('h3').textContent = name
    get('.bay-role').textContent = code + '  /  ' + role
    get('.bay-copy p').textContent = text
    get('strong').textContent = pad(index + 1)
    canvas.setAttribute('aria-label', name + ' interactive 3D model')
    if (!renderer) return
    if (model) scene.remove(model)
    model = presets[index] ? buildShip(presets[index]) : enemyShip(name)
    scene.add(model)
    home()
  }
  prev.onclick = () => profile(-1)
  next.onclick = () => profile(1)
  profile(0)
  if (!renderer) {
    canvas.hidden = get('.bay-tools').hidden = true
    get('.bay-fallback').hidden = false
    return
  }

  function home() {
    yaw = -2.23
    pitch = 0.55
    draw()
  }
  function draw() {
    if (!visible || document.hidden || !renderer) return
    const aspect = canvas.clientWidth / Math.max(1, canvas.clientHeight)
    // Reserve more vertical space for radially symmetric Veyr craft and top views.
    const half = Math.max(
      7 / aspect,
      index < presets.length + 2 ? 4.9 : 6.9,
      1.3 + 6.4 * Math.abs(Math.sin(pitch))
    )
    camera.left = -(camera.right = half * aspect)
    camera.bottom = -(camera.top = half)
    camera.updateProjectionMatrix()
    camera.position.setFromSphericalCoords(23, Math.PI / 2 - pitch, yaw)
    camera.lookAt(0, 0, 0)
    animateModel(model, time, 0.07)
    renderer.render(scene, camera)
  }
  function tick(now) {
    frame = requestAnimationFrame(tick)
    if (now - last < 1000 / 40) return
    const dt = Math.min(0.05, (now - last) / 1000)
    last = now
    time += dt
    yaw -= dt * 0.17
    draw()
  }
  function update() {
    cancelAnimationFrame(frame)
    draw()
    if (visible && !document.hidden && auto) frame = requestAnimationFrame(tick)
  }
  function spin(enabled) {
    auto = enabled
    const label = auto ? 'Pause rotation' : 'Start rotation'
    motion.setAttribute('aria-label', label)
    motion.title = label
    motion.innerHTML = auto ? icon('M8 5v14 M16 5v14') : icon('M6 4v16l13-8Z')
    update()
  }
  function rotate(dx, dy) {
    if (auto) spin(false)
    yaw -= dx
    pitch = T.MathUtils.clamp(pitch + dy, -1.48, 1.48)
    draw()
  }
  canvas.onpointerdown = (e) => {
    if (!e.isPrimary || e.button !== 0) return
    canvas.setPointerCapture(e.pointerId)
    pointer = e
    spin(false)
  }
  canvas.onpointermove = (e) => {
    if (pointer?.pointerId !== e.pointerId) return
    rotate((e.clientX - pointer.clientX) * 0.011, (e.clientY - pointer.clientY) * 0.011)
    pointer = e
  }
  canvas.onlostpointercapture = () => {
    pointer = null
  }
  canvas.onkeydown = (e) => {
    const code = e.key
    if (e.altKey || e.metaKey || e.ctrlKey || (!code.startsWith('Arrow') && code !== 'Home')) return
    e.preventDefault()
    if (code === 'Home') home()
    else
      rotate(
        (Number(code === 'ArrowRight') - Number(code === 'ArrowLeft')) * 0.16,
        (Number(code === 'ArrowDown') - Number(code === 'ArrowUp')) * 0.16
      )
  }
  reset.onclick = home
  motion.onclick = () => spin(!auto)
  spin(auto)
  preference.addEventListener('change', () => spin(idle()))
  document.addEventListener('visibilitychange', update)
  canvas.addEventListener('webglcontextrestored', update)
  new ResizeObserver(() => {
    renderer.setSize(canvas.clientWidth, canvas.clientHeight, false)
    draw()
  }).observe(canvas)
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting
    update()
  }).observe(canvas)
}
