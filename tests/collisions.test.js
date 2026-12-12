import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Vector3 } from 'three'
import { resolveCollision, resolveSectorCollisions } from '../src/simulation/Collisions.js'
import { hurt } from '../src/simulation/Flight.js'
import { enter } from '../src/simulation/Galaxy.js'
import { Simulation } from '../src/simulation/Simulation.js'

const dt = 1 / 60
const body = (x, velocity = 0) => ({
  radius: 14,
  pos: new Vector3(x, 0, 0),
  vel: new Vector3(velocity, 0, 0),
})
const scene = () => new Simulation({ mode: 'training', seed: 'GRAVITY' })
const near = (actual, expected) =>
  assert.ok(Math.abs(actual - expected) < 1e-7, actual + ' differs from ' + expected)

function move(s, from, to) {
  s.player.previousPos = new Vector3(from, 0, 0)
  s.player.pos.set(to, 0, 0)
  s.player.vel.set((to - from) / dt, 0, 0)
}

test('a complete asteroid crossing rebounds on the entry side and hits the correct shield', () => {
  const s = scene()
  move(s, -150, 150)
  resolveCollision(s, { pos: new Vector3(), radius: 14 }, hurt)
  near(s.player.pos.x, -20)
  near(s.player.vel.x, -18000 * 0.42)
  near(s.player.hitDir.x, 1)
  near(s.stats.damage, 30)
  near(s.player.shield, 70)
})

test('glancing contact keeps tangential velocity and charges only the normal impact speed', () => {
  const s = scene()
  const p = s.player
  move(s, -18, -18 + 250 * dt)
  p.previousPos.y = p.pos.y = 12
  resolveCollision(s, body(0), hurt)
  near(p.pos.x, -16)
  near(p.pos.y, 12)
  near(p.vel.dot(new Vector3(0.6, 0.8, 0)), 150)
  near(p.vel.dot(new Vector3(-0.8, 0.6, 0)), 0.42 * 200)
  near(s.stats.damage, 200 * 0.085)
})

test('a tangent, a near miss and a short approach leave the trajectory unchanged', () => {
  for (const [y, end] of [
    [20, 100],
    [20.001, 100],
    [0, -20.001],
  ]) {
    const s = scene()
    move(s, -100, end)
    s.player.previousPos.y = s.player.pos.y = y
    resolveCollision(s, body(0), hurt)
    near(s.player.pos.x, end)
    near(s.player.pos.y, y)
    near(s.player.vel.x, (end + 100) / dt)
    near(s.stats.damage, 0)
  }
})

test('contact at rest separates overlapping hulls and relative velocity controls the damage cooldown', () => {
  const s = scene()
  const p = s.player
  p.previousPos = null
  resolveCollision(s, body(0), hurt)
  near(p.pos.length(), 20)
  near(s.stats.damage, 0)
  for (const [time, closing, damage] of [
    [0, 0, 0],
    [0, 35, 0],
    [0, 100, 8.5],
    [0.99, 100, 8.5],
    [1, 100, 17],
  ]) {
    s.time = time
    p.pos.set(-19, 0, 0)
    p.vel.set(300 + closing, 0, 0)
    resolveCollision(s, body(0, 300), hurt)
    near(p.pos.x, -20)
    near(p.vel.x, 300 - closing * 0.42)
    near(s.stats.damage, damage)
  }
})

test('a moving enemy can cross a stationary player and hit from the correct bearing', () => {
  const s = scene()
  move(s, 0, 0)
  const enemy = body(50, 6000)
  s.enemies.push(enemy)
  resolveSectorCollisions(s, dt, hurt)
  near(s.player.hitDir.x, -1)
  near(s.player.vel.x, 6000 * 1.42)
  near(s.player.pos.x, 70 * 1.42)
  near(enemy.vel.x, 6000)
  near(enemy.pos.x, 50)
})

test('the earliest contact wins regardless of the order of the asteroids and enemy ships', () => {
  const s = scene()
  move(s, -100, 100)
  s.enemies.push(body(50))
  s.rocks.push(body(0), body(-30))
  resolveSectorCollisions(s, dt, hurt)
  near(s.player.pos.x, -50 - 150 * 0.42)
  near(s.player.vel.x, -12000 * 0.42)
  near(s.stats.damage, 30)
})

test('the reflected path can hit a second surface in the same step without a second damage charge', () => {
  const s = scene()
  move(s, 0, 200)
  s.rocks.push(body(-50), body(50))
  resolveSectorCollisions(s, dt, hurt)
  near(s.player.pos.x, -30 + (170 * 0.42 - 60) * 0.42)
  near(s.player.vel.x, 12000 * 0.42 ** 2)
  near(s.stats.damage, 30)
})

test('sector entry discards the old local path before checking the new sector', () => {
  const s = scene()
  move(s, -500, -450)
  enter(s, s.sector)
  assert.equal(s.player.previousPos, null)
  s.rocks.push(body(-250))
  resolveSectorCollisions(s, dt, hurt)
  near(s.player.pos.length(), 0)
  near(s.player.vel.length(), 0)
  near(s.stats.damage, 0)
})

test('simulation steps cannot tunnel through rocks, ships or a relay at high speed', () => {
  for (const obstacle of ['rock', 'ship', 'relay', 'departure']) {
    const s = new Simulation({ mode: obstacle === 'ship' ? 'skirmish' : 'training', seed: 'IMPACT' })
    if (obstacle === 'rock') s.rocks.push({ radius: 14, pos: new Vector3(0, 0, -120) })
    if (obstacle === 'ship') {
      s.enemies.length = 1
      s.enemies[0].pos.set(0, 0, -120)
    }
    if (obstacle === 'departure') assert.ok(s.action('jump'))
    s.player.vel.z = -90000
    s.step(dt, { advanced: true })
    assert.ok(s.player.vel.z > 0, obstacle + ' should reverse forward velocity')
    assert.ok(s.player.pos.z > (['rock', 'ship'].includes(obstacle) ? -120 : -780), obstacle)
    near(s.stats.damage, 30)
  }
})
