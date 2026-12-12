# Desperate Battles: The Final Outpost

## 11 December 2026
- Started from an empty directory. Set up Vite, ES modules, local fonts, Three.js and Node's built-in test runner.
- In progress — fixed-step flight, combat, cockpit instruments, procedural scenery and audio. The simulation owns all authoritative state. World units are metres, Y is up and ships point along local negative Z.
- Next — connect the tactical and strategic loops, then finish modes, persistence, controls, performance and browser validation.

## Integration checkpoint
- Phases 1–3 are running together. Engines, fixed-step inertial flight, projectiles, guided seekers, six enemy classes, fleet motion, sieges, damaged systems, jump route pricing, automatic and manual docking, saves and scoring share one simulation.
- Phase 4 has the animated Kestrel, rotating Meridian-class relays, rear camera, live cockpit, procedural GLSL planets and nebulae, Web Audio mixer and adaptive music. The first browser review exposed a clipped wing and low-contrast annotation. Adjusted camera framing and legibility.
- Phase 5 added interactive training, skirmish, current bindings in the manual, settings and developer readout. 18 tests passing including 80 scripted campaign victories. OpenAI Browser verification on the development server reached the cockpit, selected a map target, destroyed a Scout, returned to a station, saved in auto approach, continued, restored 1,000 energy and opened engineering and scanner.
- Remaining at checkpoint — verify production assets, tune travel and accessibility, check gamepad bindings, examine the final build and finish deployment documentation.

## Release checkpoint · 11 December 2026

All five implementation phases are integrated in the local build. Version 1.0.0 is statically packaged. The production preview was opened on localhost port 4173. No public deployment was performed.

### Changes after integration

- Added a collidable derelict courier and cache shell, distinct deep space and nebula skies, an accretion effect for anomalies and visible jump transit on the cockpit displays.
- The chart now displays coverage, disruption, percentage adjustment, actual fleet headings and siege time remaining at the current drain rate. The chart and debit share one calculation. Overlays surface incoming damage.
- Stabilized short clicks across physics samples, corrected the gamepad button map, tightened 720p map layout and exposed accelerated departure through targeting. Scanner draw while docked reads zero. Focus changes pause flight.
- A fixed simulation integrates in 1/60 s steps. A 150 ms maximum frame contribution limits catch-up after a stall. Procedural geometry is shared across pooled instances. The current sector is a local coordinate system. Glows use additive sprites to avoid a full-resolution bloom chain. Comms pair synthetic radio packets with visible messages.
- The static build uses relative paths and separates the Three.js core, renderer and game bundles. Runtime assets are local. Prettier was used as a one-off source formatter.

### Evidence

| Check | Observed result |
| --- | --- |
| npm run test | 25 passed, zero failures. Includes 20 entire scripted campaigns per difficulty, 100 generated boards, docking from several directions, both defeat conditions, shield and hull behavior, repairs, flight, aim, emergency travel, resource accounting, seed and in-combat save restoration, storage, controls and model integrity |
| npm run build | Vite build succeeded, approximately 844 KiB on disk. Three JavaScript chunks plus CSS, fonts, mark and notices |
| Development server | The OpenAI Browser plugin connected through its Chrome backend. Campaign XK50V74V went from F5 to D5, eliminated a Scout, jumped back and resumed a local save during docking. The systems display showed energy returning from 842 to 1,000. Reviewed engineering, scanner and tactical log |
| Production preview | Training reached the debrief with one kill, two jumps and one docking. Fly Again reset the tutorial. Tested aft and minimal HUD, arrow-key menu navigation, rebinding and reset. An Admiral skirmish with shields down reached defeat, 100 damage and a persisted score |
| Final production campaign | Pilot ZY2V01L5 completed via ordinary browser controls. Two sieges relieved, including Halcyon at 82% and about 51 s remaining when inspected. The final debrief recorded 1:59, 12 kills, six fleets, five surviving relays, seven jumps, two dockings, 86 damage, 31 hits in 73 shots and 11,876 points. The high-score screen showed Captain and the same seed |
| Graphics | Inspected real menu, HUD, map, station, combat, transit, scanner and engineering screenshots. Tested viewport changes at 1280 × 720, 1024 × 768 and 1920 × 1080. Restored the viewport override afterward |
| Timing | At 1920 × 1080 and medium quality, the preview overlay sampled 120 FPS / 8.3 ms in cockpit and 85–120 FPS / 11.8–8.3 ms in Admiral combat. These are short animation-frame samples on the available setup, before the last map and instrumentation adjustments. They are neither sustained percentiles nor hardware guarantees |
| Sound | Offline stereo synthesis exercise at 44.1 kHz across 19 event types and nine musical states. Peak 0.916 after limiting and silence after mute. Browser controls and gameplay exercised the graph. No human listening test |
| Console | Fresh final preview opened without logged errors. Reloading test tabs produced asynchronous listener message-channel errors. No application messaging API was found in the game code. The source of those messages was not conclusively identified. The completed campaign continued without a runtime interruption |

### Further validation

- Exercise a physical standard controller, confirm mouse lock and fullscreen across OS/browser combinations, and listen to the final mix on headphones and speakers. The controller test uses synthetic axes and buttons.
- Repeat browser validation in Firefox and Safari and profile sustained 1080p frame pacing on integrated graphics. Check long-session GPU memory across repeated restarts.
- Continue playtesting novice aim assistance, campaign length and Admiral pressure. Seed sampling gives reproducible regression coverage, not a proof for all seeds.
- Rebuild the static archive after any changes. Keep the package root at index.html. Follow the standing browser verification rule in any future pass.

## Flight controls and impact effects · 11 December 2026

- Space and left click fire amber beam pulses. Z brakes. M and right click launch guided photon torpedoes with a crimson flare and separate audio. The saved-key migration updates the old default pair once. Explicit pilot remaps take priority.
- The number row and keypad set absolute throttle in flight. 0 cuts thrust, 1–8 set tens of percent, and 9 commands full thrust. W/S and the wheel retain fine control and reverse. The tutorial introduces 3 for 30%.
- Slipstream renders instanced dust and mineral flecks at several depths. Shutter length and direction follow velocity, including reverse, drift and the aft camera. The field disappears at rest. Reduced movement dampens the effect.
- B and the Engineering switch change the same shield state. The HUD shows whether protection is active and how much charge remains. Impact sparks respond to shield and hull hits. The full forward cockpit draws seeded, cached fracture patterns at 70%, 48%, 28% and 12% hull. Repairs, docking and saved flights derive the visible stage from hull integrity.
- Breakup uses the destroyed craft's geometry, pose and velocity. Fragments drift through a shockwave, light, fire and smoke. The last kill has a 2.45-second visual interval before the debrief. Escape skips it. Scoring and simulation time stop at the kill.

### Verification of this update

- All 32 Node tests passed. Added checks include row and keypad presets, conflicting binds, old settings migration, shield charge and damage, velocity trails, impact events and fragment cleanup. The production build occupied 856 KiB on disk.
- OpenAI Browser checks on the development build covered Space, M, 7, 9, 0, Z, shield control via B and Engineering, and a shield-down skirmish. At 42% hull the cockpit showed sparks and two fractured areas. Widened the shield readout and increased the visibility of motion trails after screenshot review.
- In the production preview at 1280 × 720, Cadet skirmish KFD7815E displayed two simultaneous ship explosions and then a debrief with two hits, two kills and 3,096 points. In Training the HUD showed 30% for 3, 100% for 9 and 0% after the throttle cut and brake. Confirmed both shield states, visible streaks at 201 m/s and a return to the main menu with no logged game errors. Restored normal browser sizing.
- Physical keypad input and subjective sound quality remain unchecked. The earlier performance samples predate these effects. The sustained performance and cross-browser checks above remain outstanding.

## Website and title update · 12 December 2026

- Renamed the game **Desperate Battles: The Final Outpost**. Updated the menu, credits, browser metadata, package name, fleet mark, documentation and tagline. The local storage keys remain stable to preserve campaigns, bindings and scores at their existing origin.
- Added three relative-path Vite entry points. The marketing page lives at the site root, the full-screen game at `play/` and the flight manual at `manual/`. The manual is generated from the repository Markdown at build time.
- Added Kestrel and Halcyon key art, opt-in synthesized music, a screenshot gallery, and an interactive hangar for the seven original ships. The 36-second trailer runs actual flight, jumps, combat and docking in an isolated campaign. Playback supports mute, pause, seeking and replay.
- The Pages workflow tests and deploys the static output from main. All 34 local tests passed, including the title check and deterministic trailer rescue at different playback rates. The OpenAI Browser plugin verified the new menu with an existing save available, gallery navigation, model switching, rotation controls and trailer playback through the final title.
- Desktop play still requires WebGL 2 and keyboard, mouse or controller input. Campaign data does not move between localhost and GitHub Pages. Test cross-browser audio and physical gamepad behavior separately.
- The initial GitHub Pages workflow passed all 34 tests and deployed to https://sdruckerfig.github.io/desperatebattles/. Updated the Actions dependencies to pinned Node 24 revisions in response to GitHub runtime warnings. The build now resolves 79 local references under the project URL before publication and checks for the compiled controls section. Run `node scripts/check-pages.js` after `npm run build` to repeat this check.
