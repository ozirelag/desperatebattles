# Desperate Battles: The Final Outpost

[**Play free**](https://sdruckerfig.github.io/desperatebattles/play/) · [Game website](https://sdruckerfig.github.io/desperatebattles/) · [Web flight manual](https://sdruckerfig.github.io/desperatebattles/manual/)

![The Kestrel intercepts a Veyr fleet](public/media/cover.jpg)

*One ship. Five outposts. An entire civilization counting on you.*

Fly the VX–07 Kestrel, GD–12 Vigil or DN–31 Solstice in **Operation Last Light**. Five human relays are under attack by the Veyr. Choose when to jump, which siege to break and when to return for repairs. The campaign clock keeps running while you read your instruments.

**[Flight manual and control reference](FLIGHT-MANUAL.md)** · [Development and verification log](DEVELOPMENT.md) · [Licenses](public/licenses.txt)

## Mobile and spaceflight in 1.3.0

On a phone or tablet, start with **Training**. Steer with the left thumb, set the **Thrust** slider, tap **Track** and hold **Fire**. **Shield** toggles protection and **Hull** opens engineering. Use **More** for roll, lateral flight, repairs, the rear view and other commands. The game supports portrait and landscape. Use **Settings → Flight → Touch controls** to override touch detection. See the [touch reference](https://sdruckerfig.github.io/desperatebattles/manual/#touch-controls).

Flight assist is on by default. **Settings → Flight → Newtonian flight** turns the throttle into a direct thrust command. Accelerate, press **0** or tap **Cut**, then turn to face another direction. Your course and speed stay fixed until another force acts. Hold **Z** or **Brake** to fire the retro thrusters. **Free rotation** also lets you coast through a turn. Both choices persist between sessions.

The Shipyard shows loaded mass and acceleration. Refit a lighter hull or add engine packs to change how fast it responds. Campaign saves retain velocity and spin, and older saves begin with zero angular velocity. Earlier trial boards are preserved separately because the new flight model changes scores.

## Shipyard

[**Open the Shipyard**](https://sdruckerfig.github.io/desperatebattles/play/?shipyard=1) · [**Watch the credits**](https://sdruckerfig.github.io/desperatebattles/play/?credits=1)

**[Save Orison in 18 seconds](https://sdruckerfig.github.io/desperatebattles/play/?shipyard=1&trial=last-signal).** Choose **Trials → Last Signal → Test flight**. Destroy all five attackers before the relay falls. Docking is offline. Stay at zero thrust, hold **X** to track and **Space** to fire, and add **M** for torpedoes. Test flights are unranked and leave your campaign safe.

**Try a different fit.** In **Trials**, choose **Pin draft as B**. In **Outfit**, remove a repair locker from the Kestrel. Review the suggested torpedo bay and choose **Fit** to add it. **Undo** reverses the suggestion. Try moving four shield points from aft to fore for more protection on approach.

[**Challenge Breakwater**](https://sdruckerfig.github.io/desperatebattles/play/?shipyard=1#challenge=DB1.WyJCcmVha3dhdGVyIiwiaW50ZXJjZXB0b3IiLCJlbWJlciIsWzEsMSwxLDEsMCwxLDEsMiwwLDFdLFsyMiw0LDgsOCw4LDgsNDJdXQ) to try that exact design against your own ship. It carries six torpedoes, two repair kits, 22 points forward and four aft.

**Compare the results.** Return to **Trials → Run comparison**. The same automatic pilot flies your draft A and reference B through four fixed encounters. Expand any result to see when and where the first hit reached the hull. Only A competes for this browser's top twelve. **Change B** lets you pick a saved fit or a ranked design, including earlier three- and four-trial designs. **Load B** copies it into A.

**Share a challenge.** Choose **Copy draft challenge link** to send another pilot your design as B. The link carries only the blueprint. Opening it leaves both pilots' saves and scores intact. The **Library** also stores up to 24 local blueprints and accepts DB1 codes. **Use ship** selects a design for new campaigns and skirmishes. To change an existing campaign ship, dock at a safe relay and press **Y**.

## Credits

The credits run for 16 seconds, with four seconds per shot. Use **Space** to pause or replay, **← / →** to change shots and **Esc** to return. A direct link starts silently until a user gesture. Choose **Enable sound** to hear the score. Reduced motion starts paused with still compositions.

## Run locally

Use Node.js 22.12 or later, npm and a current mobile or desktop browser with WebGL 2 and hardware acceleration. Development was tested with Node 26.12.1 and npm 11.20.0. Run these commands in the directory containing package.json.

```sh
npm install
npm run dev
```

Open the address Vite prints in the terminal. Choose **Play free** or open `/play/` directly. Start **Training** to learn the systems, **Skirmish** for a single fight or **New Campaign** for a seeded strategic game. Cadet gives the most time to react. Choose Pilot for the standard experience.

1. In campaign, press **G**, choose an orange diamond and engage jump. **H** jumps to the plotted destination and also skips normal transit once in the corridor.
2. **T** cycles targets. Hold **X** to track. Hold **Space** or left click for a beam burst. Right click or **M** launches a guided photon torpedo. **0** cuts thrust, **1–8** select 10–80% and **9** selects full thrust. **Q/E** strafe and **Z** brakes.
3. **B** toggles shields. Use **I** to cycle recharge priority and **P** to move charge between shield faces. **Tab** reports hits by direction. Watch for impact sparks and canopy cracks as hull damage builds. **K** spends a repair kit to patch the hull and the weakest system.
4. **L** scans, **J** requests automatic docking and full repairs in a relay sector. **Esc** exits a view or pauses. Click the canopy to capture the pointer. Arrow keys work without capture.

### Test and build

```sh
npm run test
npm run build
npm run preview
```

Tests use Node's built-in test runner. For a reproducible install from the lockfile use `npm ci`. The preview serves the compiled game, usually at [localhost:4173](http://localhost:4173/). Backquote toggles the development measurements. The counter derives FPS and mean elapsed frame time from animation frames in approximately half-second windows.

### Static hosting

The public site is served from [GitHub Pages](https://sdruckerfig.github.io/desperatebattles/). A push to `main` triggers `.github/workflows/pages.yml`, which runs the tests, builds the three pages, and deploys `dist/` using the Pages environment. The workflow can also be run manually. Select GitHub Actions as the Pages source when using a new repository. Update the social preview URLs in index.html if changing the public address.

For another static host publish **the contents of dist/**. Keep the `play/`, `manual/`, `media/` and `assets/` directories alongside the root HTML and notices. The supplied static ZIP has index.html at its root. Relative asset URLs allow deployment at a domain root or under a subdirectory. Serve over HTTP on localhost or HTTPS on a remote host, with normal JavaScript, CSS and font MIME types. Opening the HTML directly from the filesystem can block ES modules. Use short caching for index.html and long-lived caching for hashed files in assets. The deployed game needs no npm installation, application server, analytics, database, account or external API.

Progress is stored in the current browser's localStorage. One automatic campaign slot is replaced when launching a new campaign and cleared at its conclusion. Training, test flights and skirmishes leave that slot alone. Options, the top 20 scores, blueprints, the selected ship and the top 12 automated trial designs are stored separately. Earlier campaign saves retain their current charge fraction on a stock Kestrel. Each combination of protocol, host and port has its own storage. A development save will therefore be separate from a preview save. If storage is restricted, stay in the tab to keep playing.

## Implementation

| Area | Contents |
| --- | --- |
| Shipyard | Three hulls, four liveries, ten equipment types, fitting advice, six shield faces, shared reserve, energy forecast, blueprint codes, challenge links and four playable or automated trials |
| Flight and combat | Six-axis motion with force and torque limits, assisted or Newtonian flight and optional free rotation, roll, throttle, boost, brake, lead calculation, cooling, shields, collisions, guided photon torpedoes and eight damageable systems |
| Strategic layer | 100 seeded sectors, five installations, independent fleet routes, reinforcement, active sieges, coverage discounts, loss penalties, supplies, emergency tow, docking and mission evaluation |
| Encounters | Six original ship classes with different movement, support, aiming and evasion behavior. Four difficulty profiles change the formations, reaction intervals, pressure and targeting assistance |
| Presentation | Animated menu ship, procedural star and planet shaders, rings, nebulae, anomalies, salvage, asteroid fields, moving stations, cockpit geometry, live rear camera, 3D radar, scanner, alternate views and adaptive procedural music |
| Controls | Rebinding, controller input, sensitivity, inversion, dead zones, three rendering scales, glow, reduced movement and impact flashes, separate audio buses, fullscreen and windowed play |

### Code map

- `index.html` and `src/site/` implement the public website, game gallery, soundtrack and interactive hangar. The ship renderer loads as you approach the hangar. The [trial comparison](https://sdruckerfig.github.io/desperatebattles/#challenge) is generated by Vite from two runs of the game’s benchmarks. Visitors can inspect all four reports without changing their saved scores. The `/manual/` route builds from FLIGHT-MANUAL.md.
- `play/index.html` is the game entry point. The trailer opens it with `?trailer=1` in a separate frame. `src/showcase/FlightReel.js` replays a 36-second scripted rescue through the simulation without writing a save or score.
- `src/main.js` checks graphics availability. `src/core/Game.js` dispatches commands, runs a fixed 60 Hz accumulator and consumes simulation events. `Input.js` combines mouse, keyboard, touch and standard controller state, clearing held inputs on focus loss. `TouchFlight.js` uses per-pointer capture to let pilots steer, boost and fire simultaneously.
- `src/simulation/Dynamics.js` integrates body-frame forces and rate control at 60 Hz. `Collisions.js` sweeps the ship against moving contacts, asteroids and stations. Projectiles inherit the launching ship’s velocity. The aiming computer calculates interception in that frame.
- `src/simulation/Simulation.js` owns campaign state, deterministic random state, commands, scoring and versioned serialization. `Galaxy.js` generates the board, routes fleets and processes sieges. Only the active sector has full 3D entities. `Flight.js`, `Combat.js` and `Navigation.js` implement motion and power, contact behavior and swept projectile tests, route quotes, transit and docking.
- `src/configuration/Design.js` validates ship designs and derives performance from hull and equipment. `src/simulation/Shields.js` resolves impacts in hull coordinates, recharges from a single budget and handles transfers. `Trials.js` uses the regular flight simulation. `src/persistence/Blueprints.js` stores and shares designs independently of campaign state.
- `src/ui/Credits.js` drives the credit sequence. `src/rendering/CreditScene.js` stages the fleet on the existing WebGL context. The Shipyard preview releases its own canvas context on exit.
- `src/configuration/balance.js` contains the tier, craft, propulsion, emitter and navigation tables. Re-run the campaign tests after tuning. Coordinates are metres in a right-handed world with Y up and local negative Z forward. Tactical coordinates reset on sector entry.
- `src/rendering/` contains Three.js scenes and GLSL. The renderer draws the rear texture at reduced cadence, then the forward scene and optional cockpit. Shared batched models and a bounded particle pool keep sector transitions lightweight. Screen-space effects use additive glow sprites and shader lighting. The sky uses a seeded lattice texture and camera rays.
- `src/ui/` supplies the HUD, shared instrument drawings, live tactical displays, map, instructor, menus and settings. `src/audio/Sound.js` generates oscillators, filtered noise, event envelopes, stereo motion and an adaptive flight score and four cinematic cues. Radio uses synthesized callsigns with text transcripts. Audio starts after an input gesture.
- `src/persistence/Store.js` handles browser storage. `tests/` covers simulation, campaigns, controls, geometry and storage without a browser dependency.

## Verification and limits

See [DEVELOPMENT.md](DEVELOPMENT.md) for current test results, browser coverage, performance samples and remaining checks. The release tests include 240 deterministic campaign runs, motion and energy equations, saved momentum, high-speed impacts and a simulated two-thumb rescue.

Tactical flight uses a local inertial frame and an effective scalar moment of inertia. The simulation omits orbital gravity, relativistic effects, structural flex, changing propellant mass and pilot g-load injury. Stations and rocks are treated as massive bodies. Jump corridors transfer between local reference frames. Travel time and close combat retain the game's accelerated pacing.

The game uses a single local campaign slot and has no cloud sync. Generated scores, synth communications and procedural scenery keep the package small. Fleet positions are strategic records outside the active sector. Docking service and resource pickup are automatic once their conditions are met. Damage to navigation causes an arrival offset within the chosen sector. The simulation tests sample seeds and cannot establish that every person can win every generated configuration. Physical controllers, listening tests and other browser engines still need hands-on verification.

## Third-party notices

All ship and station geometry, interface marks, sound design, score and world shaders were built for this project. The Kestrel, Halcyon and [Shipyard](artwork/shipyard.md) key art in artwork/ was generated for this project with OpenAI image generation. Web copies are bundled under public/media along with five screenshots captured from the running game. The typefaces are locally bundled open fonts. The lockfile records exact dependencies. [License notices](public/licenses.txt) ship with the static build.

| Package | Version used | Role | License |
| --- | --- | --- | --- |
| three | 0.187.0 | Rendering and vector math | MIT |
| @fontsource/orbitron | 5.3.1 | Display type | SIL OFL 1.1 |
| @fontsource/rajdhani | 5.3.1 | Controls and instruments | SIL OFL 1.1 |
| @fontsource/ibm-plex-mono | 5.3.2 | Technical labels | SIL OFL 1.1 |
| @fontsource/anton | 5.3.1 | Website and credits | SIL OFL 1.1 |
| marked | 18.4.1 | Build-time Markdown rendering | MIT |
| vite | 8.4.2 | Development and static build | MIT |

Vite's development-only transitive notices are in node_modules/vite/LICENSE.md after installation.
