import { faceNames, forecast, hulls, modules, performanceOf, presets } from '../configuration/Design.js'
import { legacyRankings, library, previousRankings, rankings } from '../persistence/Blueprints.js'
import { challenges } from '../simulation/Trials.js'
import { button, esc } from './Menu.js'

export const totalScore = (runs) => runs.reduce((n, row) => n + row.score, 0)
const firstHit = (r) =>
  r.firstBreach ? faceNames[r.firstBreach.face] + ' · ' + r.firstBreach.time.toFixed(1) + 's' : 'None'
const relay = (r) =>
  r.won ? r.relayHp + '% · ' + r.reliefTime + 's' : r.relayHp === 0 ? 'Relay lost' : 'Ship lost'
const pair = (label, a, b) =>
  '<div class="test-row"><span>' + label + '</span><b>' + a + '</b><b>' + b + '</b></div>'

export function opponent(ctx) {
  // With no pin, compare a modification against its own stock hull.
  return ctx.reference || presets.find((p) => p.hull === ctx.draft.hull)
}

function picker(ctx) {
  const group = (title, list, op) =>
    list.length
      ? `<div class="yard-details"><small>${title}</small>${list
          .map(
            (d, i) =>
              `<div class="part"><strong>${esc(d.name)}</strong><small>${hulls[d.hull].label}</small>${button(op + '-' + i, 'Pick', '', 'aria-label="Pick ' + esc(d.name) + ' as B"')}</div>`
          )
          .join('')}</div>`
      : ''
  return `<div class="load-bar"><strong>Choose comparison ship</strong>${button('cancelpick', 'Back')}</div>
    <p>Keep a copy of a design here as you edit your draft. Both ships face the same opponents.</p>
    ${group('Incoming challenge', ctx.shared ? [ctx.shared] : [], 'shared')}
    ${group('Fleet issue', presets, 'factory')}
    ${group('Your library', library(), 'stored')}
    ${group(
      'Current four-trial leaderboard',
      rankings().map((r) => r.design),
      'scored'
    )}
    ${group(
      'Earlier four-trial designs · previous flight model',
      previousRankings().map((r) => r.design),
      'previousFour'
    )}
    ${group(
      'Earlier three-trial designs',
      legacyRankings().map((r) => r.design),
      'previous'
    )}`
}

function summary(d, tag) {
  const fit = performanceOf(d)
  return `<div><small>${tag} · ${hulls[d.hull].label}</small>
  <strong>${esc(d.name.trim() || 'Unnamed ship')}</strong>
  <span>${fit.speed} m/s · ${Math.round(fit.armor * 100)}% armor</span></div>`
}

function differences(draft, other) {
  const [a, b] = [draft, other].map(forecast)
  const [left, right] = [draft, other].map(performanceOf)
  const changed = Object.keys(modules).filter((k) => draft.modules[k] !== other.modules[k])
  return `<details class="compare-stats">
      <summary>Compare modules, flight and shields</summary>
      ${pair('Equipment', 'A · Draft', 'B · Reference')}
      ${changed.map((k) => pair(modules[k].label, draft.modules[k], other.modules[k])).join('') || '<p>Both designs carry the same modules.</p>'}
      ${pair('Turn', Math.round((left.turn * 180) / Math.PI) + '°/s', Math.round((right.turn * 180) / Math.PI) + '°/s')}
      ${pair('Pulse', left.damage + ' dmg', right.damage + ' dmg')}
      ${pair('Cold burst', a.seconds.toFixed(2) + 's', b.seconds.toFixed(2) + 's')}
      ${pair('Flight draw', a.draw.toFixed(2) + ' EN/s', b.draw.toFixed(2) + ' EN/s')}
      ${pair('Return energy', a.remaining + ' EN', b.remaining + ' EN')}
      ${pair('Recharge', left.shieldRegen.toFixed(1) + '/s', right.shieldRegen.toFixed(1) + '/s')}
      ${faceNames.map((name, i) => pair(name, draft.faces[i], other.faces[i])).join('')}
    </details>`
}

function diagnostics(a, b) {
  const row = (label, format) => pair(label, format(a), format(b))
  const banks = faceNames
    .slice(0, 6)
    .map((name, i) => row(name, (r) => r.absorbed[i].toFixed(1) + ' / ' + r.leaks[i].toFixed(1)))
    .join('')
  return `<div class="test-detail">
    ${row('Outcome', (r) => (r.won ? 'Cleared' : r.hull === 0 ? 'Ship lost' : r.relayHp === 0 ? 'Relay lost' : 'Time up'))}
    ${a.deadline ? row('Orison', relay) : ''}
    ${row('Flight time', (r) => r.time + 's')}
    ${row('Kills', (r) => r.kills)}
    ${row('Hull left', (r) => r.hull + '%')}
    ${row('Energy spent', (r) => r.energy)}
    ${row('Reserve used', (r) => r.reserveSpent)}
    ${row('First breach', firstHit)}
    <small>Damage blocked / hull lost</small>${banks}</div>`
}
function results(ctx) {
  const a = ctx.runs,
    b = ctx.referenceRuns
  const left = totalScore(a),
    right = totalScore(b),
    delta = left - right
  const verdict =
    a === b
      ? 'Identical designs'
      : delta === 0
        ? 'Even score'
        : delta > 0
          ? 'Draft ahead by ' + delta
          : 'Draft behind by ' + -delta
  return `<section class="bench-results" aria-label="Trial comparison">
    <div class="load-bar"><strong>${verdict}</strong><b>4 trials</b></div>
    ${pair('Points', 'A · ' + left, 'B · ' + right)}
    ${a
      .map((r, i) => {
        const open = i === ctx.inspect
        return (
          button(
            'inspect-' + i,
            `<span>${open ? '−' : '+'} ${r.name}</span><b>${r.score}</b><b>${b[i].score}</b>`,
            'test-row',
            'aria-expanded="' + open + '"'
          ) + (open ? diagnostics(r, b[i]) : '')
        )
      })
      .join('')}
    <p>Open any result to compare hits by direction. Only the draft can earn a place on the local leaderboard.</p>
    </section>`
}

function board(rows, action = 'rank') {
  return rows
    .map(
      (
        { design, score },
        i
      ) => `<div class="part"><strong>${i + 1}. ${esc(design.name)}</strong><b>${score}</b>
    ${button(action + '-' + i, 'Load', '', 'aria-label="Load ' + esc(design.name) + '"')}</div>`
    )
    .join('')
}

function archive(title, reason, rows, action) {
  if (!rows.length) return ''
  return `<details class="compare-stats"><summary>${title}</summary>
    <p>${reason} Load a design and run a comparison to rank it under the current flight model.</p>
    ${board(rows, action)}</details>`
}

export function trialPage(ctx) {
  if (ctx.picking) return picker(ctx)
  const other = opponent(ctx)
  const otherLabel = ctx.reference ? (ctx.reference === ctx.shared ? 'Challenge' : 'Pinned') : 'Stock'
  return `<div class="load-bar"><strong>Test flight</strong><b>Admiral · Unranked</b></div>
    <div class="trial-choices">${challenges.map((c, i) => button('choose-' + i, c.name, i === ctx.trial ? 'on' : '', 'aria-pressed="' + (i === ctx.trial) + '"')).join('')}</div>
    <p>${challenges[ctx.trial].description} Choose Test flight to fly your draft.</p>
    <div class="yard-details compare-designs">
      <small>Design comparison</small>
      <div class="test-pair">${summary(ctx.draft, 'A · Draft')}${summary(other, 'B · ' + otherLabel)}</div>
      <div class="test-actions">
        ${button('pin', 'Pin draft as B')}${button('pick', 'Change B')}${button('loadref', 'Load B')}
      </div>
      ${differences(ctx.draft, other)}
      <p>One automated pilot flies both designs through all four trials. Pick a different B or pin your draft before editing.</p>
      ${button('bench', 'Run comparison', 'yard-run')}
      ${button('share', 'Copy draft challenge link', 'share-draft')}
      <input type="text" id="challenge-url" aria-label="Draft challenge link" readonly hidden>
    </div>
    ${ctx.runs && ctx.referenceRuns ? results(ctx) : ''}
    <div class="yard-details"><small>Design leaderboard · this browser</small>
    <p>Top twelve across all four trials under the current flight model. Each kill earns 100. A clear earns 1,000 plus 5 per hull point and 10 per second left on the 60-second clock, less energy spent. Last Signal also requires saving Orison.</p>
    ${board(rankings()) || '<p>Run a comparison to place your first design.</p>'}</div>
    ${archive('Earlier four-trial leaderboard', 'These runs used the previous flight model.', previousRankings(), 'archiveFour')}
    ${archive('Earlier three-trial leaderboard', 'These runs predate Last Signal.', legacyRankings(), 'archive')}`
}
