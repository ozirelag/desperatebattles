import { Quaternion, Vector3 } from 'three'
import { tiers, weapons } from '../configuration/balance.js'
import { hash, generate, distance, enter, strategy } from './Galaxy.js'
import { combat, intercept } from './Combat.js'
import { createPlayer, fly, systems, repair, throttle } from './Flight.js'
import { cost, begin, jump, docking, toggleDock } from './Navigation.js'

const modes = ['campaign', 'training', 'skirmish']
const presets = ['balanced', 'engines', 'shields', 'combat', 'sensors']
const nearest = (a, b) => a.distanceToSquared(b.pos)
const vectors = new Set(['pos', 'vel', 'contact', 'hitDir', 'dir'])

export class Simulation {
  constructor({ mode = 'campaign', seed = 'AURORA', difficulty = 1 } = {}) {
    if (!modes.includes(mode) || !tiers[difficulty]) throw new Error('Invalid flight plan')
    this.mode = mode
    this.seed = String(seed)
    this.difficulty = mode === 'training' ? 0 : difficulty
    this.state = hash(this.seed)
    this.time = 0
    this.sector = 44
    this.player = createPlayer()
    this.events = []
    this.shots = []
    this.enemies = []
    this.rocks = []
    this.pool = []
    this.jump = null
    this.docking = false
    this.docked = false
    this.result = null
    this.stats = { kills: 0, fleets: 0, lost: 0, docks: 0, damage: 0, energy: 0, jumps: 0, shots: 0, hits: 0 }
    generate(this)
    enter(this, this.sector)
  }

  get tier() {
    return tiers[this.difficulty]
  }
  get current() {
    return this.galaxy.sectors[this.sector]
  }
  get station() {
    return this.current.station?.hp ? this.current.station : null
  }
  get target() {
    return this.enemies.find((e) => e.id === this.targetId) ?? null
  }
  cost(index = this.destination) {
    return cost(this, index)
  }

  // Full generator state is part of the save, so future dispersion is reproducible.
  random() {
    let x = this.state
    x ^= x << 13
    x ^= x >>> 17
    x ^= x << 5
    this.state = x >>> 0
    return this.state / 4294967296
  }

  emit(type, text, pos, detail) {
    if (this.events.length >= 128) this.events.shift()
    if (text && type === 'radio' && this.player.systems.comms < 60)
      text = text.replace(/[a-z]{3}/gi, (word, i) => (i % 2 ? '···' : word))
    this.events.push({ type, text, pos: pos?.clone(), ...detail })
    return false
  }

  lead() {
    if (!this.target || this.player.systems.targeting < 12) return null
    return intercept(this.player.pos, this.target, weapons.speed, new Vector3())
  }

  suggest() {
    const enemy = this.galaxy.fleets.map((f) => f.sector).filter((id) => id !== this.sector)
    const relay = this.galaxy.sectors.filter((t) => t.station?.hp && t.id !== this.sector).map((t) => t.id)
    const choices = enemy.length && (!relay.length || this.player.energy > 270) ? enemy : relay
    this.destination =
      choices.sort((a, b) => distance(a, this.sector) - distance(b, this.sector))[0] ?? this.sector
  }

  action(name, arg) {
    if (this.result) return false
    const p = this.player
    if (name === 'nearest' || name === 'cycle') {
      const contacts = this.enemies
      if (name === 'cycle') {
        const n = contacts.indexOf(this.target)
        this.targetId = contacts[(n + 1) % contacts.length]?.id ?? null
      } else {
        const target = contacts.reduce(
          (best, e) => (!best || nearest(p.pos, e) < nearest(p.pos, best) ? e : best),
          null
        )
        this.targetId = target?.id ?? null
      }
      return !!this.target
    }
    if (this.jump) {
      if ((name === 'skip' || name === 'jump') && this.jump.phase === 'warp' && !this.jump.emergency) {
        this.jump.progress = 1
        return true
      }
      return false
    }
    switch (name) {
      case 'shield':
        p.shields = !p.shields
        break
      case 'setThrottle':
        if (this.docking || !Number.isFinite(arg) || arg < 0 || arg > 1) return false
        if (arg > 0) this.docked = false
        p.throttle = arg
        break
      case 'throttle':
        if (this.docking || !Number.isFinite(arg)) return false
        if (arg) this.docked = false
        throttle(p, arg)
        break
      case 'dock':
        toggleDock(this)
        break
      case 'repair':
        repair(this, arg)
        break
      case 'jump':
        return begin(this)
      case 'destination':
        if (!Number.isInteger(arg) || !this.galaxy.sectors[arg]) return false
        this.destination = arg
        break
      case 'power':
        if (!presets.includes(arg)) return false
        p.power = arg
        break
      default:
        return false
    }
    return true
  }

  step(dt, input = {}) {
    if (this.result) return
    this.time += dt
    strategy(this, dt)
    systems(this, dt, input)
    if (this.jump) jump(this, dt, input)
    else {
      if (this.docked && (input.thrust || input.strafe || input.lift || input.boost || input.fire))
        this.docked = false
      if (!this.docked && !this.docking) fly(this, dt, input)
      docking(this, dt)
    }
    combat(this, dt, input)
    if (this.player.hull <= 0 || this.stats.lost >= 5) this.result = 'defeat'
    else if (!this.galaxy.fleets.length && (this.mode !== 'training' || this.docked)) this.result = 'victory'
    if (this.result) this.emit(this.result)
  }

  report() {
    const { kills, fleets, lost, energy, damage, hits, shots } = this.stats
    const saved = this.galaxy.sectors.filter((tile) => tile.station?.hp).length
    const victory = this.result === 'victory'
    const efficiency = Math.round((100 * hits) / (shots || 1))
    const strategy = Math.max(0, 100 - lost * 20)
    const score = Math.max(
      0,
      Math.round(
        (kills * 220 +
          fleets * 360 +
          efficiency * 4 +
          (victory ? 900 + saved * 600 + Math.max(0, 1000 - this.time) : 0) -
          energy * 0.13 -
          damage * 1.35) *
          (1 + 0.25 * this.difficulty)
      )
    )
    const rank = !victory
      ? 'Vanguard'
      : score > 20000
        ? 'Star Marshal'
        : score > 12500
          ? 'Commodore'
          : score > 8000
            ? 'Captain'
            : score > 4500
              ? 'Commander'
              : 'Lieutenant'
    return { score, rank, saved, strategy, efficiency }
  }

  save() {
    // Omit transient sound/visual events and pooled objects.
    const { events, pool, ...state } = this
    return JSON.stringify({ version: 1, ...state }, (k, v) =>
      vectors.has(k) && v?.isVector3 ? v.toArray() : v
    )
  }

  static load(json) {
    const data = JSON.parse(json, (k, v) => {
      if (Array.isArray(v) && vectors.has(k)) return new Vector3().fromArray(v)
      if (k === 'q') return new Quaternion().fromArray(v)
      return v
    })
    if (
      data.version !== 1 ||
      data.galaxy?.sectors?.length !== 100 ||
      !data.galaxy.sectors[data.sector] ||
      !data.player?.pos?.isVector3 ||
      !data.player?.q?.isQuaternion ||
      !tiers[data.difficulty] ||
      !modes.includes(data.mode)
    )
      throw new Error('Unsupported or incomplete flight record')
    delete data.version
    return Object.assign(Object.create(Simulation.prototype), data, { events: [], pool: [] })
  }
}
