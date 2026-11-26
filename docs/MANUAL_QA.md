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

DDoS Bastion is a `side-scroll-2d` action platformer: the hero runs a `3600x640` three-zone NOC corridor and casts four upgradable cloud skills.

| # | Action | Expected result | Pass/Fail |
| --- | --- | --- | --- |
| 1 | Open the page at 1280x720 | The parallax NOC corridor, the hero on the spawn platform, and the HUD appear on the first frame with no login or loading screen. The page does not scroll. | |
| 2 | Press `D` / `Right`, then `A` / `Left` | The run starts on the first move, the hero runs and faces each direction, and the camera follows with a slight look-ahead. | |
| 3 | Press `Space` (or `W` / `Up`), then press it again mid-air | The hero jumps, then double-jumps. A third press in the air does nothing. Releasing early gives a shorter hop. | |
| 4 | Land on a Bot Scraper from above | `STOMP! -<n>` shows, the hero bounces, and a double-jump is available again after the bounce. | |
| 5 | Walk into an anomaly from the side | `SLA %` drops, the border flashes for about 600 ms, the hero is knocked back and blinks while briefly invulnerable, and a `[BREACH]` Syslog line is added. | |
| 6 | Press `1` to `4` | `CDN` dashes forward with a shield, `LIM` emits a slow nova ring, `WAF` fires a pierce beam whose streak length matches the skill range, and `POOL` launches homing drones that fly from the hero to targets. Each card shows its cooldown sweep. | |
| 7 | Press a skill key again while it is cooling down | The cast is refused. Only the skill card shakes and a short cooldown pulse plays. No Syslog line is added and no 3-second toast appears. | |
| 8 | Hit an enemy with its weak or resisted tag | `WEAK! -<n>` or `RESIST -<n>` shows above the enemy. | |
| 9 | Collect pickups | Compute rises by the pickup value, healing pickups restore `SLA %`, and a `+<value>` popup shows. | |
| 10 | Press `Shift+1` (or click `UP <cost>`) with enough Compute | The skill rises from `Lv.1` to `Lv.2`, Compute drops by the shown cost, the card sprite evolves, an upgrade burst plays, and a `[SCALE]` Syslog line is added. At `Lv.3` the button reads `MAX`. | |
| 11 | Hold `Shift+1` or `1` down for 2 seconds | Only one upgrade or cast happens. Key auto-repeat does not upgrade again or add more Syslog lines. | |
| 12 | Click `HALT`, then press `1` to `4` | Motion freezes, and no skill casts or deals damage while halted. Click `1x` and casts work again. | |
| 13 | Click `1x` and `HALT`, then press `P` and `Esc` during a run | Only `1x` and `HALT` speed buttons exist. `HALT` freezes motion and `1x` resumes it. `P` or `Esc` toggles between halted and running at `1x`; holding the key does not toggle repeatedly. | |
| 14 | Reach Zone 03 (`ORIGIN CORE ARENA`) | The banner reads `ALERT // SYN TSUNAMI BOSS ENGAGED`, the SYN Flood Tsunami gets a boss HP bar, and it fires bolts. Touching the Origin Core goal while the boss is alive does not end the run. | |
| 15 | Drop SLA % to 30% or lower | The SLA border pulses about once per second. | |
| 16 | Fall into a pit | With SLA above 25%, SLA drops by 25 and the hero respawns on the last platform it stood on, blinking for about 1.2 s. A fall that empties SLA ends the run with `SLA BREACHED`, and Syslog reports the fall into the rack abyss. | |
| 17 | Defeat the boss, then touch the Origin Core goal | The Run_Overlay shows `INCIDENT RESOLVED` with the 3 AM SRE Postmortem: INC-ID, score, SLA, boss status, anomalies mitigated, incident duration, Compute invested, and MVP Cloud Skill. | |
| 18 | Die while holding `Space`, keep holding for a second, then release | The overlay stays open on the Postmortem. `RETRY INCIDENT` gets focus only after `Space` is released, and the release does not activate it. | |
| 19 | Click `Copy Postmortem (.md)`, then `RETRY INCIDENT` | The button reads `Copied .md!` and the clipboard holds a Markdown table. Retry restarts the run at the spawn with starting Compute and SLA, and the overlay closes. | |
| 20 | Click `Boss Arena Demo` in the top bar | The hero appears outside the boss arena with `Lv.2`/`Lv.3` skills ready, and the boss engages. `RETRY INCIDENT` after this run restarts the demo. | |
| 21 | Click `Blueprint`, then type invalid JSON | The status line shows the exact error, and both `Validate & Apply` and `Boss Arena Demo` are disabled. Fix the JSON: both re-enable, `Validate & Apply` hot-reloads the edited world, and `Boss Arena Demo` runs the edited world. | |
| 22 | Inspect the intel bar | It shows the current zone and each anomaly's sprite with `Weak:` / `Res:` tags. | |
| 23 | Click the mute toggle, then play. Listen for the BGM loop before muting | The toggle reads `muted`, the master fades out within 100 ms, and no sound plays. Click again: `sound on`, and sound returns. | |
| 24 | Listen with headphones during a full run | Sound starts only after the first click or key press. Jumps and stomps are short procedural synth cues. Landing, pickups, the four skill casts, upgrades, eliminations, damage, boss engagement, victory, and defeat use the CC0 sample bank, panned toward the screen position. The Gemini BGM ducks on damage and endings. Nothing is harsh or fatiguing. | |
| 25 | Resize the window to 1024 px wide | Secondary labels hide cleanly, and the top bar wraps only if needed. All top-bar controls and the stage stay visible and unclipped, and the page does not scroll horizontally. | |
| 26 | Use a browser zoom or a high-DPI display | The canvas stays crisp, with no stretched or blurry drawing. | |

## Both apps

| # | Action | Expected result | Pass/Fail |
| --- | --- | --- | --- |
| 1 | Open the browser console during a full run | No errors or warnings. | |
| 2 | Switch to another tab during a wave or run, then return | The game resumes without a large time jump (a single frame advances at most a capped delta). | |
| 3 | Run `pnpm build`, then `pnpm preview:crypt` (`http://localhost:4173`) and `pnpm preview:bastion` (`http://localhost:4174`) | Both production builds load and play the same as the dev servers. | |
| 4 | Run `pnpm build:site`, then `pnpm preview:site` (`http://localhost:4175`) | Unified Showcase Portal loads with zero 404s, working `./crypt-warden/` and `./ddos-bastion/` links, `Copy Kiro Prompt` feedback, and zero horizontal scroll at 1280x720 and 1024x768. | |
