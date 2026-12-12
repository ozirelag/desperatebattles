import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Vector3 } from 'three'
import { Simulation } from '../src/simulation/Simulation.js'
import { FORWARD, hurt } from '../src/simulation/Flight.js'
import { strategy, distance } from '../src/simulation/Galaxy.js'
import { flight, tiers, weapons } from '../src/configuration/balance.js'

const dt = 1 / 60
function advance(s, seconds, input = {}) {
  for (let i = 0; i < Math.round(seconds / dt); i++) s.step(dt, input)
}
function jump(s, id = s.destination) {
  assert.ok(s.action('destination', id))
  assert.ok(s.action('jump'))
  for (let i = 0; i < 60 * 16 && s.jump; i++) s.step(dt)
  assert.equal(s.sector, id)
  assert.equal(s.jump, null)
}
function near(actual, expected, tolerance = 1e-7) {
  assert.ok(Math.abs(actual - expected) < tolerance, actual + ' differed from ' + expected)
}
const training = () => new Simulation({ mode: 'training', seed: 'ARC-19' })

test('generation is deterministic, unique and has safe relay coverage', () => {
  for (let difficulty = 0; difficulty < 4; difficulty++) {
    for (let index = 0; index < 25; index++) {
      const config = { difficulty, seed: 'VE' + index }
      const s = new Simulation(config),
        { fleets, sectors } = s.galaxy
      assert.deepEqual(s.galaxy, new Simulation(config).galaxy)
      assert.equal(sectors.length, 100)
      assert.equal(new Set(sectors.map((t) => t.code)).size, 100)
      const bases = sectors.filter((t) => t.station)
      assert.equal(bases.length, 5)
      assert.ok(s.station)
      assert.equal(s.enemies.length, 0)
      assert.equal(new Set(fleets.map((f) => f.sector)).size, tiers[difficulty].fleets)
      for (const f of fleets) {
        assert.ok(bases.every((b) => distance(b.id, f.sector) >= 2))
        assert.equal(distance(f.next, f.sector), 1)
        assert.ok(s.cost(f.sector) < s.player.energy)
      }
    }
  }
  assert.notDeepEqual(new Simulation({ seed: 'α' }).galaxy, new Simulation({ seed: 'β' }).galaxy)
})

test('assisted and inertial flight, translation, boost and emergency brake', () => {
  const standard = training(),
    inertial = training()
  for (const [s, advanced] of [
    [standard, false],
    [inertial, true],
  ]) {
    advance(s, 0.5, { thrust: 1, strafe: 1, lift: 1, advanced })
    assert.ok(s.player.vel.x > 0 && s.player.vel.y > 0 && s.player.vel.z < 0)
    advance(s, 0.5, { advanced })
  }
  assert.ok(inertial.player.vel.x > standard.player.vel.x)
  const p = standard.player
  advance(standard, 1, { boost: true, pitch: 0.25, yaw: 0.15, roll: 0.2 })
  assert.ok(p.boost < 100 && p.vel.length() > flight.speed)
  const facing = FORWARD.clone().applyQuaternion(p.q)
  assert.ok(facing.x > 0 && facing.y > 0)
  near(p.q.length(), 1)
  const duration = p.vel.length() / p.fit.brakeAccel
  advance(standard, Math.floor(duration / dt) * dt, { brake: true })
  assert.ok(p.vel.length() > 0 && p.vel.length() <= p.fit.brakeAccel * dt)
  advance(standard, dt, { brake: true })
  assert.equal(p.throttle, 0)
  assert.ok(p.vel.length() < 0.5)
  advance(standard, 1, { thrust: -1 })
  assert.equal(p.throttle, -0.4)
  assert.ok(p.vel.dot(facing) < 0)
})

test('energy debits include powered subsystems, propulsion and fire', () => {
  const s = training(),
    p = s.player
  advance(s, 1, { scanner: true })
  near(1000 - p.energy, flight.shieldCost + flight.scannerCost)
  s.action('shield')
  s.action('throttle', 1)
  advance(s, 1)
  s.step(dt, { fire: true })
  near(s.stats.energy, flight.shieldCost + flight.scannerCost + flight.thrustCost * (1 + dt) + weapons.energy)
  near(s.stats.energy, 1000 - p.energy)
  s.action('power', 'engines')
  advance(s, 1)
  assert.ok(p.vel.length() > flight.speed)
  assert.equal(s.action('power', 'typo'), false)
  advance(s, 4, { fire: true })
  assert.ok(s.events.some((event) => event.text?.includes('Emitter')))
  advance(s, 8)
  assert.equal(p.overheated, false)
  assert.equal(p.heat, 0)
})

test('damage absorbs shields first, impairs systems and allows finite repairs', () => {
  const s = training(),
    p = s.player
  hurt(s, 50, new Vector3(1, 0, 0))
  assert.equal(p.hull, 100)
  assert.equal(p.shield, 50)
  assert.equal(p.hitDir.x, 1)
  advance(s, flight.regenDelay - 1)
  assert.equal(p.shield, 50)
  advance(s, 2)
  assert.ok(p.shield > 50)
  s.action('shield')
  hurt(s, 30, new Vector3(0, 1, 0))
  const damaged = Object.keys(p.systems).find((k) => p.systems[k] < 100)
  assert.ok(damaged)
  assert.equal(p.hull, 70)
  const before = p.energy
  s.action('repair', damaged)
  assert.equal(p.repairs, 2)
  assert.equal(p.systems[damaged], 100)
  assert.equal(p.hull, 96)
  near(p.energy, before - flight.repairCost)
  p.systems.engines = 0
  s.action('throttle', 1)
  advance(s, 1)
  assert.ok(p.vel.length() < flight.speed / 2)
  p.systems.drive = 0
  const impaired = s.cost()
  p.systems.drive = 100
  assert.ok(s.cost() < impaired)
})

test('navigation reserves cost once, aligns, charges and supports shortening warp', () => {
  const s = training(),
    p = s.player,
    destination = s.destination
  const quote = s.cost()
  assert.ok(s.action('jump'))
  assert.equal(s.jump.phase, 'align')
  assert.equal(s.action('jump'), false)
  near(1000 - p.energy, quote)
  advance(s, 0.7)
  assert.equal(s.jump.phase, 'charge')
  assert.ok(FORWARD.clone().applyQuaternion(p.q).dot(s.jump.dir) > 0.999)
  advance(s, 2.5)
  assert.equal(s.jump.phase, 'warp')
  s.action('skip')
  s.step(dt)
  assert.equal(s.sector, destination)
  assert.equal(s.stats.jumps, 1)
  near(s.stats.energy, quote)
})

test('a damaged route misses the beacon without stranding the pilot', () => {
  const s = training(),
    home = s.sector
  s.player.systems.navigation = 0
  jump(s)
  assert.ok(s.player.pos.z > 300)
  s.player.energy = 0
  s.action('destination', (home + 1) % 100)
  assert.equal(s.action('jump'), false)
  s.action('destination', home)
  assert.ok(s.action('jump'))
  assert.equal(s.jump.emergency, true)
  advance(s, 15)
  assert.equal(s.sector, home)
  assert.ok(s.player.energy > 0)
})

test('a relay loss increases cost, removes docking and follows advance warnings', () => {
  const s = new Simulation({ seed: 'Siege' }),
    home = s.sector
  const dest = s.destination,
    initial = s.cost(dest),
    station = s.station
  const fleet = s.galaxy.fleets.at(-1)
  fleet.sector = home - 1
  fleet.next = home
  fleet.eta = 2
  s.step(dt)
  assert.ok(station.threat)
  assert.ok(s.events.some((e) => e.text?.includes('approaching')))
  advance(s, 2)
  assert.equal(fleet.sector, home)
  assert.equal(s.enemies.length, fleet.ships.length)
  assert.ok(station.siege && station.hp > 99)
  s.action('dock')
  advance(s, 8)
  assert.ok(s.docked)
  advance(s, 120)
  assert.equal(station.hp, 0)
  assert.equal(s.docked, false)
  assert.equal(s.station, null)
  assert.ok(s.stats.lost >= 1)
  assert.ok(s.cost(dest) > initial)
})

test('outposts recover when a sector is defended', () => {
  const s = new Simulation({ seed: 'Rescue' })
  const fleet = s.galaxy.fleets[0]
  fleet.next = s.sector
  fleet.eta = dt
  advance(s, 5)
  assert.ok(s.station.hp < 100)
  const low = s.station.hp
  advance(s, 10, { track: true, fire: true })
  assert.equal(s.stats.fleets, 1)
  assert.equal(s.station.siege, false)
  assert.ok(s.station.hp > low)
})

test('manual docking checks speed and attitude then replenishes stores', () => {
  const s = training(),
    p = s.player
  p.pos.copy(s.station.pos).add(new Vector3(0, 0, 175))
  p.vel.set(0, 0, -100)
  s.step(dt)
  assert.equal(s.docked, false)
  p.q.setFromAxisAngle(new Vector3(0, 1, 0), Math.PI)
  advance(s, 0.7, { brake: true })
  assert.equal(s.docked, false)
  Object.assign(p, { hull: 55, shield: 21, energy: 35, special: 0, repairs: 0 })
  p.systems.shield = 0
  p.q.identity()
  s.step(dt)
  assert.ok(s.docked)
  assert.equal(p.energy, 1000)
  assert.equal(p.hull, 100)
  assert.equal(p.shield, 100)
  assert.equal(p.systems.shield, 100)
  assert.equal(p.special, 5)
  assert.equal(p.repairs, 3)
  s.step(dt, { thrust: 1 })
  assert.equal(s.docked, false)
})

test('assisted docking can find the bay from front, side or behind', () => {
  for (const offset of [
    [0, 0, -500],
    [510, 120, -600],
    [0, 340, 110],
    [0, 0, 800],
  ]) {
    const s = training()
    s.player.pos.copy(s.station.pos).add(new Vector3(...offset))
    s.action('dock')
    advance(s, 18)
    assert.ok(s.docked, 'failed approach from ' + offset)
    assert.equal(s.stats.docks, 1)
  }
})

test('strategy proceeds independently and can destroy every outpost', () => {
  const s = new Simulation({ seed: 'Outrun', difficulty: 2 })
  const old = s.galaxy.fleets.map((f) => f.sector)
  for (let i = 0; i < 50; i++) strategy(s, 1)
  assert.notDeepEqual(
    old,
    s.galaxy.fleets.map((f) => f.sector)
  )
  for (let i = 0; i < 900; i++) strategy(s, 1)
  assert.equal(s.stats.lost, 5)
  s.step(dt)
  assert.equal(s.result, 'defeat')
})

test('training requires combat, a return jump and a successful docking', () => {
  const s = training(),
    start = s.sector
  s.action('dock')
  advance(s, 7)
  assert.equal(s.result, null)
  jump(s)
  assert.ok(s.target && s.lead())
  s.action('nearest')
  advance(s, 3, { track: true, fire: true })
  assert.equal(s.stats.kills, 1)
  assert.equal(s.result, null)
  assert.equal(s.destination, start)
  jump(s)
  s.action('dock')
  advance(s, 8)
  assert.equal(s.result, 'victory')
})

test('serialized state resumes identically during jump and combat', () => {
  const s = new Simulation({ difficulty: 2, seed: 'Boreal' })
  s.action('destination', s.galaxy.fleets.at(-1).sector)
  s.action('jump')
  advance(s, 1.25)
  const r = Simulation.load(s.save())
  advance(s, 6)
  advance(r, 6)
  assert.equal(s.save(), r.save())
  advance(s, 0.35, { fire: true, track: true })
  assert.ok(s.shots.length > 0)
  const copy = Simulation.load(s.save())
  assert.ok(copy.shots[0].vel.isVector3 && copy.target.q.isQuaternion)
  advance(s, 9, { fire: true, track: true })
  advance(copy, 9, { fire: true, track: true })
  assert.equal(copy.save(), s.save())
  assert.throws(() => Simulation.load('{}'))
})

test('skirmish supports cycling, seekers, victory, defeat and fresh restart', () => {
  const s = new Simulation({ mode: 'skirmish' })
  const id = s.target.id
  s.action('cycle')
  assert.notEqual(s.target.id, id)
  s.action('nearest')
  assert.equal(s.target.id, id)
  s.step(dt, { special: true })
  assert.equal(s.player.special, 4)
  advance(s, 24, { fire: true, track: true })
  assert.equal(s.result, 'victory')
  assert.ok(s.report().score > 0)
  const restart = new Simulation({ mode: 'skirmish', difficulty: 3 })
  assert.equal(restart.stats.kills, 0)
  assert.equal(restart.player.special, 5)
  advance(restart, 180)
  assert.equal(restart.result, 'defeat')
  assert.equal(restart.player.hull, 0)
  const final = restart.save()
  advance(restart, 10, { boost: true })
  assert.equal(final, restart.save())
})
