import { Simulation } from '../simulation/Simulation.js'

export const frameRate = 60
export const duration = 36
export const length = duration * frameRate
export const launch = frameRate * 4
export const finale = frameRate * 31.5

// An isolated campaign with one authored starting position for the invaders.
// Everything after setup is flown with normal controls at the game's fixed step.
export class FlightReel {
  constructor() {
    const s = (this.ship = new Simulation({ seed: 'LIFELINE', difficulty: 1 }))
    const outpost = s.galaxy.sectors.find((tile) => tile.station?.name === 'Halcyon')
    const assault = s.galaxy.fleets[4]
    assault.sector = assault.goal = assault.next = outpost.id
    s.action('destination', outpost.id)
    this.frame = 0
  }

  get current() {
    return this.frame >= launch && this.frame < finale ? this.ship : null
  }

  advance(targetFrame, onEvent) {
    while (this.frame < targetFrame && this.frame < length) {
      this.frame++
      const s = this.current
      if (!s) continue
      const t = this.frame / frameRate
      if (this.frame === 9 * frameRate) s.action('jump')
      if (this.frame === 21 * frameRate) s.action('setThrottle', 0.49)
      if (this.frame === 24 * frameRate) s.action('setThrottle', 0)
      if (this.frame === 26 * frameRate) s.action('dock')
      s.step(1 / frameRate, {
        roll: t < 6.1 ? -0.12 : t < 8.2 ? 0.12 : 0,
        yaw: t > 5 && t < 6.3 ? 0.055 : 0,
        thrust: t < 8.6 ? 1 : 0,
        strafe: t < 5.4 ? 1 : 0,
        boost: t > 5.9 && t < 8.6,
        track: (t >= 15 && t < 17.95) || (t > 18.75 && t < 19.9) || (t >= 20.85 && t < 26),
        fire: (t > 16.4 && t < 17.55) || (t > 22 && t < 22.5) || (t > 23 && t < 23.32),
        special: this.frame === 19.5 * frameRate || this.frame === 24 * frameRate,
      })
      for (const event of s.events) onEvent?.(event, s)
      s.events.length = 0
    }
  }
}
