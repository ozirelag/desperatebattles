import test from 'node:test'
import assert from 'node:assert/strict'
import { Game } from '../src/core/Game.js'
import { Simulation } from '../src/simulation/Simulation.js'
import { stock, presets, normalizeDesign } from '../src/configuration/Design.js'
import { bindings } from '../src/core/Input.js'
import { selectedDesign } from '../src/persistence/Blueprints.js'
import { read, store, settings } from '../src/persistence/Store.js'
import { briefing, home } from '../src/ui/Menu.js'

function harness(t) {
  const data = new Map()
  const fields = { seed: { value: 'STARDUST' } }
  const old = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: (k) => data.get(k),
      setItem: (k, v) => data.set(k, v),
      removeItem: (k) => data.delete(k),
    },
  })
  globalThis.matchMedia = () => ({ matches: false })
  globalThis.document = { getElementById: (id) => (fields[id] ??= { classList: { toggle() {} } }) }
  t.after(() => {
    if (old) Object.defineProperty(globalThis, 'localStorage', old)
    else delete globalThis.localStorage
    delete globalThis.matchMedia
    delete globalThis.document
  })
  return Object.assign(Object.create(Game.prototype), {
    input: { release() {}, held: new Set(), tap() {} },
    audio: { event() {}, unlock() {} },
    renderer: { setHero() {} },
    settings: settings(),
    ui: {},
    diff: 2,
    active: stock,
    showYard(ctx) {
      this.show('yard')
      this.yard = { ctx, dispose() {}, action: (op) => this.leaveYard(op) }
    },
  })
}
test('Shipyard selections launch with a preserved seed and fit, Training and Continue stay independent', (t) => {
  const game = harness(t)
  game.menu()
  game.activate('campaign')
  game.activate('shipyard')
  game.yard.ctx.draft = normalizeDesign(presets[2])
  game.activate('apply')
  assert.equal(game.screen, 'brief')
  assert.match(game.ui.innerHTML, /STARDUST/)
  assert.match(game.ui.innerHTML, /Solstice/)
  game.activate('launch')
  assert.equal(game.sim.seed, 'STARDUST')
  assert.deepEqual(game.sim.design, presets[2])
  assert.equal(game.sim.difficulty, 2)
  assert.deepEqual(selectedDesign(), game.sim.design)
  game.menu()
  game.activate('shipyard')
  game.yard.ctx.draft = normalizeDesign(presets[1])
  game.activate('apply')
  game.activate('training')
  assert.deepEqual(game.sim.design, stock)
  game.menu()
  game.activate('continue')
  assert.deepEqual(game.sim.design, presets[2])
  game.menu()
  game.activate('skirmish')
  game.activate('launch')
  assert.deepEqual(game.sim.design, presets[1])
})
test('docked trial, restart, debrief and return preserve the campaign until refit', (t) => {
  const g = harness(t)
  const s = new Simulation({ seed: 'DEEP SKY' })
  g.start(s)
  g.command('refit')
  assert.equal(g.live, true)
  s.action('dock')
  for (let i = 0; i < 3000 && !s.docked; i++) s.step(1 / 60)
  assert.ok(s.canRefit)
  g.key('KeyI', {})
  assert.equal(s.player.priority, 'approach')
  g.activate('priority-escape')
  assert.equal(s.player.priority, 'escape')
  s.player.faces[0] -= 7
  g.activate('reinforce-0')
  assert.equal(s.player.faces[0], 18)
  g.key('KeyY', {})
  const frozen = read('save')
  assert.equal(s.save(), frozen)
  const draft = (g.yard.ctx.draft = normalizeDesign(presets[1]))
  g.yard.ctx.trial = 2
  g.activate('trial')
  const initial = g.sim.save()
  g.sim.step(1 / 60)
  g.pause()
  assert.match(g.ui.innerHTML, /Back to Shipyard/)
  g.activate('restart')
  assert.equal(g.sim.save(), initial)
  g.sim.result = 'defeat'
  g.finish()
  assert.match(g.ui.innerHTML, /Unranked test flight/)
  assert.equal(read('scores'), null)
  g.back()
  assert.equal(g.yard.ctx.draft, draft)
  assert.equal(g.sim, s)
  assert.equal(g.sim.save(), frozen)
  assert.equal(read('save'), frozen)
  g.activate('apply')
  assert.equal(g.sim.docked, true)
  assert.deepEqual(Simulation.load(read('save')).design, draft)
  assert.deepEqual(selectedDesign(), draft)
})
test('legacy I and Y remaps retain precedence over new shortcuts and names stay escaped', (t) => {
  const g = harness(t)
  const keys = { ...bindings, fire: 'KeyI', cycle: 'KeyY' }
  delete keys.priority
  delete keys.refit
  store('options', { keys })
  const migrated = settings().keys
  assert.equal(migrated.fire, 'KeyI')
  assert.equal(migrated.cycle, 'KeyY')
  assert.equal(new Set(Object.values(migrated)).size, Object.keys(bindings).length)
  const design = { ...stock, name: 'A & "B"' }
  for (const text of [
    home(true, false, design),
    briefing('campaign', 2, '<script>', false, g.caps, design),
  ]) {
    assert.ok(text.includes('A &#38; &#34;B&#34;'))
    assert.ok(!text.includes('<script>'))
  }
})
