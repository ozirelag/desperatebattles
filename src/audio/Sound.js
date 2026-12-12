import { Vector3 } from 'three'
import { creditShotSeconds } from '../configuration/credits.js'
import { weapons } from '../configuration/balance.js'

// The score is written in semitones from D2. Each phrase chooses a root
// from the progression and voices it according to the current flight state.
// All timing follows AudioContext's clock, independent of render frame rate.
const creditBeat = creditShotSeconds / 16
const cues = {
  // Two eight-beat phrases per shot, with a double-time finale.
  dawn: { beat: creditBeat, roots: [0, 5], chord: [0, 7, 14, 15, 26] },
  orbital: { beat: creditBeat, roots: [-2, 3], chord: [0, 7, 16, 23, 26] },
  approach: { beat: creditBeat / 2, roots: [0, 1, 0, -2], chord: [0, 7, 13, 15, 24], pulse: 1 },
  homeward: { beat: creditBeat / 2, roots: [0, 5, 7, 0], chord: [0, 7, 14, 16, 26], pulse: 1 },

  title: { beat: 0.51, roots: [0, 5, -2, 3], chord: [0, 7, 14, 15] },
  cruise: { beat: 0.59, roots: [0, -2, -5, -4], chord: [0, 7, 14, 19] },
  alert: { beat: 0.37, roots: [0, -2, 0, 1], chord: [0, 7, 13, 19], pulse: 1 },
  combat: { beat: 0.23, roots: [0, -2, 3, 1], chord: [0, 7, 12, 15], pulse: 2 },
  critical: { beat: 0.19, roots: [0, 1, -2, -3], chord: [0, 6, 12, 13], pulse: 3 },
  transit: { beat: 0.27, roots: [0, 2, 5, 7], chord: [0, 7, 14, 21], pulse: 1 },
  harbor: { beat: 0.61, roots: [-5, 0, -3, -7], chord: [0, 7, 16, 21] },
  victory: { beat: 0.36, roots: [0, 5, 7, 0], chord: [0, 7, 16, 23] },
  defeat: { beat: 0.65, roots: [0, -2, -3, -5], chord: [0, 7, 12, 15] },
}
const hz = (note) => 73.4162 * 2 ** (note / 12)
const clamp = (x) => Math.min(1, Math.max(0, x))
const channels = ['music', 'effects', 'ambience', 'comms']

// Schedule a short attack before a natural tail. Every transient source is
// explicitly stopped. Only a small, fixed bank of ship sounds loops.
function envelope(param, start, peak, duration, attack) {
  param.setValueAtTime(0, start)
  param.linearRampToValueAtTime(peak, start + attack)
  if (attack > 0.25 && duration > 2) {
    param.linearRampToValueAtTime(peak * 0.67, start + duration * 0.49)
    param.linearRampToValueAtTime(peak * 0.11, start + duration * 0.79)
  }
  param.exponentialRampToValueAtTime(0.00001, start + duration)
}
function glide(param, value, now, tau = 0.08) {
  param.setTargetAtTime(value, now, tau)
}

export class Sound {
  constructor(settings) {
    this.settings = settings
    this.right = new Vector3()
    this.delta = new Vector3()
    this.bus = {}
    this.cooldowns = new Map()
    this.nextBeat = this.nextMix = this.nextProximity = this.nextCritical = 0
  }

  // Invoke synchronously from a trusted keyboard/pointer gesture.
  unlock() {
    if (!this.ctx) {
      const Audio = globalThis.AudioContext || globalThis.webkitAudioContext
      if (!Audio) return
      try {
        this.ctx = new Audio()
      } catch {
        return
      } // Flight remains available on systems without an output.
      this.createMixer()
    }
    if (this.ctx.state !== 'running') this.ctx.resume().catch(() => {})
  }

  createMixer() {
    const c = this.ctx
    const compressor = c.createDynamicsCompressor()
    compressor.threshold.value = -14
    compressor.knee.value = 15
    compressor.ratio.value = 5
    compressor.attack.value = 0.005
    compressor.release.value = 0.25
    // Simultaneous impacts can pass through a compressor's attack window.
    // Leave normal levels linear and round off only the tallest peaks.
    const trim = c.createGain(),
      ceiling = c.createWaveShaper()
    trim.gain.value = 1 / 3
    ceiling.curve = Float32Array.from({ length: 2049 }, (_, i) => {
      const x = (i / 1024 - 1) * 3,
        a = Math.abs(x)
      return a <= 0.6 ? x : Math.sign(x) * (0.6 + 0.34 * Math.tanh((a - 0.6) / 0.34))
    })
    compressor.connect(trim).connect(ceiling).connect(c.destination)
    for (const name of channels) {
      const level = c.createGain()
      level.gain.value = 0
      level.connect(compressor)
      this.bus[name] = level
    }
    // A quiet tape-like delay on the score only. Returning it before the
    // fader prevents the echo leaking through when the music is muted.
    this.score = c.createGain()
    const delay = c.createDelay(1),
      wet = c.createGain(),
      filter = c.createBiquadFilter()
    delay.delayTime.value = 0.412
    wet.gain.value = 0.28
    filter.type = 'lowpass'
    filter.frequency.value = 1800
    this.score.connect(this.bus.music)
    this.score.connect(delay).connect(filter).connect(wet)
    wet.connect(delay)
    wet.connect(this.bus.music)

    this.static = c.createBuffer(1, 3 * c.sampleRate, c.sampleRate)
    const samples = this.static.getChannelData(0)
    for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1

    this.drive = this.loop('triangle', 48)
    this.turbine = this.loop('sine', 96)
    this.air = this.loop('noise', 260)
    this.resonance = this.loop('sine', 180)
    this.enginePass = this.loop('triangle', 131, true)
    this.blower = this.loop('noise', 370, true)
    this.beam = this.beamEmitter()
    this.levels(false)
  }

  // Both oscillators keep their phase as consecutive pulses extend the gate.
  // Schedule release on the audio clock so a stalled frame cannot stick a note.
  beamEmitter() {
    const c = this.ctx
    const gate = c.createGain()
    gate.gain.value = 0
    gate.connect(this.bus.effects)
    const carriers = [-1, 1].map((side) => {
      const carrier = c.createOscillator()
      carrier.type = 'triangle'
      const stereo = c.createStereoPanner()
      stereo.pan.value = side * 0.43
      carrier.connect(stereo).connect(gate)
      carrier.start()
      return carrier.frequency
    })
    let previous = -Infinity
    return (now, heat) => {
      const first = now - previous > weapons.delay + 0.08
      previous = now
      const pitch = 684 + 96 * clamp(heat / 100)
      for (const [index, frequency] of carriers.entries()) {
        frequency.cancelScheduledValues(now)
        const steady = pitch + index * 9
        if (first) frequency.setValueAtTime(steady * 0.41, now)
        glide(frequency, steady * (first ? 1.45 : 1.08), now, 0.008)
        glide(frequency, steady, now + 0.022, 0.033)
        glide(frequency, steady * 0.63, now + weapons.delay + 0.025, 0.04)
      }
      gate.gain.cancelScheduledValues(now)
      glide(gate.gain, 0.095, now, 0.006)
      glide(gate.gain, 0.065, now + 0.033, 0.04)
      glide(gate.gain, 0, now + weapons.delay + 0.012, 0.027)
      if (first) this.tone(211, 88, 0.32, 0.17, 'triangle')
      this.noise(5700, 2100, 0.23, first ? 0.19 : 0.09)
    }
  }

  levels(paused, silentScore = false) {
    for (const key of channels) {
      let volume = this.settings.muted ? 0 : clamp(this.settings[key] ?? 0.5)
      if (paused && key !== 'effects') volume *= 0.12
      if (key === 'music' && silentScore) volume = 0
      glide(this.bus[key].gain, volume, this.ctx.currentTime, 0.024)
    }
  }

  loop(type, hz, pan = false) {
    const c = this.ctx
    const node = type === 'noise' ? c.createBufferSource() : c.createOscillator()
    const gain = c.createGain()
    gain.gain.value = 0
    let pitch
    if (type === 'noise') {
      const filter = c.createBiquadFilter()
      filter.type = 'lowpass'
      node.loop = true
      node.buffer = this.static
      node.connect(filter).connect(gain)
      pitch = filter.frequency
    } else {
      node.type = type
      node.connect(gain)
      pitch = node.frequency
    }
    pitch.value = hz
    const spatial = pan ? c.createStereoPanner() : null
    if (spatial) gain.connect(spatial).connect(this.bus.ambience)
    else gain.connect(this.bus.ambience)
    node.start()
    return (freq, vol, side = 0) => {
      glide(pitch, freq, c.currentTime)
      glide(gain.gain, vol, c.currentTime)
      if (spatial) glide(spatial.pan, side, c.currentTime, 0.045)
    }
  }

  transient(source, out, channel, t, seconds, vol, attack, pan) {
    const c = this.ctx
    const gain = c.createGain()
    envelope(gain.gain, t, vol, seconds, Math.min(attack, seconds * 0.7))
    out.connect(gain)
    const destination = channel === 'music' ? this.score : this.bus[channel]
    if (pan) {
      const spatial = c.createStereoPanner()
      spatial.pan.value = Math.max(-1, Math.min(1, pan))
      gain.connect(spatial).connect(destination)
    } else gain.connect(destination)
    source.start(t)
    source.stop(t + seconds + 0.015)
  }

  tone(from, to, duration, volume, type = 'sine', pan = 0, delay = 0, channel = 'effects', attack = 0.008) {
    const c = this.ctx,
      t = c.currentTime + delay
    const o = c.createOscillator()
    o.type = type
    o.frequency.setValueAtTime(from, t)
    if (from !== to) o.frequency.exponentialRampToValueAtTime(to, t + duration * 0.79)
    this.transient(o, o, channel, t, duration, volume, attack, pan)
  }

  noise(from, to, duration, volume, pan = 0, delay = 0, channel = 'effects') {
    const c = this.ctx,
      t = c.currentTime + delay
    const source = c.createBufferSource(),
      f = c.createBiquadFilter()
    source.buffer = this.static
    source.playbackRate.value = 0.92 + Math.random() * 0.16
    f.type = 'bandpass'
    f.Q.value = 0.83
    f.frequency.setValueAtTime(from, t)
    f.frequency.exponentialRampToValueAtTime(to, t + duration * 0.84)
    source.connect(f)
    this.transient(source, f, channel, t, duration, volume, 0.005, pan)
  }

  // Encrypted transmissions carry a text-derived four-symbol callsign
  // bracketed by a squelch gate. The readable transcript is on the HUD.
  packet(text, integrity) {
    const clarity = 0.32 + 0.68 * clamp(integrity / 100)
    this.noise(4200, 890, 0.46, 0.28 / clarity, 0, 0, 'comms')
    for (let i = 0; i < 4; i++) {
      const pitch = hz(33 + 2 * ((text.charCodeAt(i) || 0) % 5))
      this.tone(pitch, pitch * 0.994, 0.125, 0.068 * clarity, 'triangle', 0, 0.085 * i + 0.035, 'comms')
      if (clarity < 0.8) this.noise(830, 5400, 0.048, 0.19, 0.3, 0.086 * i, 'comms')
    }
    this.noise(1800, 570, 0.091, 0.32, 0, 0.43, 'comms')
  }

  // Relative azimuth and inverse-distance attenuation in the ship's frame.
  locate(pos, p) {
    this.delta.subVectors(pos, p.pos)
    const distance = this.delta.length()
    this.right.set(1, 0, 0).applyQuaternion(p.q)
    this.pan = this.delta.dot(this.right) / Math.max(1, distance)
    return distance
  }

  event(e, sim) {
    if (!this.ctx || this.settings.muted) return
    const type = e.type
    const t = this.ctx.currentTime
    // Bursts delivered in one animation frame should not pile up at once.
    if (t < (this.cooldowns.get(type) ?? 0)) return
    const gap = { hover: 0.076, warning: 0.41, radio: 0.35, enemyFire: 0.075, hit: 0.06 }[type] ?? 0.028
    this.cooldowns.set(type, t + gap)
    const player = sim?.player
    const distance = e.pos && player ? this.locate(e.pos, player) : 0
    const pan = distance ? this.pan : 0
    const atten = 0.23 + 0.77 / (1 + distance / 450)
    switch (type) {
      case 'hover':
        this.tone(860, 998, 0.055, 0.036)
        break
      case 'click':
        this.noise(5500, 210, 0.085, 0.21)
        this.tone(731, 425, 0.09, 0.08, 'triangle')
        break
      case 'scan':
        this.tone(1320, 1250, 0.54, 0.09)
        this.tone(660, 652, 0.55, 0.049, 'sine', 0.32, 0.17)
        break
      case 'fire':
        this.beam(t, player?.heat ?? 0)
        break
      case 'enemyFire':
        this.tone(282, 765, 0.28, 0.11 * atten, 'sawtooth', pan)
        this.tone(130, 52, 0.29, 0.23 * atten, 'sine', pan)
        break
      case 'special':
        this.noise(3800, 180, 0.86, 0.48)
        this.tone(180, 43, 0.83, 0.39, 'sine')
        this.tone(235, 1420, 0.51, 0.19, 'triangle', -0.18, 0.043, 'effects', 0.087)
        this.tone(915, 122, 0.8, 0.14, 'sine', 0.18, 0.16, 'effects', 0.051)
        break
      case 'torpedoImpact':
        this.noise(6700, 620, 0.49, 0.64 * atten, pan)
        this.tone(375, 45, 0.61, 0.32 * atten, 'triangle', pan)
        this.tone(1360, 312, 0.85, 0.11 * atten, 'sine', pan * 0.76, 0.055)
        break
      case 'hit':
        this.tone(920, 175, 0.114, 0.12, 'triangle', pan)
        this.noise(4100, 360, 0.121, 0.26 * atten, pan)
        break
      case 'shield':
        this.tone(180, 547, 0.62, 0.22, 'sine', pan)
        this.tone(351, 920, 0.28, 0.13, 'triangle', pan)
        this.noise(650, 2100, 0.24, 0.25, pan)
        break
      case 'damage':
        this.noise(2500, 80, 0.78, 0.79, pan)
        this.tone(92, 31, 0.57, 0.28, 'triangle', pan)
        this.noise(7800, 440, 0.16, 0.45, -pan, 0.16)
        this.noise(2600, 9100, 0.12, 0.32, pan, 0.28)
        break
      case 'explosion': {
        const size = clamp(((e.radius ?? 26) - 14) / 38)
        const length = 0.85 + 0.57 * size
        const level = atten * (0.78 + 0.3 * size)
        // Hull rupture, a slower pressure front, then scattering metallic fragments.
        this.noise(3900, 180, 0.77 * length, 0.96 * level, pan)
        this.tone(166 / length, 42, 1.16 * length, 0.41 * level, 'triangle', pan)
        this.tone(
          87 - 17 * size,
          31,
          1.91 * length,
          0.37 * level,
          'sine',
          pan * 0.52,
          0.072,
          'effects',
          0.088
        )
        this.noise(740, 68, 1.92 * length, 1.36 * level, pan * 0.69, 0.09)
        for (let i = 0; i < 4 + Math.round(3 * size); i++) {
          const side = pan + (i % 2 ? 1 : -1) * (0.13 + 0.05 * i)
          const delay = (0.15 + 0.11 * i + 0.055 * Math.random()) * length
          const gain = level / (1 + i * 0.4)
          this.noise(5200, 370, 0.34, 0.29 * gain, side, delay)
          this.tone(790 + Math.random() * 1340, 205, 0.51, 0.076 * gain, 'sine', side, delay)
        }
        break
      }
      case 'warning':
        this.tone(690, 596, 0.23, 0.12, 'triangle')
        this.tone(690, 596, 0.23, 0.12, 'triangle', 0, 0.205)
        if (/Distress|fleet approaching|critical|lost/i.test(e.text))
          this.packet(e.text, player?.systems.comms ?? 100)
        break
      case 'radio':
        this.packet(e.text ?? '', player?.systems.comms ?? 100)
        break
      case 'charge':
        this.noise(360, 3200, 0.35, 0.3)
        this.tone(80, 169, 0.6, 0.2, 'triangle')
        break
      case 'warp':
        this.tone(220, 31, 1.64, 0.36)
        this.noise(4600, 83, 2.4, 0.83)
        for (const side of [-1, 1]) this.tone(1160 + side * 15, 128, 1.85, 0.15, 'triangle', side, 0.11)
        break
      case 'arrival':
        this.tone(925, 61, 0.55, 0.23, 'triangle')
        this.tone(119, 27, 1.34, 0.39)
        this.noise(1300, 160, 1.29, 0.95)
        break
      case 'dock':
        this.noise(590, 120, 0.85, 0.62)
        this.tone(82, 29, 0.34, 0.35, 'triangle')
        this.noise(1800, 721, 0.31, 0.39, 0.16, 0.31)
        this.tone(611, 260, 0.16, 0.25, 'triangle', 0.1, 0.31)
        this.tone(440, 440, 0.62, 0.12, 'sine', 0, 0.48, 'comms')
        this.tone(660, 660, 0.93, 0.1, 'sine', 0, 0.73, 'comms')
        break
      case 'repair':
        this.noise(4400, 290, 0.35, 0.21)
        this.tone(330, 659, 0.44, 0.15, 'triangle')
        break
      case 'victory':
      case 'defeat': {
        const notes = type === 'victory' ? [12, 19, 24, 28, 31] : [12, 10, 7, 3, 0]
        notes.forEach((n, i) => this.tone(hz(n), hz(n), 2.6, 0.16, 'triangle', 0, i * 0.22, 'music', 0.055))
        break
      }
    }
  }

  music(cue, now) {
    if (this.cue !== cue) {
      this.cue = cue
      this.step = 0
      this.nextBeat = now + 0.015
    }
    if (this.nextBeat > now + 0.091) return
    const { beat, roots, chord, pulse } = cues[cue]
    const delay = Math.max(0, this.nextBeat - now)
    const index = this.step % 8
    const root = roots[Math.floor(this.step / 8) % roots.length]
    const pitch = (n, d = 0) => hz(root + n) * 2 ** (d / 1200)
    if (!index) {
      // Slowly beating stereo pad, detuned by a few cents across the chord.
      chord.forEach((note, i) => {
        const detune = (i % 2 ? 1 : -1) * 4
        this.tone(
          pitch(note, detune),
          pitch(note, -detune),
          beat * 13,
          0.13 / (1 + i * 0.35),
          i < 2 ? 'triangle' : 'sine',
          i % 2 ? 0.38 : -0.38,
          delay,
          'music',
          beat * 1.5
        )
      })
    }
    if (pulse && (index % 2 === 0 || pulse === 3)) {
      this.tone(119, 35, 0.36, 0.13, 'sine', 0, delay, 'music')
      if (pulse > 1) this.noise(4700, 2300, 0.11, 0.052, 0.38, delay + 0.11, 'music')
    }
    const degree = [3, 1, 2, 1, 0, 2, 1, 2][index]
    if ([1, 3, 6].includes(index) || pulse > 1 || cue === 'transit') {
      const n = chord[degree] + (this.step % 16 < 8 ? 12 : 19)
      this.tone(
        pitch(n),
        pitch(n, 4),
        beat * 3,
        0.059,
        'sine',
        index % 2 ? 0.42 : -0.42,
        delay,
        'music',
        0.024
      )
    }
    this.step++
    this.nextBeat = now + delay + beat
  }

  update(sim, paused = false, credits) {
    if (!this.ctx || this.ctx.state !== 'running') return
    const now = this.ctx.currentTime
    if (now < this.nextMix) return
    this.nextMix = now + 0.026
    const live = sim && !sim.result && !paused
    this.levels(paused && !sim?.result, credits?.paused)
    const p = sim?.player
    const load = live ? (p.boosting ? 1.49 : Math.abs(p.throttle)) : 0
    const charging = live && sim.jump?.phase === 'charge'
    const warp = live && sim.jump?.phase === 'warp'
    const charge = charging ? sim.jump.progress : 0
    this.drive(46 + load * 38 + charge * 88, live ? 0.091 + load * 0.058 : 0)
    this.turbine(92.45 + load * 79 + charge * 179, live ? 0.044 + charge * 0.08 : 0)
    this.air(260 + load * 967 + charge * 1280, live ? (warp ? 0.71 : 0.117 + load * 0.13) : 0.013)
    this.resonance(179 + charge * 382, charging ? 0.03 + charge * 0.095 : warp ? 0.042 : 0)

    let nearest = Infinity,
      flyby,
      clearance = Infinity
    if (live && !sim.jump) {
      for (const craft of sim.enemies) {
        const d = craft.pos.distanceTo(p.pos)
        if (d < nearest) {
          nearest = d
          flyby = craft
        }
        clearance = Math.min(clearance, d - craft.radius)
      }
      for (const rock of sim.rocks) clearance = Math.min(clearance, rock.pos.distanceTo(p.pos) - rock.radius)
    }
    if (flyby && nearest < 600) {
      this.locate(flyby.pos, p)
      const radial =
        this.delta.dot(p.vel) / Math.max(1, nearest) - this.delta.dot(flyby.vel) / Math.max(1, nearest)
      const shift = 1 + Math.max(-0.4, Math.min(0.4, radial * 0.001))
      const amount = (1 - nearest / 600) ** 2
      this.enginePass(146 * shift, 0.12 * amount, this.pan)
      this.blower(910 * shift, 0.24 * amount, this.pan)
    } else {
      this.enginePass(146, 0)
      this.blower(910, 0)
    }
    if (clearance < 78 && now > this.nextProximity) {
      this.nextProximity = now + 0.23 + 0.61 * clamp(clearance / 78)
      this.tone(1120, 854, 0.115, 0.08)
    }
    const critical = live && (p.hull < 30 || p.energy < 85)
    if (critical && now > this.nextCritical) {
      this.nextCritical = now + 3.1
      this.tone(441, 351, 0.35, 0.098, 'triangle')
      this.tone(441, 351, 0.35, 0.098, 'triangle', 0, 0.31)
    }

    let cue = 'title'
    if (sim) {
      if (sim.result) cue = sim.result
      else if (sim.jump) cue = 'transit'
      else if (sim.docked || sim.docking) cue = 'harbor'
      else if (critical) cue = 'critical'
      else if (nearest < 900 || sim.time - p.hitTime < 3) cue = 'combat'
      else if (flyby || sim.station?.threat) cue = 'alert'
      else cue = 'cruise'
    }
    if (credits?.paused) return
    if (credits) {
      // Match the engine flyby to the bank and the jump to the last cut.
      const t = credits.progress
      if (credits.chapter === 0) {
        const flypast = Math.exp(-18 * (t - 0.49) ** 2)
        this.enginePass(185 - 79 * t, 0.094 * flypast, 0.72 - t * 0.65)
        this.blower(490 + 775 * flypast, 0.18 * flypast, 0.52)
      } else if (credits.chapter === 3) {
        const wave = clamp((t - 0.56) / 0.38)
        this.resonance(76 + 230 * wave, 0.072 * wave)
        this.air(460 + 1490 * wave, 0.37 * wave)
      }
    }
    this.music(credits?.cue || cue, now)
  }
}
