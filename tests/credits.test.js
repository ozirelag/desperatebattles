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

test('four 5.5-second shots stay in sync through skips, pauses, replay and reduced motion', () => {
  const credits = new Credits()
  const music = new Sound({})
  const notes = []
  music.tone = (from, to, length, gain) => notes.push([from, to, length, gain])
  const game = Object.assign(Object.create(Game.prototype), {
    audio: { unlock() {} },
    credits,
    screen: 'credits',
  })
  for (const [index, cue] of ['dawn', 'orbital', 'approach', 'homeward'].entries()) {
    assert.equal(credits.chapter, index)
    assert.equal(credits.progress, 0)
    assert.equal(credits.end, false)
    assert.equal(credits.cue, cue)
    music.music(cue, credits.time)
    const beats = index < 2 ? 16 : 32
    const beat = music.nextBeat - (credits.time + 0.015)
    assert.ok(Math.abs(beat * beats - 5.5) < 1e-9)
    assert.ok(notes.length >= 5 && notes.flat().every((n) => Number.isFinite(n) && n > 0))
    notes.length = 0
    credits.advance(2.75)
    game.key('Space', {})
    credits.advance(9)
    assert.equal(credits.time, index * 5.5 + 2.75)
    assert.equal(credits.progress, 0.5)
    game.activate('toggle-credit')
    credits.advance(2.75)
  }
  assert.equal(credits.time, 22)
  assert.equal(credits.end, true)
  assert.equal(credits.paused, true)
  assert.equal(credits.progress, 1)
  game.key('Space', {})
  assert.equal(credits.time, 0)
  game.key('ArrowLeft', {})
  assert.equal(credits.chapter, 3)
  assert.equal(credits.time, 16.5)
  game.key('ArrowRight', {})
  assert.equal(credits.chapter, 0)
  credits.advance(44)
  assert.equal(credits.time, 22)
  assert.equal(credits.end, true)
  const still = new Credits(true)
  still.advance(20)
  assert.equal(still.time, 0)
  still.action('next-credit')
  assert.equal(still.chapter, 1)
})

test('each shot cuts on the intended frame and playback stops after 22 seconds', () => {
  for (const fps of [30, 60, 120, 144]) {
    const credits = new Credits()
    for (let frame = 0; frame < fps * 22; frame++) {
      assert.equal(credits.chapter, Math.floor(frame / (fps * 5.5)))
      assert.equal(credits.end, false)
      credits.advance(1 / fps)
    }
    assert.equal(credits.time, 22)
    assert.equal(credits.paused, true)
  }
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
