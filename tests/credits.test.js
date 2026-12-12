import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Credits, creditsMarkup } from '../src/ui/Credits.js'
import { CreditScene } from '../src/rendering/CreditScene.js'
import { Sound } from '../src/audio/Sound.js'
import { Game } from '../src/core/Game.js'
import { Box3, Vector3 } from 'three'

test('the opening frame gives the exact director credit, with contact and license access', () => {
  const html = creditsMarkup()
  const credit = 'Directed by : Steve Drucker (steve@druckerdataworks.com)'
  assert.ok(html.includes('aria-label="' + credit + '"'))
  assert.ok(html.replace(/<[^>]+>/g, '').includes(credit))
  assert.ok(html.includes('href="mailto:steve@druckerdataworks.com"'))
  assert.ok(html.includes('../licenses.txt'))
  for (const id of ['prev-credit', 'toggle-credit', 'next-credit', 'back', 'credit-sound'])
    assert.ok(html.includes('data-id="' + id + '"'))
})

test('cinematic playhead stays in sync through user skips, pauses, replay and reduced motion', () => {
  const credits = new Credits()
  const music = new Sound({})
  const notes = []
  music.tone = (from, to, length, gain) => notes.push([from, to, length, gain])
  const game = Object.assign(Object.create(Game.prototype), {
    audio: { unlock() {} },
    credits,
    screen: 'credits',
  })
  for (const cue of ['dawn', 'orbital', 'approach', 'homeward']) {
    assert.equal(credits.cue, cue)
    music.music(cue, credits.time)
    assert.ok(notes.length >= 5 && notes.flat().every((n) => Number.isFinite(n) && n > 0))
    notes.length = 0
    credits.advance(5)
    game.key('Space', {})
    credits.advance(9)
    assert.equal(credits.time % 11, 5)
    game.activate('toggle-credit')
    credits.advance(6)
  }
  assert.equal(credits.time, 44)
  assert.equal(credits.end, true)
  assert.equal(credits.progress, 1)
  game.key('Space', {})
  assert.equal(credits.time, 0)
  game.key('ArrowLeft', {})
  assert.equal(credits.chapter, 3)
  game.key('ArrowRight', {})
  assert.equal(credits.chapter, 0)
  const still = new Credits(true)
  still.advance(20)
  assert.equal(still.time, 0)
  still.action('next-credit')
  assert.equal(still.chapter, 1)
})

// Inspect the actual matrices and scene graph passed to Three. A mock render
// sink makes no claim about the graphics driver or the final composited pixels.
test('each credit shot frames the fleet and uses continuous, repeatable camera transforms', () => {
  const viewport = { width: 1280, height: 720 }
  const gl = {
    info: { reset() {} },
    clear() {},
    getSize(size) {
      return size.set(viewport.width, viewport.height)
    },
    render(scene) {
      scene.updateMatrixWorld(true)
    },
  }
  const reel = new CreditScene(gl)
  const box = new Box3(),
    center = new Vector3()
  for (const width of [630, 1280, 2500]) {
    viewport.width = width
    for (let chapter = 0; chapter < 4; chapter++) {
      let start
      for (let sample = 0; sample <= 100; sample++) {
        reel.draw(chapter, sample / 100, false)
        const active = reel.fleet.filter((ship) => ship.visible)
        assert.equal(active.length, chapter === 0 ? 1 : 3)
        for (const ship of active) {
          box.setFromObject(ship).getCenter(center).project(reel.camera)
          assert.ok(center.toArray().every((n) => Number.isFinite(n) && Math.abs(n) < 1))
        }
        if (!sample) start = reel.camera.matrixWorld.clone()
        if (sample === 100) assert.ok(!start.equals(reel.camera.matrixWorld))
      }
      reel.draw(chapter, 0, true)
      const still = reel.fleet.map((ship) => ship.matrixWorld.clone())
      const camera = reel.camera.matrixWorld.clone()
      reel.draw(chapter, 1, true)
      assert.ok(reel.camera.matrixWorld.equals(camera))
      reel.fleet.forEach((ship, i) => assert.ok(ship.matrixWorld.equals(still[i])))
    }
  }
})
