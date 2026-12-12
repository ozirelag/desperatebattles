import test from 'node:test'
import assert from 'node:assert/strict'
import { Game } from '../src/core/Game.js'
import { Simulation } from '../src/simulation/Simulation.js'
import { stock, presets, normalizeDesign } from '../src/configuration/Design.js'
import { bindings } from '../src/core/Input.js'
import { selectedDesign, encodeShip, rankings } from '../src/persistence/Blueprints.js'
import { read, store, settings } from '../src/persistence/Store.js'
import { briefing, home } from '../src/ui/Menu.js'
import { trialPage } from '../src/ui/TrialPanel.js'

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

test('opening a challenge leaves the selected ship, saved game and scores alone', (t) => {
  const g = harness(t)
  const snapshot = new Simulation({ seed: 'PRESERVE' }).save()
  store('save', snapshot)
  g.active = presets[1]
  store('activeShip', g.active)
  g.menu()
  g.openYard('#challenge=' + encodeShip(presets[2]))
  const { ctx } = g.yard
  assert.equal(ctx.page, 'Trials')
  assert.deepEqual(ctx.draft, presets[1])
  assert.deepEqual(ctx.reference, presets[2])
  assert.equal(ctx.reference, ctx.shared)
  assert.match(ctx.message, /Solstice/)
  g.back()
  g.openYard('#challenge=DB1.invalid')
  assert.match(g.yard.ctx.message, /Invalid challenge/)
  assert.equal(g.yard.ctx.reference, null)
  assert.equal(g.yard.ctx.page, 'Outfit')
  assert.deepEqual(g.yard.ctx.draft, presets[1])
  assert.deepEqual(selectedDesign(), presets[1])
  assert.equal(read('save'), snapshot)
  assert.deepEqual(rankings(), [])
})

test('the Last Signal link selects the rescue and waits for Test flight without changing saved data', (t) => {
  const g = harness(t)
  const snapshot = new Simulation({ seed: 'HOME' }).save()
  store('save', snapshot)
  g.active = presets[1]
  store('activeShip', g.active)
  g.menu()
  const url = new URL('https://sdruckerfig.github.io/desperatebattles/play/?shipyard=1&trial=last-signal')
  g.openYard(url.hash, url.searchParams.get('trial'))
  const { ctx } = g.yard
  assert.equal(g.screen, 'yard')
  assert.equal(g.sim, null)
  assert.equal(ctx.page, 'Trials')
  assert.match(trialPage(ctx), /aria-pressed="true"[^>]*>Last Signal<\/button>/)
  assert.match(ctx.message, /Test flight/)
  assert.deepEqual(ctx.draft, presets[1])
  assert.equal(read('save'), snapshot)
  assert.deepEqual(rankings(), [])
  g.activate('trial')
  assert.equal(g.sim.rescue.name, 'Orison')
  assert.equal(g.sim.time, 0)
  assert.deepEqual(g.sim.design, presets[1])
  assert.equal(read('save'), snapshot)
  assert.deepEqual(selectedDesign(), presets[1])
})

test('missing and unknown trial IDs preserve Shipyard and challenge defaults', (t) => {
  const g = harness(t)
  g.menu()
  for (const id of [null, '', '3', 'unknown']) {
    g.openYard('', id)
    assert.equal(g.yard.ctx.page, 'Outfit')
    assert.equal(g.yard.ctx.trial, 0)
    g.back()
  }
  const challenge = '#challenge=' + encodeShip(presets[2])
  for (const id of ['unknown', 'last-signal']) {
    g.openYard(challenge, id)
    assert.equal(g.yard.ctx.page, 'Trials')
    assert.equal(g.yard.ctx.trial, id === 'last-signal' ? 3 : 0)
    assert.deepEqual(g.yard.ctx.reference, presets[2])
    assert.match(g.yard.ctx.message, /Solstice/)
    g.back()
  }
})

test('Last Signal shows time and relay integrity, debriefs both outcomes, and returns to the same berth', (t) => {
  const g = harness(t)
  const campaign = new Simulation({ seed: 'DEEP SKY' })
  g.start(campaign)
  campaign.action('dock')
  for (let i = 0; i < 3000 && !campaign.docked; i++) campaign.step(1 / 60)
  g.command('refit')
  const before = read('save')
  g.yard.ctx.trial = 3
  const reference = (g.yard.ctx.reference = normalizeDesign(presets[2]))
  for (const rescue of [false, true]) {
    g.activate('trial')
    const s = g.sim
    g.refresh()
    const lesson = document.getElementById('lesson')
    assert.match(lesson.textContent, /Orison · 100% relay · 18.0s left · 5 hostiles/)
    if (!rescue) s.action('setThrottle', 1)
    const input = rescue ? { track: true, fire: true, special: true } : { boost: true }
    for (let tick = 0; tick < 1080 && !s.result; tick++) {
      s.step(1 / 60, input)
      if (!rescue && tick === 1078) {
        g.refresh()
        assert.match(lesson.textContent, /1% relay · 0.1s left/)
      }
    }
    assert.equal(s.result, rescue ? 'victory' : 'defeat')
    g.finish()
    assert.match(g.ui.innerHTML, rescue ? /Orison saved/ : /Orison lost/)
    assert.match(g.ui.innerHTML, rescue ? /Time to relief/ : /Time flown/)
    assert.match(g.ui.innerHTML, /First breach/)
    assert.doesNotMatch(g.ui.innerHTML, / pts/)
    assert.equal(read('scores'), null)
    assert.deepEqual(rankings(), [])
    g.activate('endTrial')
    assert.equal(g.yard.ctx.reference, reference)
    assert.equal(g.yard.ctx.trial, 3)
    assert.equal(g.sim, campaign)
    assert.equal(g.sim.save(), before)
    assert.equal(read('save'), before)
  }
})
