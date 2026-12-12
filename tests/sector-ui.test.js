import { test } from 'node:test'
import assert from 'node:assert/strict'
import { PerspectiveCamera, Vector3 } from 'three'
import { bindings } from '../src/core/Input.js'
import { stock } from '../src/configuration/Design.js'
import { Simulation } from '../src/simulation/Simulation.js'
import { hurt } from '../src/simulation/Flight.js'
import { HUD } from '../src/ui/HUD.js'
import { ink, integrity } from '../src/ui/Instruments.js'
import { targetFace, recentHit, faceTags, clearShieldPanel } from '../src/ui/ShieldDisplay.js'
import { consoles, updateConsole } from '../src/ui/Console.js'
import { drawScanner } from '../src/ui/Scanner.js'
import { guide } from '../src/ui/Guide.js'

// Record canvas drawing commands without requiring WebGL or a browser.
function instrument() {
  const labels = []
  const bars = []
  const ctx = new Proxy(
    {
      setTransform(a) {
        this.horizontalScale = a
      },
      getTransform() {
        return { a: this.horizontalScale }
      },
      createLinearGradient() {
        return { addColorStop() {} }
      },
      createRadialGradient() {
        return { addColorStop() {} }
      },
      fillText(text) {
        labels.push(String(text))
      },
      fillRect(x, y, w, h) {
        bars.push({ x, y, w, h, color: this.fillStyle })
      },
    },
    { get: (target, name) => target[name] ?? (() => {}) }
  )
  return { ctx, labels, bars }
}

function flightDisplay(s, view = {}) {
  const { ctx, labels } = instrument()
  ctx.canvas = { getContext: () => ctx, clientWidth: 1280, clientHeight: 720 }
  const hud = new HUD(ctx.canvas)
  const camera = new PerspectiveCamera(75, 16 / 9)
  if (view.rear) camera.rotateY(Math.PI)
  globalThis.window = { devicePixelRatio: 1 }
  try {
    hud.draw(s, camera, { ...view, flashes: false, shieldKey: 'U', priorityKey: 'O' })
  } finally {
    delete globalThis.window
  }
  return labels
}

test('all flight views show shield banks and target bearing relative to the hull, with active bindings', () => {
  const s = new Simulation({ mode: 'skirmish' })
  s.action('nearest')
  s.target.pos.set(400, 0, 0)
  s.action('priority', 'escape')
  const before = JSON.stringify(s)
  for (const options of [{}, { rear: true }, { minimal: true }]) {
    const labels = flightDisplay(s, options)
    for (const label of ['U', 'O', 'SHIELDS ON', 'ESCAPE', 'TGT STBD', 'RES 42/42', 'TORP 5/5']) {
      assert.ok(labels.includes(label), label)
    }
    faceTags.forEach((tag, i) => assert.ok(labels.includes(tag + ' ' + s.player.faces[i])))
  }
  assert.equal(JSON.stringify(s), before)
  s.player.q.setFromAxisAngle(new Vector3(0, 0, 1), Math.PI / 2)
  assert.equal(targetFace(s), 5)
  assert.ok(flightDisplay(s).includes('TGT BTM'))
  s.jump = { phase: 'align' }
  assert.equal(targetFace(s), -1)
})

test('HUD separates the source of a breach from the target and marks a face open only after reserve is gone', () => {
  const s = new Simulation({ mode: 'skirmish' })
  s.action('nearest')
  s.target.pos.set(0, 0, -400)
  const port = new Vector3(-10, 0, 0)
  hurt(s, 10, port)
  assert.equal(recentHit(s), 2)
  const hit = flightDisplay(s, { minimal: true })
  assert.ok(hit.includes('HIT PORT'))
  assert.ok(hit.includes('PORT SHIELD HIT'))
  assert.ok(hit.includes('PORT 0'))
  assert.ok(hit.includes('RES 40/42'))
  assert.equal(targetFace(s), 0)
  hurt(s, 41, port)
  assert.ok(flightDisplay(s, { rear: true }).includes('PORT HULL HIT'))
  s.time += 2
  s.target.pos.copy(port)
  assert.equal(recentHit(s), -1)
  const open = flightDisplay(s, { minimal: true })
  assert.ok(open.includes('PORT !'))
  assert.ok(open.includes('OPEN PORT'))
  assert.ok(open.includes('50%'))
  s.action('shield')
  assert.ok(flightDisplay(s, { minimal: true }).includes('SHIELDS OFF'))
  s.action('shield')
  s.player.energy = 0
  assert.ok(flightDisplay(s, { minimal: true }).includes('NO POWER'))
})

test('energy bars follow fitted capacity and labels avoid the shield instrument', () => {
  const s = new Simulation({ design: { ...stock, modules: { ...stock.modules, engines: 0, reactor: 2 } } })
  const { ctx, bars, labels } = instrument()
  s.player.energy = s.player.fit.energy * 0.5
  integrity(ctx, s)
  assert.ok(labels.includes('575'))
  assert.equal(bars.filter((b) => b.y === 73 && b.color === ink.amber).length, 10)
  for (const [w, h] of [
    [1440, 810],
    [1024, 768],
    [1920, 810],
  ]) {
    assert.ok(clearShieldPanel(-w * 0.4, -h * 0.25, w, h, 90) > -w * 0.4)
    assert.equal(clearShieldPanel(-w * 0.4, 0, w, h, 90), -w * 0.4)
  }
})

function control() {
  const fields = new Map()
  return {
    dataset: {},
    classList: {
      toggle(name, on) {
        fields.set(name, on)
      },
    },
    nextElementSibling: {},
    setAttribute(name, value) {
      fields.set(name, value)
    },
    querySelector(key) {
      if (!fields.has(key)) fields.set(key, control())
      return fields.get(key)
    },
  }
}

function instruments(s) {
  const ui = control()
  const banks = s.player.faces.map(control)
  const tabs = ['priority-approach', 'priority-balanced', 'power-sensors'].map((id) => ({
    ...control(),
    dataset: { id },
  }))
  ui.querySelectorAll = (selector) => (selector === '.face-bank' ? banks : tabs)
  const update = () => updateConsole('engineering', s, ui)
  update()
  return { ui, banks, tabs, update }
}

test('map marks the plotted sector and updates its cost, jump availability and emergency tow', () => {
  const s = new Simulation({ seed: 'map-overview' })
  const html = consoles('map', s, {})
  assert.equal(html.match(/data-id="cell-\d+"/g).length, 100)
  assert.match(html, /Large grid/)
  const ui = control()
  const cells = s.galaxy.sectors.map(() => ({ ...control(), lastChild: { innerHTML: '' } }))
  ui.querySelectorAll = (selector) => (selector === '.sector' ? cells : [])
  const relay = s.galaxy.sectors.find((tile) => tile.station && tile.id !== s.sector)
  s.action('destination', relay.id)
  updateConsole('map', s, ui)
  assert.equal(cells[relay.id].querySelector('aria-pressed'), 'true')
  assert.ok(cells[relay.id].querySelector('aria-label').includes(relay.station.name))
  assert.match(cells[s.sector].querySelector('aria-label'), /Current sector/)
  assert.ok(ui.querySelector('#course').innerHTML.includes('Jump cost<strong>' + s.cost() + ' EN'))
  const jump = ui.querySelector('[data-id="jump"]')
  assert.equal(jump.disabled, false)
  s.player.energy = 0
  updateConsole('map', s, ui)
  assert.equal(jump.textContent, 'Emergency tow')
  assert.equal(jump.disabled, false)
  s.action('destination', s.galaxy.sectors.find((tile) => !tile.station).id)
  updateConsole('map', s, ui)
  assert.equal(cells[relay.id].querySelector('aria-pressed'), 'false')
  assert.equal(jump.disabled, true)
  assert.equal(jump.textContent, 'Insufficient energy')
})

test('touch scanner exposes live targeting controls and draws contact data in both orientations', () => {
  const s = new Simulation({ mode: 'skirmish', seed: 'scanner-controls' })
  const html = consoles('scanner', s, { nearest: 'N', cycle: 'T', scanner: 'L' })
  assert.match(html, /data-id="cycle"/)
  assert.match(html, /data-id="nearest"/)
  const ui = control()
  const buttons = [{}, {}]
  ui.querySelectorAll = (selector) => (selector === '.scan-targets button' ? buttons : [])
  updateConsole('scanner', s, ui)
  assert.ok(buttons.every((b) => b.disabled === false))
  s.action('nearest')
  const nearest = s.target
  s.action('cycle')
  assert.notEqual(nearest, s.target)
  globalThis.window = { devicePixelRatio: 3 }
  try {
    for (const [clientWidth, clientHeight] of [
      [296, 550],
      [570, 300],
      [820, 315],
    ]) {
      const { ctx, labels } = instrument()
      const canvas = { clientWidth, clientHeight, getContext: () => ctx }
      drawScanner(canvas, s)
      assert.equal(canvas.width, 2 * clientWidth)
      assert.equal(canvas.height, 2 * clientHeight)
      assert.ok(labels.includes('CONTACT'))
      assert.ok(labels.some((label) => label.includes(s.target.type)))
      assert.ok(labels.includes('FLEET TRAFFIC'))
    }
  } finally {
    delete globalThis.window
  }
  updateConsole('scanner', new Simulation(), ui)
  assert.ok(buttons.every((b) => b.disabled))
  assert.match(consoles('tactical', s, {}), /class="panel tactical"/)
})

test('Engineering previews available transfers, limits, recharge priorities and status as the battle changes', () => {
  const s = new Simulation()
  const { ui, banks, tabs, update } = instruments(s)
  const fore = banks[0]
  assert.equal(fore.querySelector('button').disabled, true)
  hurt(s, 61, new Vector3(0, 0, -400))
  s.action('power', 'sensors')
  s.action('priority', 'approach')
  update()
  assert.equal(fore.dataset.state, 'open')
  assert.equal(fore.querySelector('small').textContent, 'HULL HIT')
  assert.equal(fore.querySelector('progress').value, 0)
  assert.equal(fore.querySelector('button').disabled, false)
  assert.match(fore.querySelector('button').textContent, /\+10/)
  assert.equal(banks[6].querySelector('b').textContent, '0/42')
  assert.equal(tabs[0].querySelector('aria-pressed'), 'true')
  assert.equal(tabs[1].querySelector('aria-pressed'), 'false')
  assert.equal(tabs[2].querySelector('aria-pressed'), 'true')
  s.action('reinforce', 0)
  update()
  assert.equal(fore.querySelector('b').textContent, '10/18')
  assert.equal(banks[2].querySelector('b').textContent, '6/8')
  assert.match(fore.querySelector('button').textContent, /\+8/)
  assert.match(ui.querySelector('#reserves').textContent, /995\/1000 EN/)
  s.action('shield')
  update()
  assert.equal(fore.querySelector('button').disabled, true)
  assert.equal(fore.dataset.state, 'offline')
  s.action('shield')
  s.player.energy = 4
  update()
  assert.equal(fore.querySelector('button').disabled, true)
  updateConsole('tactical', s, ui)
  assert.match(ui.querySelector('#log').innerHTML, /Fore<strong>60\.0 · 1\.0/)
})

test('Engineering tracks safe refit eligibility and the guide reflects remapped controls', () => {
  const s = new Simulation({ design: { ...stock, name: 'A & B' } })
  const { ui, update } = instruments(s)
  const refit = ui.querySelector('[data-id="refit"]')
  assert.equal(refit.hidden, true)
  s.docked = true
  update()
  assert.equal(refit.hidden, false)
  const html = consoles('engineering', s, { priority: 'U', refit: 'O', shield: 'B' })
  assert.match(html, /A &#38; B/)
  assert.match(html, /Refit \[O\]/)
  assert.match(html, /Recharge priority &nbsp; \[U\]/)
  assert.equal((html.match(/data-id="reinforce-\d"/g) || []).length, 6)
  s.station.siege = true
  update()
  assert.equal(refit.disabled, true)
  assert.equal(refit.hidden, true)
  const manual = guide('manual', { keys: { ...bindings, priority: 'KeyU', refit: 'KeyO' } })
  assert.match(manual, /press O to refit/)
  assert.match(manual, /U cycles recharge priority/)
})
