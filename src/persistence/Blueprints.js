import { normalizeDesign, stock } from '../configuration/Design.js'
import { read, store } from './Store.js'

export const libraryLimit = 24
export function selectedDesign() {
  try {
    return normalizeDesign(read('activeShip'))
  } catch {
    return normalizeDesign(stock)
  }
}

export function library() {
  const entries = read('blueprints')
  if (!Array.isArray(entries)) return []
  return entries.slice(0, libraryLimit).flatMap((d) => {
    try {
      return [normalizeDesign(d)]
    } catch {
      return []
    }
  })
}

export function writeLibrary(designs) {
  if (designs.length > libraryLimit) throw Error('Library full. Delete a design to free a slot.')
  if (!store('blueprints', designs.map(normalizeDesign)))
    throw Error('Storage unavailable. Copy the share code instead.')
}

// Deliberately data only. Computing the performance locally prevents an import
// from gaining extra capacity, damage or thrust from untrusted stats.
function code(data) {
  const bytes = new TextEncoder().encode(JSON.stringify(data))
  return (
    'DB1.' +
    btoa(String.fromCharCode(...bytes))
      .replaceAll('+', '-')
      .replaceAll('/', '_')
      .replace(/=+$/, '')
  )
}
export function encodeShip(d) {
  const { name, hull, paint, modules, faces } = normalizeDesign(d)
  return code([name, hull, paint, Object.values(modules), faces])
}
export function decodeShip(text) {
  const raw = text.trim()
  if (raw.length > 700 || !/^DB1\.[\w-]+$/.test(raw)) throw Error('Paste a complete DB1 blueprint code.')
  try {
    const bytes = Uint8Array.from(atob(raw.slice(4).replaceAll('-', '+').replaceAll('_', '/')), (c) =>
      c.charCodeAt(0)
    )
    const [name, hull, paint, parts, faces] = JSON.parse(
      new TextDecoder('utf-8', { fatal: true }).decode(bytes)
    )
    const keys = Object.keys(stock.modules)
    if (!Array.isArray(parts) || parts.length !== keys.length) throw Error()
    const modules = Object.fromEntries(keys.map((k, i) => [k, parts[i]]))
    return normalizeDesign({ name, hull, paint, modules, faces, version: 1 })
  } catch {
    throw Error('Invalid design. Check the code, fitting budget and shield limits.')
  }
}

// Keep the current Pages subpath, but share only the blueprint. The URL
// fragment stays client-side even when the recipient opens the link.
export function challengeUrl(design, href) {
  const url = new URL(href)
  if (url.protocol !== 'https:' && url.protocol !== 'http:')
    throw Error('Open the hosted game to share a link.')
  url.username = ''
  url.password = ''
  url.search = '?shipyard=1'
  url.hash = 'challenge=' + encodeShip(design)
  return url.href
}

export function decodeChallenge(hash) {
  if (!/(?:^#|&)challenge(?:=|&|$)/.test(hash)) return null
  try {
    const prefix = '#challenge='
    if (!hash.startsWith(prefix)) throw Error()
    const payload = hash.slice(prefix.length)
    const design = decodeShip(payload)
    if (encodeShip(design) !== payload) throw Error()
    return design
  } catch {
    throw Error('Invalid challenge link. Ask the sender for a fresh link or a DB1 blueprint code.')
  }
}

// Earlier runs used three trials (v1) or four with the old flight model (v2).
// Leave both archives intact. Only a fresh run qualifies for the current board.
const boardKey = 'trialScores3'
function readBoard(key) {
  const saved = read(key)
  if (!Array.isArray(saved)) return []
  return saved.slice(0, 12).flatMap((r) => {
    try {
      const design = normalizeDesign(r.design)
      return Number.isSafeInteger(r.score) && r.score >= 0 ? [{ design, score: r.score }] : []
    } catch {
      return []
    }
  })
}

export function legacyRankings() {
  return readBoard('trialScores1')
}
export function previousRankings() {
  return readBoard('trialScores2')
}
export function rankings() {
  return readBoard(boardKey)
}
export function rankDesign(raw, results) {
  const design = normalizeDesign(raw)
  const score = results.reduce((n, r) => n + r.score, 0)
  const rows = rankings().filter((row) => encodeShip(row.design) !== encodeShip(design))
  rows.push({ design, score })
  return store(boardKey, rows.sort((a, b) => b.score - a.score).slice(0, 12))
}
