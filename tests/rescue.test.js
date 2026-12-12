import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Vector3 } from 'three'
import { presets, stock } from '../src/configuration/Design.js'
import { Simulation } from '../src/simulation/Simulation.js'
import { makeTrial, runBenchmarks } from '../src/simulation/Trials.js'

const dt = 1 / 60
const fight = { fire: true, special: true, track: true }

test('Orison is solid and refuses assisted and manual service during Last Signal', () => {
  const s = makeTrial(stock, 3)
  const { station, player } = s
  assert.deepEqual(s.rescue, { name: 'Orison', deadline: 18 })
  assert.equal(station.hp, 100)
  assert.ok(station.siege && station.threat)
  assert.equal(s.action('dock'), false)
  assert.match(s.events.at(-1).text, /docking offline/)
  assert.equal(s.docking, false)
  player.hull = 70
  player.pos.copy(station.pos)
  player.pos.z += station.radius + 20
  s.step(dt)
  assert.equal(s.docked, false)
  assert.equal(player.hull, 70)
  player.pos.copy(station.pos)
  s.step(dt)
  assert.ok(player.pos.distanceTo(station.pos) > station.radius)
  assert.equal(s.stats.docks, 0)
  assert.equal(s.action('refit', presets[1]), false)
  assert.equal(s.action('jump'), false)
})

test('a pilot who flees survives the battle but loses the relay exactly at the deadline', () => {
  const s = makeTrial(stock, 3)
  const { deadline } = s.rescue
  s.action('setThrottle', 1)
  for (let tick = 1; tick < 60 * deadline; tick++) {
    s.step(dt, { boost: true })
    assert.equal(s.result, null)
    assert.ok(Math.abs(s.station.hp - 100 * (1 - tick / (60 * deadline))) < 1e-8)
  }
  assert.equal(s.events.filter((e) => e.text?.includes('five seconds remaining')).length, 1)
  s.step(dt)
  assert.equal(s.result, 'defeat')
  assert.ok(s.player.hull > 0)
  assert.equal(s.time, deadline)
  assert.equal(s.current.station.hp, 0)
  assert.equal(s.station, null)
  assert.equal(s.report().saved, 0)
  assert.equal(s.stats.lost, 1)
  assert.deepEqual(s.events.at(-2).pos, s.current.station.pos)
  assert.equal(s.events.at(-2).type, 'explosion')
  assert.equal(s.events.at(-1).type, 'defeat')
  const end = s.save()
  s.step(dt, fight)
  assert.equal(s.save(), end)
})

test('the last shot has to land strictly before the relay fails', () => {
  function lastShot(ticksLeft) {
    const s = makeTrial(stock, 3)
    s.enemies.length = 1
    s.galaxy.fleets[0].ships.length = 1
    s.time = s.rescue.deadline - ticksLeft * dt
    s.shots.push({
      pos: s.target.pos.clone(),
      vel: new Vector3(0, 0, -950),
      friendly: true,
      damage: s.target.hp,
      life: 1,
    })
    s.step(dt)
    return s
  }
  assert.equal(lastShot(1).result, 'defeat')
  assert.equal(lastShot(2).result, 'victory')
})

test('all preset ships can clear the siege manually and in benchmarks', () => {
  for (const design of presets) {
    const s = makeTrial(design, 3)
    for (let frame = 0; frame < 60 * s.rescue.deadline && !s.result; frame++) s.step(dt, fight)
    assert.equal(s.result, 'victory')
    assert.equal(s.stats.kills, 5)
    assert.equal(s.report().saved, 1)
    assert.equal(s.stats.lost, 0)
    assert.equal(s.station.siege, false)
    assert.equal(s.station.threat, false)
    assert.equal(s.station.drain, 0)
    assert.ok(s.station.hp > 0 && s.station.hp < 100)
    const runs = runBenchmarks(design)
    assert.ok(runs.slice(0, 3).every((r) => !('relayHp' in r)))
    const r = runs[3]
    assert.ok(r.won && r.relayHp > 0 && r.reliefTime < r.deadline)
    assert.equal(r.deadline, s.rescue.deadline)
    assert.equal(r.reliefTime, r.time)
  }
})

test('an empty hull runs out of time and receives only points for its kills', () => {
  const modules = Object.fromEntries(Object.keys(stock.modules).map((key) => [key, 0]))
  const run = runBenchmarks({ ...presets[2], modules })[3]
  assert.equal(run.won, false)
  assert.equal(run.reliefTime, null)
  assert.equal(run.time, run.deadline)
  assert.ok(run.hull > 0)
  assert.equal(run.relayHp, 0)
  assert.equal(run.score, 100 * run.kills)
})

test('a narrow win is never rounded up to the deadline', () => {
  const modules = Object.fromEntries(Object.keys(stock.modules).map((key) => [key, 0]))
  Object.assign(modules, { armor: 3, thrusters: 4, beam: 1 })
  const run = runBenchmarks({ ...presets[1], modules })[3]
  assert.equal(run.won, true)
  assert.equal(run.relayHp, 1)
  assert.ok(run.reliefTime < run.deadline)
  assert.equal(run.time, run.reliefTime)
})

test('trial snapshots resume deterministically and do not alter normal flight records', () => {
  const s = makeTrial(stock, 3)
  for (let i = 0; i < 360; i++) s.step(dt, fight)
  assert.ok(s.stats.firstBreach)
  const resumed = Simulation.load(s.save())
  for (let i = 0; i < 900; i++) {
    s.step(dt, fight)
    resumed.step(dt, fight)
  }
  assert.equal(resumed.result, 'victory')
  assert.equal(resumed.save(), s.save())
  for (const mode of ['skirmish', 'campaign', 'training']) {
    const normal = Simulation.load(new Simulation({ mode }).save())
    assert.equal(normal.rescue, undefined)
    assert.equal(normal.stats.firstBreach, undefined)
    if (mode === 'skirmish') assert.equal(normal.station, null)
    else {
      assert.ok(normal.action('dock'))
      assert.equal(normal.docking, true)
    }
  }
})
