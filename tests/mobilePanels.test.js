import { test } from 'node:test'
import assert from 'node:assert/strict'
import { bindings, keyCap } from '../src/core/Input.js'
import { settings, store } from '../src/persistence/Store.js'
import { briefing, home } from '../src/ui/Menu.js'
import { settingsPanel } from '../src/ui/Settings.js'

test('touch control choices survive reload alongside remapped keyboard controls', (t) => {
  const data = new Map()
  globalThis.matchMedia = () => ({ matches: false })
  globalThis.localStorage = { getItem: (key) => data.get(key), setItem: (key, value) => data.set(key, value) }
  t.after(() => {
    delete globalThis.localStorage
    delete globalThis.matchMedia
  })
  store('options', { keys: { map: 'KeyU' } })
  assert.equal(settings().touchControls, 'auto')
  for (const touchControls of ['on', 'off', 'auto']) {
    store('options', { ...settings(), touchControls })
    const s = settings()
    assert.equal(s.keys.map, 'KeyU')
    assert.match(settingsPanel(s), /<select data-setting="touchControls">/)
    assert.ok(settingsPanel(s).includes(`<option value="${touchControls}" selected>`))
    assert.match(settingsPanel(s, 'Video'), /<option value="medium" selected>/)
  }
})

test('home and video settings offer fullscreen only when the host supports it', (t) => {
  t.after(() => delete globalThis.document)
  const check = (expected) => {
    for (const html of [home(false, false), settingsPanel({ keys: bindings }, 'Video')])
      assert.equal(html.includes('data-id="fullscreen"'), expected)
  }
  globalThis.document = { documentElement: {} }
  check(false)
  document.documentElement.requestFullscreen = () => {}
  document.exitFullscreen = () => {}
  document.fullscreenEnabled = false
  check(false)
  document.fullscreenEnabled = true
  check(true)
})

test('briefings pair touch guidance with current keyboard bindings and a literal campaign seed', () => {
  const keys = Object.fromEntries(Object.entries(bindings).map(([k, code]) => [k, keyCap(code)]))
  const launch = briefing('campaign', 1, 'A"<B>', false, { ...keys, map: 'U' })
  assert.match(launch, /galactic map with U/)
  assert.match(launch, /touch-hint.*Map.*Thrust/)
  assert.match(launch, /value="A&#34;&#60;B&#62;".*enterkeyhint="done"/)
  const skirmish = briefing('skirmish', 1, 'ONE', false, keys)
  assert.match(skirmish, /touch-hint.*Track[\s\S]*Fire.*Torpedo.*Brake/)
})
