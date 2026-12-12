import { panel, button, esc } from './Menu.js'
import { targetFace, recentHit, bankState } from './ShieldDisplay.js'
import { chargeText } from './Instruments.js'
import { faceNames, hulls } from '../configuration/Design.js'
import { flight } from '../configuration/balance.js'
import { focus } from '../simulation/Flight.js'
import { priorities, RESERVE, transferAmount, TRANSFER_FEE, TRANSFER_LIMIT } from '../simulation/Shields.js'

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

function shieldStatus(s) {
  const p = s.player
  const charge = chargeText(p.shield) + '%'
  if (!p.shields) return 'Off · ' + charge + ' stored'
  if (!p.energy) return 'No power · ' + charge + ' stored'
  if (p.shield >= 100) return 'Online · 100%'
  const state = p.shield > 0 ? 'Online' : 'Depleted'
  const wait = flight.regenDelay - (s.time - p.hitTime)
  const rate = (p.fit.shieldRegen * focus(p, 'shields') * p.systems.shield) / 100
  if (!rate) return state + ' · ' + charge + ' · Generator failed'
  if (wait > 0) return state + ' · ' + charge + ' · Regen in ' + wait.toFixed(1) + 's'
  return state + ' · ' + charge + ' · +' + rate.toFixed(1) + '%/s'
}

const shieldAction = (p) => (p.shields ? 'Deactivate shields' : 'Activate shields')
const tabs = (id, values) =>
  '<div class="tabs">' + values.map((k) => button(id + '-' + k, k)).join('') + '</div>'

function bank(name, i) {
  return `<div class="face-bank">
    <span>${name}</span><small></small>
    <progress aria-label="${name} charge" value="0"></progress>
    <b></b>
    ${i === RESERVE ? '<span class="shared-charge">Shared</span>' : button('reinforce-' + i, 'Reinforce', '', 'disabled')}
  </div>`
}

export function engineering(s, caps) {
  const key = esc(caps.priority || 'I')
  const refit = button(
    'refit',
    caps.touch ? 'Refit' : 'Refit [' + esc(caps.refit || 'Y') + ']',
    'primary',
    s.canRefit ? '' : 'hidden disabled'
  )
  return panel(
    'Engineering',
    `<div class="engine-summary">
        <div><strong>${esc(s.design.name)}</strong> &nbsp; / &nbsp; ${hulls[s.design.hull].label}</div>
        <div id="reserves"></div>${refit}
     </div>
     <div class="engineering-grid">
       <div>
         <h3>Directional shields</h3>
         <div class="row">
           <strong id="shield-status">${esc(shieldStatus(s))}</strong>
           ${button('shield', '<span id="shield-action">' + shieldAction(s.player) + '</span>' + (caps.touch ? '' : ' [' + esc(caps.shield) + ']'))}
         </div>
         ${faceNames.map(bank).join('')}
         <p>Reinforce a face with up to ${TRANSFER_LIMIT} points from the other five for ${TRANSFER_FEE} energy. Reserve covers overflow from any face.</p>
         <h3>Recharge priority${caps.touch ? '' : ' &nbsp; [' + key + ']'}</h3>
         ${tabs('priority', priorities)}
         <p>Balanced shares charge by deficit. Approach fills fore first. Escape fills aft first.</p>
       </div>
       <div>
         <h3>Power priority</h3>
         ${tabs('power', powers)}
         <p>Priority boosts output by 45% at a cost of 15% to other systems. Sensors improve scanner efficiency.</p>
         <h3>Damage control</h3>
         ${Object.entries(names)
           .map(
             ([k, title]) =>
               '<label>' +
               title +
               '<span id="sys-' +
               k +
               '"></span>' +
               button('repair-' + k, 'Repair', '', 'aria-label="Repair ' + title + '"') +
               '</label>'
           )
           .join('')}
         <p>One kit and ${flight.repairCost} energy restore a subsystem and up to ${flight.hullRepair} hull.</p>
         ${button('repair', 'Repair hull + worst system')}
       </div>
     </div>`,
    'engine'
  )
}

function bankLabel(p, i, state, hit, target) {
  if (hit) return p.lastBreach ? 'HULL HIT' : 'HIT'
  if (state === 'offline') return 'OFF'
  if (state === 'open') return 'OPEN'
  if (p.faces[i] <= 1e-6) return 'EMPTY'
  return target ? 'TGT' : ''
}

function updateBanks(s, ui) {
  const p = s.player
  const struck = recentHit(s)
  const tracked = targetFace(s)
  const online = p.shields && p.energy > 0
  const status = ui.querySelector('#shield-status')
  status.textContent = shieldStatus(s)
  status.className = online && p.shield > 0 ? '' : 'amber'
  ui.querySelector('#shield-action').textContent = shieldAction(p)
  ui.querySelectorAll('.face-bank').forEach((row, i) => {
    const charge = p.faces[i]
    const cap = p.fit.faces[i]
    const ratio = cap ? charge / cap : 0
    const hit = i === struck
    const state = bankState(p, i)
    row.dataset.state = state
    row.classList.toggle('target-bank', i === tracked)
    row.classList.toggle('struck-bank', hit)
    row.querySelector('small').textContent = bankLabel(p, i, state, hit, i === tracked)
    row.querySelector('progress').value = ratio
    row.querySelector('b').textContent = chargeText(charge) + '/' + cap
    if (i === RESERVE) return
    const amount = transferAmount(p, i)
    const control = row.querySelector('button')
    control.disabled = !amount
    const move = amount < 0.1 ? '<0.1' : String(Math.floor(amount * 10 + 1e-6) / 10)
    control.textContent = amount ? 'Move +' + move : 'Reinforce'
    control.setAttribute(
      'aria-label',
      'Reinforce ' + faceNames[i] + (amount ? ' by ' + move + ' for ' + TRANSFER_FEE + ' energy' : '')
    )
  })
}

export function updateEngineering(s, ui) {
  const p = s.player
  const refit = ui.querySelector('[data-id="refit"]')
  refit.disabled = refit.hidden = !s.canRefit
  updateBanks(s, ui)
  ui.querySelectorAll('.tabs button').forEach((b) => {
    const selected = b.dataset.id === 'power-' + p.power || b.dataset.id === 'priority-' + p.priority
    b.classList.toggle('on', selected)
    b.setAttribute('aria-pressed', String(selected))
  })
  ui.querySelector('#reserves').textContent = [
    Math.floor(p.energy) + '/' + p.fit.energy + ' EN',
    Math.ceil(p.hull) + '% hull',
    p.repairs + '/' + p.fit.repairs + ' kits',
    p.special + '/' + p.fit.special + ' torpedoes',
    Math.round(p.fit.armor * 100) + '% armor',
  ].join('  ·  ')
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
