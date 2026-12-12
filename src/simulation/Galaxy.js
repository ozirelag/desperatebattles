import { Vector3 } from 'three'
import { craft } from '../configuration/balance.js'
import { deploy } from './Combat.js'

const stationNames = ['Meridian', 'Halcyon', 'Callisto', 'Orison', 'Arcadia']
const terrain = [
  'Planet',
  'Nebula',
  'Deep space',
  'Asteroids',
  'Anomaly',
  'Salvage',
  'Cache',
  'Planet',
  'Deep space',
]

export function hash(seed) {
  let state = 2166136261
  for (const ch of seed) state = Math.imul(state ^ ch.codePointAt(0), 16777619)
  return state >>> 0 || 1
}
export function distance(a, b) {
  return Math.hypot((a % 10) - (b % 10), Math.floor(a / 10) - Math.floor(b / 10))
}

function composition(index, difficulty, skirmish) {
  if (skirmish)
    return [
      ['Scout', 'Interceptor'],
      ['Scout', 'Interceptor', 'Bulwark'],
      ['Regent', 'Interceptor', 'Weaver', 'Scout'],
      ['Titan', 'Interceptor', 'Weaver', 'Interceptor', 'Regent'],
    ][difficulty]
  const fleets = [
    ['Scout'],
    ['Interceptor', 'Scout'],
    ['Bulwark', 'Scout'],
    ['Regent', 'Interceptor'],
    ['Weaver', 'Bulwark', 'Interceptor'],
    ['Titan', 'Scout'],
    ['Regent', 'Interceptor', 'Scout'],
    ['Titan', 'Weaver', 'Interceptor'],
    ['Regent', 'Interceptor', 'Bulwark'],
    ['Titan', 'Regent', 'Weaver'],
  ]
  const formation = [...fleets[index]]
  if (difficulty > 1 && index > 0 && index % 2) formation.push('Interceptor')
  return formation
}
export function generate(s) {
  const roll = (n) => Math.floor(s.random() * n)
  const sectors = Array.from({ length: 100 }, (_, id) => {
    const x = id % 10,
      y = Math.floor(id / 10)
    return {
      id,
      x,
      y,
      code: String.fromCharCode(65 + x) + (y + 1),
      type: terrain[roll(terrain.length)],
      station: null,
    }
  })
  const starts = [44, 11, 17, 71, 77]
  if (s.mode !== 'skirmish') {
    const n = s.mode === 'campaign' ? starts.length : 1
    for (let i = 0; i < n; i++) {
      const id = starts[i] + roll(2) + roll(2) * 10
      if (!i) s.sector = id
      sectors[id].type = 'Planet'
      sectors[id].station = {
        name: stationNames[i],
        hp: 100,
        radius: 140,
        threat: false,
        pos: new Vector3(0, 0, -780),
      }
    }
  }
  const fleets = []
  const count = s.mode === 'campaign' ? s.tier.fleets : 1
  // Sample without replacement, with a guaranteed quiet starting radius and
  // a two-hop buffer around every installation. No connectivity rerolls needed.
  const candidates = sectors.filter((tile) =>
    sectors.every((near) => !near.station || distance(tile.id, near.id) >= 2)
  )
  candidates.sort((a, b) => distance(a.id, s.sector) - distance(b.id, s.sector))
  for (let id = 0; id < count; id++) {
    const index = id === 0 ? roll(4) : roll(candidates.length)
    const sector = s.mode === 'skirmish' ? s.sector : candidates.splice(index, 1)[0].id
    if (s.mode !== 'campaign') sectors[sector].type = 'Planet'
    const types = composition(id, s.difficulty, s.mode === 'skirmish')
    const ships = types.map((type, i) => ({ type, hp: craft[type].hp, id: id * 10 + i + 1 }))
    const interval = s.tier.interval * (0.85 + s.random() * 0.25 + types.length * 0.07)
    fleets.push({ id, sector, ships, interval, eta: interval, goal: sector, next: sector })
  }
  s.galaxy = { sectors, fleets }
  if (s.mode === 'campaign') for (const f of fleets) plan(s, f)
}

function nearestGoal(s, fleet) {
  let goal = fleet.sector,
    best = Infinity
  for (const site of s.galaxy.sectors) {
    if (!site.station?.hp) continue
    const congestion = s.galaxy.fleets.filter((f) => f.goal === site.id && f !== fleet).length
    const weight = distance(site.id, fleet.sector) + congestion * 1.45 + site.station.hp / 100
    if (weight < best) {
      goal = site.id
      best = weight
    }
  }
  return goal
}

function plan(s, fleet) {
  const { sectors, fleets } = s.galaxy
  const here = sectors[fleet.sector]
  let goal = nearestGoal(s, fleet)
  // Fast detachments can divert to reinforce an ongoing battle, capped at
  // two overlapping fleets to avoid overwhelming a pilot.
  const nearby = distance(s.sector, fleet.sector) <= 3
  if (here.station?.hp) goal = here.id
  else if (
    nearby &&
    s.enemies.length &&
    s.enemies.length < 4 &&
    fleet.ships.length < 3 &&
    s.difficulty >= 1 &&
    !fleets.some((f) => f.goal === s.sector && f.sector !== s.sector && f !== fleet)
  )
    goal = s.sector
  fleet.goal = goal
  if (goal === here.id) {
    fleet.next = here.id
    return
  }
  const nextTile = sectors.filter((tile) => Math.abs(here.x - tile.x) + Math.abs(here.y - tile.y) === 1)
  const weight = (t) =>
    distance(t.id, goal) + fleets.filter((f) => f !== fleet && f.sector === t.id).length * 0.7
  nextTile.sort((a, b) => weight(a) - weight(b))
  fleet.next = nextTile[0].id
}

export function strategy(s, dt) {
  if (s.mode !== 'campaign') return
  const { fleets, sectors } = s.galaxy
  for (const f of fleets) {
    if (f.sector === s.sector && s.jump?.phase !== 'warp') continue
    f.eta -= dt
    if (f.eta <= 0 || (f.next === f.sector && !sectors[f.sector].station?.hp)) {
      f.sector = f.next
      f.eta = f.interval
      if (f.sector === s.sector && s.jump?.phase !== 'warp') {
        deploy(s, f)
        s.emit('warning', 'Hostiles entering ' + s.current.code)
      }
      plan(s, f)
    }
  }
  for (const site of sectors) {
    const station = site.station
    if (!station?.hp) continue
    let pressure = 0,
      warning = false
    for (const f of fleets) {
      if (f.next === site.id || distance(site.id, f.sector) < 1.5) warning = true
      if (f.sector === site.id) {
        const ships = s.sector === site.id ? s.enemies.filter((e) => e.fleet === f.id) : f.ships
        for (const ship of ships) pressure += 0.4 + craft[ship.type].damage * 0.035
      }
    }
    if (warning && !station.threat)
      s.emit('warning', station.name + ' · ' + site.code + ' · fleet approaching')
    station.threat = warning
    if (pressure > 0) {
      if (!station.siege) s.emit('warning', 'Distress · ' + station.name + ' under attack in ' + site.code)
      station.siege = true
      // Point defense can blunt light attacks, but no outpost is invulnerable.
      station.drain = Math.min(2.65, Math.max(0.4, pressure - 0.28)) * s.tier.siege
      const loss = station.drain * dt
      const before = station.hp
      station.hp = Math.max(0, station.hp - loss)
      if ((before > 50 && station.hp <= 50) || (before > 20 && station.hp <= 20))
        s.emit('warning', station.name + ' · ' + site.code + ' critical · ' + Math.ceil(station.hp) + '%')
      if (station.hp <= 0) {
        s.stats.lost++
        station.threat = false
        station.siege = false
        s.emit('warning', station.name + ' lost · jump costs increased')
        if (s.sector === site.id) {
          s.emit('explosion', null, station.pos)
          s.docking = false
          s.docked = false
        }
        for (const f of fleets) if (f.goal === site.id) plan(s, f)
      }
    } else {
      if (station.siege) s.emit('radio', station.name + ' · siege lifted')
      station.siege = false
      station.hp = Math.min(100, station.hp + 0.11 * dt)
    }
  }
}

// One tactical sector at a time. No offscreen particle or motion integration.
export function enter(s, id) {
  s.sector = id
  const p = s.player
  // Arrival is a new local frame. Never sweep through the previous sector.
  p.previousPos = null
  p.pos.setScalar(0)
  p.vel.setScalar(0)
  p.spin?.setScalar(0)
  p.q.identity()
  p.throttle = 0
  p.boosting = false
  s.shots.length = 0
  s.rocks.length = 0
  s.enemies.length = 0
  s.targetId = null
  const tile = s.current
  if (tile.type === 'Asteroids') {
    let state = hash(s.seed + '-' + id)
    const rand = () => (state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 4294967296
    for (let i = 0; i < 70; i++) {
      const pos = new Vector3(rand() - 0.5, rand() - 0.5, rand() - 0.5).multiplyScalar(2500)
      if (pos.length() < 300 || (pos.z < 0 && Math.hypot(pos.x, pos.y) < 420)) continue
      s.rocks.push({ pos, radius: 12 + rand() * 52 })
    }
  }
  if (tile.type === 'Cache' || tile.type === 'Salvage') {
    s.rocks.push({
      pos: new Vector3(-190, -52, -356),
      radius: tile.type === 'Salvage' ? 52 : 27,
      site: tile.type,
    })
  }
  if (!tile.looted && ['Cache', 'Salvage'].includes(tile.type)) {
    p.energy = Math.min(p.fit.energy, p.energy + 180)
    if (tile.type === 'Cache') p.special = Math.min(p.fit.special, p.special + 2)
    else p.repairs = Math.min(p.fit.repairs, p.repairs + 1)
    s.emit('radio', tile.type + ' recovered · energy and supplies aboard')
    tile.looted = true
  }
  for (const f of s.galaxy.fleets) if (f.sector === id) deploy(s, f)
  s.suggest()
}
