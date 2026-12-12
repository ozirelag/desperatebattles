import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Vector3 } from 'three'
import { Simulation } from '../src/simulation/Simulation.js'
import { docking, jump } from '../src/simulation/Navigation.js'
import { physics, travel } from '../src/configuration/balance.js'

test('jump alignment brakes the full velocity vector over the same distance at different step sizes', () => {
  for (const dt of [1 / 30, 1 / 60, 1 / 120]) {
    const s = new Simulation({ mode: 'training' })
    const p = s.player
    p.pos.set(12, 33, -21)
    p.vel.set(3, 4, 12).setLength(791.25)
    p.spin.set(0.24, -0.1, 0.8)
    p.systems.navigation = 40
    const drift = p.vel.clone()
    const stop = p.pos.clone().addScaledVector(drift, drift.length() / (2 * p.fit.brakeAccel))
    assert.ok(s.action('jump'))
    assert.equal(p.spin.length(), 0)
    assert.deepEqual(p.vel, drift)

    for (let i = 0; i < 6 / dt && s.jump.phase !== 'warp'; i++) {
      const from = p.pos.clone()
      const velocity = p.vel.clone()
      jump(s, dt, { track: true })
      assert.deepEqual(p.previousPos, from)
      assert.ok(velocity.distanceTo(p.vel) <= p.fit.brakeAccel * dt + 1e-8)
      assert.ok(drift.dot(p.vel) >= 0)
    }
    assert.equal(s.jump.phase, 'warp')
    assert.equal(p.vel.length(), 0)
    assert.ok(p.pos.distanceTo(stop) < 1e-8)
    assert.ok(s.action('skip'))
    jump(s, dt)
    assert.equal(s.jump, null)
    assert.ok(p.pos.z > 0)
    assert.deepEqual(p.previousPos, p.pos, 'arrival drift starts a new collision path')
  }
})

test('extreme drift and damaged thrusters cannot strand a ship or stall emergency tow', () => {
  for (const tow of [false, true]) {
    const s = new Simulation()
    const p = s.player
    const dt = 1 / 60
    p.vel.set(20000, 0, 0)
    p.systems.drive = p.systems.thrusters = 0
    if (tow) {
      p.energy = 0
      s.action('destination', s.galaxy.sectors.find((tile) => tile.station && tile.id !== s.sector).id)
    }
    const to = s.destination
    assert.ok(s.action('jump'))
    assert.equal(s.jump.emergency, tow)
    for (let tick = 0; tick < 18 / dt && s.jump; tick++) {
      const before = p.vel.clone()
      jump(s, dt)
      if (s.jump) assert.ok(before.distanceTo(p.vel) <= p.fit.brakeAccel * dt + 1e-8)
    }
    assert.equal(s.sector, to)
    assert.equal(s.stats.jumps, 1)
    assert.equal(p.vel.length(), 0)
  }
})

test('automatic approach shares thrust between turning and braking, including fast broadside passes', () => {
  for (const [offset, velocity] of [
    [
      [0, 0, 780],
      [0, 0, 0],
    ],
    [
      [0, 0, -500],
      [0, 0, 0],
    ],
    [
      [0, 340, 110],
      [0, -45, 35],
    ],
    [
      [990, 0, 990],
      [-425, 0, 0],
    ],
  ]) {
    const s = new Simulation({ mode: 'training' })
    const p = s.player
    const dt = 1 / 60
    p.pos.copy(s.station.pos).add(new Vector3(...offset))
    p.vel.set(...velocity)
    p.spin.set(0.1, -0.2, 0.5)
    assert.ok(s.action('dock'))
    assert.equal(p.spin.length(), 0)
    assert.deepEqual(p.vel.toArray(), velocity)
    for (let i = 0; i < 16 / dt && !s.docked; i++) {
      const from = p.pos.clone()
      const before = p.vel.clone()
      docking(s, dt)
      assert.ok(before.distanceTo(p.vel) <= physics.dockingAccel * dt + 1e-8)
      assert.ok(p.pos.distanceTo(s.station.pos) > s.station.radius + 6)
      if (s.docked) {
        assert.ok(from.distanceTo(s.station.pos) <= s.station.radius + travel.dockingMargin)
        assert.deepEqual(p.previousPos, p.pos, 'service transfers the ship to its launch berth')
      } else {
        assert.deepEqual(p.previousPos, from)
        const expected = from.addScaledVector(before, dt / 2).addScaledVector(p.vel, dt / 2)
        assert.ok(p.pos.distanceTo(expected) < 1e-8)
      }
    }
    assert.equal(s.stats.docks, 1)
    assert.equal(p.vel.length(), 0)
  }
})

test('docking steers around a crossing ship and cancellation keeps the acquired velocity', () => {
  const approach = (lateral) => {
    const s = new Simulation({ mode: 'training' })
    s.action('dock')
    s.enemies.push({ pos: new Vector3(80, 0, -120), vel: new Vector3(lateral, 0, 0), radius: 14 })
    docking(s, 1 / 60)
    const velocity = s.player.vel.clone()
    s.action('dock')
    assert.equal(s.docking, false)
    assert.deepEqual(s.player.vel, velocity)
    return velocity
  }
  assert.ok(approach(-180).x < 0)
  assert.equal(approach(180).x, 0)
})

test('saving a turning approach preserves the flight path through service and release', () => {
  const s = new Simulation()
  s.player.pos.copy(s.station.pos).add(new Vector3(430, 120, -570))
  s.player.vel.set(55, -10, 40)
  s.action('dock')
  for (let i = 0; i < 90; i++) s.step(1 / 60)
  const restored = Simulation.load(s.save())
  for (let i = 0; i < 900 && !s.docked; i++) {
    s.step(1 / 60)
    restored.step(1 / 60)
    assert.deepEqual(restored.player.pos, s.player.pos)
    assert.deepEqual(restored.player.vel, s.player.vel)
  }
  assert.ok(s.docked && restored.docked)
  restored.action('dock')
  restored.step(1 / 60)
  assert.equal(restored.docked, false)
})
