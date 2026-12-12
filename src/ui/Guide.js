import { creditsMarkup } from './Credits.js'
import { panel, button, esc, duration, modes } from './Menu.js'
import { label, keyCap } from '../core/Input.js'
import { read } from '../persistence/Store.js'
import { TRANSFER_FEE, TRANSFER_LIMIT } from '../simulation/Shields.js'

export function guide(page, settings) {
  if (page === 'credits') return creditsMarkup()
  if (page === 'scores') {
    const entries = read('scores', [])
    return panel(
      'High scores',
      entries.length
        ? entries
            .map(
              (e, i) =>
                `<div class="row"><div>${i + 1}. ${esc(e.rank)} · ${esc(e.result)}<br><small>${esc(e.mode)} / ${modes[e.difficulty]} · ${duration(e.time)} · ${esc(e.seed)}${e.ship ? ' · ' + esc(e.ship) : ''}</small></div><strong>${e.score}</strong></div>`
            )
            .join('')
        : '<p>Finish a campaign or skirmish to record a score on this device.</p>'
    )
  }
  const cap = (action, fallback) => esc(keyCap(settings.keys[action] || fallback))
  return panel(
    'Flight manual',
    `<h3>01 / First sortie</h3>
    <p>Defend the five human relays. Destroy every Veyr fleet before your hull fails or the last relay falls. Training is a guided sortie. Skirmish drops you straight into combat.</p>
    <p>Visit the Shipyard to name a ship, choose a hull and fit modules within its space budget. Check speed, turn rate and jump cost before launch. Divide 100 shield points between six faces and their shared reserve. A stronger fore shield lets you keep firing head-on for longer.</p>
    <h3>02 / Intercept</h3>
    <p>Open the map, choose an orange diamond and engage jump. The dashed amber trail predicts the next sector. Alignment and charging are automatic. Hold track during departure to speed up both. Repeat jump in the corridor to skip ahead. Map and instrument views run in real time. Escape closes the view, then pauses.</p>
    <h3>03 / Fight</h3>
    <p>Click the canopy to capture the mouse. Turn with the mouse or arrow keys. Roll and strafe to avoid incoming bolts. Hold track to turn toward the lead cue. Hold ${esc(keyCap(settings.keys.fire))} or left click to fire the beam in short bursts. Watch heat. Press ${esc(keyCap(settings.keys.special))} or right click to launch a guided photon torpedo at the selected target. Aim assistance narrows on higher difficulties.</p>
    <p>Scouts evade, Interceptors flank, Bulwarks hold range. Weavers restore allies. Regents and Titans coordinate their wings. Destroy the support craft first.</p>
    <h3>04 / Survive</h3>
    <p>Hold ${esc(keyCap(settings.keys.brake))} to brake and reset the throttle. Power priority helps a chosen system and weakens the other three. Repair kits restore hull and one subsystem. Shields recharge after avoiding hits. Below 100 energy, release fire, boost and scanner for reserve charging. A relay can tow you if short of jump energy.</p>
    <p>At a relay, engage docking assistance or line up on the lit face, approach within 185 m and slow to 42 m/s or less. Service is automatic. While docked at a safe campaign relay, press ${cap('refit', 'KeyY')} to refit. Apply thrust to launch. An occupied relay continues taking damage.</p>
    <h3>05 / Directional shields</h3>
    <p>${cap('shield')} toggles all shields. The upper-left display always points nose up, even in rear view. FWD and AFT cover the nose and tail, PORT and STBD the left and right, TOP and BTM the dorsal and ventral faces. The amber outline tracks your selected enemy. A solid mark shows the last hit. Red means damage reached the hull.</p>
    <p>Each hit drains one face, then the shared reserve (RES). An exclamation mark means the face is open. Roll or turn a stronger face toward the threat. Switching shields off saves energy but leaves every face exposed.</p>
    <p>${cap('priority', 'KeyI')} cycles recharge priority. Balanced shares charge by deficit. Approach fills fore first, Escape fills aft first. Open Engineering with ${cap('engineering')} to reinforce a face immediately. Each transfer moves up to ${TRANSFER_LIMIT} points from the other five faces for ${TRANSFER_FEE} energy. Reserve charge stays in place.</p>
    <h3>06 / Shipyard trials</h3>
    <p>In Outfit, remove a module to see suggested additions and their trade-offs. <b>Fit</b> keeps installed equipment. <b>Undo</b> reverses the suggestion in one step.</p>
    <p>Choose Trials → Last Signal → Test flight. Save Orison by destroying all five attackers before 18 seconds. Docking is offline. Stay at zero thrust, hold ${cap('track')} to track and ${cap('fire')} to fire, and add ${cap('special')} for torpedoes.</p>
    <p>A is your draft. B starts as the stock ship. Choose <b>Pin draft as B</b> before editing, or use <b>Change B</b> to pick a saved or ranked design. <b>Load B</b> copies it into A. Choose <b>Run comparison</b> to have the same pilot fly both ships through four trials. Open a result to see when the hull first took damage and through which face.</p>
    <p>Only A competes for the local top twelve. Earlier three-trial scores stay separate. Choose <b>Copy draft challenge link</b> to share your blueprint as B. Opening links, comparing ships and flying trials leave your saved campaign untouched.</p>
    <h3>07 / Current controls</h3><p>Use the number row or keypad for thrust. 0 cuts thrust, 1–8 set 10–80% and 9 sets full power. The wheel fine-tunes throttle. Escape releases the mouse and pauses. Change bindings in Settings.</p>
    ${Object.entries(settings.keys)
      .map(([k, v]) => '<label>' + label(k) + '<kbd>' + esc(keyCap(v)) + '</kbd></label>')
      .join('')}
    <h3>08 / Standard gamepad</h3>
    <p>Right stick aims. Left stick sets throttle and strafe. Shoulders roll. Hold left trigger to track, right trigger to fire the beam. A cycles targets, B docks, X launches a photon torpedo and Y opens the map. Press the right stick to brake. Press the left stick to boost or hold it while moving vertically for lift. Keyboard ${esc(keyCap(settings.keys.shield))} toggles shields. D-pad up jumps, down opens engineering, left looks aft, right selects nearest. Start pauses.</p>
    ${button('back', 'Close manual')}`
  )
}

export class Instructor {
  constructor(s) {
    this.origin = s.sector
    this.contact = s.destination
    this.done = new Set()
  }
  text(s, keys) {
    const d = this.done,
      sector = s.galaxy.sectors[this.contact].code,
      base = s.galaxy.sectors[this.origin].code
    if (s.jump)
      return 'Watch the drive align and charge. Press ' + keys.jump + ' in the corridor to skip transit.'
    if (s.stats.kills)
      return s.station
        ? s.docking
          ? 'Approach in progress. Watch the speed fall.'
          : 'Press ' + keys.dock + ' to request automatic docking and resupply.'
        : 'Return to ' + base + '. Plot it with ' + keys.map + ' and engage ' + keys.jump + '.'
    if (s.enemies.length)
      return `Cycle with ${keys.cycle}, hold ${keys.track} to track. ${keys.fire} or left click fires the beam. ${keys.special} or right click launches a torpedo.`
    if (!s.stats.jumps) {
      if (!d.has('fly'))
        return (
          'Press 3 for 30% thrust or hold ' + keys.accelerate + ' and steer with the arrows. Reach 20 m/s.'
        )
      if (!d.has('brake'))
        return (
          'Hold ' +
          keys.brake +
          ' to brake. Strafe with ' +
          keys.left +
          ' / ' +
          keys.right +
          ' to avoid collisions.'
        )
      if (!d.has('scanner')) return 'Open ' + keys.scanner + ' to scan nearby contacts and fleet movements.'
      if (!d.has('power')) return 'Open engineering with ' + keys.engineering + ' and select Combat priority.'
      if (!d.has('map'))
        return 'Open the map with ' + keys.map + '. Find the orange Scout marker in ' + sector + '.'
    }
    return s.destination === this.contact
      ? 'Engage ' + keys.jump + ' to intercept the Scout in ' + sector + '.'
      : 'Open ' + keys.map + ' and plot ' + sector + ' to intercept the Scout.'
  }
  update(s) {
    const speed = s.player.vel.length()
    if (speed > 20) this.done.add('fly')
    if (this.done.has('fly') && speed < 4) this.done.add('brake')
    if (s.player.power === 'combat') this.done.add('power')
  }
}
