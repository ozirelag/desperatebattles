import { stock, hulls, faceNames } from '../configuration/Design.js'
export const gameTitle = 'Desperate Battles: The Final Outpost'

const symbols = {
  campaign: 'M12 2 22 21 12 16 2 21Z M12 10v6',
  continue: 'M4 6v5h5 M4 11A8 8 0 1 1 6 18 M12 7v5l3 2',
  shipyard:
    'M12 2 3 7v10l9 5 9-5V7L12 2 M12 2v5m0 10v5 M3 7l5 3m8 4 5 3M3 17l5-3m8-4 5-3M12 7l-4 3v4l4 3 4-3v-4Z',
  training: 'M2 8 12 3l10 5-10 5Z M6 11v5l6 4 6-4v-5 M22 8v8',
  skirmish: 'M6 6 2 2l2 6 13 12 3-3L7 4 2 2M14 19l5-5M10 15l-6 6-1-3 5-6M14 8l4-4 4-2-2 5-4 4M4 14l6 6',
  manual: 'M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14',
  settings:
    'M9 4l1-2h4l1 2 3 2 2-.2 2 4-2 2v2l1.5 2-2 3-3-.3-2 1-.7 2.3h-4l-1-2.3-2-1-3 .3-2-3 1.5-2v-3l-1.5-2 2-3 3 .3Z M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0',
  scores: 'M6 3h12v5q0 7-6 8-6-1-6-8Z M6 5H2q0 7 5 7 M18 5h4q0 7-5 7M12 16v4M7 21h10',
  credits: 'M5 21v-2a7 5 0 0 1 14 0v2ZM16 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0',
  sound: 'M3 9h4l6-5v16l-6-5H3ZM16 9q3 3 0 6 M19 5q6 7 0 14',
  mute: 'M3 9h4l6-5v16l-6-5H3ZM17 9l5 6m0-6-5 6',
  screen: 'M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6',
  close: 'M5 5l14 14 M5 19 19 5',
  arrow: 'm6 5 7 7-7 7m7-14 7 7-7 7',
}
export const icon = (id) =>
  '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="' + symbols[id] + '"/></svg>'
export const modes = ['Cadet', 'Pilot', 'Commander', 'Admiral']
export const esc = (str) => String(str).replace(/[<>&"']/g, (c) => '&#' + c.charCodeAt(0) + ';')
export const duration = (s) => Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0')
export const button = (id, label, cls = '', extra = '') =>
  '<button data-id="' + id + '" class="' + cls + '" ' + extra + '>' + label + '</button>'
export const panel = (title, body, cls = 'menu-panel') =>
  `<div class="veil"><section class="panel ${cls}"><header><h2>${title}</h2>${button('back', icon('close'), 'square', 'aria-label="Back"')}</header><article>${body}</article></section></div>`

export function fullscreenAvailable() {
  return (
    typeof document !== 'undefined' &&
    document.fullscreenEnabled !== false &&
    typeof document.documentElement?.requestFullscreen === 'function' &&
    typeof document.exitFullscreen === 'function'
  )
}

const items = {
  campaign: 'New Campaign',
  continue: 'Continue<span class="resume-suffix"> Campaign</span>',
  shipyard: 'Shipyard',
  training: 'Training',
  skirmish: 'Skirmish',
  manual: 'Flight Manual',
  settings: 'Settings',
  scores: 'High Scores',
  credits: 'Credits',
}
export function home(resume, muted, design = stock, stored = true) {
  const hull = hulls[design.hull]
  return `<div class="home">
    <a class="mast" href="../" aria-label="Back to Desperate Battles website"><span class="insignia"></span><span>ORBITAL DEFENSE FLEET</span></a>
    <div class="tools">${button('audio', icon(muted ? 'mute' : 'sound'), 'square', 'aria-label="Toggle sound"')}${fullscreenAvailable() ? button('fullscreen', icon('screen'), 'square', 'aria-label="Fullscreen"') : ''}</div>
    <div class="stack">
      <h1 aria-label="${gameTitle}">
        <span class="wordmark">Desperate <span>Battles</span></span>
        <span class="subtitle">The Final Outpost</span>
      </h1>
      <p class="tagline">One ship. Five outposts. <span>An entire civilization counting on you.</span></p>
      <nav>${Object.entries(items)
        .map(([id, title], i) =>
          button(
            id,
            icon(id) + '<span>' + title + '</span>' + icon('arrow'),
            i === 0 ? 'selected' : '',
            id === 'continue' ? 'aria-label="Continue Campaign"' + (resume ? '' : ' disabled') : ''
          )
        )
        .join('')}</nav>
    </div>
    <div class="shipLabel"><span>${hull.call}</span> &nbsp;/&nbsp; ${esc(design.name)} <div>${hull.label}</div>${stored ? '' : '<small class="amber">Storage unavailable · session only</small>'}</div>
    <footer><div><kbd>↑</kbd> <kbd>↓</kbd> Navigate &nbsp;&nbsp; <kbd>Enter</kbd> Select</div><div class="status"><i></i>System online <b></b> v1.3.0</div></footer>
  </div>`
}
function briefingHelp(mode, keys) {
  if (mode === 'campaign') {
    return `The Veyr have crossed the rim. Intercept every fleet before the last human jump relay falls.
      <span class="key-hint">Open the galactic map with ${esc(keys.map)} to plot your first jump.</span>
      <span class="touch-hint">Tap <b>Map</b> to plot your first jump. Steer with the left stick and adjust the <b>Thrust</b> slider to change speed.</span>`
  }
  return `Clear a single sector of Veyr craft.
    <span class="key-hint">Hold ${esc(keys.track)} to track. Hold ${esc(keys.fire)} or left click to fire the beam.
    Press ${esc(keys.special)} or right click to launch a guided photon torpedo. Hold ${esc(keys.brake)} to brake.</span>
    <span class="touch-hint">Steer with the left stick. Tap <b>Track</b> to follow your target.
    Hold <b>Fire</b> for the beam or tap <b>Torpedo</b>. Hold <b>Brake</b> to stop.</span>`
}

export function briefing(mode, diff, seed, hasSave, keys, design = stock, stored = true) {
  return panel(
    mode === 'campaign' ? 'New campaign' : 'Skirmish',
    `
    <h3>${mode === 'campaign' ? 'Operation  /  Last Light' : 'Free engagement'}</h3>
    <p>${briefingHelp(mode, keys)}</p>
    ${button('shipyard', 'Shipyard · ' + esc(design.name) + ' / ' + hulls[design.hull].label + icon('arrow'), 'brief-fit')}
    ${stored ? '' : '<small class="amber">Storage unavailable. This fit is active for the current session only.</small>'}
    <h4>Difficulty</h4><div class="tabs difficulty-tabs">${modes.map((m, i) => button('diff' + i, m, diff === i ? 'on' : '')).join('')}</div>
    <p id="difftext">${difficultyHint(diff)}</p>
    <label>Sector seed <input maxlength="32" id="seed" value="${esc(seed)}" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" enterkeyhint="done"></label>
    ${mode === 'campaign' && hasSave ? '<p class="amber">Launching replaces your current campaign save.</p>' : ''}
    ${button('launch', 'Launch ' + icon('arrow'), 'primary')}`
  )
}
export const difficultyHint = (i) =>
  [
    'Cadet offers strong aim assistance and more time to respond.',
    'Pilot balances assisted targeting and strategic pressure.',
    'Commander brings coordinated fleets and faster sieges.',
    'Admiral demands precise aim and rapid interceptions.',
  ][i]
export function results(sim, trial = false) {
  const r = sim.report(),
    st = sim.stats,
    won = sim.result === 'victory'
  const elapsed = sim.time.toFixed(sim.rescue ? 2 : 1) + 's'
  let title = won ? 'Mission complete' : 'Mission failed'
  if (sim.rescue)
    title =
      sim.current.station.hp <= 0 ? sim.rescue.name + ' lost' : won ? sim.rescue.name + ' saved' : 'Ship lost'
  return panel(
    esc(title),
    `
    <h3>${esc(sim.design.name)} / ${hulls[sim.design.hull].label}</h3>
    <h3>${trial ? 'Unranked test flight' : esc(r.rank) + ' &nbsp; / &nbsp; ' + r.score + ' pts'}</h3>
    ${Object.entries({
      ...(sim.rescue
        ? {
            [won ? 'Time to relief' : 'Time flown']: elapsed + ' / ' + sim.rescue.deadline + 's',
            'Relay integrity': Math.ceil(sim.current.station.hp) + '%',
          }
        : { 'Mission duration': trial ? elapsed : duration(sim.time) }),
      ...(trial
        ? {
            'First breach': st.firstBreach
              ? faceNames[st.firstBreach.face] + ' · ' + st.firstBreach.time.toFixed(1) + 's'
              : 'None',
          }
        : {}),
      'Ships destroyed': st.kills,
      'Fleets defeated': st.fleets,
      ...(sim.mode === 'campaign'
        ? {
            'Relays saved / lost': r.saved + ' / ' + st.lost,
            'Network retained': Math.round((100 * r.saved) / (r.saved + st.lost)) + '%',
          }
        : {}),
      'Energy expended': Math.round(st.energy),
      'Energy per kill': st.kills ? Math.round(st.energy / st.kills) : '—',
      Accuracy: r.efficiency + '%  (' + st.hits + ' / ' + st.shots + ')',
      'Damage sustained': Math.round(st.damage),
      'Jumps / dockings': st.jumps + ' / ' + st.docks,
    })
      .map(([k, v]) => '<label>' + k + '<strong>' + v + '</strong></label>')
      .join('')}
    <details class="damage-log"><summary>Shield report · ${Math.round(st.reserveSpent)} reserve spent</summary>
    ${st.absorbed.map((n, i) => '<div class="row">' + faceNames[i] + '<small>' + Math.round(n) + ' blocked · ' + Math.round(st.leaks[i]) + ' hull damage</small></div>').join('')}</details>
    <div class="tabs">${button('restart', 'Fly again', 'primary')}${trial ? button('endTrial', 'Back to Shipyard') : button('home', 'Main menu')}</div>`
  )
}
