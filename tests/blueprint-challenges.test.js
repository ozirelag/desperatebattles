import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { presets, stock } from '../src/configuration/Design.js'
import {
  challengeUrl,
  decodeChallenge,
  encodeShip,
  legacyRankings,
  previousRankings,
  rankings,
  rankDesign,
} from '../src/persistence/Blueprints.js'
import { read, store } from '../src/persistence/Store.js'

function memoryStorage(t) {
  const data = new Map()
  const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: (k) => data.get(k),
      setItem: (k, v) => data.set(k, v),
      removeItem: (k) => data.delete(k),
    },
  })
  t.after(() => {
    if (original) Object.defineProperty(globalThis, 'localStorage', original)
    else delete globalThis.localStorage
  })
  return data
}

test('challenge links retain the game path, sharing only the design in the fragment', () => {
  const draft = { ...presets[1], name: 'Lúcio & Ω 🚀', paint: 'violet' }
  for (const page of [
    'https://sdruckerfig.github.io/desperatebattles/play/',
    'http://localhost:4173/play/',
    'https://games.example.org/my%20games/play/index.html',
  ]) {
    const href = page.replace('://', '://user:pass@') + '?credits=1&seed=SECRET#previous'
    const link = challengeUrl({ ...draft, score: 12345, fit: { energy: 99999 } }, href)
    assert.equal(link, page + '?shipyard=1#challenge=' + encodeShip(draft))
    assert.deepEqual(decodeChallenge(new URL(link).hash), draft)
  }
  assert.throws(() => challengeUrl(draft, 'file:///play/index.html'), /hosted game/i)
})

test('challenge decoding ignores unrelated fragments and rejects malformed, impossible or scored entries', () => {
  for (const anchor of ['', '#', '#shipyard', '#challenge-history', '#score=23']) {
    assert.equal(decodeChallenge(anchor), null)
  }
  const code = encodeShip(stock)
  const payload = JSON.parse(Buffer.from(code.slice(4), 'base64url').toString())
  const wrap = (parts) => '#challenge=DB1.' + Buffer.from(JSON.stringify(parts)).toString('base64url')
  for (const anchor of [
    '#challenge',
    '#challenge=',
    '#challenge=DB1.%%',
    '#challenge=DB1.' + 'a'.repeat(701),
    '#challenge=' + code + '&score=999999',
    '#challenge=' + code + '&challenge=' + code,
    '#other=1&challenge=' + code,
    wrap([...payload, { score: 999999 }]),
    wrap([...payload.slice(0, 3), Array(10).fill(4), payload[4]]),
    wrap([...payload.slice(0, 4), [40, 40, 40, 40, 40, 40, 55]]),
  ])
    assert.throws(() => decodeChallenge(anchor), /invalid challenge link/i)
})

test('opening challenges leaves the campaign, library, ship and all three leaderboards unchanged', (t) => {
  const data = memoryStorage(t)
  store('save', 'campaign in progress')
  store('activeShip', stock)
  store('blueprints', presets)
  store('trialScores1', [{ design: stock, score: 1234 }])
  store('trialScores2', [{ design: presets[1], score: 4567 }])
  store('trialScores3', [{ design: presets[2], score: 6789 }])
  const before = new Map(data)
  const link = new URL(challengeUrl(presets[2], 'https://example.org/play/'))
  assert.deepEqual(decodeChallenge(link.hash), presets[2])
  assert.throws(() => decodeChallenge('#challenge=bad'))
  assert.deepEqual(data, before)
})

test('new physics scores stay separate and both earlier boards retain their original scores', (t) => {
  const data = memoryStorage(t)
  const legacy = { design: presets[1], score: 5001 }
  const earlier = { design: presets[2], score: 7002 }
  const bad = [null, { ...legacy, score: -1 }, { ...legacy, score: '123' }, { score: 3, design: {} }]
  store('trialScores1', [legacy, ...bad])
  store('trialScores2', [...bad, earlier])
  const before = new Map(data)
  assert.deepEqual(legacyRankings(), [legacy])
  assert.deepEqual(previousRankings(), [earlier])
  assert.deepEqual(rankings(), [])
  assert.deepEqual(data, before)
  store('trialScores3', bad)
  assert.deepEqual(rankings(), [])
  const results = [1, 2, 3, 4].map((score) => ({ score }))
  assert.ok(rankDesign(legacyRankings()[0].design, results))
  assert.ok(
    rankDesign(
      previousRankings()[0].design,
      results.map(({ score }) => ({ score: score * 2 }))
    )
  )
  assert.deepEqual(rankings(), [
    { design: earlier.design, score: 20 },
    { design: legacy.design, score: 10 },
  ])
  assert.deepEqual(read('trialScores3'), rankings())
  assert.equal(data.get('ve.trialScores1'), before.get('ve.trialScores1'))
  assert.equal(data.get('ve.trialScores2'), before.get('ve.trialScores2'))
  assert.deepEqual(legacyRankings(), [legacy])
  assert.deepEqual(previousRankings(), [earlier])
})

test('the public Breakwater example matches the manual fitting instructions', () => {
  const readme = readFileSync(new URL('../README.md', import.meta.url), 'utf8')
  const link = readme.match(/https:\/\/[^\s)]+#challenge=DB1\.[\w-]+/)[0]
  const design = decodeChallenge(new URL(link).hash)
  assert.deepEqual(design, {
    ...stock,
    name: 'Breakwater',
    modules: { ...stock.modules, torpedoes: 2, kits: 0 },
    faces: [22, 4, 8, 8, 8, 8, 42],
  })
  assert.equal(link, challengeUrl(design, 'https://sdruckerfig.github.io/desperatebattles/play/'))
})
