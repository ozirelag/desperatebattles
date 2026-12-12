import { bindings } from '../core/Input.js'

export function read(key, fallback = null) {
  try {
    return JSON.parse(localStorage.getItem('ve.' + key)) ?? fallback
  } catch {
    return fallback
  }
}
export function store(key, value) {
  try {
    if (value === null) localStorage.removeItem('ve.' + key)
    else localStorage.setItem('ve.' + key, JSON.stringify(value))
    return true
  } catch {
    return false
  }
}
export function settings() {
  const cfg = read('options', {})
  const keys = { ...bindings, ...cfg.keys }
  // Only migrate the original default pair. A pilot can swap it back in Settings.
  if (!cfg.keyLayoutVersion && keys.fire === 'KeyZ' && keys.brake === 'Space') {
    keys.fire = bindings.fire
    keys.brake = bindings.brake
  }
  // Old custom maps can already use I or Y. Assign a free shortcut to
  // the new command without displacing the pilot's original binding.
  for (const k of ['priority', 'refit']) {
    if (cfg.keys?.[k]) continue
    const occupied = Object.entries(keys)
      .filter(([action]) => action !== k)
      .map(([, code]) => code)
    if (occupied.includes(keys[k]))
      keys[k] = [
        'KeyU',
        'KeyO',
        'KeyI',
        'KeyY',
        'BracketLeft',
        'BracketRight',
        'Comma',
        'Period',
        ...Object.values(bindings),
      ].find((code) => !occupied.includes(code))
  }
  return {
    music: 0.4,
    effects: 0.6,
    ambience: 0.48,
    comms: 0.64,
    muted: false,
    quality: 'medium',
    bloom: true,
    reduced: matchMedia('(prefers-reduced-motion: reduce)').matches,
    flashes: true,
    minimal: false,
    metrics: false,
    advanced: false,
    freeSpin: false,
    touchControls: 'auto',
    invert: false,
    sensitivity: 1,
    deadzone: 0.16,
    ...cfg,
    keyLayoutVersion: 2,
    keys,
  }
}
export function score(s) {
  const { score, rank } = s.report()
  const list = read('scores', [])
  list.push({
    score,
    rank,
    seed: s.seed,
    ship: s.design.name,
    mode: s.mode,
    difficulty: s.difficulty,
    time: s.time,
    result: s.result,
  })
  return store('scores', list.sort((a, b) => b.score - a.score).slice(0, 20))
}
