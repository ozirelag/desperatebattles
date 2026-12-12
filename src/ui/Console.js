import { panel, button, esc, duration } from './Menu.js'
import { distance } from '../simulation/Galaxy.js'
import { travel, flight } from '../configuration/balance.js'
import { coverage, adjustment } from '../simulation/Navigation.js'
import { focus } from '../simulation/Flight.js'

const powers = ['balanced', 'engines', 'shields', 'combat', 'sensors']
const names = {
  engines: 'Main engines',
  thrusters: 'Maneuvering thrusters',
  navigation: 'Navigation computer',
  drive: 'Jump drive',
  shield: 'Shield generator',
  scanner: 'Long-range scanner',
  targeting: 'Targeting computer',
  comms: 'Communications',
}
const info = (title, value) => `<div class="row">${title}<strong>${value}</strong></div>`
function shieldStatus(s) {
  const p = s.player
  const charge = Math.floor(p.shield) + '%'
  if (!p.shields) return 'Off · ' + charge + ' stored'
  if (!p.energy) return 'No power · ' + charge + ' stored'
  if (p.shield >= 100) return 'Online · 100%'
  const state = p.shield > 0 ? 'Online' : 'Depleted'
  const wait = flight.regenDelay - (s.time - p.hitTime)
  const rate = (flight.shieldRegen * focus(p, 'shields') * p.systems.shield) / 100
  if (!rate) return state + ' · ' + charge + ' · Generator failed'
  if (wait > 0) return state + ' · ' + charge + ' · Regen in ' + wait.toFixed(1) + 's'
  return state + ' · ' + charge + ' · +' + rate.toFixed(1) + '%/s'
}
const shieldAction = (p) => (p.shields ? 'Deactivate shields' : 'Activate shields')
export function consoles(view, s, caps) {
  if (view === 'scanner')
    return panel(
      'Long-range scanner',
      `<canvas id="scan"></canvas><div class="row">[${caps.cycle}] Cycle &nbsp; [${caps.nearest}] Nearest &nbsp; [${caps.scanner}] Close <strong id="draw"></strong></div>`,
      'scanner'
    )
  if (view === 'engineering')
    return panel(
      'Engineering',
      `
      <div class="row">
        <strong id="shield-status">${shieldStatus(s)}</strong>
        ${button('shield', '<span id="shield-action">' + shieldAction(s.player) + '</span> [' + esc(caps.shield) + ']')}
      </div>
      <h3>Power priority</h3><div class="tabs">${powers.map((k) => button('power-' + k, k)).join('')}</div>
      <p>Priority boosts output by 45% at a cost of 15% to other systems. Sensors improve scanner efficiency.</p>
      <div id="reserves"></div>
      <h3>Damage control</h3>
      ${Object.entries(names)
        .map(
          ([k, title]) =>
            '<label>' +
            title +
            '<span id="sys-' +
            k +
            '"></span>' +
            button('repair-' + k, 'Repair') +
            '</label>'
        )
        .join('')}
      <small>One kit and ${flight.repairCost} energy restore a subsystem and up to 26 hull.</small>
      ${button('repair', 'Repair hull + worst system')}`,
      'engine'
    )
  if (view === 'tactical') return panel('Tactical log', '<div id="log"></div>')
  return panel(
    'Galactic map',
    `<div class="mapgrid"><div class="chart">
    ${s.galaxy.sectors.map((t) => button('cell-' + t.id, '<small>' + t.code + '</small><span></span>', 'sector', 'aria-label="' + t.code + '"')).join('')}
    <svg viewBox="0 0 100 100" class="route"></svg></div>
    <div class="details"><div class="row">Current &nbsp; ${s.current.code}<strong id="reserve"></strong></div>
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
    cell.className =
      'sector' +
      (link.linked ? ' linked' : '') +
      (link.losses ? ' impaired' : '') +
      (s.sector === i ? ' here' : '') +
      (i === s.destination ? ' plotted' : '') +
      (station?.threat ? ' danger' : '')
    cell.title =
      tile.code +
      ' · ' +
      tile.type +
      (link.linked ? ' · Relay coverage' : '') +
      (link.losses ? ' · Disrupted' : '') +
      (station ? ' / ' + station.name : '') +
      (local ? ' · Veyr' : '')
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
  ui.querySelector('#reserve').textContent = Math.floor(p.energy) + ' EN'
  const encounters = forces.get(dest.id) || []
  const delta = cost ? Math.round(adjustment(s, dest.id) * 100) : 0
  ui.querySelector('#course').innerHTML =
    `<h3>${dest.code} &nbsp; / &nbsp; ${dest.station?.name || dest.type}</h3>` +
    info('Range', distance(s.sector, dest.id).toFixed(1) + ' sectors') +
    info('Network', delta ? (delta > 0 ? '+' : '') + delta + '%' : '—') +
    info('Jump cost', cost + ' EN') +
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
export function updateConsole(view, s, ui, history) {
  const p = s.player
  if (view === 'map') map(s, ui)
  if (view === 'scanner')
    ui.querySelector('#draw').textContent =
      Math.floor(p.energy) +
      ' EN  −' +
      (s.docked ? 0 : flight.scannerCost / focus(p, 'sensors')).toFixed(1) +
      '/s'
  if (view === 'engineering') {
    const status = ui.querySelector('#shield-status')
    status.textContent = shieldStatus(s)
    status.className = p.shields && p.shield > 0 && p.energy > 0 ? '' : 'amber'
    ui.querySelector('#shield-action').textContent = shieldAction(p)
    ui.querySelectorAll('.tabs button').forEach((b) =>
      b.classList.toggle('on', b.dataset.id === 'power-' + p.power)
    )
    ui.querySelector('#reserves').innerHTML = info(
      'Energy · Hull · Kits',
      [Math.floor(p.energy) + ' EN', Math.ceil(p.hull) + '%', p.repairs].join(' / ')
    )
    const available = p.repairs > 0 && p.energy >= flight.repairCost
    for (const [k, hp] of Object.entries(p.systems)) {
      const el = ui.querySelector('#sys-' + k)
      el.textContent = Math.ceil(hp) + '%'
      el.className = hp < 100 ? 'amber' : ''
      el.nextElementSibling.disabled = !available || hp === 100
    }
    ui.querySelector('[data-id="repair"]').disabled =
      !available || (p.hull === 100 && Object.values(p.systems).every((h) => h === 100))
  }
  if (view === 'tactical')
    ui.querySelector('#log').innerHTML =
      info('Flight time', duration(s.time)) +
      info('Veyr fleets left', s.galaxy.fleets.length) +
      info('Local contacts', s.enemies.length) +
      info('Kills', s.stats.kills) +
      info('Position (m)', p.pos.toArray().map(Math.round).join(' / ')) +
      info('Seed', esc(s.seed)) +
      '<h3>Communications</h3>' +
      history
        .slice(-7)
        .reverse()
        .map((e) => '<p>' + esc(e) + '</p>')
        .join('')
}
