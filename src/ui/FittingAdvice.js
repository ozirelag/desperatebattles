import { hulls, modules, usedSpace, performanceOf, forecast } from '../configuration/Design.js'
import { button } from './Menu.js'

const priorities = {
  interceptor: [
    'engines',
    'thrusters',
    'drive',
    'reactor',
    'cooling',
    'beam',
    'torpedoes',
    'generator',
    'kits',
    'armor',
  ],
  guardian: [
    'generator',
    'armor',
    'reactor',
    'kits',
    'thrusters',
    'drive',
    'cooling',
    'beam',
    'engines',
    'torpedoes',
  ],
  dreadnought: [
    'beam',
    'cooling',
    'torpedoes',
    'armor',
    'reactor',
    'thrusters',
    'generator',
    'drive',
    'kits',
    'engines',
  ],
}

// Keep the strongest fit for each possible spend. Comparing completed fits avoids
// stranding a single unit when both one-unit modules are already at their limit.
export function suggestModules(draft) {
  const free = hulls[draft.hull].budget - usedSpace(draft)
  const order = priorities[draft.hull]
  const best = [{ score: 0, parts: { ...draft.modules } }]
  for (const [rank, key] of order.entries()) {
    const cost = modules[key].cost
    for (let level = draft.modules[key]; level < 4; level++) {
      // Diminishing returns favor complementary equipment. A heavy beam
      // benefits from cooling and a ship with no extra cells needs endurance.
      const support =
        (key === 'cooling' && level + 1 < draft.modules.beam) ||
        (key === 'reactor' && level === 0 && draft.modules.engines + draft.modules.beam >= 4)
      const weight = (order.length - rank) / (level + 1) + (support ? order.length : 0)
      for (let spend = free; spend >= cost; spend--) {
        const previous = best[spend - cost]
        if (!previous) continue
        const score = previous.score + cost * weight
        if (!best[spend] || score > best[spend].score) {
          best[spend] = { score, parts: { ...previous.parts, [key]: previous.parts[key] + 1 } }
        }
      }
    }
  }
  return best.at(-1).parts
}

function changes(draft, proposed) {
  const a = performanceOf(draft),
    b = performanceOf(proposed)
  const plan = forecast(draft),
    next = forecast(proposed)
  const rows = []
  function delta(label, amount, unit, cost = false) {
    const n = Number(amount.toFixed(2))
    if (!n) return
    const sign = n > 0 ? '+' : '−'
    const disadvantage = cost ? n > 0 : n < 0
    rows.push(`<span${disadvantage ? ' class="fit-cost"' : ''}>${label} ${sign}${Math.abs(n)}${unit}</span>`)
  }
  delta('Cruise', b.speed - a.speed, ' m/s')
  delta('Turn', ((b.turn - a.turn) * 180) / Math.PI, '°/s')
  delta('Armor', 100 * (b.armor - a.armor), ' pts')
  delta('Shields', b.shieldRegen - a.shieldRegen, '/s')
  delta('Capacity', b.energy - a.energy, ' EN')
  delta('Pulse', b.damage - a.damage, ' dmg')
  const shots = next.shots - plan.shots
  delta('Burst', shots, Math.abs(shots) === 1 ? ' shot' : ' shots')
  if (!shots) delta('Cooling', b.cooling - a.cooling, '/s')
  delta('Torpedoes', b.special - a.special, '')
  delta('Kits', b.repairs - a.repairs, '')
  delta('Draw', next.draw - plan.draw, ' EN/s', true)
  delta('Pulse cost', b.shotCost - a.shotCost, ' EN', true)
  delta('Jump', next.jump - plan.jump, ' EN', true)
  delta('After round trip', next.remaining - plan.remaining, ' EN')
  return rows.join('')
}

export function fitAdviceMarkup(draft) {
  const hull = hulls[draft.hull]
  const used = usedSpace(draft)
  if (used >= hull.budget) return ''
  const proposed = { ...draft, modules: suggestModules(draft) }
  const spend = usedSpace(proposed) - used
  if (!spend)
    return '<p class="fit-advice">Torpedo bays and repair lockers are full. Free another unit for larger modules.</p>'
  const additions = priorities[draft.hull].flatMap((key) => {
    const n = proposed.modules[key] - draft.modules[key]
    return n ? [modules[key].label + ' +' + n] : []
  })
  return `<aside class="fit-advice">
    <div><small>Suggested · ${hull.role}</small>${button('fitfill', 'Fit ' + spend + (spend === 1 ? ' unit' : ' units'))}</div>
    <strong>${additions.join(' · ')}</strong>
    <div class="fit-effects">${changes(draft, proposed)}</div>
  </aside>`
}
