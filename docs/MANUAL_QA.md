# Manual QA Checklists

Automated tests cover the simulation, layout math, and Blueprint balance. They do not cover visuals or sound, so run these checklists in a desktop browser before a release.

Setup: run `pnpm dev:crypt` (`http://localhost:5173`) or `pnpm dev:bastion` (`http://localhost:5174`). Mark each row Pass or Fail.

## Crypt Warden

| # | Action | Expected result | Pass/Fail |
| --- | --- | --- | --- |
| 1 | Open the page at 1280x720 | The graveyard battlefield and HUD appear on the first frame with no login or loading screen. The page does not scroll. | |
| 2 | Press `1`, then move the pointer over the grid | A tower preview follows the pointer. A dashed range circle shows the range, and free cells are highlighted. | |
| 3 | Hover a gravestone cell or a path cell | No free-cell highlight shows, and clicking does not place a tower. | |
| 4 | Click a free cell with enough Soul | A tower appears, Soul drops by the tower cost, and a placement entry is added to the Battle Chronicle. | |
| 5 | Click a free cell with too little Soul | The cell stays empty, Soul is unchanged, and the toast "The vigil refuses that command." (or the Kernel reason) shows for about 3 seconds. | |
| 6 | Click a placed tower | A solid range circle appears, and the inspector shows level, damage, kills, targeting, `Empower`, and `Dismantle`. | |
| 7 | Press `Escape` | The armed build and selection clear. | |
| 8 | Click `first`, `strongest`, `closest` in the inspector | The active mode highlights, and the tower targets accordingly. | |
| 9 | Click `Empower` | The level rises, Soul drops by the shown cost, and at max level the button reads "Max level". | |
| 10 | Click `Dismantle` | The tower disappears and Soul rises by the shown refund (70% of the total invested, rounded down). | |
| 11 | Click `Start Vigil Wave` | Undead walk the path with looping poses and health bars. Beams, splash rings, and the frost halo appear when towers fire. Reward popups show on kills. | |
| 12 | Let an undead reach the end | A ward sigil flashes for about 600 ms, and Crypt Ward drops. | |
| 13 | Switch speed to `2x`, then `Pause` | Motion doubles, then freezes. | |
| 14 | Click the mute toggle, then a wave start. Listen for the faint graveyard wind and low drone before muting | The toggle reads `muted`. The master fades out within 100 ms, the atmosphere bed fades with it, and no sound plays. Click again: `sound on`, sound returns, and the bed fades back in softly. | |
| 15 | Listen during a wave with headphones. Place towers on the far left and far right, dismantle one, upgrade one, then play through a victory and a defeat | Sound starts only after the first click or key press. Each of the four towers has its own layered voice (Frost Obelisk adds an icy crackle), and shots pan toward their target column. Placement is a stone thud, a leak is a dark war-horn from the right side, `wave_started` is a distant gate rumble with a crypt horn, upgrades play a rising bell arpeggio, dismantling plays a stone crumble, and a cleared wave rings a bronze bell. Eliminations are quiet wisps, victory is a warm sanctuary chord, and defeat is a slow mournful toll. Nothing is harsh or fatiguing, and the atmosphere bed stays far below the effects. | |
| 16 | Clear all five waves | The Run_Overlay shows the `Victory` stamp, score, Crypt Ward, waves cleared, and eliminations. | |
| 17 | Let the Crypt Ward reach 0 | The Run_Overlay shows the `Defeat` stamp. | |
| 18 | Click `Keep Vigil Again` | The run resets to wave 1 with starting Soul and Crypt Ward, and the overlay closes. | |
| 19 | Resize the window to 1024 px wide | Secondary labels hide cleanly, and the top bar wraps only if needed. All top-bar controls and the battlefield stay visible and unclipped, and the page does not scroll horizontally. | |
| 20 | Use a browser zoom or a high-DPI display | The canvas stays crisp, with no stretched or blurry drawing. | |
| 21 | Inspect the bottom Next-Wave Intel strip & hit feedback | The bottom bar displays upcoming/active wave title, enemy sprites, counts, and `Weak:`/`Res:` badges; tower hits flash sprites (~90 ms) and show throttled `WEAK!` / `RESIST` callouts. | |
| 22 | Click `Blueprint` in the top bar | Native Blueprint Lab modal opens with live JSON validation; invalid JSON disables `Validate & Apply`; `Play Boss Wave 5 Demo` deploys 4 Sanctum Arms and starts Boss combat immediately. | |

## DDoS Bastion

| # | Action | Expected result | Pass/Fail |
| --- | --- | --- | --- |
| 1 | Open the page at 1280x720 | The NOC rack grid and HUD appear on the first frame with no login or loading screen. The page does not scroll. | |
| 2 | Press `1` to `4`, then move the pointer over the grid | A probe with a ghost module follows the pointer. A range circle and an integer Coverage_Count show on free cells. | |
| 3 | Hover a reserved switch cell or a link-trace cell | No Coverage_Count shows, and clicking does not place a device. | |
| 4 | Click a free cell with enough Compute | A device appears with its `CDN`, `LIM`, `WAF`, or `POOL` code. Compute drops, and a syslog line is added. | |
| 5 | Click a free cell with too little Compute | The cell stays empty, Compute is unchanged, and the toast "Runbook rejected that action." (or the Kernel reason) shows for about 3 seconds. | |
| 6 | Click a placed device | The range circle appears, and the telemetry inspector shows level, damage, kills, targeting, `Upgrade`, and `Decommission`. | |
| 7 | Press `Escape` | The armed build and selection clear. | |
| 8 | Click `first`, `strongest`, `closest` in the inspector | The active mode highlights, and the device targets accordingly. | |
| 9 | Click `Upgrade` | The level rises and Compute drops by the shown cost. At max level the button reads "MAX LEVEL". | |
| 10 | Click `Decommission` | The device disappears and Compute rises by the shown refund (70% of the total invested, rounded down). | |
| 11 | Click `TRIGGER TRAFFIC SURGE` | Packets run along the link traces as dashes. Beams in a color per device, rings, the throttle zone, and `+reward` popups show during the wave. | |
| 12 | Let an anomaly reach an origin | The core cluster at `(13,2)` or `(13,6)` flashes, and the SLA border flashes for about 600 ms. | |
| 13 | Drop SLA % to 30% or lower | The SLA border pulses about once per second. | |
| 14 | Switch speed to `2x`, then `HALT` | Motion doubles, then freezes, and the packet dashes stop moving on `HALT`. | |
| 15 | Click the mute toggle, then trigger a wave. Listen for the faint server-room airflow and rack hum before muting | The toggle reads `muted`. The master fades out within 100 ms, the atmosphere bed fades with it, and no sound plays. Click again: `sound on`, sound returns, and the bed fades back in softly. | |
| 16 | Listen during a wave with headphones. Deploy devices at the far left and far right, decommission one, upgrade one, then play through `INCIDENT RESOLVED` and `SLA BREACHED` | Sound starts only after the first click or key press. The four devices sound different, `POOL` differs from the others, and shots pan toward their target column. A deploy is a short rack latch, a breach is a two-tone telemetry alert from the right side, `wave_started` is a low surge sweep with a ping, upgrades play a rising two-note pluck, decommissioning plays a power-down sweep, and a cleared wave plays a distinct bright confirmation. Neutralized packets are faint blips, resolved is a warm chord, and breached is a heavy power-down cadence. Nothing is harsh or fatiguing, and the atmosphere bed stays far below the effects. | |
| 17 | Clear all five waves | The Run_Overlay shows `INCIDENT RESOLVED`, score, SLA, waves cleared, and eliminations. | |
| 18 | Let SLA % reach 0 | The Run_Overlay shows `SLA BREACHED`. | |
| 19 | Click `RETRY INCIDENT` | The run resets to wave 1 with starting Compute and SLA, and the overlay closes. | |
| 20 | Resize the window to 1024 px wide | Secondary labels hide cleanly, and the top bar wraps only if needed. All top-bar controls and the battlefield stay visible and unclipped, and the page does not scroll horizontally. | |
| 21 | Use a browser zoom or a high-DPI display | The canvas stays crisp, with no stretched or blurry drawing. | |
| 22 | Inspect Next-Wave Intel, Blueprint Lab & SRE Postmortem | Next-Wave Intel displays anomaly sprites and `Weak:`/`Res:` tags; `Blueprint` validates live JSON (`Validate & Apply` hot-reloads Compute, `Play Boss Wave 5 Demo` triggers SYN Tsunami); finished runs show INC-ID, Incident Duration, MVP appliance, and working `Copy Postmortem (.md)`. | |

## Both apps

| # | Action | Expected result | Pass/Fail |
| --- | --- | --- | --- |
| 1 | Open the browser console during a full run | No errors or warnings. | |
| 2 | Switch to another tab during a wave, then return | The game resumes without a large time jump (a single frame advances at most a capped delta). | |
| 3 | Run `pnpm build`, then `pnpm preview:crypt` (`http://localhost:4173`) and `pnpm preview:bastion` (`http://localhost:4174`) | Both production builds load and play the same as the dev servers. | |
| 4 | Run `pnpm build:site`, then `pnpm preview:site` (`http://localhost:4175`) | Unified Showcase Portal loads with zero 404s, working `./crypt-warden/` and `./ddos-bastion/` links, `Copy Kiro Prompt` feedback, and zero horizontal scroll at 1280x720 and 1024x768. | |
