// The Vite HTML transform runs this on the build machine. Visitors get a
// native disclosure for each trial, without starting a game or writing scores.
import { faceNames, normalizeDesign, stock } from '../configuration/Design.js'
import { encodeShip } from '../persistence/Blueprints.js'
import { challenges, runBenchmarks } from '../simulation/Trials.js'

const breakwater = normalizeDesign({
  ...stock,
  name: 'Breakwater',
  modules: { ...stock.modules, torpedoes: 2, kits: 0 },
  faces: [22, 4, 8, 8, 8, 8, 42],
})
const points = (n) => n.toLocaleString('en-US')
const total = (runs) => points(runs.reduce((sum, r) => sum + r.score, 0))
const firstBreach = ({ firstBreach: hit }) =>
  hit ? faceNames[hit.face] + ' · ' + hit.time.toFixed(1) + 's' : 'None'

function encounter({ id, name, description }, a, b) {
  const row = (label, format) =>
    `<tr><th scope="row">${label}</th><td>${format(a)}</td><td>${format(b)}</td></tr>`
  return `<details class="encounter"${id === 'dead-six' ? ' open' : ''}>
    <summary>
      <span>${name}</span>
      <span><span class="sr-only">Kestrel </span>${points(a.score)}</span>
      <span><span class="sr-only">Breakwater </span>${points(b.score)}</span>
    </summary>
    <table aria-label="${name} combat report">
      <caption>${description}</caption>
      <thead class="sr-only"><tr><th>Reading</th><th scope="col">Kestrel</th><th scope="col">Breakwater</th></tr></thead>
      <tbody>
        ${row('Outcome', (r) => (r.won ? 'Cleared' : r.relayHp === 0 ? 'Relay lost' : r.hull === 0 ? 'Ship lost' : 'Time up'))}
        ${a.deadline ? row('Relay left', (r) => r.relayHp + '%') : ''}
        ${row('Time', (r) => r.time + 's')}
        ${row('First breach', firstBreach)}
        ${row('Hull lost', (r) => 100 - r.hull + '%')}
        ${row('Energy used', (r) => r.energy + ' EN')}
      </tbody>
    </table>
    <a href="./play/?shipyard=1&amp;trial=${id}">Try ${name} <span aria-hidden="true">↗</span></a>
  </details>`
}

export function renderTrialReport(html) {
  if (!html.includes('<!--trial-report-->')) return html
  const a = runBenchmarks(stock)
  const b = runBenchmarks(breakwater)
  const link = `<a class="launch" href="./play/?shipyard=1#challenge=${encodeShip(breakwater)}">
    Challenge Breakwater <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 19 19 5 M6 5h13v13"/></svg>
  </a>`
  const report = `<figure class="trial-report">
    <figcaption>Automated comparison <span>Admiral</span></figcaption>
    <div class="totals">
      <span>Four trials<br />Total points</span>
      <span>Kestrel<b>${total(a)}</b></span>
      <span>Breakwater<b>${total(b)}</b></span>
    </div>
    ${challenges.map((trial, i) => encounter(trial, a[i], b[i])).join('')}
  </figure>`
  return html.replace('<!--trial-report-->', report).replace('<!--challenge-link-->', link)
}
