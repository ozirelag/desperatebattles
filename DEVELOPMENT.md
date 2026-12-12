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

## Shipyard, shield sectors and cinematic credits · 12 December 2026 · v1.1.0

### Changes

- The Shipyard opens from the main menu, the preflight briefing, `play/?shipyard=1` or a secure campaign berth. Each of the three original hulls has its own geometry, maneuvering rates, protection, jump costs and equipment allowance. The orbiting preview and menu reflect the current livery and equipment. The website hangar now includes all three player ships and six Veyr craft.
- Fitting uses ten optional module types, four finishes, named local blueprints, undo and a DB1 share format. Validation rebuilds performance locally and rejects over-budget designs and invalid shield allocations. The flight forecast uses the same costs, heat model and fixed-step firing cadence as combat. The base equipment keeps an empty hull flyable.
- Six shield faces and a shared reserve divide 100 capacity. A hit uses its incoming bearing in hull space. Roll changes the exposed side. Looking aft leaves the hull orientation intact. The default fore face holds 18, other faces hold eight each and reserve holds 42. Hull leakage triggers armor and subsystem damage. I selects recharge priority. P transfers charge and displays the energy cost. B still switches the system off or on.
- Docking refits require a live friendly station with no siege or local fleet. Y opens the editor there and suspends the sortie. Applying changes rechecks eligibility and services the ship. Version 2 campaign saves retain the fit, charges, priority and shield statistics. A v1 save gets a standard Kestrel at its existing charge fraction. Previously bound keys take precedence during migration.
- Spearhead, High Cross and Dead Six are repeatable Admiral trial deployments. A fixed pilot compares fits locally. Personal practice runs have a separate simulation that leaves the pending campaign, its high scores and the blueprint draft intact. Design rankings and the library stay local. Training uses the standard Kestrel.
- The 44-second credits open with the requested Steve Drucker direction and contact line. Orbital sunrise, the rotating relay, a Veyr formation near an accretion disk and the departing fleet use the existing WebGL renderer, authored camera trajectories, four musical cues, engine passes and procedural sky and particle shaders. Space, previous, next, replay, sound, reduced motion, exit and license controls are available. The website links directly to `play/?credits=1`.

### Verification and remaining work

- All 79 automated Node tests passed locally. The campaign pilot cleared VE0–VE19 with all three starter ships on all four difficulties, 240 complete campaigns. The forecast matched 28 actual round trips. All three benchmark scenarios are deterministic. A separate timing run of 120 three-encounter sets took a mean 4.46 ms per set in Node on this machine.
- Tests cover six-axis impacts, seams, a rolled hull, sweeps, reserve depletion, transfers, recharge limits, armor, fitting, repairs, pickups, navigation, docking, refit eligibility, late saves and trial isolation. Training, mid-jump campaign and skirmish records generated by the previous revision were migrated and advanced separately.
- A one-off Node check with an in-memory HTML parser exercised the generated markup and command handlers through a named Guardian, sharing, manual trial restart and return, launch with a preserved seed, engineering, a docked trial and refit. The saved campaign matched byte for byte before the refit was applied. This exercise used no GPU or browser.
- Camera tests project all four scenes at three aspect ratios and check still frames with reduced movement. The credits sky and particle shader pairs passed offline GLSL ES compile and link validation with glslang. A separate 44.1 kHz stereo render using web-audio-engine produced audio in each chapter, with absolute peaks of 0.262 and 0.241 in one run. These tools were temporary local checks and add no dependencies to the game.
- The production build and 89 local reference checks passed, including generated flight manual anchors. The OpenAI Browser plugin timed out listing tabs and opening the new production preview. Browser playback, layout, screenshots, a listening review, controller hardware, in-browser performance and public URL interaction remain unverified for 1.1. Earlier browser measurements belong to 1.0. Repeat the browser checks when the plugin responds, including the direct links, safe refits, manual flight and reduced motion.

## Shorter credits · 12 December 2026 · v1.1.1

- Cut the sequence from 44 to 22 seconds. All four shots and the opening director credit remain. Each shot runs 5.5 seconds. The music follows the same timing and each camera move and shader effect still reaches the end of its animation.
- Fixed a one-frame rounding delay at shot boundaries. Tests cover all cuts and the final stop at simulated 30, 60, 120 and 144 Hz, along with cue lengths, pause, replay, skipping and reduced motion.
- All 80 Node tests passed. The production build passed 89 reference checks. A 22-second offline stereo render produced sound in each shot with no clipping. The OpenAI Browser plugin timed out opening the production preview, so visual playback remains unverified.

## 16-second credits · 12 December 2026 · v1.1.2

- Each of the four credit shots now runs four seconds. The director credit, full camera paths and all four musical cues remain.
- All 80 tests passed, including checks of the 4, 8 and 12 second cuts and the 16 second stop at simulated 30, 60, 120 and 144 Hz. The build passed all 89 static reference checks. A 44.1 kHz offline stereo render confirmed audio in every shot without clipping. The OpenAI Browser plugin timed out opening the preview, leaving visual playback unverified.

## Shipyard comparisons and Last Signal · 12 December 2026 · v1.2.0

- Outfit suggests modules for the free space in a hull. The suggestion accounts for the ship's role, equipment already installed, cooling and energy needs. It shows the changes to performance and return energy before applying them. One Undo reverses the whole addition.
- Trials compares draft A against its stock hull, a pinned copy, a saved blueprint, a ranked fit or an incoming challenge. The pilot, formations and scoring rules are the same for both ships. Each result includes time and direction of the first hull loss, damage blocked and hull lost by face, reserve use, hull, energy and kills. The original three encounters keep their existing scoring. Manual test flights stay unranked.
- Last Signal is a fourth deterministic deployment. Five ships besiege Orison for 18 seconds. The countdown follows simulation time. The last shot must land before the deadline. The besieged station remains solid with docking disabled. A five-second warning, relay integrity, rescue time and distinct failure messages make the outcome visible.
- Challenge links encode a validated DB1 design in the fragment. Opening a link supplies a comparison ship without writing to storage. Only draft A can qualify for the four-trial local board. The original three-trial board remains available for loading and retesting ships. No online account or shared leaderboard is involved.
- Campaign damage, saves, loadouts and the 16-second credits are unchanged. The Shipyard shows the existing charge and damage rules in more detail. The trial data will allow further balance decisions after human playtesting.

### Verification and remaining work

- All 104 automated tests passed locally, including 240 deterministic campaigns. The suite covers the rescue deadline, last-frame victory, timeout with a surviving pilot, blocked docking, first breach, both debriefs, undo, sharing, separate boards and byte-for-byte return to a docked campaign. The production build passed all 89 static reference checks.
- The benchmark pilot relieved Orison in 13.0 seconds with Kestrel, 13.8 with Vigil and 11.9 with Solstice. In the four trials the example Breakwater scored 7,889 against Kestrel's 6,019. A sample of 120 two-ship comparisons in Node after warmup averaged 7.08 ms per comparison with a 95th percentile of 7.90 ms. These timings measure simulation work only.
- In-memory Node checks exercised the generated HTML and command handlers for both the original campaign flow and the new fit, pin, compare, share, load, rescue and debrief flow. The OpenAI Browser plugin timed out on the preview despite passing local connection diagnostics. Rendered layout, live clipboard behavior, browser performance and manual flight still require browser verification.

## Marketing page for the 1.2 Shipyard update · 12 December 2026

- The public page now links to Last Signal in the hero and navigation. Visitors can inspect Kestrel and Breakwater in four expandable reports showing the encounter, score, outcome, time, first breach, hull damage, energy and rescue integrity. The new Shipyard section explains equipment suggestions with [original hangar art](artwork/shipyard.md). The page also explains the local top 12 and blueprint-only challenge links.
- Vite runs the benchmark pilot at build time. The HTML holds the results and a link encoded from the same Breakwater design. The reports use native HTML controls and require no visitor storage or client simulation. The game accepts a trial ID alongside the Shipyard query parameter and waits for Test flight. No campaign is launched or replaced.
- All 108 Node tests and 99 local production reference checks passed. An additional offline HTML parsing check followed the four generated trial URLs, the featured rescue, Breakwater and the equipment link into the game’s Shipyard entry logic and checked the selected designs and tabs. The OpenAI Browser plugin timed out on both connection and preview attempts. Visual layout, keyboard navigation and in-browser interaction still need review.

## 12 December 2026 · Mobile flight and dynamics
- Added multitouch flight input and a compact live instrument strip, safe areas, orientation changes, touch training, compact Shipyard tabs, responsive menus, instruments, credits, web manual and mobile gallery controls. Touch input shares the normal fixed-step simulation and existing save format.
- The OpenAI Browser plugin completed a guided sortie using the on-screen controls in the development build. The first narrow-screen check exposed a clipped prompt and undersized throttle. Both were corrected and checked at 320 CSS pixels.
- In progress — replace velocity interpolation with force-limited spaceflight, add directional velocity cues, account for relative velocity and contact sweeps and rerun the campaign and trial fixtures.

## 1.3.0 · Mobile release verification

- Completed the force-based flight model in Dynamics.js. The stock Kestrel has a loaded mass of 11,980 kg. At full thrust it accelerates at about 105.18 m/s². The default controller commands target velocity using bounded thrust. Newtonian flight directly commands force and coasts at zero thrust. Free rotation disables automatic angular braking. The inertial modes persist through the tactical consoles and save/load.
- Ship mass and inertia depend on hull, equipment and armor. Braking uses opposing thrust. The display marks travel direction and estimates stopping distance. The docking controller limits acceleration and uses stopping distance. Jump preflight compensates for drift. Projectile intercepts account for relative motion. Swept contact tests handle fast approaches and preserve tangential speed. Recalibrated benchmark fixtures under these rules and archived both prior trial leaderboards.
- Verified 149 Node tests, including 240 complete reference campaigns. Tested analytic motion at 30, 60 and 120 steps per second, spin persistence, relative launch frames, multiple contacts and high-speed crossings, and a simulated multitouch Last Signal victory in both modes. Vite production build and 106 static reference checks passed.
- Used the OpenAI Browser plugin on desktop Chrome. Sizes included 320×568, 360×740, 375×667, 390×844, 568×320, 667×375, 812×375, 844×390, 768×1024 and desktop up to 1920×1080. The marketing navigation, gallery, trailer, hangar, score comparison, manual, credits, Shipyard, console layouts and pause flow were reviewed. Enabled Always on in a local browser profile for touch controls.
- Production preview checks included campaign launch, viewport rotation, a 68 m/s coast saved and restored after reload, automatic docking and resupply to 1,000 energy, refitting from Kestrel to Vigil and transferring one point from reserve to fore. The final production training run used the on-screen controls with Newtonian flight, completed two jumps, destroyed the Scout, docked and reached the debrief at 1:09 with 3,101 points.
- Two short 1920×1080 samples from the built-in counter during Last Signal were 108 FPS (9.3 ms) and 98 FPS (10.2 ms). These desktop samples are neither sustained measurements nor phone benchmarks.
- Remaining checks include physical multitouch, notches, mobile keyboards, thermal performance and Safari/Android hardware. Desktop viewport checks and synthetic input tests cannot verify those. The tactical model uses local Newtonian motion with spherical contacts and simplified inertia. Celestial gravity, pilot physiology and relativistic effects remain outside its scope.
