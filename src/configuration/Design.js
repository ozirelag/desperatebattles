import { flight, weapons, travel, physics } from './balance.js'

// Hardware version travels with a blueprint. Module counts describe optional
// additions to a flyable core, so even an empty hull can steer, fight and jump.
export const hulls = {
  interceptor: {
    bareMass: 10000,
    gyration: 3.1,
    label: 'Interceptor',
    call: 'VX–07',
    budget: 18,
    speed: 1,
    turn: 1,
    armor: 0,
    damage: 1,
    jump: 1,
    role: 'Fast pursuit',
  },
  guardian: {
    bareMass: 11900,
    gyration: 3.35,
    label: 'Guardian',
    call: 'GD–12',
    budget: 20,
    speed: 0.86,
    turn: 0.87,
    armor: 0.12,
    damage: 1,
    jump: 1.06,
    role: 'Relay defense',
  },
  dreadnought: {
    bareMass: 15100,
    gyration: 3.55,
    label: 'Dreadnought',
    call: 'DN–31',
    budget: 22,
    speed: 0.67,
    turn: 0.68,
    armor: 0.22,
    damage: 1.18,
    jump: 1.18,
    role: 'Heavy assault',
  },
}
export const modules = {
  engines: { label: 'Engine packs', cost: 3, help: 'Cruise and boost speed. Increases thrust draw.' },
  thrusters: { label: 'Thrusters', cost: 2, help: 'Faster turns, rolls and lateral flight.' },
  reactor: { label: 'Energy cells', cost: 2, help: '150 more energy per cell.' },
  drive: { label: 'Jump coils', cost: 2, help: 'Reduce the cost of every jump.' },
  armor: { label: 'Hull plating', cost: 2, help: 'Absorbs 6% more hull damage per layer.' },
  beam: { label: 'Beam lenses', cost: 3, help: 'Higher damage, heat and energy per pulse.' },
  cooling: { label: 'Heat sinks', cost: 2, help: 'Faster cooling between beam pulses.' },
  torpedoes: { label: 'Torpedo bays', cost: 1, help: 'One extra photon torpedo per bay.' },
  kits: { label: 'Repair lockers', cost: 1, help: 'One extra emergency repair kit per locker.' },
  generator: { label: 'Shield relays', cost: 2, help: 'Faster regeneration, higher standby drain.' },
}
export const paints = { ember: '#ff782d', glacier: '#53dfff', gold: '#ffcc45', violet: '#b68aff' }
export const faceNames = ['Fore', 'Aft', 'Port', 'Starboard', 'Dorsal', 'Ventral', 'Reserve']
export const allocations = {
  balanced: [18, 8, 8, 8, 8, 8, 42],
  assault: [28, 5, 7, 7, 6, 5, 42],
  escort: [10, 12, 12, 12, 6, 6, 42],
  even: [10, 10, 10, 10, 10, 10, 40],
}
export const stock = {
  version: 1,
  name: 'Kestrel',
  hull: 'interceptor',
  paint: 'ember',
  modules: {
    engines: 1,
    thrusters: 1,
    reactor: 1,
    drive: 1,
    armor: 0,
    beam: 1,
    cooling: 1,
    torpedoes: 1,
    kits: 1,
    generator: 1,
  },
  faces: allocations.balanced,
}
export const presets = [
  stock,
  {
    ...stock,
    hull: 'guardian',
    name: 'Vigil',
    paint: 'glacier',
    faces: allocations.escort,
    modules: { ...stock.modules, armor: 1 },
  },
  {
    ...stock,
    hull: 'dreadnought',
    name: 'Solstice',
    paint: 'gold',
    faces: allocations.assault,
    modules: { ...stock.modules, beam: 2, torpedoes: 2 },
  },
]
export function usedSpace(d) {
  return Object.keys(modules).reduce((sum, k) => sum + modules[k].cost * d.modules[k], 0)
}
export function validName(name) {
  return (
    typeof name === 'string' &&
    name.trim().length >= 1 &&
    name.length <= 24 &&
    !/[\x00-\x1f\x7f<>\u202a-\u202e\u2066-\u2069]/u.test(name)
  )
}
// Rebuild from the whitelist rather than accepting computed stats in a save,
// challenge, or blueprint received from another pilot.
export function normalizeDesign(raw) {
  if (
    !raw ||
    raw.version !== 1 ||
    !validName(raw.name) ||
    typeof raw.hull !== 'string' ||
    !Object.hasOwn(hulls, raw.hull) ||
    typeof raw.paint !== 'string' ||
    !Object.hasOwn(paints, raw.paint)
  )
    throw Error('Invalid blueprint or ship name.')
  const parts = {}
  for (const k of Object.keys(modules)) {
    const n = raw.modules?.[k]
    if (!Number.isInteger(n) || n < 0 || n > 4) throw Error('Invalid module count.')
    parts[k] = n
  }
  if (usedSpace(raw) > hulls[raw.hull].budget) throw Error('This hull has too many modules.')
  if (
    !Array.isArray(raw.faces) ||
    raw.faces.length !== 7 ||
    Array.from(raw.faces).some(
      (n, i) => !Number.isInteger(n) || n < (i === 6 ? 20 : 2) || n > (i === 6 ? 55 : 40)
    ) ||
    raw.faces.reduce((a, b) => a + b, 0) !== 100
  )
    throw Error('Shield allocation must total 100 with valid face and reserve limits.')
  return {
    version: 1,
    name: raw.name.trim(),
    hull: raw.hull,
    paint: raw.paint,
    modules: parts,
    faces: [...raw.faces],
  }
}
export function performanceOf(d) {
  const m = d.modules,
    h = hulls[d.hull]
  const push = h.speed * (1 + (m.engines - 1) * 0.11)
  const pivot = h.turn * (1 + (m.thrusters - 1) * 0.105)
  // Loaded mass in kg. Model a balanced hull with a scalar moment of
  // inertia about its center of mass. Extra plating loads the outer shell.
  const mass = h.bareMass + usedSpace(d) * 110 + m.armor * 220
  const inertia = mass * h.gyration ** 2 + m.armor * 220 * 5 ** 2
  const drive = 1 + (m.engines - 1) * 0.18
  const jets = 1 + (m.thrusters - 1) * 0.16
  return {
    mass,
    inertia,
    acceleration: (physics.mainThrust * drive) / mass,
    boostAccel: (physics.boostThrust * drive) / mass,
    lateralAccel: (physics.maneuverThrust * jets) / mass,
    brakeAccel: (physics.braking * 12000 * jets) / mass,
    angularAccel: (physics.angularTorque * jets) / inertia,
    rollAccel: (physics.rollTorque * jets) / inertia,
    speed: Math.round(flight.speed * push),
    boostSpeed: Math.round(flight.boostSpeed * push),
    turn: flight.turn * pivot,
    roll: flight.roll * pivot,
    translation: Math.round(flight.translation * pivot),
    thrustCost: flight.thrustCost * (1 + 0.115 * (m.engines - 1)),
    boostCost: flight.boostCost * (1 + 0.08 * (m.engines - 1)),
    armor: h.armor + m.armor * 0.06,
    energy: 1000 + (m.reactor - 1) * 150,
    jumpFactor: h.jump * (1 - (m.drive - 1) * 0.07),
    cooling: weapons.cooling + 5 * (m.cooling - 1),
    damage: Math.round(h.damage * (weapons.damage + 2 * (m.beam - 1))),
    delay: weapons.delay,
    heat: weapons.heat + (m.beam - 1) * 0.8,
    shotCost: weapons.energy + (m.beam - 1) * 0.55,
    shieldCost: flight.shieldCost + 0.05 * (m.generator - 1),
    shieldRegen: flight.shieldRegen + (m.generator - 1) * 0.9,
    special: 4 + m.torpedoes,
    repairs: 2 + m.kits,
    faces: [...d.faces],
  }
}
// One reference leg, no coverage bonus or drive damage. Both legs round up.
export function forecast(d) {
  const f = performanceOf(d)
  const jump = Math.ceil((travel.base + travel.perSector * 4) * f.jumpFactor)
  const cadence = Math.ceil(f.delay * 60) / 60
  const shots = 1 + Math.ceil((100 - f.heat) / (f.heat - f.cooling * cadence))
  const burst = shots * f.shotCost
  const draw = f.thrustCost + f.shieldCost
  return {
    jump,
    shots,
    seconds: (shots - 1) * cadence,
    draw,
    burst,
    remaining: Math.floor(f.energy - 2 * jump - 30 * draw - burst),
  }
}
