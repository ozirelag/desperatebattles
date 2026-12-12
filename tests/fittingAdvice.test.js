import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  forecast,
  hulls,
  modules,
  normalizeDesign,
  performanceOf,
  presets,
  stock,
  usedSpace,
} from '../src/configuration/Design.js'
import { fitAdviceMarkup, suggestModules } from '../src/ui/FittingAdvice.js'

const empty = Object.fromEntries(Object.keys(modules).map((k) => [k, 0]))
const refit = (base, changes) => ({ ...base, modules: { ...base.modules, ...changes } })

test('advice fills partially stripped ships without changing the draft, exceeding limits or removing equipment', () => {
  for (const preset of presets) {
    const draft = structuredClone(preset)
    for (const key of Object.keys(modules)) {
      draft.modules[key] = 0
      const before = structuredClone(draft)
      const parts = suggestModules(draft)
      assert.deepEqual(draft, before)
      assert.notEqual(parts, draft.modules)
      assert.deepEqual(parts, suggestModules(draft))
      for (const k of Object.keys(modules)) assert.ok(parts[k] >= draft.modules[k])
      const proposed = normalizeDesign({ ...draft, modules: parts })
      assert.equal(usedSpace(proposed), hulls[draft.hull].budget)
      assert.equal(fitAdviceMarkup(proposed), '')
    }
  }
})

test('empty hulls specialize in pursuit, relay defense and heavy assault', () => {
  const [pursuit, defense, assault] = presets.map((base) => suggestModules(refit(base, empty)))
  assert.ok(pursuit.engines > defense.engines)
  assert.ok(defense.generator > pursuit.generator)
  assert.ok(defense.armor > pursuit.armor)
  assert.ok(assault.beam > pursuit.beam)
  assert.ok(assault.cooling > pursuit.cooling)
})

test('support shortages influence a two-unit decision on the same hull', () => {
  const hot = refit(stock, { engines: 0, cooling: 0, beam: 2 })
  const hungry = refit(stock, { generator: 0, reactor: 0, drive: 0, thrusters: 0, engines: 2, beam: 2 })
  assert.equal(suggestModules(hot).cooling, 1)
  assert.equal(suggestModules(hungry).reactor, 1)
})

test('one unit buys a role-specific item unless both one-unit options are full', () => {
  const defense = refit(presets[1], { torpedoes: 0 })
  assert.equal(suggestModules(defense).kits, 2)
  assert.match(fitAdviceMarkup(defense), /Fit 1 unit</)
  const pursuit = refit(stock, { torpedoes: 0 })
  assert.equal(suggestModules(pursuit).torpedoes, 1)
  const blocked = refit(stock, { ...empty, torpedoes: 4, kits: 4, engines: 3 })
  assert.deepEqual(suggestModules(blocked), blocked.modules)
  assert.match(fitAdviceMarkup(blocked), /Free another unit/)
  assert.doesNotMatch(fitAdviceMarkup(blocked), /<button/)
})

test('a pair of two-unit additions avoids leaving a stranded unit', () => {
  const draft = refit(stock, { ...empty, torpedoes: 4, kits: 4, beam: 2 })
  const parts = suggestModules(draft)
  assert.equal(parts.engines, 0)
  assert.equal(usedSpace({ ...draft, modules: parts }), hulls.interceptor.budget)
})

test('the only action previews both the exact cruise gain and round trip cost before applying', () => {
  const draft = refit(stock, { engines: 0 })
  const html = fitAdviceMarkup(draft)
  assert.equal(html.match(/<button/g).length, 1)
  assert.match(html, /data-id="fitfill"/)
  assert.match(html, /Engine packs \+1/)
  assert.ok(html.includes('Cruise +' + (performanceOf(stock).speed - performanceOf(draft).speed) + ' m/s'))
  assert.ok(
    html.includes(
      'class="fit-cost">After round trip −' + (forecast(draft).remaining - forecast(stock).remaining) + ' EN'
    )
  )
  assert.equal(draft.modules.engines, 0)
})
