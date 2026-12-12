# Browser controller interoperability

**Scope:** standard Gamepad API devices (including DualShock 4 and Xbox-style devices when the browser exposes the standard mapping); configurable nonstandard Gamepad API devices; concurrent input from separate controllers. This is a candidate implementation, not a hardware compatibility certification.

## Setup

1. Connect a controller with a USB data cable or OS-supported Bluetooth connection. Open the game as a top-level page over HTTPS or localhost, focus the page and press/release a button. No extra driver is installed by the game. USB-C is a connector, not an input protocol.
2. Standard-mapped controllers use the existing layout. On a DualShock 4 the A/B/X/Y positions correspond to Cross/Circle/Square/Triangle when mapped as standard. The existing standard flight and menu bindings are unchanged. Release controls before entering flight.
3. For a controller with a nonstandard mapping, open **Settings → Controllers** using the mouse or keyboard. Observe the axis values and button numbers while moving controls. Assign each wanted action explicitly. Select the positive or negative sign for each axis; change the global dead zone in Flight settings if necessary. The global vertical inversion also applies to controller pitch. Unassigned controls do nothing.
4. Repeat for each stick, throttle, or pedal device. For a standard device, selecting **Use custom mapping** opts into the same manual configuration; clearing the checkbox restores the original layout. Profiles are stored with existing local options, subject to browser storage availability. Identically identified devices with the same mapping and dimensions share a profile. USB and Bluetooth identities may differ. Use the mouse/keyboard to leave the configuration screen.
5. Center mapped axes and release mapped buttons before starting or resuming flight. Thrust is an increase/decrease command, not an absolute throttle lever position; use a centered control for this version. Disconnecting neutralizes controller input but does not cut a previously set simulation throttle; use the game's brake or cut-thrust command as needed.

## Design and security decisions

- `Controllers.js` is a pure adapter and state machine between browser Gamepad API and the existing action contract. No new dependencies, privileged device APIs, telemetry, network endpoints, or simulation/rendering changes.
- Standard devices are auto-mapped; unknown raw layouts are never guessed. Device profiles are bounded to 32; axis/button choices to 32/64 per device. A local key combines device ID, reported mapping and control counts. This is not a security identity or unique serial number.
- Inputs are finite, clamped and dead-zone normalized. Mappings are parsed against an action allowlist and reported index bounds. Browser device labels are inserted only via textContent. The profile is stored using the game's existing local options, not sent elsewhere.
- Each browser index has independent edge and arming state. Reconnect, remap, context switch, focus loss, hidden page, permission failure, and page hide neutralize or invalidate controller state. A new device needs a neutral observation before activation; the wake-up press is deliberately not a command. On simultaneous devices, the largest absolute axis wins (lowest index wins ties), and held buttons combine with OR. Menu/flight edge commands are deduplicated in a poll and dispatch stops on a context transition.
- Configuration view suppresses controller gameplay and navigation while binding. Live diagnostics are throttled to approximately 6.7 Hz. Keyboard, mouse and touch retain their existing input path.
- No WebHID/WebUSB permission prompts or browser security bypass. A device not exposed via Gamepad API is outside this version. Browser mappings, hardware support, Bluetooth pairing, hat switches exposed as axes, analog triggers exposed only as axes, absolute throttles, identical-device independent profiles, calibration curves, and accessibility with controller-only configuration have limitations. XR/VR, haptics and head tracking are separate changes.

## Verification / release gate

Automated candidate tests cover standard mapping, context transition, multi-device arbitration, unknown mappings, persistence round-trip, sanitization, reconnect, focus and permission loss, keyboard/mouse/touch and safe DOM construction. Two existing tests are migrated from direct writes to the removed `input.pad` implementation detail to polling real adapter state, preserving their assertions and strengthening clearing verification.

Run `npm ci`, `npm test`, `npm run build`, and `npm audit` (record any existing dependency findings; do not blindly upgrade). Run the production preview and the following physical/browser cases. Record exact browser/OS/controller models, transports, result, evidence and issue ID. All hardware cases start as **NOT RUN**; no physical compatibility claims should be made until verified.

| ID | Platform/device | Procedure / expected result |
| --- | --- | --- |
| HW-01 | Windows / Edge and Chrome / DualShock 4 USB | Focus page; press/release Cross; verify default layout, both sticks, triggers, D-pad, menu and flight; no firing on wake-up. |
| HW-02 | Windows / Edge and Chrome / DualShock 4 Bluetooth | Repeat HW-01; compare mapping and ID; if nonstandard, bind manually and retest. |
| HW-03 | Windows / Firefox / Xbox USB/Bluetooth | Verify default mapping when exposed, menu navigation, all flight controls, no phantom inputs. |
| HW-04 | Windows / generic USB controller | If mapping is empty, no unconfigured movement; assign via live readings; reload and verify. |
| HW-05 | Windows / HOTAS/HOSAS + pedals | Each device appears; bind independent axes; center each; verify combined movement, tie behavior, and unplug/reconnect while holding input. |
| HW-06 | Windows / any supported pad | Alt-tab, blur, hide, resume, unplug while firing; no new controller commands until a neutral observation and fresh input. Confirm throttle retention is unchanged. |
| HW-07 | Android Chrome / USB or paired Bluetooth; macOS Safari if available | Verify browser exposes controller; default/custom mapping where supported, otherwise graceful keyboard/touch fallback. |
| HW-08 | No controller or blocked embedded page | UI shows unavailable/no-device status; keyboard, mouse and touch remain usable. |
| HW-09 | Desktop and mobile / controller settings | Check focus, labels, scroll/layout, select persistence after reload, no unintended commands while binding; verify hostile labels are plain text. |
| HW-10 | Existing keyboard, mouse, touch, campaign | Verify training, pause/resume, map, docking, saved campaign and shipyard; no changed simulation rules. |
| HW-11 | Any supported pad / runtime | Record frame timings on same hardware/build before and after with 0/1/3 devices; investigate regression before merge. |

## Validation on December 12, 2026

Windows, Node 22.18.0, npm 10.9.3. Upstream baseline at `3551397` passed 149 tests. The supplied patch passed 161 tests but broke the generated manual link check. The manual now includes the relevant setup guidance inline.

| Check | Result |
| --- | --- |
| Clean install and audit | `npm ci` succeeded. `npm audit` reported zero known vulnerabilities. No package or lockfile changes. |
| Automated regression | `npm test` passed 164/164 with no skips, including the two migrated fixtures, simulation, campaign, saves, shipyard, keyboard and touch coverage. |
| Controller suite | `node --test tests/controllers.test.js` passed 15/15, including simultaneous edges, malformed entries, control count limits and opposing shoulder buttons. |
| Release build | `npm run build` succeeded. `node scripts/check-pages.js` verified 106 local references and the compiled manual. |
| Browser smoke | Headless Chrome 158.0.8127.109 and Edge 159.0.4402.55 passed against the production preview with simulated Gamepad API devices. |

Browser checks covered a standard pad and two raw devices, sparse slots, custom mode focus, long hostile labels, diagnostics, binding persistence after reload, shared profiles, disconnect, denied API, training, keyboard and controller pause/resume, map and return to flight. No external page requests or uncaught page errors were observed. Settings fit 980, 390 and 320 CSS pixel widths after correcting long-name overflow. Narrow windows simulate layout only.

### Performance

Headless Chrome, home screen at 640 × 400, 60 frame intervals per case after warmup. Values show median / 95th percentile in milliseconds.

| Simulated standard pads | Upstream | Feature |
| --- | --- | --- |
| 0 | 16.7 / 16.8 | 16.7 / 16.9 |
| 1 | 16.6 / 16.9 | 16.6 / 16.9 |
| 3 | 16.7 / 16.9 | 16.7 / 17.0 |

Caching validated mappings and simplifying neutral state creation reduced the supplied adapter's median three-pad poll from 44.71 to 7.73 microseconds in Node (five batches of 5,000 polls after warmup). Polling still allocates transient maps, sets and action arrays. These short samples cannot establish sustained flight performance or physical input latency.

### Release and rollback

All physical cases remain **NOT RUN**. HW-08 through HW-11 have partial automated coverage only. Keep the PR in draft pending hands-on verification, including non-Chromium engines, real touch devices, campaign continuation and sustained flight timing. Record model, OS, browser version, transport and results in the PR.

Use the existing static Pages workflow after review. Serve over HTTPS with Gamepad API access where permitted. No server, dependency, permission prompt or save migration is required. Local options contain device identifiers for configured profiles. IDs are truncated to 256 characters and can collide. Storage restrictions can prevent persistence. Disconnect clears input while preserving the existing simulation throttle.

To roll back after integration, revert the controller change on a review branch, rerun tests, build and Pages checks, then redeploy the previous behavior through the normal workflow. Older code ignores the added profile data. Preserve local options and campaign saves.
