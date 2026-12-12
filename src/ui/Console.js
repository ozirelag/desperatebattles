import { panel, button, esc, duration } from './Menu.js'
import { distance } from '../simulation/Galaxy.js'
import { travel, flight } from '../configuration/balance.js'
import { coverage, adjustment } from '../simulation/Navigation.js'
import { focus } from '../simulation/Flight.js'
import { engineering, updateEngineering } from './Engineering.js'
import { faceNames } from '../configuration/Design.js'

const info = (title, value, extra = '') =>
  `<div class="row${extra ? ' ' + extra : ''}">${title}<strong>${value}</strong></div>`
export function consoles(view, s, caps) {
  if (view === 'scanner')
    return panel(
      'Long-range scanner',
      `<canvas id="scan" aria-label="Local contacts, bearings and fleet traffic"></canvas>
       <div class="row scan-tools">
         <span class="scan-keys">[${esc(caps.cycle)}] Cycle &nbsp; [${esc(caps.nearest)}] Nearest &nbsp; [${esc(caps.scanner)}] Close</span>
         <div class="scan-targets">${button('cycle', 'Cycle')}${button('nearest', 'Nearest')}</div>
         <strong id="draw"></strong>
       </div>`,
      'scanner'
    )
  if (view === 'engineering') return engineering(s, caps)
  if (view === 'tactical') return panel('Tactical log', '<div id="log"></div>', 'tactical')
  return panel(
    'Galactic map',
    `<div class="mapgrid"><div class="chart-frame"><div class="chart">
    ${s.galaxy.sectors.map((t) => button('cell-' + t.id, '<small>' + t.code + '</small><span></span>', 'sector', 'aria-label="' + t.code + '"')).join('')}
    <svg viewBox="0 0 100 100" class="route" aria-hidden="true"></svg></div></div>
    <div class="details">
      <div class="row map-current">Current &nbsp; ${s.current.code}<strong id="reserve"></strong></div>
      <label class="map-zoom"><input type="checkbox">Large grid</label>
      <div id="course"></div>
      ${button('jump', 'Engage jump', 'primary')}
      <div class="legend"><b>▲</b> You &nbsp; <b>⬡</b> Relay &nbsp; <em>◆</em> Veyr &nbsp; + Supplies</div>
      <h3>Relay network</h3><div id="sites"></div>
      <div id="intel"></div>
    </div></div>`,
    'galaxy'
  )
}
function map(s, ui) {
  const { sectors, fleets } = s.galaxy,
    dest = sectors[s.destination],
    cost = s.cost(),
    p = s.player
  const active = sectors.filter((t) => t.station)
  const forces = new Map()
  let routes = ''
  for (const fleet of fleets) {
    const from = sectors[fleet.sector],
      to = sectors[fleet.next]
    if (!forces.has(from.id)) forces.set(from.id, [])
    forces.get(from.id).push(fleet)
    if (to !== from && s.sector !== from.id)
      routes += `<path d="M${from.x * 10 + 5} ${from.y * 10 + 5} L${to.x * 10 + 5} ${to.y * 10 + 5}" stroke="#ff986f" stroke-dasharray="1 1"/>`
  }
  ui.querySelectorAll('.sector').forEach((cell, i) => {
    const tile = sectors[i],
      station = tile.station,
      local = forces.get(i)
    const cargo = !tile.looted && ['Cache', 'Salvage'].includes(tile.type)
    const link = coverage(s, i)
    const classes =
      'sector' +
      (link.linked ? ' linked' : '') +
      (link.losses ? ' impaired' : '') +
      (s.sector === i ? ' here' : '') +
      (i === s.destination ? ' plotted' : '') +
      (station?.threat ? ' danger' : '')
    if (!cell.title || cell.className !== classes) {
      cell.className = classes
      cell.setAttribute('aria-pressed', String(i === s.destination))
    }
    const description =
      tile.code +
      ' · ' +
      tile.type +
      (link.linked ? ' · Relay coverage' : '') +
      (link.losses ? ' · Disrupted' : '') +
      (station ? ' / ' + station.name : '') +
      (local ? ' · Veyr' : '') +
      (station?.threat ? ' · Under threat' : '') +
      (s.sector === i ? ' · Current sector' : '')
    if (cell.title !== description) {
      cell.title = description
      cell.setAttribute('aria-label', description)
    }
    const symbols =
      (i === s.sector ? '<b>▲</b>' : '') +
      (station?.hp ? '<b>⬡</b>' : station ? '×' : cargo ? '+' : '') +
      (local ? '<em>◆</em>' : '')
    if (cell.lastChild.innerHTML !== symbols) cell.lastChild.innerHTML = symbols
  })
  ui.querySelector('.route').innerHTML =
    routes +
    `<path d="M${s.current.x * 10 + 5} ${s.current.y * 10 + 5} L${dest.x * 10 + 5} ${dest.y * 10 + 5}" stroke="#76edff" stroke-dasharray=".6 1"/>`
  const jump = ui.querySelector('[data-id="jump"]')
  const tow = cost > p.energy && dest.station?.hp
  jump.textContent = s.docking
    ? 'Docking in progress'
    : tow
      ? 'Emergency tow'
      : cost > p.energy
        ? 'Insufficient energy'
        : 'Engage jump'
  jump.disabled = s.docking || !cost || (cost > p.energy && !tow)
  ui.querySelector('#reserve').textContent = Math.floor(p.energy) + '/' + p.fit.energy + ' EN'
  const encounters = forces.get(dest.id) || []
  const delta = cost ? Math.round(adjustment(s, dest.id) * 100) : 0
  ui.querySelector('#course').innerHTML =
    `<h3>${dest.code} &nbsp; / &nbsp; ${dest.station?.name || dest.type}</h3>` +
    info('Range', distance(s.sector, dest.id).toFixed(1) + ' sectors') +
    info('Network', delta ? (delta > 0 ? '+' : '') + delta + '%' : '—') +
    info('Jump cost', cost + ' EN', 'jump-cost') +
    encounters
      .map(
        (f) =>
          '<p class="amber">' +
          f.ships.map((e) => e.type).join(', ') +
          (f.sector === f.next || s.sector === f.sector
            ? ''
            : ' → ' + sectors[f.next].code + ' in ' + Math.ceil(f.eta) + 's') +
          '</p>'
      )
      .join('')
  ui.querySelector('#sites').innerHTML = active
    .map(
      (t) =>
        '<div class="row ' +
        (t.station.threat ? 'amber' : '') +
        '">' +
        t.code +
        ' · ' +
        t.station.name +
        (t.station.siege ? ' · Siege' : '') +
        '<strong>' +
        (t.station.siege
          ? '~' + Math.ceil(t.station.hp / t.station.drain) + 's · '
          : t.station.threat
            ? 'ALERT '
            : '') +
        (t.station.hp ? Math.ceil(t.station.hp) + '%' : 'OFFLINE') +
        '</strong></div>'
    )
    .join('')
  ui.querySelector('#intel').textContent =
    s.mode === 'training'
      ? s.stats.kills
        ? 'Return to ' + active[0].code + ' and dock.'
        : 'Intercept the Scout in ' + sectors[fleets[0].sector].code + '.'
      : fleets.length +
        ' fleets  /  Live  ·  Teal sectors save ' +
        Math.round(travel.relayDiscount * 100) +
        '% per endpoint.'
}
export function updateConsole(view, s, ui, history = []) {
  const p = s.player
  if (view === 'map') map(s, ui)
  if (view === 'scanner') {
    ui.querySelectorAll('.scan-targets button').forEach((b) => {
      b.disabled = !s.enemies.length
    })
    ui.querySelector('#draw').textContent =
      Math.floor(p.energy) +
      '/' +
      p.fit.energy +
      ' EN  −' +
      (s.docked ? 0 : flight.scannerCost / focus(p, 'sensors')).toFixed(1) +
      '/s'
  }
  if (view === 'engineering') updateEngineering(s, ui)
  if (view === 'tactical')
    ui.querySelector('#log').innerHTML =
      info('Ship', esc(s.design.name)) +
      info('Flight time', duration(s.time)) +
      info('Veyr fleets left', s.galaxy.fleets.length) +
      info('Local contacts', s.enemies.length) +
      info('Kills', s.stats.kills) +
      info('Position (m)', p.pos.toArray().map(Math.round).join(' / ')) +
      info('Seed', esc(s.seed)) +
      '<h3>Shields &nbsp; / &nbsp; Blocked · Hull damage</h3>' +
      s.stats.absorbed
        .map((value, i) => info(faceNames[i], value.toFixed(1) + ' · ' + s.stats.leaks[i].toFixed(1)))
        .join('') +
      info('Reserve charge used', s.stats.reserveSpent.toFixed(1)) +
      '<h3>Communications</h3>' +
      history
        .slice(-7)
        .reverse()
        .map((e) => '<p>' + esc(e) + '</p>')
        .join('')
}
