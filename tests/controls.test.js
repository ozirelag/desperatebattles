import { test } from 'node:test'
import assert from 'node:assert/strict'
import { bindings, Input, keyCap } from '../src/core/Input.js'
import { settings, store } from '../src/persistence/Store.js'
import { Simulation } from '../src/simulation/Simulation.js'
import { guide, Instructor } from '../src/ui/Guide.js'
import { briefing } from '../src/ui/Menu.js'
import { consoles, updateConsole } from '../src/ui/Console.js'
import { hurt } from '../src/simulation/Flight.js'
import { flight } from '../src/configuration/balance.js'

test('Space fires repeated pulses without braking, Z stops thrust and M fires a torpedo', () => {
  const input = Object.create(Input.prototype)
  input.game = { settings: { keys: bindings, deadzone: 0.15, sensitivity: 1 } }
  input.held = new Set()
  input.clear()
  const s = new Simulation({ mode: 'skirmish' })
  s.action('throttle', 0.5)
  input.held.add('Space')
  for (let i = 0; i < 20; i++) s.step(1 / 60, input.sample())
  assert.ok(s.stats.shots > 1)
  assert.equal(s.player.throttle, 0.5)
  const count = s.stats.shots
  input.clear()
  input.held.add('KeyZ')
  for (let i = 0; i < 20; i++) s.step(1 / 60, input.sample())
  assert.equal(s.stats.shots, count)
  assert.equal(s.player.throttle, 0)
  input.clear()
  input.held.add('KeyM')
  s.step(1 / 60, input.sample())
  assert.equal(s.player.special, 4)
  assert.ok(s.shots.some((s) => s.special))
})

test('saved original defaults upgrade once and custom keys survive reload', () => {
  const data = new Map()
  globalThis.localStorage = { getItem: (k) => data.get(k), setItem: (k, v) => data.set(k, v) }
  globalThis.matchMedia = () => ({ matches: false })
  try {
    const oldKeys = { ...bindings, fire: 'KeyZ', brake: 'Space', track: 'KeyU' }
    store('options', { keys: oldKeys, music: 0.1 })
    const cfg = settings()
    assert.equal(cfg.keys.fire, 'Space')
    assert.equal(cfg.keys.brake, 'KeyZ')
    assert.equal(cfg.keys.track, 'KeyU')
    assert.equal(cfg.music, 0.1)

    // A deliberate swap back to the former defaults must persist too.
    store('options', { ...cfg, keys: oldKeys })
    assert.deepEqual(settings().keys, oldKeys)
    const remap = { ...oldKeys, fire: 'KeyI' }
    store('options', { keys: remap })
    assert.deepEqual(settings().keys, remap)
  } finally {
    delete globalThis.localStorage
    delete globalThis.matchMedia
  }
})

test('briefing, guide and instructor describe the active remapped beam and torpedo actions', () => {
  const keys = { ...bindings, fire: 'KeyI', special: 'KeyU', brake: 'KeyO' }
  const caps = Object.fromEntries(Object.entries(keys).map(([k, code]) => [k, keyCap(code)]))
  const s = new Simulation({ mode: 'skirmish' })
  for (const text of [briefing('skirmish', 1, 'ONE', false, caps), guide('manual', { keys })]) {
    assert.match(text, /I or left click/)
    assert.match(text, /U or right click/)
    assert.match(text, /O to brake/)
  }
  const prompt = new Instructor(s).text(s, caps)
  assert.match(prompt, /I or left click/)
  assert.match(prompt, /U or right click/)
})

test('Engineering reports shield state, retained charge and recovery after reactivation', () => {
  const s = new Simulation({ mode: 'training' })
  const p = s.player
  assert.equal(bindings.shield, 'KeyB')
  assert.match(consoles('engineering', s, { shield: 'I' }), /data-id="shield".*Deactivate shields.*\[I\]/)
  const controls = new Map()
  const ui = {
    querySelectorAll: () => [],
    querySelector(key) {
      if (!controls.has(key)) controls.set(key, { nextElementSibling: {} })
      return controls.get(key)
    },
  }
  const status = () => {
    updateConsole('engineering', s, ui)
    return ui.querySelector('#shield-status').textContent
  }
  const source = s.station.pos
  hurt(s, 20, source)
  assert.match(status(), /Online · 80% · Regen in/)
  s.action('shield')
  s.action('power', 'shields')
  assert.match(status(), /Off · 80% stored/)
  assert.equal(ui.querySelector('#shield-action').textContent, 'Activate shields')
  hurt(s, 10, source)
  assert.equal(p.hull, 90)
  for (let i = 0; i < (flight.regenDelay + 1) * 60; i++) s.step(1 / 60)
  assert.equal(p.shield, 80)
  assert.equal(p.energy, 1000)
  s.action('shield')
  s.step(1 / 60)
  assert.match(status(), /Online · 80% · \+.*%\/s/)
  assert.equal(ui.querySelector('#shield-action').textContent, 'Deactivate shields')
  assert.ok(p.shield > 80)
  assert.ok(p.energy < 1000)
  hurt(s, 5, source)
  assert.equal(p.hull, 90)
  assert.ok(p.shield < 80)
})
