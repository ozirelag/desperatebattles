import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Scene } from 'three'
import { Simulation } from '../src/simulation/Simulation.js'
import { Effects } from '../src/rendering/Effects.js'
import { bindings } from '../src/core/Input.js'
import { Game } from '../src/core/Game.js'

const settings = { quality: 'medium', flashes: true, bloom: true }
test('row and keypad set absolute thrust in flight only and respect remaps', () => {
  const game = Object.create(Game.prototype)
  game.audio = { unlock() {}, event() {} }
  game.input = { held: new Set(), tap() {} }
  game.settings = { keys: { ...bindings } }
  game.sim = new Simulation()
  game.screen = 'play'
  game.view = 'flight'
  const p = game.sim.player
  for (const group of ['Digit', 'Numpad'])
    for (let i = 9; i >= 0; i--) {
      const expected = i === 9 ? 1 : i / 10
      game.key(group + i, {})
      game.key(group + i, {})
      assert.equal(p.throttle, expected)
    }
  game.settings.keys.fire = 'Digit5'
  game.key('Digit5', {})
  assert.equal(p.throttle, 0)
  game.view = 'map'
  game.key('Digit7', {})
  assert.equal(p.throttle, 0)
  game.view = 'flight'
  game.sim.action('dock')
  game.key('Digit9', {})
  assert.equal(p.throttle, 0)
  game.sim.action('dock')
  game.sim.action('jump')
  game.key('Digit9', {})
  assert.equal(p.throttle, 0)
})
test('velocity field clears at rest and follows momentum in both directions', () => {
  const s = new Simulation()
  const fx = new Effects(new Scene())
  for (const v of [0, 205, -82, 0]) {
    s.player.vel.z = v
    fx.update(s, 0, settings, s.time)
    assert.equal(fx.travel.grains.visible, v !== 0)
    assert.equal(fx.travel.u.velocity.value.z, v)
  }
})
test('beam and photon visuals track live shots and fragments expire after victory', () => {
  const s = new Simulation({ mode: 'skirmish', difficulty: 0, seed: 'FIRE' })
  const fx = new Effects(new Scene())
  s.step(1 / 60, { fire: true, special: true })
  fx.update(s, 0, settings, s.time)
  assert.equal(fx.trails.mesh.geometry.instanceCount, 2)
  assert.equal(fx.flare.mesh.visible, true)
  let impacts = 0
  for (let i = 0; i < 300 && !s.result; i++) {
    s.step(1 / 60, { special: true, track: true })
    for (const e of s.events.splice(0)) {
      if (e.type === 'torpedoImpact') impacts++
      fx.event(e, s.time)
    }
    fx.update(s, 0, settings, s.time)
  }
  assert.equal(s.result, 'victory')
  assert.equal(impacts, 2)
  assert.ok(fx.breakup.active[0].shards.length >= 4)
  fx.update(s, 0, settings, s.time + 0.3)
  assert.ok(fx.smoke.mesh.visible)
  for (const mesh of fx.breakup.active[0].group.children)
    assert.ok(mesh.position.toArray().every(Number.isFinite))
  fx.update(s, 0, settings, s.time + 4)
  assert.equal(fx.breakup.active.length, 0)
  assert.equal(fx.flare.mesh.visible, false)
  assert.equal(fx.smoke.mesh.visible, false)
  assert.equal(fx.trails.mesh.visible, false)
})
