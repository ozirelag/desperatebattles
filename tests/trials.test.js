import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Vector3 } from 'three'
import { presets, stock } from '../src/configuration/Design.js'
import { hurt } from '../src/simulation/Flight.js'
import { faceIndex } from '../src/simulation/Shields.js'
import { challenges, makeTrial, runBenchmarks } from '../src/simulation/Trials.js'

test('trials are isolated skirmishes with deterministic fleets and bearings', () => {
  assert.equal(challenges.length, 4)
  const bearings = [[0], [0, 4, 5], [0, 1], [0, 2, 3]]
  const seeds = new Set()
  for (const [i, challenge] of challenges.entries()) {
    assert.ok(challenge.name && challenge.description)
    const s = makeTrial(presets[1], i)
    const twin = makeTrial(presets[1], i)
    assert.equal(s.mode, 'skirmish')
    assert.equal(s.difficulty, 3)
    assert.equal(s.galaxy.fleets.length, 1)
    assert.equal(s.enemies.length, 5)
    assert.deepEqual(
      s.enemies.map((e) => e.id),
      s.galaxy.fleets[0].ships.map((e) => e.id)
    )
    assert.deepEqual([...new Set(s.enemies.map((e) => faceIndex(s.player, e.pos)))].sort(), bearings[i])
    assert.deepEqual(s.design, presets[1])
    assert.equal(s.save(), twin.save())
    seeds.add(s.seed)
    assert.equal(s.action('jump'), false)
    for (let frame = 0; frame < 125; frame++) s.step(1 / 60, { fire: true, track: true })
    assert.ok(s.stats.shots > 0)
    assert.ok(s.stats.damage > 0)
    assert.equal(twin.time, 0)
    assert.equal(twin.stats.shots, 0)
  }
  assert.equal(seeds.size, challenges.length)
  for (const i of [-1, 4, '0', 1.25]) assert.throws(() => makeTrial(stock, i), RangeError)
})

test('first breach records the first hull loss, including with shields offline', () => {
  const s = makeTrial(stock, 0)
  hurt(s, 5, new Vector3(0, 0, -1))
  assert.equal(s.stats.firstBreach, null)
  s.step(1 / 60)
  s.action('shield')
  hurt(s, 3, new Vector3(-1, 0, 0))
  s.step(1 / 60)
  hurt(s, 12, new Vector3(0, 0, 1))
  assert.deepEqual(s.stats.firstBreach, { time: 1 / 60, face: 2 })
  assert.deepEqual(s.stats.absorbed, [5, 0, 0, 0, 0, 0])
  assert.deepEqual(s.stats.leaks, [0, 12, 3, 0, 0, 0])
})

test('benchmark runs are repeatable and charge victories for energy spent', () => {
  const design = structuredClone(stock)
  const first = runBenchmarks(design)
  assert.deepEqual(first, runBenchmarks(design))
  assert.deepEqual(design, stock)
  assert.deepEqual(
    first.slice(0, 3).map((r) => r.score),
    [1857, 1781, 400]
  )
  assert.deepEqual(
    first.map((r) => r.name),
    challenges.map((c) => c.name)
  )
  assert.ok(first.some((r) => !r.won && r.hull === 0))
  assert.ok(first.some((r) => r.won && r.hull < 100))
  for (const row of first) {
    assert.ok(row.time > 0 && row.time <= 60)
    assert.ok(row.energy > 0 && row.reserveSpent > 0)
    assert.equal(row.absorbed.length, 6)
    assert.equal(row.leaks.length, 6)
    assert.equal(Math.round(100 - row.leaks.reduce((a, b) => a + b)), row.hull)
    assert.ok(row.absorbed.reduce((a, b) => a + b) >= row.reserveSpent)
    assert.ok(row.firstBreach.time > 0 && row.firstBreach.time <= row.time)
    assert.ok(row.leaks[row.firstBreach.face] > 0)
    assert.equal(row.time, Number(row.time.toFixed(1)))
    for (const key of ['energy', 'score', 'reserveSpent', 'kills', 'hull'])
      assert.ok(Number.isInteger(row[key]))
    const bonus = row.won ? 1000 + 5 * row.hull + 10 * (60 - row.time) - row.energy : 0
    // The score uses unrounded values. Public values have already been rounded.
    assert.ok(Math.abs(row.score - row.kills * 100 - bonus) <= 4)
  }
  assert.ok(runBenchmarks(presets[2]).every((r) => r.won))
})

test('the same hull benefits from distinct shield layouts for each challenge', () => {
  const evaluate = (faces) => runBenchmarks({ ...stock, faces })
  const front = evaluate([40, 8, 2, 2, 8, 8, 32])
  const rear = evaluate([8, 40, 2, 2, 8, 8, 32])
  const vertical = evaluate([8, 4, 2, 2, 26, 26, 32])
  assert.ok(front[0].score > Math.max(rear[0].score, vertical[0].score))
  assert.ok(vertical[1].score > Math.max(front[1].score, rear[1].score))
  assert.ok(rear[2].score > Math.max(front[2].score, vertical[2].score))
})
