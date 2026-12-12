import { presets } from '../src/configuration/Design.js'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Simulation } from '../src/simulation/Simulation.js'

// Reference pilot, using only real commands at 60 Hz. Reads the same position,
// fleet, integrity and route estimates that are available to a human pilot.
function sortie(seed, difficulty, design) {
  const s = new Simulation({ mode: 'campaign', seed, difficulty, design })
  const initial = s.galaxy.fleets.length
  for (let tick = 0; tick < 60 * 600 && !s.result; tick++) {
    const p = s.player,
      engaged = !!s.enemies.length
    s.action('power', engaged ? 'combat' : 'shields')
    if (!s.jump && !s.docking && (!engaged || p.energy < 130)) {
      const resupply = p.energy < 490 || p.hull < 70
      if (resupply && s.station && !s.docked) s.action('dock')
      else {
        const options = resupply
          ? s.galaxy.sectors.filter((t) => t.station?.hp).map((t) => t.id)
          : s.galaxy.fleets.map((f) => f.sector)
        options.sort((a, b) => s.cost(a) - s.cost(b))
        s.action('destination', options[0])
        assert.ok(s.action('jump'), seed + ' unable to jump')
      }
    }
    s.step(1 / 60, {
      track: true,
      fire: engaged,
      special: s.target?.hp > 110,
      strafe: engaged ? Math.sign(Math.sin(s.time * 4)) : 0,
    })
  }
  assert.equal(s.result, 'victory', seed + ' after ' + Math.round(s.time) + 's')
  assert.equal(s.stats.fleets, initial)
  assert.ok(s.report().saved > 0)
  assert.ok(s.stats.energy > 0)
  return s
}

for (const design of presets) {
  for (let difficulty = 0; difficulty < 4; difficulty++) {
    test(design.name + ' · 20 deterministic full campaign runs at difficulty ' + difficulty, () => {
      for (let seed = 0; seed < 20; seed++) sortie('VE' + seed, difficulty, design)
    })
  }
}
