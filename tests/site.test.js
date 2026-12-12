import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { gameTitle, home } from '../src/ui/Menu.js'
import { stock } from '../src/configuration/Design.js'
import { decodeChallenge } from '../src/persistence/Blueprints.js'
import { challenges, runBenchmarks } from '../src/simulation/Trials.js'
import { renderTrialReport } from '../src/site/TrialReport.js'
import { guide } from '../src/ui/Guide.js'
import { FlightReel, length, frameRate } from '../src/showcase/FlightReel.js'

test('the website, manual, game menu and credits use the same title', () => {
  for (const file of ['index.html', 'manual/index.html', 'play/index.html', 'FLIGHT-MANUAL.md']) {
    assert.ok(readFileSync(new URL('../' + file, import.meta.url), 'utf8').includes(gameTitle), file)
  }
  assert.ok(home(false, false).includes(gameTitle))
  assert.ok(guide('credits').includes(gameTitle))
})

test('the trailer rescues Halcyon at different playback rates without touching the campaign slot', () => {
  const blocked = () => assert.fail('Trailer should not use storage')
  globalThis.localStorage = { getItem: blocked, setItem: blocked, removeItem: blocked }
  try {
    const runs = [1, 8, length].map((step) => {
      const reel = new FlightReel()
      let explosions = 0
      for (let target = step; reel.frame < length; target += step) {
        reel.advance(target, (e) => {
          if (e.type === 'explosion') explosions++
        })
      }
      assert.equal(reel.current, null)
      assert.equal(reel.ship.stats.kills, 3)
      assert.equal(explosions, 3)
      assert.equal(reel.ship.stats.docks, 1)
      assert.equal(reel.ship.current.station.name, 'Halcyon')
      assert.equal(reel.ship.current.station.siege, false)
      return reel.ship.save()
    })
    assert.deepEqual(runs[0], runs[1])
    assert.deepEqual(runs[0], runs[2])
    const seek = new FlightReel()
    seek.advance(12 * frameRate)
    assert.equal(seek.current.jump.phase, 'warp')
  } finally {
    delete globalThis.localStorage
  }
})

test('the marketing comparison scores the ships in its own playable challenge', () => {
  const source = readFileSync(new URL('../index.html', import.meta.url), 'utf8')
  const html = renderTrialReport(source)
  assert.doesNotMatch(html, /<!--(challenge-link|trial-report)-->/)
  const href = html.match(/href="(\.\/play\/\?shipyard=1#challenge=[^"]+)"/)[1]
  const link = new URL(href, 'https://sdruckerfig.github.io/desperatebattles/')
  const challenger = decodeChallenge(link.hash)
  assert.equal(challenger.name, 'Breakwater')
  assert.ok(readFileSync(new URL('../README.md', import.meta.url), 'utf8').includes(link.href))
  const reports = [...html.matchAll(/<details class="encounter"[^>]*>([\s\S]*?)<\/details>/g)]
  assert.equal(reports.length, challenges.length)
  const runs = [stock, challenger].map(runBenchmarks)
  for (const [side, rows] of runs.entries()) {
    const total = rows.reduce((sum, row) => sum + row.score, 0)
    const name = side ? challenger.name : stock.name
    assert.ok(html.includes(name + '<b>' + total.toLocaleString('en-US') + '</b>'))
    for (const [index, row] of rows.entries()) {
      const report = reports[index][1]
      assert.ok(report.includes(row.name + ' combat report'))
      assert.ok(report.includes(name + ' </span>' + row.score.toLocaleString('en-US')))
      assert.ok(report.includes('href="./play/?shipyard=1&amp;trial=' + challenges[index].id + '"'))
      const values = [...report.matchAll(/<th scope="row">([^<]+)<\/th><td>([^<]+)<\/td><td>([^<]+)<\/td>/g)]
      const readings = Object.fromEntries(values.map((match) => [match[1], match[side + 2]]))
      assert.equal(readings['Hull lost'], 100 - row.hull + '%')
      assert.equal(readings['Energy used'], row.energy + ' EN')
      assert.ok(readings['First breach'].endsWith(row.firstBreach.time.toFixed(1) + 's'))
      if (row.deadline) assert.equal(readings['Relay left'], row.relayHp + '%')
    }
  }
})
test('the website report transform leaves the game and manual alone', () => {
  for (const file of ['play/index.html', 'manual/index.html']) {
    const html = readFileSync(new URL('../' + file, import.meta.url), 'utf8')
    assert.equal(renderTrialReport(html), html)
  }
})
