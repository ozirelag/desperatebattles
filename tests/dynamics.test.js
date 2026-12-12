import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Vector3 } from 'three'
import { Game } from '../src/core/Game.js'
import { stock, performanceOf } from '../src/configuration/Design.js'
import { physics } from '../src/configuration/balance.js'
import { fly, FORWARD } from '../src/simulation/Flight.js'
import { Simulation } from '../src/simulation/Simulation.js'

const dt = 1 / 60
const fresh = () => new Simulation({ mode: 'training' })
function near(actual, expected, tolerance = 1e-7) {
  assert.ok(Math.abs(actual - expected) < tolerance, actual + ' vs ' + expected)
}
function flyFor(sim, t, controls, hz = 60) {
  for (let i = 0; i < t * hz; i++) fly(sim, 1 / hz, controls)
}

test('constant force produces the analytic displacement and velocity at multiple tick rates', () => {
  for (const hz of [30, 60, 120]) {
    const s = fresh(),
      p = s.player
    const a = physics.mainThrust / p.fit.mass
    s.action('setThrottle', 1)
    flyFor(s, 6, { advanced: true }, hz)
    near(p.vel.z, -a * 6)
    near(p.pos.z, -0.5 * a * 36)
    assert.ok(p.vel.length() > p.fit.boostSpeed)
    near(s.stats.energy, 6 * p.fit.thrustCost)
    s.action('setThrottle', 0)
    flyFor(s, 10, { advanced: true }, hz)
    near(p.pos.z, -0.5 * a * 36 - 10 * a * 6)
    near(s.stats.energy, 6 * p.fit.thrustCost)
  }
})
test('unassisted ship can face backward while coasting without rotating the velocity vector', () => {
  const s = fresh(),
    p = s.player
  p.vel.set(0, 0, -160)
  flyFor(s, 1.7, { advanced: true, yaw: 1 })
  flyFor(s, 0.3, { advanced: true })
  assert.ok(FORWARD.clone().applyQuaternion(p.q).z > 0.99)
  near(p.vel.z, -160)
  near(p.pos.x, 0)
  near(p.pos.z, -320)
  s.action('setThrottle', 1)
  flyFor(s, 0.25, { advanced: true })
  assert.ok(p.vel.z > -160 && p.vel.z < 0)
})
test('powered braking stops exactly without reversing or adding numerical drag', () => {
  const s = fresh(),
    p = s.player
  p.vel.set(150, -21, 610)
  const stop = p.vel.lengthSq() / (2 * p.fit.brakeAccel)
  const predicted = p.vel.clone().setLength(stop)
  flyFor(s, 3, { advanced: true, brake: true })
  near(p.vel.length(), 0)
  near(p.pos.distanceTo(predicted), 0)
  assert.ok(s.stats.energy > 0)
})
test('inertial rotation holds angular momentum through save/load and stops under countertorque', () => {
  const s = fresh()
  flyFor(s, 0.25, { advanced: true, freeSpin: true, roll: 1 })
  const speed = s.player.spin.z
  assert.ok(speed < 0)
  const saved = s.save()
  assert.ok(!('previousPos' in JSON.parse(saved).player))
  const copy = Simulation.load(saved)
  for (const sim of [s, copy]) {
    flyFor(sim, 3, { advanced: true, freeSpin: true })
    near(sim.player.spin.z, speed)
    near(sim.player.q.length(), 1)
    flyFor(sim, 0.5, { advanced: true, freeSpin: true, brake: true })
    near(sim.player.spin.length(), 0)
  }
  assert.equal(copy.save(), s.save())
  const old = JSON.parse(saved)
  delete old.player.spin
  near(Simulation.load(JSON.stringify(old)).player.spin.length(), 0)
})
test('propulsion, mass, damage and thrust allocation govern acceleration', () => {
  const fit = performanceOf(stock)
  const withArmor = performanceOf({ ...stock, hull: 'guardian', modules: { ...stock.modules, armor: 1 } })
  assert.ok(withArmor.mass > fit.mass && withArmor.inertia > fit.inertia)
  assert.ok(withArmor.acceleration < fit.acceleration)
  for (const [health, power, factor] of [
    [100, 'balanced', 1],
    [0, 'balanced', 0.38],
    [100, 'engines', 1.45],
  ]) {
    const s = fresh()
    s.player.systems.engines = health
    s.player.power = power
    s.action('setThrottle', 1)
    flyFor(s, 1, { advanced: true })
    near(s.player.vel.length(), fit.acceleration * factor)
  }
  const s = fresh()
  s.player.energy = 0
  s.action('setThrottle', 1)
  fly(s, dt, { advanced: true, yaw: 1 })
  near(s.player.vel.length(), 0)
  near(s.player.spin.length(), 0)
})
test('opening an instrument never turns on unwanted flight assistance', () => {
  const sim = fresh()
  sim.player.vel.copy(new Vector3(36, -122, 71))
  sim.player.spin.set(0, 0.6, 0)
  const game = {
    sim,
    inFlight: false,
    settings: { advanced: true, freeSpin: true },
    audio: { event() {} },
    renderer: { event() {} },
    notify() {},
  }
  for (const view of ['map', 'scanner', 'engineering', 'tactical']) {
    game.view = view
    Game.prototype.simulate.call(game)
    near(sim.player.vel.x, 36)
    near(sim.player.vel.y, -122)
    near(sim.player.spin.y, 0.6)
  }
})
