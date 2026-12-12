export const bindings = {
  pitchUp: 'ArrowUp',
  pitchDown: 'ArrowDown',
  yawLeft: 'ArrowLeft',
  yawRight: 'ArrowRight',
  accelerate: 'KeyW',
  reverse: 'KeyS',
  rollLeft: 'KeyA',
  rollRight: 'KeyD',
  left: 'KeyQ',
  right: 'KeyE',
  rise: 'KeyR',
  sink: 'KeyF',
  boost: 'ShiftLeft',
  brake: 'KeyZ',
  fire: 'Space',
  special: 'KeyM',
  track: 'KeyX',
  cycle: 'KeyT',
  nearest: 'KeyN',
  jump: 'KeyH',
  map: 'KeyG',
  scanner: 'KeyL',
  rear: 'KeyV',
  cockpit: 'KeyC',
  engineering: 'KeyP',
  shield: 'KeyB',
  dock: 'KeyJ',
  tactical: 'Tab',
  repair: 'KeyK',
  metrics: 'Backquote',
  priority: 'KeyI',
  refit: 'KeyY',
}
// Deliberately leave explicit pilot remaps ahead of these flight shortcuts.
export function thrustPreset(code) {
  if (!/^(Digit|Numpad)[0-9]$/.test(code)) return null
  const digit = Number(code.at(-1))
  return digit === 9 ? 1 : digit / 10
}

export const keyCap = (k) =>
  k
    .replace(/^Key|^Digit/, '')
    .replace('Backquote', '`')
    .replace('ShiftLeft', 'Shift')
const actionLabels = {
  priority: 'shield priority',
  refit: 'refit at relay',
  fire: 'fire beam',
  special: 'photon torpedo',
  brake: 'emergency brake',
}
export const label = (k) => actionLabels[k] ?? k.replace(/[A-Z]/g, (l) => ' ' + l.toLowerCase())
const clamp = (n) => Math.min(1, Math.max(-1, n))
export class Input {
  constructor(game) {
    this.game = game
    this.held = new Set()
    this.prevButtons = []
    this.clear()
    const surface = document.querySelector('#space')
    window.addEventListener('keydown', (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey || e.isComposing) {
        this.clear()
        return
      }
      if (e.repeat) {
        if (this.game.live && Object.values(game.settings.keys).includes(e.code)) e.preventDefault()
        return
      }
      if (game.key(e.code, e.target)) e.preventDefault()
    })
    window.addEventListener('keyup', (e) => this.held.delete(e.code))
    window.addEventListener('blur', () => {
      this.clear()
      game.pause()
    })
    window.addEventListener('pagehide', () => game.save())
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        this.clear()
        game.pause()
      }
    })
    surface.addEventListener('contextmenu', (e) => e.preventDefault())
    surface.addEventListener(
      'wheel',
      (e) => {
        if (!this.game.inFlight || e.ctrlKey || e.metaKey) return
        e.preventDefault()
        game.sim.action('throttle', -Math.sign(e.deltaY) * 0.06)
      },
      { passive: false }
    )
    surface.addEventListener('pointerdown', (e) => {
      if (e.pointerType !== 'touch' || !game.inFlight) return
      e.preventDefault()
      if (!game.touch?.enabled) game.pause()
      else game.touch.setTray(false)
    })
    surface.addEventListener('mousedown', (e) => {
      if (!game.inFlight || e.metaKey || e.ctrlKey || e.altKey) return
      game.audio.unlock()
      if (!document.pointerLockElement && surface.requestPointerLock) {
        try {
          surface.requestPointerLock()?.catch(() => {})
        } catch {}
      }
      if (e.button === 0) {
        this.fire = true
        this.tap('fire')
      }
      if (e.button === 2) {
        this.special = true
        this.tap('special')
      }
    })
    window.addEventListener('mouseup', (e) => {
      if (e.button === 0) this.fire = false
      if (e.button === 2) this.special = false
    })
    document.addEventListener('pointerlockchange', () => {
      if (!document.pointerLockElement) {
        if (!this.releasing && game.inFlight) game.pause()
        this.releasing = false
      } else if (!game.inFlight) this.release()
    })
    window.addEventListener('mousemove', (e) => {
      if (!game.inFlight || (!document.pointerLockElement && !this.fire && !this.special)) return
      this.mx += e.movementX
      this.my += e.movementY
    })
  }
  release() {
    this.clear()
    if (document.pointerLockElement) {
      this.releasing = true
      document.exitPointerLock()
    }
  }
  // Retain very short clicks until one physics tick has consumed them.
  tap(action) {
    if (action === 'fire') this.pulse = true
    if (action === 'special') this.seek = true
  }
  clear() {
    this.game?.touch?.clear()
    this.pulse = this.seek = false
    this.held.clear()
    this.fire = this.special = false
    this.mx = this.my = 0
  }
  gamepad() {
    let pad
    try {
      pad = Array.from(navigator.getGamepads?.() || []).find((p) => p?.mapping === 'standard')
    } catch {
      // Embedded sites can deny the Gamepad permission. Keyboard flight remains available.
      this.pad = null
      return
    }
    this.pad = document.hidden || !document.hasFocus() ? null : pad
    if (!this.pad) {
      this.prevButtons = []
      return
    }
    pad.buttons.forEach((b, i) => {
      if (b.pressed && !this.prevButtons[i]) {
        const a = this.game.inFlight
          ? {
              0: 'cycle',
              1: 'dock',
              3: 'map',
              8: 'scanner',
              9: 'pause',
              12: 'jump',
              13: 'engineering',
              14: 'rear',
              15: 'nearest',
            }
          : { 0: 'confirm', 1: 'back', 3: 'back', 9: 'pause', 12: 'up', 13: 'down', 14: 'left', 15: 'right' }
        if (a[i]) this.game.padAction(a[i])
      }
      this.prevButtons[i] = b.pressed
    })
  }
  sample() {
    const s = this.game.settings,
      held = (k) => Number(this.held.has(s.keys[k]))
    const axis = (i) => {
      const x = this.pad?.axes[i] || 0
      return Math.sign(x) * Math.max(0, (Math.abs(x) - s.deadzone) / (1 - s.deadzone))
    }
    const down = (i) => this.pad?.buttons[i]?.pressed || false
    const x = clamp(this.mx * s.sensitivity * 0.105),
      y = clamp(this.my * s.sensitivity * 0.105)
    this.mx = (this.mx - x / (s.sensitivity * 0.105)) * 0.82
    this.my = (this.my - y / (s.sensitivity * 0.105)) * 0.82
    const { pulse, seek } = this
    const t = this.game.touch?.enabled ? this.game.touch.state.sample() : null
    this.pulse = this.seek = false
    return {
      yaw: clamp(held('yawRight') - held('yawLeft') + axis(2) + x + (t?.yaw || 0)),
      pitch: clamp(
        held('pitchUp') - held('pitchDown') - (axis(3) + y - (t?.pitch || 0)) * (s.invert ? -1 : 1)
      ),
      roll: clamp(held('rollRight') - held('rollLeft') + Number(down(5)) - Number(down(4)) + (t?.roll || 0)),
      lift: clamp(held('rise') - held('sink') - axis(1) * (down(10) ? 1 : 0) + (t?.lift || 0)),
      thrust: clamp(held('accelerate') - held('reverse') - axis(1) * (down(10) ? 0 : 1)),
      strafe: clamp(held('right') - held('left') + axis(0) + (t?.strafe || 0)),
      fire: !!t?.fire || pulse || !!held('fire') || this.fire || down(7),
      special: !!t?.special || seek || !!held('special') || this.special || down(2),
      track: !!t?.track || !!held('track') || down(6),
      boost: !!t?.boost || !!held('boost') || (down(10) && axis(1) === 0),
      brake: !!t?.brake || !!held('brake') || down(11),
      advanced: s.advanced,
      freeSpin: s.freeSpin,
    }
  }
}
