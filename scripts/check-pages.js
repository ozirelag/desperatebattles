// Validate the generated package without a network connection. Resolve each
// reference from its final file, as it would be served under a Pages subpath.
import assert from 'node:assert/strict'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { decodeChallenge } from '../src/persistence/Blueprints.js'
import { challenges } from '../src/simulation/Trials.js'

const root = new URL('https://sdruckerfig.github.io/desperatebattles/')
const contents = new Map()
function collect(dir) {
  for (const entry of readdirSync(join('dist', dir), { withFileTypes: true })) {
    const file = dir + entry.name
    if (entry.isDirectory()) collect(file + '/')
    else if (file.endsWith('.html') || file.endsWith('.css'))
      contents.set(file, readFileSync(join('dist', file), 'utf8'))
  }
}
collect('')

let checks = 0
const trialLinks = new Set()
let challenge
function check(from, reference) {
  const resolved = new URL(reference.replaceAll('&amp;', '&'), new URL(from, root))
  if (resolved.origin !== root.origin) return
  assert.ok(resolved.pathname.startsWith(root.pathname), reference + ' leaves the Pages project')
  let file = resolved.pathname.slice(root.pathname.length)
  if (!file || file.endsWith('/')) file += 'index.html'
  assert.ok(statSync(join('dist', file)).isFile(), from + ' references missing file ' + reference)
  // The game reads a blueprint from the fragment. Normal anchors must
  // still match a real element in their destination document.
  if (file === 'play/index.html' && resolved.searchParams.has('trial')) {
    assert.equal(resolved.searchParams.get('shipyard'), '1')
    const id = resolved.searchParams.get('trial')
    assert.ok(
      challenges.some((trial) => trial.id === id),
      'Unknown trial ' + id
    )
    if (from === 'index.html') trialLinks.add(id)
  }
  if (file === 'play/index.html' && resolved.hash.startsWith('#challenge=')) {
    assert.equal(resolved.searchParams.get('shipyard'), '1')
    const design = decodeChallenge(resolved.hash)
    if (from === 'index.html') challenge = design
  } else if (resolved.hash)
    assert.ok(
      contents.get(file).includes('id="' + resolved.hash.slice(1) + '"'),
      from + ' links to missing ' + resolved.hash
    )
  checks++
}
for (const [file, text] of contents) {
  const pattern = file.endsWith('html') ? /(?:href|src)="([^"]+)"/g : /url\(["']?([^"')]+)["']?\)/g
  for (const match of text.matchAll(pattern)) check(file, match[1])
}
assert.deepEqual(trialLinks, new Set(challenges.map((trial) => trial.id)))
assert.equal(challenge?.name, 'Breakwater')
for (const file of [
  'play/?shipyard=1',
  'play/?credits=1',
  'play/?trailer=1',
  'play/',
  'manual/',
  'media/cover.jpg',
  'licenses.txt',
])
  check('index.html', file)
for (const frame of ['meridian', 'intercept', 'jump', 'galaxy', 'impact'])
  check('index.html', 'media/' + frame + '.jpg')
for (const id of ['controls', 'shipyard', 'ship-trials', 'directional-shields']) {
  assert.ok(contents.get('manual/index.html')?.includes('id="' + id + '"'), 'Missing manual section ' + id)
}
console.log('Verified ' + checks + ' local references and the compiled flight manual.')
