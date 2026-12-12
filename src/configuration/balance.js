// SI units unless indicated. Tiers run Cadet → Admiral.
// Fleet intervals and siege damage are measured in simulated seconds.
export const tiers = [
  { fleets: 4, interval: 43, siege: 0.62, aim: 0.085, tempo: 1.45, assist: 14, damage: 0.6 },
  { fleets: 6, interval: 29, siege: 0.83, aim: 0.042, tempo: 1.12, assist: 11, damage: 0.8 },
  { fleets: 8, interval: 24, siege: 1.0, aim: 0.036, tempo: 1.02, assist: 9, damage: 0.92 },
  { fleets: 10, interval: 21, siege: 1.12, aim: 0.032, tempo: 0.87, assist: 7, damage: 1 },
]
export const craft = {
  Scout: { hp: 40, radius: 14, speed: 110, range: 350, damage: 5, delay: 2.4 },
  Interceptor: { hp: 65, radius: 18, speed: 128, range: 275, damage: 8, delay: 2.6 },
  Bulwark: { hp: 125, radius: 29, speed: 60, range: 560, damage: 15, delay: 3.8 },
  Weaver: { hp: 76, radius: 21, speed: 79, range: 685, damage: 6, delay: 3.7 },
  Regent: { hp: 144, radius: 31, speed: 86, range: 480, damage: 11, delay: 2.8 },
  Titan: { hp: 240, radius: 52, speed: 47, range: 640, damage: 17, delay: 3.3 },
}
export const weapons = {
  range: 2200,
  speed: 950,
  damage: 12,
  delay: 0.145,
  heat: 8.25,
  cooling: 18,
  energy: 3.4,
  directAssistLimit: 20, // degrees of allowed correction from a centered target
  enemySpeed: 430,
  enemyRange: 1360,
  seekerDamage: 88,
  seekerSpeed: 820,
}
export const flight = {
  speed: 205,
  boostSpeed: 425,
  translation: 90,
  turn: 1.84,
  roll: 2.5,
  thrustCost: 1.9,
  boostCost: 5,
  trackingCost: 0.55,
  scannerCost: 1.8,
  shieldCost: 0.24,
  shieldRegen: 4.4,
  regenDelay: 3.7,
  repairCost: 45,
  hullRepair: 26,
}
export const travel = {
  base: 52,
  perSector: 29,
  relayRadius: 3,
  relayDiscount: 0.18,
  lossPenalty: 0.12,
  dockingSpeed: 42,
  dockingMargin: 45,
  charge: 1.85,
  warp: 3.75,
}

// Free flight uses SI units. The assisted computer uses the same thrusters to
// close velocity error. Cruise speeds are computer setpoints, not vacuum drag.
export const physics = {
  mainThrust: 1_260_000, // N at balanced power with the stock engine
  boostThrust: 2_880_000,
  maneuverThrust: 1_200_000,
  braking: 300, // m/s², stock emergency retro burn
  dockingAccel: 140, // m/s², automatic approach
  angularTorque: 1_680_000, // N m
  rollTorque: 2_400_000,
  steeringCost: 0.24,
}
