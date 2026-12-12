import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  allocations,
  forecast,
  hulls,
  normalizeDesign,
  performanceOf,
  presets,
  stock,
  usedSpace,
} from '../src/configuration/Design.js'
import {
  decodeShip,
  encodeShip,
  library,
  libraryLimit,
  rankDesign,
  rankings,
  selectedDesign,
  writeLibrary,
} from '../src/persistence/Blueprints.js'
import { read, store } from '../src/persistence/Store.js'
import { Simulation } from '../src/simulation/Simulation.js'
import { Shipyard, performanceMarkup, shieldEditor, shipyardMarkup } from '../src/ui/Shipyard.js'

function storage(t) {
  const data = new Map()
  const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  const local = {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => data.set(key, value),
    removeItem: (key) => data.delete(key),
  }
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: local })
  t.after(() => {
    if (original) Object.defineProperty(globalThis, 'localStorage', original)
    else delete globalThis.localStorage
  })
  return local
}

// Exercise actual draft actions without constructing the renderer or a canvas.
function editor(t) {
  storage(t)
  globalThis.document = { activeElement: null }
  t.after(() => {
    delete globalThis.document
  })
  const fields = new Map()
  const node = (key) => {
    if (!fields.has(key)) fields.set(key, { children: [], contains: () => false, scrollIntoView() {} })
    return fields.get(key)
  }
  const yard = Object.create(Shipyard.prototype)
  yard.ui = { querySelector: node, querySelectorAll: () => [] }
  yard.get = (id) => node('#' + id)
  yard.ctx = { draft: normalizeDesign(stock), undo: [], page: 'Outfit', trial: 0, confirm: null }
  yard.preview = { setDesign() {} }
  yard.leave = (op) => {
    yard.departure = op
  }
  yard.render()
  return yard
}

// Assemble malformed inputs independently from the validated share encoder.
const rawCode = (data) => 'DB1.' + Buffer.from(JSON.stringify(data)).toString('base64url')

test('DB1 import preserves a named custom fit and discards derived or unrelated fields', () => {
  const d = { ...presets[1], name: '  Lúcio Ω 🛰  ', faces: allocations.assault, paint: 'violet' }
  const code = encodeShip({
    ...d,
    score: 99999,
    fit: { energy: 99999 },
    modules: { ...d.modules, freePower: 10 },
  })
  assert.match(code, /^DB1\.[\w-]+$/)
  assert.ok(code.length <= 700)
  const copy = decodeShip(' \n' + code + '\t')
  assert.deepEqual(copy, { ...d, name: d.name.trim() })
  assert.equal(encodeShip(copy), code)
  assert.equal(performanceOf(copy).energy, performanceOf(d).energy)
  copy.faces[0] = 0
  copy.modules.engines = 0
  assert.deepEqual(decodeShip(code), normalizeDesign(d))
  for (const preset of presets) assert.deepEqual(decodeShip(encodeShip(preset)), preset)
})

test('invalid codes, module counts, over-budget ships and impossible shield allocations are rejected', () => {
  const parts = Object.values(stock.modules)
  const payload = [stock.name, stock.hull, stock.paint, parts, stock.faces]
  const replace = (index, value) => rawCode(payload.map((n, i) => (i === index ? value : n)))
  const bad = [
    '',
    'DB1.',
    'DB2.a',
    'DB1.%%%%',
    'DB1.' + 'A'.repeat(700),
    'DB1._w',
    rawCode(null),
    replace(0, ' '),
    replace(0, '<img>'),
    replace(0, 'N'.repeat(25)),
    replace(0, '\u202eShip'),
    replace(1, 'constructor'),
    replace(2, '__proto__'),
    replace(3, parts.slice(1)),
    ...[-1, 0.5, '1', 5, 2].map((n) => replace(3, [n, ...parts.slice(1)])),
    replace(4, [18, 8, 8, 8, 8, 8]),
    replace(4, [18, 8, 8, 8, 8, 8, 41]),
    replace(4, [1, 25, 8, 8, 8, 8, 42]),
    replace(4, [41, 4, 4, 4, 4, 4, 39]),
    replace(4, [5, 5, 5, 5, 5, 5, 70]),
    replace(4, [20, 12, 12, 12, 12, 13, 19]),
    replace(4, [18.5, 7.5, 8, 8, 8, 8, 42]),
  ]
  for (const text of bad) assert.throws(() => decodeShip(text), /blueprint code|invalid design/i)
  assert.throws(() => encodeShip({ ...stock, modules: { ...stock.modules, beam: 2 } }), /too many modules/)
})

test('the blueprint library bounds writes, ignores corrupt rows and preserves saved data on storage failure', (t) => {
  const local = storage(t)
  assert.deepEqual(selectedDesign(), stock)
  store('activeShip', presets[2])
  assert.deepEqual(selectedDesign(), presets[2])
  store('activeShip', { ...stock, version: 99 })
  assert.deepEqual(selectedDesign(), stock)
  store('blueprints', [null, stock, { ...stock, faces: [] }, presets[1]])
  assert.deepEqual(library(), presets.slice(0, 2))
  const full = Array.from({ length: libraryLimit }, (_, i) => ({ ...stock, name: 'Ship ' + i }))
  writeLibrary(full)
  assert.throws(() => writeLibrary([...full, stock]), /Library full/)
  assert.throws(() => writeLibrary([{ ...stock, hull: 'missing' }]))
  assert.deepEqual(library(), full)
  local.setItem = () => {
    throw Error('Storage unavailable')
  }
  assert.throws(() => writeLibrary([stock]), /Storage unavailable/)
  assert.equal(rankDesign(stock, [{ score: 100 }]), false)
  assert.deepEqual(library(), full)
})

test('trial scores are ranked locally, capped at twelve and deduplicated by exact blueprint', (t) => {
  storage(t)
  store('scores', [{ score: 42 }])
  store('trialScores3', [
    null,
    { design: stock, score: -1 },
    { design: stock, score: '19' },
    { design: {}, score: 2 },
  ])
  assert.deepEqual(rankings(), [])
  for (let i = 0; i < 15; i++) {
    const design = { ...stock, name: 'Wing ' + i, faces: [18 + i, 8, 8, 8, 8, 8, 42 - i] }
    assert.equal(rankDesign(design, [{ score: 5 }, { score: i }]), true)
  }
  const board = rankings()
  assert.deepEqual(
    board.map((r) => r.score),
    Array.from({ length: 12 }, (_, i) => 19 - i)
  )
  assert.equal(board[0].design.faces[0], 32)
  rankDesign(decodeShip(encodeShip(board[0].design)), [{ score: 10 }, { score: 9 }])
  assert.deepEqual(rankings(), board)
  assert.deepEqual(read('scores'), [{ score: 42 }])
  assert.deepEqual(library(), [])
})

test('module controls enforce space limits, preserve presets and support undo, reset and launch checks', async (t) => {
  const yard = editor(t)
  const { ctx } = yard
  assert.match(shipyardMarkup(false), /Use ship/)
  assert.match(shipyardMarkup(true), /Refit ship/)
  assert.equal(usedSpace(ctx.draft), hulls[ctx.draft.hull].budget)
  await yard.action('more-beam')
  assert.equal(ctx.undo.length, 0)
  await yard.action('less-engines')
  await yard.action('less-engines')
  assert.equal(ctx.draft.modules.engines, 0)
  assert.equal(ctx.undo.length, 1)
  await yard.action('more-beam')
  assert.equal(ctx.draft.modules.beam, 2)
  assert.equal(stock.modules.beam, 1)
  assert.equal(usedSpace(ctx.draft), hulls[ctx.draft.hull].budget)
  await yard.action('undo')
  assert.equal(ctx.draft.modules.beam, 1)
  await yard.action('hull-1')
  assert.deepEqual(ctx.draft, presets[1])
  await yard.action('paint-violet')
  await yard.action('reset')
  assert.deepEqual(ctx.draft, presets[1])
  await yard.action('undo')
  assert.equal(ctx.draft.paint, 'violet')
  ctx.draft.name = ' '
  await yard.action('apply')
  assert.equal(yard.departure, undefined)
  ctx.draft.name = '  Meridian  '
  await yard.action('apply')
  assert.equal(yard.departure, 'apply')
  assert.equal(ctx.draft.name, 'Meridian')
})

test('shield fitting redistributes exactly 100 points, clamps both limits and invalidates trial results', async (t) => {
  const yard = editor(t)
  const { ctx } = yard
  await yard.action('tab-Shields')
  assert.equal((shieldEditor(ctx.draft).match(/data-face=/g) || []).length, 6)
  for (const [plan, faces] of Object.entries(allocations)) {
    await yard.action('plan-' + plan)
    assert.deepEqual(ctx.draft.faces, faces)
    assert.notEqual(ctx.draft.faces, faces)
  }
  await yard.action('plan-balanced')
  ctx.runs = [{}]
  yard.moveFace(0, 100, false)
  assert.deepEqual(ctx.draft.faces, [40, 8, 8, 8, 8, 8, 20])
  assert.equal(ctx.runs, null)
  await yard.action('plus-1')
  assert.equal(ctx.draft.faces[1], 8)
  yard.moveFace(0, -100)
  assert.deepEqual(ctx.draft.faces, [5, 8, 8, 8, 8, 8, 55])
  await yard.action('sub-0')
  assert.equal(ctx.draft.faces[0], 5)
  for (let i = 0; i < 6; i++) {
    await yard.action('plan-even')
    yard.moveFace(i, -100)
    assert.equal(ctx.draft.faces[i], 2)
    assert.equal(ctx.draft.faces[6], 48)
    await yard.action('plus-' + i)
    assert.equal(ctx.draft.faces[i], 3)
    assert.equal(ctx.draft.faces[6], 47)
    assert.deepEqual(normalizeDesign(ctx.draft), ctx.draft)
    await yard.action('undo')
    assert.equal(ctx.draft.faces[i], 2)
  }
  assert.deepEqual(stock.faces, [18, 8, 8, 8, 8, 8, 42])
})

test('saving, overwriting, importing, loading and deleting a blueprint keep separate draft and saved state', async (t) => {
  const yard = editor(t)
  const { ctx } = yard
  ctx.draft.name = 'A & B'
  await yard.action('save')
  assert.equal(ctx.page, 'Library')
  assert.equal(library().length, 1)
  assert.match(yard.get('yard-page').innerHTML, /A &#38; B/)
  ctx.draft.name = 'a & b'
  await yard.action('paint-gold')
  await yard.action('save')
  assert.equal(ctx.confirm, 'save')
  assert.equal(library()[0].paint, stock.paint)
  await yard.action('save')
  assert.deepEqual(library(), [ctx.draft])
  const saved = library()[0]
  yard.get('ship-code').value = 'DB1.invalid'
  await yard.action('import')
  assert.deepEqual(ctx.draft, saved)
  assert.match(yard.get('yard-notice').textContent, /invalid design/i)
  yard.get('ship-code').value = encodeShip(presets[2])
  await yard.action('import')
  assert.deepEqual(ctx.draft, presets[2])
  assert.deepEqual(library(), [saved])
  await yard.action('load-0')
  assert.deepEqual(ctx.draft, saved)
  await yard.action('undo')
  assert.deepEqual(ctx.draft, presets[2])
  await yard.action('delete-0')
  assert.deepEqual(library(), [saved])
  await yard.action('delete-0')
  assert.deepEqual(library(), [])
  assert.deepEqual(ctx.draft, presets[2])
})

test('trial action records the tested ship and loading its rank restores that fit without touching campaign data', async (t) => {
  const yard = editor(t)
  const campaign = new Simulation({ seed: 'unrelated' }).save()
  store('save', campaign)
  await yard.action('tab-Trials')
  await yard.action('choose-2')
  assert.equal(yard.ctx.trial, 2)
  await yard.action('bench')
  const runs = yard.ctx.runs
  assert.equal(runs.length, 4)
  assert.equal(
    rankings()[0].score,
    runs.reduce((sum, r) => sum + r.score, 0)
  )
  await yard.action('paint-violet')
  assert.equal(yard.ctx.runs, null)
  await yard.action('rank-0')
  assert.deepEqual(yard.ctx.draft, stock)
  assert.equal(read('save'), campaign)
})

// Run the shipyard's exact reference route in a quiet training galaxy, with
// no relay bonuses, salvage pickups, enemies, rocks, boost or power priority.
function checkForecast(design) {
  const prediction = forecast(design)
  const sim = new Simulation({ mode: 'training', design })
  sim.sector = 0
  sim.galaxy.fleets[0].sector = 99
  for (const sector of sim.galaxy.sectors) {
    sector.station = null
    sector.type = 'Planet'
  }
  function travel(destination) {
    assert.ok(sim.action('destination', destination))
    assert.equal(sim.cost(), prediction.jump)
    assert.ok(sim.action('jump'))
    for (let i = 0; i < 1000 && sim.jump; i++) sim.step(1 / 60)
    assert.equal(sim.sector, destination)
  }
  travel(4)
  sim.action('setThrottle', 1)
  let burstEnd = -1
  for (let frame = 0; frame < 30 * 60; frame++) {
    sim.step(1 / 60, { fire: burstEnd < 0 })
    if (sim.player.overheated && burstEnd < 0) burstEnd = frame / 60
  }
  assert.equal(sim.stats.shots, prediction.shots)
  assert.ok(Math.abs(burstEnd - prediction.seconds) < 1e-8)
  assert.ok(Math.abs(sim.player.vel.length() - performanceOf(design).speed) < 1e-8)
  travel(0)
  assert.equal(Math.floor(sim.player.energy + 1e-8), prediction.remaining)
  const markup = performanceMarkup(design)
  assert.ok(markup.includes(prediction.remaining + ' EN left'))
  assert.ok(markup.includes(prediction.shots + ' shots'))
}

test('reference flight predictions agree with real jumps, 30 seconds of thrust and a continuous burst', () => {
  for (const design of presets) checkForecast(design)
  const empty = Object.fromEntries(Object.keys(stock.modules).map((k) => [k, 0]))
  for (let beam = 0; beam <= 4; beam++)
    for (let cooling = 0; cooling <= 4; cooling++) {
      checkForecast({ ...presets[2], modules: { ...empty, beam, cooling } })
    }
})

test('the suggested fit is one undo step and preserves a pinned reference through edits and comparisons', async (t) => {
  const yard = editor(t)
  const { ctx } = yard
  const page = () => yard.get('yard-page').innerHTML
  await yard.action('tab-Trials')
  await yard.action('pin')
  assert.notEqual(ctx.reference, ctx.draft)
  await yard.action('tab-Outfit')
  await yard.action('less-kits')
  const partial = structuredClone(ctx.draft)
  assert.match(page(), /Torpedo bays \+1/)
  await yard.action('fitfill')
  assert.equal(ctx.draft.modules.torpedoes, 2)
  assert.equal(ctx.draft.modules.kits, 0)
  assert.doesNotMatch(page(), /data-id="fitfill"/)
  await yard.action('undo')
  assert.deepEqual(ctx.draft, partial)
  await yard.action('fitfill')
  ctx.draft.name = 'Breakwater'
  await yard.action('tab-Shields')
  await yard.action('plan-assault')
  assert.deepEqual(ctx.reference, stock)
  await yard.action('tab-Trials')
  assert.match(page(), /B · Pinned/)
  assert.match(page(), /Torpedo bays/)
  await yard.action('choose-3')
  await yard.action('bench')
  assert.equal(ctx.runs.length, 4)
  assert.equal(ctx.referenceRuns.length, 4)
  assert.notDeepEqual(ctx.runs, ctx.referenceRuns)
  assert.deepEqual(
    rankings().map((row) => row.design),
    [ctx.draft]
  )
  assert.equal(ctx.inspect, 3)
  assert.match(page(), /Orison/)
  assert.match(page(), /First breach/)
  assert.match(page(), /Damage blocked \/ hull lost/)
  assert.match(page(), /Ventral/)
  await yard.action('inspect-3')
  assert.doesNotMatch(page(), /First breach/)
  await yard.action('inspect-0')
  assert.match(page(), /First breach/)
  assert.doesNotMatch(page(), /<span>Orison<\/span>/)
  await yard.action('loadref')
  assert.deepEqual(ctx.draft, stock)
  assert.equal(ctx.runs, null)
  assert.equal(ctx.referenceRuns, null)
  await yard.action('undo')
  assert.equal(ctx.draft.name, 'Breakwater')
  assert.deepEqual(ctx.reference, stock)
})

test('comparison picker isolates library, archived, incoming and scored designs from the draft', async (t) => {
  const yard = editor(t)
  const { ctx } = yard
  ctx.shared = { ...presets[1], name: 'Incoming & "A"' }
  store('trialScores1', [{ design: presets[2], score: 2345 }])
  const earlier = { ...stock, name: 'First Light', paint: 'gold' }
  store('trialScores2', [{ design: earlier, score: 6789 }])
  writeLibrary([presets[1]])
  await yard.action('tab-Trials')
  await yard.action('bench')
  const page = yard.get('yard-page')
  assert.match(page.innerHTML, /Identical designs/)
  assert.match(page.innerHTML, /Earlier four-trial leaderboard[\s\S]+6789[\s\S]+data-id="archiveFour-0"/)
  assert.match(page.innerHTML, /Earlier three-trial leaderboard[\s\S]+2345[\s\S]+data-id="archive-0"/)
  const board = rankings()
  await yard.action('pick')
  assert.match(yard.get('yard-page').innerHTML, /Incoming &#38; &#34;A&#34;/)
  await yard.action('back')
  assert.equal(ctx.picking, false)
  assert.equal(yard.departure, undefined)
  for (const [action, ship] of [
    ['factory-2', presets[2]],
    ['stored-0', presets[1]],
    ['scored-0', stock],
    ['previousFour-0', earlier],
    ['previous-0', presets[2]],
    ['shared-0', ctx.shared],
  ]) {
    await yard.action('pick')
    assert.equal(ctx.picking, true)
    assert.match(yard.get('yard-page').innerHTML, new RegExp('data-id="' + action + '"'))
    await yard.action(action)
    assert.deepEqual(ctx.reference, ship)
    assert.equal(ctx.picking, false)
    assert.equal(ctx.runs, null)
    assert.deepEqual(ctx.draft, stock)
    assert.deepEqual(rankings(), board)
  }
  assert.match(yard.get('yard-page').innerHTML, /B · Challenge/)
  await yard.action('archive-0')
  assert.deepEqual(ctx.draft, presets[2])
  assert.deepEqual(ctx.reference, ctx.shared)
  assert.deepEqual(rankings(), board)
  await yard.action('archiveFour-0')
  assert.deepEqual(ctx.draft, earlier)
  assert.deepEqual(ctx.reference, ctx.shared)
  assert.deepEqual(rankings(), board)
  await yard.action('bench')
  assert.ok(rankings().some(({ design }) => design.name === earlier.name))
  assert.equal(read('trialScores1')[0].score, 2345)
  assert.deepEqual(read('trialScores2'), [{ design: earlier, score: 6789 }])
})

test('copying a challenge selects a clean URL even with clipboard permission denied', async (t) => {
  const yard = editor(t)
  await yard.action('tab-Trials')
  const field = yard.get('challenge-url')
  let selected = false
  field.select = () => {
    selected = true
  }
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'navigator')
  globalThis.location = { href: 'https://example.org/game/play/?seed=private#old' }
  Object.defineProperty(globalThis, 'navigator', {
    configurable: true,
    value: {
      clipboard: {
        writeText: async () => {
          throw Error('Denied')
        },
      },
    },
  })
  t.after(() => {
    delete globalThis.location
    if (previous) Object.defineProperty(globalThis, 'navigator', previous)
    else delete globalThis.navigator
  })
  await yard.action('share')
  assert.equal(selected, true)
  assert.equal(field.hidden, false)
  assert.equal(field.value, 'https://example.org/game/play/?shipyard=1#challenge=' + encodeShip(stock))
  assert.match(yard.get('yard-notice').textContent, /Link selected/)
  let copied
  navigator.clipboard.writeText = async (value) => {
    copied = value
  }
  await yard.action('share')
  assert.equal(copied, field.value)
  assert.match(yard.get('yard-notice').textContent, /Challenge link copied/)
  assert.deepEqual(rankings(), [])
})

function compactEditor(t, page = 'Outfit') {
  const yard = editor(t)
  const { ctx } = yard
  ctx.page = page
  const sections = ['Ship', 'Outfit', 'Shields', 'Trials', 'Library']
  yard.get('yard').classList = { toggle() {} }
  yard.get('yard-tabs').children = sections.map((name) => ({
    dataset: { id: 'tab-' + name },
    classList: { toggle() {} },
    setAttribute(attr, value) {
      this[attr] = value
    },
  }))
  yard.setCompact(true, true)
  yard.render()
  return yard
}

test('compact Shipyard separates the preview and editor without losing drafts, trials or saves', async (t) => {
  const yard = compactEditor(t)
  const { ctx } = yard
  const tabs = yard.get('yard-tabs').children
  const active = () => tabs.filter((b) => b['aria-pressed']).map((b) => b.dataset.id)
  const ship = yard.get('yard-ship')
  const page = yard.get('yard-page')
  assert.deepEqual(active(), ['tab-Ship'])
  assert.equal(ship.hidden, false)
  assert.equal(page.hidden, true)
  await yard.action('hull-1')
  await yard.action('paint-violet')
  assert.equal(yard.get('yard-draft').textContent, presets[1].name)
  await yard.action('tab-Outfit')
  assert.equal(ship.hidden, true)
  assert.equal(page.hidden, false)
  assert.match(page.innerHTML, /Module space/)
  await yard.action('less-kits')
  await yard.action('tab-Shields')
  await yard.action('plan-even')
  await yard.action('tab-Trials')
  await yard.action('choose-3')
  assert.equal(yard.get('yard-trial').textContent, 'Last Signal')
  await yard.action('tab-Ship')
  assert.equal(page.hidden, true)
  assert.equal(ship.hidden, false)
  assert.equal(ctx.draft.modules.kits, presets[1].modules.kits - 1)
  assert.equal(ctx.draft.paint, 'violet')
  assert.deepEqual(ctx.draft.faces, allocations.even)
  await yard.action('save')
  assert.deepEqual(active(), ['tab-Library'])
  assert.deepEqual(library()[0], ctx.draft)
  await yard.action('trial')
  assert.equal(yard.departure, 'trial')
  assert.equal(ctx.trial, 3)
})

test('compact trial links and responsive layout changes preserve the selected view and undo history', async (t) => {
  const yard = compactEditor(t, 'Trials')
  const { ctx } = yard
  const ship = yard.get('yard-ship')
  const page = yard.get('yard-page')
  const shipTab = yard.get('yard-tabs').children[0]
  assert.match(page.innerHTML, /Last Signal/)
  assert.equal(ship.hidden, true)
  assert.equal(page.hidden, false)
  await yard.action('choose-3')
  await yard.action('hull-2')
  yard.setCompact(false)
  assert.equal(shipTab.hidden, true)
  assert.equal(ship.hidden, false)
  assert.equal(page.hidden, false)
  assert.equal(ctx.page, 'Trials')
  assert.equal(ctx.trial, 3)
  yard.setCompact(true)
  assert.equal(shipTab.hidden, false)
  assert.equal(ship.hidden, true)
  assert.equal(page.hidden, false)
  await yard.action('tab-Ship')
  yard.setCompact(false)
  assert.equal(shipTab.hidden, true)
  assert.equal(ship.hidden, false)
  assert.equal(page.hidden, false)
  assert.equal(ctx.page, 'Outfit')
  assert.match(page.innerHTML, /Module space/)
  await yard.action('undo')
  assert.deepEqual(ctx.draft, stock)
  assert.equal(ctx.trial, 3)
})
