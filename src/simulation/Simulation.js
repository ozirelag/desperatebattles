import { Quaternion, Vector3 } from 'three'
import { tiers, weapons } from '../configuration/balance.js'
import { stock, normalizeDesign } from '../configuration/Design.js'
import { hash, generate, distance, enter, strategy } from './Galaxy.js'
import { combat, intercept } from './Combat.js'
import { createPlayer, fly, systems, repair, throttle, spend } from './Flight.js'
import { cost, begin, jump, docking, toggleDock, service } from './Navigation.js'
import { transfer, transferAmount, TRANSFER_FEE, priorities } from './Shields.js'

const modes = ['campaign', 'training', 'skirmish']
const presets = ['balanced', 'engines', 'shields', 'combat', 'sensors']
const nearest = (a, b) => a.distanceToSquared(b.pos)
const vectors = new Set(['pos', 'vel', 'contact', 'hitDir', 'dir', 'spin', 'launchVelocity'])
const shieldStats = () => ({ absorbed: Array(6).fill(0), leaks: Array(6).fill(0), reserveSpent: 0 })
const validAmount = (n) => Number.isFinite(n) && n >= 0

// Last Signal has a fixed siege clock. Evaluate it before combat so a
// projectile arriving on the deadline cannot rescue a destroyed relay.
function advanceRescue(s, dt) {
  const { deadline, name } = s.rescue
  const station = s.current.station
  if (deadline - s.time < 1e-9) s.time = deadline
  station.hp = Math.min(station.hp, (deadline - s.time) * station.drain)
  if (station.hp === 0) {
    station.threat = station.siege = false
    station.drain = 0
    s.stats.lost++
    s.emit('explosion', name + ' lost', station.pos)
    s.result = 'defeat'
    s.emit(s.result)
  } else if (s.time >= deadline - 5 && s.time - dt < deadline - 5)
    s.emit('warning', name + ' · five seconds remaining')
}

// Rebuild derived characteristics and the scalar shield accessor without
// generating a new galaxy, rolling any dice or recharging a damaged ship.
function restorePlayer(data) {
  const legacy = data.version === 1
  data.design = normalizeDesign(legacy ? stock : data.design)
  const p = createPlayer(data.design)
  const saved = data.player
  if (legacy) {
    if (!Number.isFinite(saved.shield)) throw Error('Invalid shield charge')
    p.shield = saved.shield
    Object.assign(data.stats, shieldStats())
  } else if (
    !Array.isArray(saved.faces) ||
    saved.faces.length !== p.fit.faces.length ||
    saved.faces.some((v, i) => !validAmount(v) || v > p.fit.faces[i] + 1e-8) ||
    !priorities.includes(saved.priority) ||
    typeof saved.lastBreach !== 'boolean' ||
    !Number.isInteger(saved.lastFace) ||
    saved.lastFace < -1 ||
    saved.lastFace > 5 ||
    ![data.stats.absorbed, data.stats.leaks].every(
      (a) => Array.isArray(a) && a.length === 6 && a.every(validAmount)
    ) ||
    !validAmount(data.stats.reserveSpent)
  )
    throw Error('Invalid shield record')
  for (const key of Object.keys(p)) {
    if (key === 'fit' || key === 'shield' || key === 'previousPos' || key === 'acceleration') continue
    if (legacy && ['faces', 'lastFace', 'lastBreach', 'priority'].includes(key)) continue
    if (Object.hasOwn(saved, key)) p[key] = saved[key]
  }
  for (const key of ['energy', 'special', 'repairs']) {
    if (!Number.isFinite(p[key]) || (key !== 'energy' && !Number.isInteger(p[key])))
      throw Error('Invalid supply record')
    p[key] = Math.max(0, Math.min(p[key], p.fit[key]))
  }
  if (!p.spin?.isVector3 || !p.spin.toArray().every(Number.isFinite)) throw Error('Invalid rotation')
  data.player = p
}

export class Simulation {
  constructor({ mode = 'campaign', seed = 'AURORA', difficulty = 1, design = stock } = {}) {
    if (!modes.includes(mode) || !tiers[difficulty]) throw new Error('Invalid flight plan')
    this.mode = mode
    this.seed = String(seed)
    this.difficulty = mode === 'training' ? 0 : difficulty
    this.state = hash(this.seed)
    this.time = 0
    this.sector = 44
    this.design = normalizeDesign(design)
    this.player = createPlayer(this.design)
    this.events = []
    this.shots = []
    this.enemies = []
    this.rocks = []
    this.pool = []
    this.jump = null
    this.docking = false
    this.docked = false
    this.result = null
    this.stats = {
      kills: 0,
      fleets: 0,
      lost: 0,
      docks: 0,
      damage: 0,
      energy: 0,
      jumps: 0,
      shots: 0,
      hits: 0,
      ...shieldStats(),
    }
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
  get canRefit() {
    return (
      this.mode === 'campaign' &&
      this.docked &&
      !this.docking &&
      !this.result &&
      !this.jump &&
      this.station?.hp > 0 &&
      !this.station.siege &&
      !this.enemies.length &&
      !this.galaxy.fleets.some((f) => f.sector === this.sector)
    )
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
    return intercept(
      this.player.pos,
      this.target,
      weapons.speed,
      new Vector3(),
      this.player.vel,
      weapons.range / weapons.speed
    )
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
      case 'priority':
        if (!priorities.includes(arg)) return false
        p.priority = arg
        break
      case 'reinforce': {
        const amount = transferAmount(p, arg)
        if (!amount || !spend(this, TRANSFER_FEE)) return false
        transfer(p, arg, amount)
        break
      }
      case 'refit':
        if (!this.canRefit) return false
        try {
          this.design = normalizeDesign(arg)
        } catch {
          return false
        }
        service(this)
        this.emit('radio', 'Refit complete · all systems online')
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
        if (this.rescue) return this.emit('warning', 'Rescue in progress · docking offline')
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
    if (this.rescue) {
      advanceRescue(this, dt)
      if (this.result) return
    }
    strategy(this, dt)
    this.player.acceleration.setScalar(0)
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
    if (this.rescue && this.result === 'victory') {
      this.station.threat = this.station.siege = false
      this.station.drain = 0
      this.emit('radio', this.rescue.name + ' saved · siege lifted')
    }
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
    // Store charge per face, never a second total or cached blueprint stats.
    const { events, pool, ...state } = this
    const { fit, shield, previousPos, acceleration, ...player } = this.player
    return JSON.stringify({ version: 2, ...state, player }, (k, v) =>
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
      ![1, 2].includes(data.version) ||
      data.galaxy?.sectors?.length !== 100 ||
      !data.galaxy.sectors[data.sector] ||
      !data.stats ||
      !data.player?.pos?.isVector3 ||
      !data.player?.q?.isQuaternion ||
      !tiers[data.difficulty] ||
      !modes.includes(data.mode)
    )
      throw new Error('Unsupported or incomplete flight record')
    restorePlayer(data)
    delete data.version
    return Object.assign(Object.create(Simulation.prototype), data, { events: [], pool: [] })
  }
}
