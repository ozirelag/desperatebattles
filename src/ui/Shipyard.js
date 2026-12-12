import { button, esc, icon } from './Menu.js'
import {
  modules,
  hulls,
  presets,
  paints,
  faceNames,
  allocations,
  usedSpace,
  normalizeDesign,
  validName,
  performanceOf,
  forecast,
} from '../configuration/Design.js'
import {
  library,
  libraryLimit,
  writeLibrary,
  encodeShip,
  decodeShip,
  rankings,
  rankDesign,
} from '../persistence/Blueprints.js'
import { ShipPreview } from '../rendering/ShipPreview.js'
import { challenges, runBenchmarks } from '../simulation/Trials.js'

const tools = ['Outfit', 'Shields', 'Trials', 'Library']
const row = (label, value) => '<div><small>' + label + '</small><strong>' + value + '</strong></div>'
const option = (id, title, on, extra = '') =>
  button(id, title, on ? 'on' : '', 'aria-pressed="' + on + '" ' + extra)
const control = (id, label, plus, disabled) =>
  button(
    id,
    plus ? '+' : '−',
    'stepper',
    'aria-label="' + (plus ? 'Add ' : 'Remove ') + label + '" ' + (disabled ? 'disabled' : '')
  )
const percent = (n) => Math.round(n * 100) + '%'
const f = (n) => Number(n.toFixed(2))
const lookup = (el, id) => el.querySelector('#' + id)
export function shipyardMarkup(refit) {
  return `<article class="yard">
  <header>
    <div><small>Orbital Defense Fleet &nbsp; / &nbsp; ${refit ? 'Berthed' : 'Design bureau'}</small><h2>Shipyard</h2></div>
    <div class="yard-actions">${button('undo', 'Undo')}${button('reset', 'Reset hull')}${button('back', icon('close'), 'square', 'aria-label="Exit shipyard"')}</div>
  </header>
  <div class="yard-grid">
    <section class="yard-left">
      <div id="hull-picks"></div>
      <div class="yard-stage">
        <div class="yard-ring"></div>
        <canvas id="ship-view" aria-label="Ship preview. Drag or use the arrow keys to rotate." tabindex="0"></canvas>
        <small id="yard-id"></small>
        <div class="model-actions">${button('orient', 'Center')}${button('spin', 'Pause spin')}</div>
        <div id="paint"></div>
      </div>
      <div class="yard-name"><label>Ship name<input id="ship-name" autocomplete="off" maxlength="24" spellcheck="false"></label>
        ${button('save', 'Save blueprint')}</div>
      <div id="performance"></div>
    </section>
    <section class="yard-right">
      <div id="yard-tabs">${tools.map((t) => button('tab-' + t, t)).join('')}</div>
      <div id="yard-page" tabindex="-1"></div>
    </section>
  </div>
  <div class="yard-foot"><div id="yard-notice" role="status"></div>
    ${button('trial', 'Test flight')}${button('apply', (refit ? 'Refit ship' : 'Use ship') + icon('arrow'), 'primary')}
  </div></article>`
}

export function performanceMarkup(d) {
  const p = performanceOf(d),
    projection = forecast(d)
  return (
    '<div class="fit-stats">' +
    [
      row('Cruise', p.speed + ' m/s'),
      row('Boost', p.boostSpeed + ' m/s'),
      row('Turn', Math.round((p.turn * 180) / Math.PI) + '°/s'),
      row('Armor', percent(p.armor)),
      row('Energy', p.energy),
      row('Pulse', p.damage + ' dmg'),
      row('Burst', projection.shots + ' shots'),
      row('Shield', f(p.shieldRegen) + '/s'),
      row('Torpedoes', p.special),
      row('Repair kits', p.repairs),
    ].join('') +
    '</div><div class="flight-plan"><small>Round trip forecast</small><span>4 sectors each way · ' +
    projection.jump +
    ' EN per jump</span><b>' +
    projection.remaining +
    ' EN left</b></div>'
  )
}
function outfit(d) {
  const budget = hulls[d.hull].budget,
    free = budget - usedSpace(d)
  return `<div class="load-bar"><strong>Module space</strong><b>${free} free / ${budget}</b></div>
    <div class="slots">${Array.from({ length: budget }, (_, i) => '<i class="' + (i < budget - free ? 'used' : '') + '"></i>').join('')}</div>
    <p>${free ? 'Add modules or try a different fit.' : 'Remove a module to free space.'} Each square is one unit. Core systems stay installed.</p>
    ${Object.entries(modules)
      .map(([k, m]) => {
        const n = d.modules[k]
        return `<div class="part"><div><strong>${m.label}</strong><small>${m.help}</small></div>
      <span class="cost" title="${m.cost} units each">${'■'.repeat(m.cost)}</span>
      ${control('less-' + k, m.label, false, n === 0)}<b>${n}</b>${control('more-' + k, m.label, true, n === 4 || free < m.cost)}</div>`
      })
      .join('')}
    <div class="yard-details"><small>Flight plan · balanced power</small>${plan(d)}</div>`
}
function plan(d) {
  const p = performanceOf(d),
    travel = forecast(d)
  return `<p>30 s at full thrust with shields at ${f(travel.draw)} EN/s, one ${f(travel.seconds)} s burst at ${f(p.shotCost)} EN per pulse, and two jumps without relay discounts. No damage or boost.</p>
    <p>Cooling ${f(p.cooling)}/s · Pulse heat ${f(p.heat)} · Strafe ${p.translation} m/s · Jump cost ${percent(p.jumpFactor)}</p>`
}
export function shieldEditor(d) {
  const reserve = d.faces[6]
  return `<div class="load-bar"><strong>Shared reserve</strong><b>${reserve} / 100</b></div>
  <div class="reserve-bar">${d.faces.map((n, i) => '<i style="width:' + n + '%" title="' + faceNames[i] + ' ' + n + '"></i>').join('')}</div>
  <p>Each face absorbs hits first, then draws from the reserve. Spend reserve to reinforce one direction. Leave 20–55 shared.</p>
  <div class="shield-options">${Object.entries(allocations)
    .map(([k, a]) =>
      option(
        'plan-' + k,
        k,
        a.every((n, i) => n === d.faces[i])
      )
    )
    .join('')}</div>
  <div class="shield-layout">${faceNames
    .slice(0, 6)
    .map((name, i) => {
      const n = d.faces[i]
      return `<div class="part"><strong>${name}</strong><input type="range" aria-label="${name} capacity" min="2" max="40" step="1" data-face="${i}" value="${n}">
      ${control('sub-' + i, name, false, n <= 2 || reserve >= 55)}<b>${n}</b>${control('plus-' + i, name, true, n >= 40 || reserve <= 20)}</div>`
    })
    .join('')}</div>
  <div class="yard-details"><small>Arc coverage</small><p>Port and starboard cover left and right. Dorsal and ventral cover above and below. Roll to bring a charged face to bear. The nose stays forward.</p></div>`
}
function libraryPage(ctx) {
  const items = library()
  const confirm = ctx.confirm
  return `<div class="load-bar"><strong>Saved blueprints</strong><b>${items.length} / ${libraryLimit}</b></div>
    <p>Stored in this browser. Use a different name to keep a second version. Loading replaces your draft and keeps an undo step.</p>
    ${
      items
        .map(
          (
            d,
            i
          ) => `<div class="part"><div><strong>${esc(d.name)}</strong><small>${hulls[d.hull].label} · ${usedSpace(d)} units</small></div>
    ${button('load-' + i, 'Load')}${button('delete-' + i, confirm === 'delete-' + i ? 'Confirm' : 'Delete', confirm === 'delete-' + i ? 'danger' : '')}</div>`
        )
        .join('') || '<div class="empty">Save a blueprint to start your fleet.</div>'
    }
    <div class="yard-details"><small>Share a design</small>
    <p>Send a code to another pilot or paste theirs below. Imported designs use the same budget and must earn their own scores.</p>
    <textarea id="ship-code" rows="3" aria-label="Blueprint share code" maxlength="704" spellcheck="false" placeholder="DB1.…">${validName(ctx.draft.name) ? encodeShip(ctx.draft) : ''}</textarea>
    <div class="code-actions">${button('copy', 'Copy my code')}${button('import', 'Import code')}</div></div>`
}
function trialPage(ctx) {
  const runs = ctx.runs,
    board = rankings()
  return `<div class="load-bar"><strong>Proving ground</strong><b>Unranked flight</b></div>
  <p>Choose a test flight or run the same automated pilot in all three encounters. Your campaign and high scores are safe.</p>
  ${challenges.map((c, i) => `<div class="part"><div><strong>${c.name}</strong><small>${c.description}</small></div>${option('choose-' + i, ctx.trial === i ? 'Selected' : 'Select', ctx.trial === i)}</div>`).join('')}
  ${button('bench', 'Run automated trials ' + icon('arrow'), 'yard-run')}
  ${
    runs
      ? `<div class="bench-results"><small>Result · ${runs.reduce((sum, r) => sum + r.score, 0)} points</small>
  ${runs.map((r) => `<div class="part"><div><strong>${r.name} · ${r.won ? 'Clear' : 'Failed'}</strong><small>${r.time}s · ${r.hull} hull · ${r.energy} EN used · ${r.reserveSpent} reserve used</small></div><b>${r.score}</b></div>`).join('')}</div>`
      : ''
  }
  <div class="yard-details"><small>Design leaderboard · this browser</small>
  <p>Top twelve by total score. Each kill earns 100. A clear earns 1,000 plus 5 per hull point and 10 per second left, less energy spent. Load a design to inspect its fit.</p>
  ${board.map(({ design, score }, i) => `<div class="part"><strong>${i + 1}. ${esc(design.name)}</strong><b>${score}</b>${button('rank-' + i, 'Load')}</div>`).join('')}</div>`
}

export class Shipyard {
  constructor(ui, ctx, reduced, leave) {
    this.ui = ui
    this.ctx = ctx
    this.leave = leave
    this.get = (id) => lookup(ui, id)
    this.preview = new ShipPreview(this.get('ship-view'))
    const sync = () => {
      ui.querySelector('[data-id="spin"]').textContent = this.preview.rotating ? 'Pause spin' : 'Auto spin'
    }
    this.get('ship-view').addEventListener('spinchange', sync)
    if (this.preview.renderer) this.preview.setRotating(!reduced)
    else {
      this.ui.querySelector('.model-actions').remove()
      this.get('ship-view').hidden = true
    }
    if (this.preview.renderer) sync()
    this.get('ship-name').oninput = (event) => {
      ctx.draft.name = event.target.value
      ctx.confirm = null
      this.notice(
        validName(ctx.draft.name) ? 'Save to keep this blueprint.' : 'Enter a ship name (1–24 characters).'
      )
      this.syncControls()
      const field = this.get('ship-code')
      if (field) field.value = validName(ctx.draft.name) ? encodeShip(ctx.draft) : ''
    }
    this.get('yard-page').oninput = (event) => {
      const el = event.target
      if (el.dataset.face === undefined) return
      const index = +el.dataset.face
      this.moveFace(index, el.valueAsNumber - ctx.draft.faces[index], false)
      this.updateFaces()
    }
    this.render()
  }
  dispose() {
    this.preview.dispose()
  }
  notice(text) {
    const status = this.get('yard-notice')
    if (status) status.textContent = text
  }
  syncControls() {
    const { draft, undo } = this.ctx
    for (const b of this.ui.querySelectorAll('[data-id^="delete-"]')) {
      const pending = this.ctx.confirm === b.dataset.id
      b.textContent = pending ? 'Confirm' : 'Delete'
      b.classList.toggle('danger', pending)
    }
    for (const id of ['apply', 'save', 'bench', 'trial']) {
      const el = this.ui.querySelector('[data-id="' + id + '"]')
      if (el) el.disabled = !validName(draft.name)
    }
    this.ui.querySelector('[data-id="undo"]').disabled = !undo.length
    this.ui.querySelector('[data-id="save"]').textContent =
      this.ctx.confirm === 'save' ? 'Overwrite?' : 'Save blueprint'
  }
  showPage(reset = false) {
    const { page, draft } = this.ctx
    const el = this.get('yard-page'),
      pos = el.scrollTop
    const active = el.contains(document.activeElement) ? document.activeElement?.dataset.id : null
    el.innerHTML =
      page === 'Library'
        ? libraryPage(this.ctx)
        : page === 'Trials'
          ? trialPage(this.ctx)
          : page === 'Shields'
            ? shieldEditor(draft)
            : outfit(draft)
    if (active) el.querySelector('[data-id="' + active + '"]')?.focus({ preventScroll: true })
    el.scrollTop = reset ? 0 : pos
    for (const b of this.get('yard-tabs').children) {
      const chosen = b.dataset.id === 'tab-' + page
      b.classList.toggle('on', chosen)
      b.setAttribute('aria-pressed', chosen)
    }
    this.syncControls()
  }
  updateFaces() {
    // Keep the native range input and pointer capture alive across a drag.
    const d = this.ctx.draft,
      root = this.get('yard-page'),
      reserve = d.faces[6]
    root.querySelector('.load-bar b').textContent = reserve + ' / 100'
    root.querySelectorAll('.reserve-bar i').forEach((el, i) => {
      el.style.width = d.faces[i] + '%'
      el.title = faceNames[i] + ' ' + d.faces[i]
    })
    root.querySelectorAll('.shield-layout .part').forEach((row, i) => {
      row.querySelector('input').value = d.faces[i]
      row.querySelector('b').textContent = d.faces[i]
      row.querySelector('[data-id^=sub]').disabled = d.faces[i] <= 2 || reserve >= 55
      row.querySelector('[data-id^=plus]').disabled = d.faces[i] >= 40 || reserve <= 20
    })
    root.querySelectorAll('.shield-options button').forEach((el) => {
      const chosen = allocations[el.dataset.id.slice(5)].every((n, i) => n === d.faces[i])
      el.classList.toggle('on', chosen)
      el.setAttribute('aria-pressed', chosen)
    })
    this.syncControls()
  }
  render() {
    const { draft: d } = this.ctx
    const buttonId = document.activeElement?.dataset.id
    const restoreFocus = buttonId?.startsWith('hull-') || buttonId?.startsWith('paint-')
    this.get('ship-name').value = d.name
    this.get('hull-picks').innerHTML = presets
      .map((p, i) =>
        option(
          'hull-' + i,
          '<small>' + hulls[p.hull].call + ' · ' + hulls[p.hull].budget + ' U</small>' + hulls[p.hull].label,
          p.hull === d.hull,
          'title="Load ' + hulls[p.hull].label + ' preset"'
        )
      )
      .join('')
    this.get('paint').innerHTML = Object.entries(paints)
      .map(([k, color]) =>
        option(
          'paint-' + k,
          '<i style="background:' + color + '"></i>',
          d.paint === k,
          'aria-label="' + k + ' livery" title="' + k + '"'
        )
      )
      .join('')
    this.get('yard-id').textContent =
      hulls[d.hull].role + (this.preview.renderer ? '  /  Drag to rotate' : '  /  Preview unavailable')
    this.get('performance').innerHTML = performanceMarkup(d)
    this.preview.setDesign(d)
    this.showPage()
    if (restoreFocus) this.ui.querySelector('[data-id="' + buttonId + '"]')?.focus({ preventScroll: true })
    this.notice(this.ctx.message || 'Choose a hull preset, then customize your ship.')
    this.ctx.message = ''
  }
  edit(change, redraw = true) {
    const ctx = this.ctx
    ctx.undo.push(structuredClone(ctx.draft))
    if (ctx.undo.length > 80) ctx.undo.shift()
    change(ctx.draft)
    ctx.confirm = null
    ctx.runs = null
    if (redraw) this.render()
    this.notice('Draft changed. Save a copy or use this fit.')
  }
  load(d) {
    this.edit(() => {
      this.ctx.draft = normalizeDesign(d)
    })
  }
  moveFace(index, step, redraw = true) {
    const [low, high] = [2, 40],
      faces = this.ctx.draft.faces
    const n = Math.max(low - faces[index], faces[6] - 55, Math.min(high - faces[index], faces[6] - 20, step))
    if (n)
      this.edit((d) => {
        d.faces[index] += n
        d.faces[6] -= n
      }, redraw)
    if (n !== step) this.notice('Face limits 2–40. Keep 20–55 points in reserve.')
  }
  async action(id) {
    const ctx = this.ctx,
      d = ctx.draft
    const [op, key] = id.split('-')
    const confirmed = ctx.confirm === id
    ctx.confirm = null
    this.syncControls()
    try {
      switch (op) {
        case 'back':
        case 'apply':
        case 'trial':
          if (op !== 'back') ctx.draft = normalizeDesign(d)
          return this.leave(op)
        case 'tab':
          ctx.page = key
          this.showPage(true)
          this.notice(
            key === 'Trials'
              ? 'Test flight launches the selected exercise.'
              : (ctx.refit ? 'Refit ship' : 'Use ship') +
                  ' applies your draft. Save blueprint keeps a separate copy.'
          )
          break
        case 'undo':
          if (ctx.undo.length) {
            ctx.draft = ctx.undo.pop()
            ctx.runs = null
            this.render()
            this.notice('Previous fit restored.')
          }
          break
        case 'reset':
          this.load(presets.find((p) => p.hull === d.hull))
          break
        case 'hull':
          if (presets[key].hull !== d.hull) this.load(presets[key])
          break
        case 'paint':
          this.edit((d) => (d.paint = key))
          break
        case 'spin':
          this.preview.setRotating(!this.preview.rotating)
          break
        case 'orient':
          this.preview.reset()
          break
        case 'less':
        case 'more':
          if (
            op === 'less'
              ? d.modules[key] > 0
              : d.modules[key] < 4 && usedSpace(d) + modules[key].cost <= hulls[d.hull].budget
          )
            this.edit((d) => (d.modules[key] += op === 'more' ? 1 : -1))
          break
        case 'plan':
          this.edit((d) => (d.faces = allocations[key].slice()))
          break
        case 'plus':
        case 'sub':
          this.moveFace(+key, op === 'plus' ? 1 : -1)
          break
        case 'choose':
          ctx.trial = +key
          this.showPage()
          this.notice('Test flight · ' + challenges[key].name)
          break
        case 'bench': {
          const results = runBenchmarks(normalizeDesign(d))
          ctx.runs = results
          const saved = rankDesign(d, results)
          this.showPage()
          this.ui.querySelector('.bench-results').scrollIntoView({ block: 'nearest' })
          this.notice(
            saved
              ? 'Trials complete · ' + results.reduce((a, r) => a + r.score, 0) + ' points'
              : 'Trials complete. Could not save leaderboard.'
          )
          break
        }
        case 'rank':
          this.load(rankings()[key].design)
          break
        case 'load':
          this.load(library()[key])
          break
        case 'delete': {
          if (!confirmed) {
            ctx.confirm = id
            this.showPage()
            this.notice('Confirm to delete the saved blueprint.')
            break
          }
          const all = library()
          all.splice(+key, 1)
          writeLibrary(all)
          this.showPage()
          this.notice('Blueprint deleted. Current draft retained.')
          break
        }
        case 'save': {
          const fit = normalizeDesign(d)
          const all = library(),
            i = all.findIndex((x) => x.name.toLowerCase() === fit.name.toLowerCase())
          if (i >= 0 && !confirmed) {
            ctx.confirm = id
            this.syncControls()
            this.notice('Name already saved. Press Overwrite or rename this ship.')
            break
          }
          if (i >= 0) all[i] = fit
          else all.push(fit)
          writeLibrary(all)
          ctx.page = 'Library'
          this.showPage(true)
          this.notice('Saved ' + fit.name + ' in this browser.')
          break
        }
        case 'copy': {
          const field = this.get('ship-code')
          field.value = encodeShip(d)
          field.select()
          try {
            await navigator.clipboard.writeText(field.value)
            this.notice('Blueprint code copied.')
          } catch {
            this.notice('Code selected. Use Copy on your keyboard.')
          }
          break
        }
        case 'import':
          this.load(decodeShip(this.get('ship-code').value))
          this.notice('Blueprint imported. Save it or fly a trial.')
          break
      }
    } catch (error) {
      this.notice(error.message)
    }
  }
}
