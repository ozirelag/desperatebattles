import { bankState, targetFace, recentHit, faceTags } from '../ui/ShieldDisplay.js'
import { chargeText } from '../ui/Instruments.js'

export function wantsTouch(mode, coarse, contacts) {
  if (mode === 'off') return false
  return mode === 'on' || coarse || contacts > 0
}

// Turn rate follows distance from the stick center, independent of device DPI.
// Remove the rest zone radially so diagonal motion never exceeds full throw.
export function stickVector(dx, dy, radius) {
  const distance = Math.hypot(dx, dy)
  if (radius <= 0 || distance <= radius * 0.1) return { x: 0, y: 0 }
  const gain = Math.min(1, (distance / radius - 0.1) / 0.9) / distance
  return { x: dx * gain, y: dy * gain }
}

export class TouchState {
  constructor() {
    this.pointers = new Map()
    this.clear()
  }
  clear() {
    this.pointers.clear()
    this.x = this.y = 0
    this.slide = this.track = false
    this.brakeTap = false
  }
  press(id, action) {
    if (action === 'stick' && this.held(action)) return false
    this.pointers.set(id, action)
    if (action === 'brake') this.brakeTap = true
    return true
  }
  held(action) {
    for (const key of this.pointers.values()) if (key === action) return true
    return false
  }
  steer(id, dx, dy, radius) {
    if (this.pointers.get(id) !== 'stick') return
    const { x, y } = stickVector(dx, dy, radius)
    this.x = x
    this.y = y
    if (!this.slide && (x || y)) this.track = false
  }
  release(id) {
    if (this.pointers.get(id) === 'stick') this.x = this.y = 0
    this.pointers.delete(id)
  }
  sample() {
    const input = {
      yaw: this.slide ? 0 : this.x,
      pitch: this.slide ? 0 : -this.y,
      strafe: this.slide ? this.x : 0,
      lift: this.slide ? -this.y : 0,
      roll: Number(this.held('rollRight')) - Number(this.held('rollLeft')),
      fire: this.held('fire'),
      special: this.held('special'),
      brake: this.held('brake') || this.brakeTap,
      boost: this.held('boost'),
      track: this.track,
    }
    this.brakeTap = false
    return input
  }
}

export function flightShortcut(sim, rear) {
  if (rear) return ['rear', 'Front']
  if (sim.jump) return sim.jump.phase === 'warp' && !sim.jump.emergency ? ['jump', 'Skip'] : ['wait', 'Jump']
  if (sim.docking) return ['dock', 'Cancel']
  if (sim.canRefit) return ['refit', 'Refit']
  if (sim.station && !sim.docked && !sim.rescue) return ['dock', 'Dock']
  return sim.mode === 'skirmish' ? ['engineering', 'Power'] : ['jump', 'Jump']
}

const tap = (action, label, extra = '') =>
  `<button type="button" data-tap="${action}" ${extra}>${label}</button>`
const hold = (action, label) => `<button type="button" data-hold="${action}">${label}</button>`

export function flightControls() {
  return `<div class="pad-head">
    <div class="pad-actions">
      ${tap('pause', '<svg viewBox="0 0 24 24" aria-hidden="true"><path stroke-width="4" d="M8 4v16M16 4v16"/></svg>', 'aria-label="Pause"')}
      ${tap('map', 'Map')}${tap('scanner', 'Scan')}${tap('context', 'Dock')}
      ${tap('more', 'More', 'aria-expanded="false" aria-controls="pad-more"')}
    </div>
    <div class="pad-status">
      ${tap('shield', 'Shield<b></b>', 'aria-label="Toggle shields"')}
      ${tap('hull', 'Hull<b></b>', 'aria-label="Open engineering"')}
      <span>Energy<b></b></span><span>m/s<b></b></span><span>Heat<b></b></span>
    </div>
    <div class="pad-banks" aria-label="Directional shields">
      ${[...faceTags, 'RES'].map((tag) => `<span>${tag} <b></b></span>`).join('')}
    </div>
  </div>
  <div class="pad-pilot">
    <div class="pad-stick" data-hold="stick" aria-label="Steer" role="group"><span>Steer</span></div>
    <div class="pad-drive">
      <label class="pad-throttle"><span>Thrust</span> <output></output>
        <input aria-label="Thrust percentage" type="range" min="-40" max="100" step="5" value="0">
      </label>
      ${tap('cut', 'Cut', 'aria-label="Cut thrust"')}
    </div>
  </div>
  <div class="pad-combat">
    ${tap('track', 'Track')}${tap('cycle', 'Cycle')}
    ${hold('special', 'Torpedo <b></b>')}${hold('fire', 'Fire')}
    ${hold('brake', 'Brake')}${hold('boost', 'Boost')}
  </div>
  <div id="pad-more" hidden aria-label="Flight commands" role="group">
    ${tap('engineering', 'Power')}${tap('repair', 'Repair')}${tap('tactical', 'Log')}
    ${tap('nearest', 'Nearest')}${tap('rear', 'Rear')}${tap('cockpit', 'HUD')}
    ${tap('priority', 'Priority')}${tap('jump', 'Jump')}${tap('dock', 'Dock')}
    ${hold('rollLeft', 'Roll L')}${tap('slide', 'Slide')}${hold('rollRight', 'Roll R')}
  </div>`
}

function write(node, value) {
  const next = String(value)
  if (node.textContent !== next) node.textContent = next
}

export class TouchFlight {
  constructor(game, root) {
    this.game = game
    this.root = root
    this.state = new TouchState()
    root.innerHTML = flightControls()
    this.controls = Object.fromEntries(
      [...root.querySelectorAll('button')].map((b) => [b.dataset.tap || b.dataset.hold, b])
    )
    this.tray = root.querySelector('#pad-more')
    this.stick = root.querySelector('.pad-stick')
    this.knob = this.stick.firstElementChild
    this.range = root.querySelector('.pad-throttle input')
    this.thrust = root.querySelector('output')
    this.vitals = root.querySelectorAll('.pad-status b')
    this.banks = root.querySelectorAll('.pad-banks span')
    this.ammo = this.controls.special.querySelector('b')
    this.media = matchMedia('(pointer: coarse)')
    this.media.addEventListener('change', () => this.configure())
    this.configure()
    root.addEventListener('contextmenu', (e) => e.preventDefault())
    root.addEventListener('pointerdown', (e) => this.down(e))
    root.addEventListener('pointermove', (e) => this.move(e))
    for (const event of ['pointerup', 'pointercancel', 'lostpointercapture'])
      root.addEventListener(event, (e) => this.up(e))
    root.addEventListener('click', (e) => {
      const b = e.target.closest('[data-tap]')
      if (!b || b.disabled || !game.inFlight) return
      this.command(b.dataset.tap)
    })
    this.range.addEventListener('input', () => {
      if (!game.inFlight) return
      const p = game.sim.player
      game.sim.action('throttle', Number(this.range.value) / 100 - p.throttle)
      this.refresh()
    })
    window.addEventListener('orientationchange', () => game.input.clear())
    window.addEventListener('resize', () => {
      if (this.state.pointers.size) game.input.clear()
    })
  }
  configure() {
    this.enabled = wantsTouch(this.game.settings.touchControls, this.media.matches, navigator.maxTouchPoints)
    document.body.classList.toggle('touch-flight', this.enabled)
    this.clear()
    this.sync()
  }
  sync() {
    this.root.hidden = !(this.enabled && this.game.inFlight)
    if (!this.root.hidden) this.refresh()
  }
  clear() {
    for (const el of this.root.querySelectorAll('.pressed')) el.classList.remove('pressed')
    this.state.clear()
    this.setTray(false)
    this.positionStick()
  }
  setTray(open) {
    if (!open) {
      // A second finger can dismiss More while a roll button still has capture.
      for (const [pointerId, action] of this.state.pointers)
        if (action === 'rollLeft' || action === 'rollRight') this.up({ pointerId })
    }
    this.tray.hidden = !open
    this.controls.more.setAttribute('aria-expanded', String(open))
  }
  positionStick() {
    const { x, y, slide, track } = this.state
    this.knob.style.transform = `translate(${x * 69}%,${y * 69}%)`
    write(this.knob, slide ? 'Slide' : 'Steer')
    this.controls.track.setAttribute('aria-pressed', String(track))
    this.controls.slide.setAttribute('aria-pressed', String(slide))
  }
  down(e) {
    if (e.button !== 0 || !this.game.inFlight || this.game.sim.jump || this.game.sim.docking) return
    const el = e.target.closest('[data-hold]')
    if (!el || el.disabled) return
    e.preventDefault()
    const action = el.dataset.hold
    if (!this.state.press(e.pointerId, action)) return
    this.game.audio.unlock()
    el.setPointerCapture(e.pointerId)
    el.classList.add('pressed')
    if (action === 'stick') {
      this.bounds = el.getBoundingClientRect()
      this.move(e)
    } else {
      if (action === 'rollLeft' || action === 'rollRight' || action === 'brake') this.state.track = false
      this.game.input.tap(action)
    }
  }
  move(e) {
    if (this.state.pointers.get(e.pointerId) !== 'stick') return
    const { left, top, width, height } = this.bounds
    this.state.steer(e.pointerId, e.clientX - left - width / 2, e.clientY - top - height / 2, width * 0.35)
    this.positionStick()
  }
  up(e) {
    const action = this.state.pointers.get(e.pointerId)
    if (!action) return
    this.state.release(e.pointerId)
    if (!this.state.held(action))
      (action === 'stick' ? this.stick : this.controls[action]).classList.remove('pressed')
    if (action === 'stick') this.positionStick()
  }
  command(key) {
    const { game, state } = this
    game.audio.unlock()
    game.audio.event({ type: 'click' }, game.sim)
    if (key === 'more') return this.setTray(this.tray.hidden)
    this.setTray(false)
    if (key === 'context') key = flightShortcut(game.sim, game.view === 'rear')[0]
    if (key === 'hull') key = 'engineering'
    if (key === 'pause') return game.pause()
    if (key === 'cut') game.sim.action('setThrottle', 0)
    else if (key === 'track') {
      state.track = !state.track
      if (state.track && !game.sim.target && !game.sim.jump) game.command('nearest')
    } else if (key === 'slide') state.slide = !state.slide
    else game.command(key)
    if (game.inFlight) game.refresh()
  }
  refresh() {
    if (this.root.hidden) return
    const { game, controls: b, state } = this
    const s = game.sim,
      p = s.player
    const [action, label] = flightShortcut(s, game.view === 'rear')
    write(b.context, label)
    b.context.disabled = action === 'wait'
    b.map.disabled = !!s.jump || s.mode === 'skirmish'
    b.scanner.disabled = !!s.jump
    b.jump.disabled = s.mode === 'skirmish' || !!s.jump
    b.dock.disabled = !s.station || s.docked || !!s.rescue || !!s.jump
    write(b.dock, s.docking ? 'Cancel dock' : 'Dock')
    write(b.rear, game.view === 'rear' ? 'Front' : 'Rear')
    write(b.repair, 'Repair ' + p.repairs)
    b.repair.disabled = !p.repairs || !!s.jump
    for (const name of ['hull', 'engineering', 'tactical', 'priority', 'rear', 'shield'])
      b[name].disabled = !!s.jump
    b.track.disabled = !!s.docking || !!s.jump?.emergency || (!s.target && !s.jump && !s.enemies.length)
    b.cycle.disabled = b.nearest.disabled = !s.enemies.length || !!s.jump
    if (b.track.disabled) state.track = false
    if (s.jump || s.docking) {
      for (const pointerId of state.pointers.keys()) this.up({ pointerId })
    }
    for (const name of ['brake', 'boost', 'fire', 'rollLeft', 'rollRight', 'slide', 'cut'])
      b[name].disabled = !!s.jump || s.docking
    this.range.disabled = b.cut.disabled
    const coasting =
      game.settings.advanced &&
      !s.jump &&
      !s.docking &&
      !p.throttle &&
      p.vel.lengthSq() > 1 &&
      p.acceleration.lengthSq() < 1e-8
    b.boost.style.setProperty('--fill', Math.round(p.boost) + '%')
    b.special.style.setProperty(
      '--fill',
      (p.special ? Math.round(100 * (1 - p.specialDelay / 0.85)) : 0) + '%'
    )
    const throttle = Math.round(p.throttle * 100)
    if (!this.range.matches(':active')) this.range.value = throttle
    write(this.thrust, coasting ? 'Coast' : throttle + '%')
    write(this.ammo, p.special)
    b.special.disabled = !!s.jump || !p.special || !s.target || s.docking
    b.shield.setAttribute('aria-pressed', String(p.shields))
    const speed = p.vel.length()
    const values = [
      p.shields && p.energy > 0 ? chargeText(p.shield) + '%' : 'Off',
      Math.ceil(p.hull) + '%',
      chargeText(p.energy),
      speed >= 10000 ? Math.round(speed / 1000) + 'k' : Math.round(speed),
      Math.round(p.heat) + '%',
    ]
    const warnings = [
      !p.shields || p.shield < 20,
      p.hull < 25,
      p.energy < 100,
      false,
      p.overheated || p.heat > 80,
    ]
    this.vitals.forEach((node, i) => {
      write(node, values[i])
      node.classList.toggle('warning', warnings[i])
    })
    const incoming = targetFace(s),
      hit = recentHit(s)
    this.banks.forEach((node, i) => {
      const condition = bankState(p, i)
      node.className = condition + (incoming === i ? ' threatened' : '') + (hit === i ? ' struck' : '')
      write(node.firstElementChild, condition === 'open' ? '!' : chargeText(p.faces[i]))
    })
    this.positionStick()
  }
}
