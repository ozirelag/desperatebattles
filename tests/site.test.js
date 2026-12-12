import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { gameTitle, home } from '../src/ui/Menu.js'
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
