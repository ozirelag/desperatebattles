import { Vector3 } from 'three'
import { craft } from '../configuration/balance.js'
import { FORWARD } from './Flight.js'
import { deploy } from './Combat.js'
import { Simulation } from './Simulation.js'

// Formation coordinates are relative to a stationary launch with the nose
// pointing down -Z. All entries use full strength ships and normal Admiral AI.
const scenarios = [
  {
    id: 'spearhead',
    name: 'Spearhead',
    description: 'Break through a line of heavy ships directly ahead.',
    ships: [
      ['Titan', 0, 0, -310],
      ['Regent', -160, 40, -350],
      ['Bulwark', 160, -40, -350],
      ['Weaver', 100, 80, -480],
      ['Bulwark', -110, -65, -460],
    ],
  },
  {
    id: 'high-cross',
    name: 'High Cross',
    description: 'Face converging wings above and below the flight path.',
    ships: [
      ['Titan', 0, 0, -310],
      ['Regent', -75, 390, -75],
      ['Bulwark', 45, -370, -95],
      ['Bulwark', 90, 350, 90],
      ['Bulwark', -100, -375, 65],
    ],
  },
  {
    id: 'dead-six',
    name: 'Dead Six',
    description: 'Clear a forward screen while an ambush closes from aft.',
    ships: [
      ['Titan', 0, 0, -305],
      ['Interceptor', 100, 0, -355],
      ['Bulwark', -100, 25, 370],
      ['Bulwark', 90, -65, 390],
      ['Titan', 0, 110, 350],
    ],
  },
  {
    id: 'last-signal',
    name: 'Last Signal',
    description: 'Clear the siege before Orison goes dark. Docking is offline.',
    rescue: { name: 'Orison', deadline: 18 },
    ships: [
      ['Regent', 15, 18, -460],
      ['Interceptor', -530, 55, -365],
      ['Bulwark', 530, -75, -375],
      ['Interceptor', 720, -125, 90],
      ['Bulwark', -620, 55, 425],
    ],
  },
]

export const challenges = scenarios.map(({ id, name, description, rescue }) => ({
  id,
  name,
  description: rescue ? `${rescue.deadline} s · ${description}` : description,
}))

export function makeTrial(design, index) {
  if (!Number.isInteger(index) || !scenarios[index]) throw RangeError('Unknown trial')
  const { name, ships, rescue } = scenarios[index]
  const s = new Simulation({ mode: 'skirmish', seed: 'TRIAL-1-' + name, difficulty: 3, design })
  s.stats.firstBreach = null
  if (rescue) {
    s.rescue = { ...rescue }
    s.current.station = {
      name: rescue.name,
      pos: new Vector3(190, 105, -930),
      radius: 140,
      threat: true,
      siege: true,
      hp: 100,
      drain: 100 / rescue.deadline,
    }
  }
  const fleet = s.galaxy.fleets[0]
  fleet.ships = ships.map(([type], i) => ({ type, hp: craft[type].hp, id: i + 1 }))
  s.enemies.length = 0
  s.targetId = null
  deploy(s, fleet)
  const bearing = new Vector3()
  s.enemies.forEach((enemy, i) => {
    const [, x, y, z] = ships[i]
    enemy.pos.set(x, y, z)
    enemy.q.setFromUnitVectors(FORWARD, bearing.copy(enemy.pos).negate().normalize())
    enemy.cooldown = 0.16 + i * 0.09
  })
  s.action('nearest')
  return s
}

const seconds = 60,
  hz = 60

function benchmark(s, index) {
  // Every fit gets the same controller. Hold position, track the nearest
  // contact until destroyed and fire inside a fixed seven-degree cone.
  const forward = new Vector3(),
    direction = new Vector3()
  const cone = Math.cos((7 * Math.PI) / 180)
  const input = { track: true }
  for (let frame = 0; frame < seconds * hz && !s.result; frame++) {
    const lead = s.lead() || s.target.pos
    direction.copy(lead).sub(s.player.pos).normalize()
    const aligned = forward.copy(FORWARD).applyQuaternion(s.player.q).dot(direction) > cone
    input.fire = aligned
    input.special = aligned && s.target.hp >= 75
    s.step(1 / hz, input)
    s.events.length = 0
  }
  const { kills, energy, reserveSpent, absorbed, leaks, firstBreach } = s.stats
  const won = s.result === 'victory'
  const bonus = won ? 1000 + 5 * s.player.hull + 10 * (seconds - s.time) - energy : 0
  // A last-frame clear must never round up to the relay's failure time.
  const precision = won && s.rescue && s.time >= s.rescue.deadline - 0.05 ? 100 : 10
  const time = Math.round(s.time * precision) / precision
  return {
    name: challenges[index].name,
    score: Math.max(0, Math.round(kills * 100 + bonus)),
    won,
    time,
    hull: Math.round(s.player.hull),
    energy: Math.round(energy),
    reserveSpent: Math.round(reserveSpent),
    kills,
    absorbed,
    leaks,
    firstBreach,
    ...(s.rescue
      ? {
          deadline: s.rescue.deadline,
          relayHp: Math.ceil(s.current.station.hp),
          reliefTime: won ? time : null,
        }
      : {}),
  }
}

export function runBenchmarks(design) {
  return challenges.map((_, index) => benchmark(makeTrial(design, index), index))
}
