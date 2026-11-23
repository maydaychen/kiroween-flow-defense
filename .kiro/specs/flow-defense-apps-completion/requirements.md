# Requirements Document

## Introduction

This feature turns the two Vite + TypeScript app shells, `apps/crypt-warden` and `apps/ddos-bastion`, into complete, playable browser games for the Kiroween 2026 `Skeleton Crew` submission. Both games run on the deterministic kernel `@kiroween/flow-defense-core`.

Facts verified in the repository:

- The Kernel already exports `createSimulation`, `applyCommand`, `stepSimulation`, `validateBlueprint`, `getUpgradeCost`, `getNodeDamage`, `getSellRefund`, `expandOrthogonalRoute`, and `sampleRoutePosition`.
- Both Blueprints use a 14x9 grid, 4 node types, 4 threat types, and 5 waves.
- Crypt routes both end at `(13, 2)`. Bastion routes end at two different cells, `(13, 2)` and `(13, 6)`, and share only the segment from `(5, 4)` to `(10, 4)`.
- `WorldBlueprint.domain` in `packages/flow-defense-core/src/types.ts` is typed `"gothic-td" | "cloud-sre" | string`, and a Kernel comment says "cloud defense node". Both leak domain wording into the Kernel.
- The root `package.json` has no `preview` scripts. Dev ports are `5173` (Crypt) and `5174` (Bastion).

Presentation code, tests, scripts, and docs are in scope. Kernel behavior is out of scope, apart from the two domain-wording fixes above.

## Glossary

- **Kernel**: The package `@kiroween/flow-defense-core` in `packages/flow-defense-core`.
- **Crypt_App**: The gothic tower defense app in `apps/crypt-warden`.
- **Bastion_App**: The cloud NOC traffic defense app in `apps/ddos-bastion`.
- **Game_App**: Crypt_App or Bastion_App. A requirement that names Game_App applies to each app independently.
- **Crypt_HUD, Crypt_Renderer, Crypt_Audio_Engine, Bastion_HUD, Bastion_Renderer, Bastion_Audio_Engine**: The HUD, Renderer, and Audio_Engine instances of Crypt_App and Bastion_App, respectively.
- **Blueprint**: The `WorldBlueprint` file `apps/<slug>/src/blueprint.json`. Its names and labels are the single source of truth for HUD text about nodes, threats, and resources.
- **Sim_State**: The `SimulationState` held by the Game_App, replaced only by results of `createSimulation`, `applyCommand`, and `stepSimulation`.
- **Game_Logic**: The module `game.ts`. It holds Sim_State, command dispatch, frame scheduling, selection state, the Event_Feed, the effects store, and layout and pointer math, and has no DOM, Canvas, or WebAudio reference.
- **Renderer**: The Canvas 2D code in `renderer.ts` and `sprites.ts`.
- **Audio_Engine**: The WebAudio synthesis code in `audio.ts`.
- **HUD**: The semantic HTML and CSS panels created by `hud.ts` and styled by `styles.css`.
- **Event_Feed**: The HUD list of text lines derived from `SimulationEvent` values (battle chronicle in Crypt_App, syslog stream in Bastion_App).
- **Run_Overlay**: The full-viewport panel shown in the `victory` and `defeat` phases.
- **Armed_Build_Type**: The node type selected for placement, or none.
- **Origin_Cell**: A unique last cell of a route in `Sim_State.expandedRoutes`, deduplicated by coordinates.
- **Coverage_Count**: The number of distinct cells in `Sim_State.expandedRoutes` whose center lies within a node range of the hovered cell center.
- **Design_Tokens**: The colors, fonts, radii, and spacing in the YAML header of the app `DESIGN.md`, mirrored as constants in `theme.ts`.
- **Smoke_Tests**: Vitest tests that play each Blueprint through the Kernel without a DOM.
- **Balance_Tools**: The `validate_world_blueprint` and `analyze_wave_balance` tools of the `flow-defense-tools` MCP server in `power/`.
- **Verification_Pipeline**: The root command `pnpm check`.

## Requirements

### Requirement 1: Kernel-Driven Gameplay Loop

**User Story:** As a developer, I want every game action to go through the Kernel, so that the Kernel stays the single source of simulation truth.

#### Acceptance Criteria

1. WHEN the player performs one start-wave, place, upgrade, sell, or change-targeting action, THE Game_Logic SHALL call `applyCommand` exactly once for that action, with the matching `START_WAVE`, `PLACE_NODE`, `UPGRADE_NODE`, `SELL_NODE`, or `SET_TARGETING` command, and SHALL NOT call `applyCommand` with any other command for that action.
2. WHEN `applyCommand` returns `accepted: true`, THE Game_Logic SHALL replace Sim_State with the returned `state` before the next `stepSimulation` call.
3. IF `applyCommand` returns `accepted: false`, THEN THE Game_Logic SHALL keep Sim_State, the selection, and the Armed_Build_Type unchanged, append one Event_Feed line containing the returned `reason` (or a generic rejection text when `reason` is absent or an empty string), and show the same text in the HUD for 3 seconds. IF another rejection occurs while the text is shown, THEN THE Game_Logic SHALL replace the HUD text with the new text and restart the 3-second display.
4. WHILE the phase is `running` and the speed is not paused, THE Game_App SHALL call `stepSimulation` exactly once per animation frame with `dtMs` equal to the frame delta (after the limit in criterion 5) times the speed factor (1 for 1x, 2 for 2x), and SHALL replace Sim_State with the returned `state`.
5. IF the frame delta exceeds 250 ms, THEN THE Game_App SHALL use 250 ms as the frame delta before applying the speed factor.
6. WHILE the speed is paused or the phase is `idle`, `wave_clear`, `victory`, or `defeat`, THE Game_App SHALL call `stepSimulation` zero times.
7. THE Game_App SHALL read budget, integrity, node levels, cooldowns, threat positions, and threat HP only from Sim_State, and SHALL obtain displayed damage, upgrade cost, and sell refund from `getNodeDamage`, `getUpgradeCost`, and `getSellRefund`, without recomputing these values in UI code.
8. WHEN `applyCommand` or `stepSimulation` returns a non-empty events list, THE Game_Logic SHALL deliver each event exactly once to each of the Renderer, the Audio_Engine, and the Event_Feed, in the order the Kernel returned them, before the end of the next animation frame after the call returns.

### Requirement 2: Standalone Instant-Play App Shell

**User Story:** As a judge, I want each game to load into a playable battlefield with no setup, so that I can evaluate it within seconds.

#### Acceptance Criteria

1. WHEN the page finishes loading, THE Game_App SHALL show an interactive battlefield in the `idle` phase, with no login form, consent prompt, intro screen, or dialog blocking the first `PLACE_NODE` or `START_WAVE`, and SHALL accept both commands from the first user input with no preceding click, key press, or dismissal step.
2. THE Game_App SHALL draw its first battlefield frame on the Canvas within 3 seconds of navigation start, in each of 5 consecutive empty-cache loads at a viewport of 1280x720 or larger, on the production build served by `vite preview`.
3. THE Game_App SHALL send zero network requests to any origin other than its own page origin, need no backend, and load every font, image, and sound from its own origin or generate it at runtime, including during the first 60 seconds of play and after audio is unlocked.
4. IF the Blueprint fails `validateBlueprint` at startup, THEN THE Game_App SHALL show each issue with its path and message instead of the battlefield, render no battlefield frame, dispatch no command, call `stepSimulation` zero times, and throw no uncaught exception.
5. THE Game_App SHALL provide exactly these files under `apps/<slug>/src/`: `main.ts` (bootstrap and loop wiring), `game.ts`, `renderer.ts`, `sprites.ts`, `hud.ts`, `audio.ts`, `theme.ts`, `styles.css`, plus the existing `blueprint.json`, and SHALL keep each TypeScript source file under 500 lines.
6. THE Game_App SHALL compile with `strict: true` and `noUncheckedIndexedAccess: true` and report zero TypeScript compiler errors, list only `@kiroween/flow-defense-core` under `dependencies`, and use no UI component framework.
7. THE Game_App SHALL import Kernel functionality only through the package specifier `@kiroween/flow-defense-core`, import nothing from the other app, and keep its styles, fonts, Canvas code, and audio code inside its own `apps/<slug>/` directory.

### Requirement 3: Canvas Layout and Pointer Mapping

**User Story:** As a player, I want a sharp battlefield that maps my pointer exactly to grid cells on any screen, so that placement is precise on desktop and tablet.

#### Acceptance Criteria

1. THE Renderer SHALL set the Canvas backing store width and height to `Math.round(CSS size * window.devicePixelRatio)` device pixels per axis, and apply a drawing-context scale of `window.devicePixelRatio` so that one drawing unit equals one CSS pixel.
2. IF `window.devicePixelRatio` is not a finite number greater than 0, THEN THE Renderer SHALL use a scale of 1.
3. WHEN the canvas container size or `window.devicePixelRatio` changes, THE Renderer SHALL recompute backing size and `cellSize` before drawing the next frame. IF the container width or height is 0 CSS pixels, THEN THE Renderer SHALL skip drawing until both are greater than 0.
4. THE Game_Logic SHALL compute one layout (square `cellSize`, `offsetX`, `offsetY`) with `cellSize = min(containerWidth / columns, containerHeight / rows)`, where `columns` and `rows` come from the Blueprint grid. The grid SHALL be centered so that `offsetX = (containerWidth - columns * cellSize) / 2` and `offsetY = (containerHeight - rows * cellSize) / 2`. This SHALL hold for containers from 320 CSS pixels wide up to 3840x2160 CSS pixels.
5. THE Renderer SHALL draw grid cell `(x, y)` centered at `(offsetX + (x + 0.5) * cellSize, offsetY + (y + 0.5) * cellSize)`, consistent with the Kernel cell convention.
6. WHEN a pointer event occurs on the canvas, THE Game_Logic SHALL take the pointer position in CSS pixels relative to the canvas top-left corner, and map it to cell `(floor((pointerX - offsetX) / cellSize), floor((pointerY - offsetY) / cellSize))` using the layout of the current frame.
7. THE Game_App SHALL receive hover, selection, and placement input through Pointer Events, so that mouse, touch, and pen need no separate handlers.
8. IF the mapped cell has a column outside `0` to `columns - 1` or a row outside `0` to `rows - 1`, or a `pointercancel` event occurs, THEN THE Game_App SHALL clear the hover highlight before the next frame, dispatch no command, and keep the current selection unchanged.

### Requirement 4: Build Selection, Placement, and Node Inspection

**User Story:** As a player, I want to arm a defense type, place it with a clear preview, and manage placed nodes, so that I can adapt my strategy during a wave.

#### Acceptance Criteria

1. WHEN the player presses key `1` to `4` or clicks a build card, THE HUD SHALL mark the node type at that index in `blueprint.nodeTypes` as the only Armed_Build_Type, and the previously armed card SHALL no longer be marked within the same rendered frame.
2. IF the pressed key index does not exist in `blueprint.nodeTypes`, THEN THE Game_App SHALL keep the current Armed_Build_Type, keep the selection unchanged, and dispatch no command.
3. THE HUD SHALL show on each build card the hotkey badge, the Blueprint name, `cost`, `damageTag`, and the role text truncated with an ellipsis to a single line.
4. WHILE `Sim_State.budget` is below a node type `cost`, THE HUD SHALL show that card at a lower opacity than affordable cards and keep it selectable by key and click.
5. WHILE an Armed_Build_Type exists and the pointer hovers a grid cell inside the map bounds, THE Renderer SHALL draw a translucent placement preview and a dashed range circle of radius `range` cells centered on the cell center, using the valid color when the cell is free and the invalid color when the cell is on a route, blocked, or occupied, and SHALL draw no preview while the pointer is outside the map bounds.
6. WHEN the player clicks a cell without a node while an Armed_Build_Type exists, THE Game_Logic SHALL dispatch exactly one `PLACE_NODE` for that type and cell, and the Armed_Build_Type SHALL remain armed whether the command is accepted or rejected.
7. WHEN the player clicks a cell that holds a node, THE Game_Logic SHALL replace any previous selection with that node, show its inspector, dispatch no `PLACE_NODE`, and leave the Armed_Build_Type unchanged.
8. WHILE a node is selected, THE HUD SHALL show in the inspector the node name, level, per-shot damage, targeting mode, kills, and total damage dealt, and SHALL update these values within one rendered frame after each Sim_State change.
9. WHEN the player picks `first`, `strongest`, or `closest`, activates upgrade, or activates sell, THE Game_Logic SHALL dispatch exactly one `SET_TARGETING`, `UPGRADE_NODE`, or `SELL_NODE` respectively for the selected node, and after an accepted sell SHALL clear the selection.
10. WHILE a node is selected, THE HUD SHALL show the `getUpgradeCost` value on the upgrade control and the `getSellRefund` value (70% of invested cost) on the sell control, and WHILE no node is selected, THE HUD SHALL hide or disable the sell control and show no refund.
11. WHILE the selected node is at `maxLevel`, THE HUD SHALL show a max-level label instead of the cost and disable the upgrade control, and WHILE `Sim_State.budget` is below the upgrade cost, THE HUD SHALL disable the upgrade control.
12. WHILE a node is selected, THE Renderer SHALL draw a range circle of the node range in cells around the node center, and THE Renderer SHALL draw each placed node with its level number.
13. WHEN the player presses `Escape`, THE Game_App SHALL clear the selection and the Armed_Build_Type, and WHEN the player clicks a cell without a node while no build type is armed, THE Game_App SHALL clear the selection.

### Requirement 5: Wave Control, Speed, and Run Overlay

**User Story:** As a player, I want clear wave and speed controls and an end-of-run summary, so that I control pacing and see the outcome.

#### Acceptance Criteria

1. THE HUD SHALL show the budget and integrity with `blueprint.resources.budgetLabel` and `integrityLabel`, the wave as `current/total`, and the score, all in tabular numerals, and WHEN Sim_State changes, THE HUD SHALL update these values within 100 ms to match Sim_State, with the budget, integrity, and score as whole numbers.
2. WHILE the phase is `idle` or `wave_clear`, THE HUD SHALL enable the start-wave control, and WHEN the player presses it, THE Game_Logic SHALL dispatch exactly one `START_WAVE` per press, and IF `applyCommand` returns `accepted` as false, THEN THE Game_Logic SHALL keep Sim_State unchanged.
3. WHILE the phase is `running`, `victory`, or `defeat`, THE HUD SHALL disable the start-wave control and dispatch zero commands when it is pressed.
4. THE HUD SHALL provide a speed control with three mutually exclusive options, 1x, 2x, and pause, with 1x selected at startup, WHERE 1x advances Sim_State by the elapsed frame time, 2x advances it by twice the elapsed frame time, and pause calls `stepSimulation` zero times.
5. WHILE the speed is paused, THE Game_App SHALL still dispatch placement, upgrade, sell, and targeting commands, and THE HUD and Renderer SHALL show the resulting state within 100 ms of each accepted command.
6. WHEN the phase becomes `victory` or `defeat`, THE HUD SHALL show the Run_Overlay within 100 ms with the result (victory or defeat), final score, final integrity, waves cleared (the count of `wave_cleared` events since the last `createSimulation` call), and the count of `threat_eliminated` events since the last `createSimulation` call.
7. WHEN the player presses the replay or retry control, THE Game_Logic SHALL replace Sim_State with `createSimulation(blueprint)`, clear the selection and Armed_Build_Type, empty the Event_Feed, reset the speed to 1x (selected in the speed control) and the elimination count to 0, and hide the Run_Overlay within 1 second.

### Requirement 6: Event Feed and Event Bookkeeping

**User Story:** As a player, I want a compact event feed with correct names and effect positions, so that I can follow recent events even after nodes are sold or threats die.

#### Acceptance Criteria

1. WHEN `wave_started`, `node_placed`, `node_upgraded`, `node_sold`, `threat_eliminated`, `threat_leaked`, `wave_cleared`, `victory`, or `defeat` is emitted, THE Event_Feed SHALL append exactly one line in the app vocabulary, in the same Sim_State update that emitted the event, and the line SHALL contain the key value of the event (for node events, the Blueprint name resolved through `nodeNames`).
2. WHEN `threat_spawned` or `node_fired` is emitted, THE Event_Feed SHALL append zero lines.
3. WHEN a line is appended to a feed holding 50 lines, THE Event_Feed SHALL remove the oldest line so the feed holds exactly 50 lines, and SHALL set its own container's scroll position to the maximum so the newest line is visible, leaving the page scroll position unchanged.
4. THE Game_Logic SHALL keep a `nodeNames` cache that maps each `nodeId` to its blueprint id and Blueprint name, fill it on `node_placed`, retain entries after the node is sold until the game restarts, and resolve every `nodeId` in feed lines and audio voice selection through it. IF a `nodeId` has no entry, THEN THE Game_Logic SHALL use the raw `nodeId` as the displayed name, SHALL select the default audio voice, and SHALL NOT throw.
5. THE Game_Logic SHALL record a `lastSeen` position (world coordinates in cell units) for every threat present on each Sim_State update, and SHALL keep the last recorded position after the threat is removed until the game restarts.
6. WHEN `threat_eliminated` is emitted, THE Game_Logic SHALL position the reward popup at the `lastSeen` position of that threat, and IF no `lastSeen` position exists, THEN THE Game_Logic SHALL skip the popup, SHALL NOT throw, and SHALL still append the feed line required by criterion 1.

### Requirement 7: Procedural Audio Foundation

**User Story:** As a player, I want synthesized sound with a visible mute toggle, so that the game feels alive without bundled audio files.

#### Acceptance Criteria

1. THE Audio_Engine SHALL synthesize every sound with `AudioContext` oscillators, gain envelopes, and generated noise buffers, and SHALL issue zero network requests for audio files.
2. WHEN the first `pointerdown` or `keydown` occurs on the page, THE Audio_Engine SHALL create the `AudioContext`, or resume it if its state is `suspended`, and WHILE the context state is not `running`, THE Audio_Engine SHALL discard every sound request without queuing it or playing it later.
3. THE HUD SHALL show a mute toggle in the top bar at all times, labeled `sound on` when unmuted (the initial state) and `muted` when muted. THE HUD SHALL update the label within 100 ms of each toggle activation.
4. WHILE muted, THE Audio_Engine SHALL hold master gain at 0 and SHALL start no new voices. WHEN the toggle returns to unmuted, THE Audio_Engine SHALL restore master gain to its pre-mute value within 100 ms.
5. IF the browser provides no `AudioContext` or `AudioContext` creation throws an error, THEN THE Audio_Engine SHALL output no sound, THE HUD SHALL keep the mute toggle visible, and THE Game_App SHALL continue simulation and rendering with zero uncaught exceptions.
6. THE Audio_Engine SHALL start at most 8 `node_fired` sounds per rendered frame and SHALL discard each additional `node_fired` sound in that frame.
7. IF the concurrent voice count has reached the cap (8 in Crypt_App, 16 in Bastion_App), THEN THE Audio_Engine SHALL discard each new `node_fired` sound and SHALL still play every `node_placed`, `threat_leaked`, and `wave_cleared` sound. A voice is one sound request that is still audible, from its start until its gain envelope ends.

### Requirement 8: Crypt Warden Presentation

**User Story:** As a Crypt Warden player, I want a gothic HUD, churchyard battlefield, and soundscape that follow the design system, so that range, slow zones, and threat pressure are readable without a legend.

#### Acceptance Criteria

1. THE Crypt_App SHALL render colors, font families, radii (4, 8, or 12 px), and spacing (4, 8, 16, or 24 px) with the values in `apps/crypt-warden/DESIGN.md`, including `bg-canvas` `#0a0d12`, `accent-lantern` `#f59e0b`, `accent-spectral` `#34d399`, `accent-frost` `#60a5fa`, and `danger-blood` `#ef4444`, and SHALL use no Bastion cyan (`#22d3ee`) or magenta (`#ec4899`) in any HUD element or canvas drawing.
2. THE Crypt_HUD SHALL use the display serif font only for the title, the wave banner, and the Run_Overlay stamp, use monospace with `font-variant-numeric: tabular-nums` for every numeric value, and display the Blueprint names (`Soul`, `Crypt Ward`, `Sanctum Lantern`, `Frost Obelisk`, `Silver Ballista`, `Alchemical Mortar`) exactly as written.
3. WHILE the viewport is at least 1280 px wide, THE Crypt_HUD SHALL show a 52 px single-row top strip with the title, Soul, Crypt Ward, wave, score, speed control (`1x`, `2x`, `Pause`), mute toggle, and a `Start Vigil Wave` button, and SHALL fill the button with `accent-lantern` while it is enabled and render it unfilled and non-operable while it is disabled.
4. WHILE the viewport width is from 1024 to 1279 px, THE Crypt_HUD MAY wrap the top bar to two rows or collapse secondary labels, and SHALL keep every top-bar control fully visible and operable without clipping or horizontal page scrolling.
5. THE Crypt_HUD SHALL show a right rail 300 to 340 px wide with four tower cards labeled `[1]` to `[4]`, the inspector, and the battle chronicle, and WHILE the viewport is at least 1280x720 SHALL fit the whole HUD and battlefield without document scrolling.
6. WHILE a tower is selected, THE Crypt_HUD SHALL show a `Dismantle` control in `danger-blood` with the Kernel sell refund as an integer amount.
7. THE Crypt_Renderer SHALL draw a radial lantern light, a `route-earth` path with a rune on every cell of `Sim_State.expandedRoutes` and no rune elsewhere, at least 4 mist particles per path that each move toward the path exit (net displacement in the travel direction over any 2 s window), and one gravestone in each cell of `blueprint.map.blockedCells` and none elsewhere.
8. THE Crypt_Renderer SHALL draw a ward sigil on every Origin_Cell, and WHEN `threat_leaked` is emitted, SHALL draw every sigil in `danger-blood` for 600 ms and then restore its normal color, restarting the 600 ms on a later leak without stacking.
9. WHILE an Armed_Build_Type exists, THE Crypt_Renderer SHALL highlight every free buildable cell with `accent-spectral` and no other cell, and SHALL remove all highlights in the first frame after no Armed_Build_Type exists.
10. THE Crypt_Renderer SHALL draw each of the four tower types and four undead types with a pairwise-distinct silhouette, animate each undead type with a looping motion of 2 or more poses and a period of 200 to 2000 ms, and draw a health bar above each active threat filled to `hp / maxHp` clamped between 0 and 1.
11. WHEN `node_fired` is emitted, THE Crypt_Renderer SHALL draw a beam from the node center to `(targetX, targetY)` in the tower color for 150 to 300 ms, and WHEN `splashRadius` is above 0, SHALL also draw a ring that grows from 0 to `splashRadius` cells over 500 ms and is removed when it reaches `splashRadius`.
12. WHILE a threat has `slowRemainingMs` above 0, THE Crypt_Renderer SHALL draw an `accent-frost` halo and a slow bar filled to `slowRemainingMs` divided by the largest `slowDurationMs` in the Blueprint, clamped between 0 and 1, and SHALL remove both in the first frame after the value reaches 0.
13. WHEN `threat_eliminated` is emitted, THE Crypt_Renderer SHALL draw a floating popup with the integer `reward` at the Requirement 6 position, visible for at least 600 ms and removed within 1200 ms.
14. WHEN `node_placed`, `node_fired`, `threat_leaked`, or `wave_cleared` is emitted, THE Crypt_Audio_Engine SHALL start the matching sound within 100 ms: a thud with fundamental at most 150 Hz and 100 to 300 ms length for `node_placed`; a shot with a distinct waveform or fundamental per tower type for `node_fired`, plus a chill pulse when the node Blueprint has `slowFactor` below 1 and `slowDurationMs` above 0; a breach alarm of 300 to 1000 ms for `threat_leaked`; and a bell of 300 to 1500 ms for `wave_cleared`.
15. WHEN the phase becomes `victory` or `defeat`, THE Crypt_HUD SHALL show the serif stamp `Victory` or `Defeat` respectively with an operable replay control.
16. WHILE audio is muted or the audio context has not been unlocked by a user interaction, THE Crypt_Audio_Engine SHALL produce no sound for any event in criterion 14.

### Requirement 9: DDoS Bastion Presentation and Topology

**User Story:** As a Bastion player, I want an NOC-terminal HUD and a rack-grid topology whose effects carry real telemetry, so that ingress pipelines, origin cores, coverage, and SLA risk are easy to read.

#### Acceptance Criteria

1. THE Bastion_App SHALL render colors, font families, radii, and spacing with the values in `apps/ddos-bastion/DESIGN.md`, including `bg-canvas` `#05070a`, `accent-healthy` `#22d3ee`, `accent-waf` `#f59e0b`, `accent-throttle` `#38bdf8`, and `danger-sla` `#ec4899`, and SHALL use no serif font family and no `text-parchment` (`#e8e3d5`) in any computed style or canvas fill.
2. THE Bastion_HUD SHALL use monospace with `font-variant-numeric: tabular-nums` for every numeric value, display the Blueprint names (`Compute`, `SLA %`, `Edge CDN Cache`, `Token Bucket Limiter`, `WAF Rule Engine`, `Elastic Worker Pool`) character-for-character without renaming them, and show protocol codes `CDN`, `LIM`, `WAF`, and `POOL` on the matching cards.
3. WHILE the viewport is at least 1280 px wide, THE Bastion_HUD SHALL show a 48 px single-row top strip with the incident ID, budget, integrity, wave, score, speed control (`1x`, `2x`, `HALT`), mute toggle, and a `TRIGGER TRAFFIC SURGE` button.
4. WHILE the viewport width is from 1024 to 1279 px, THE Bastion_HUD SHALL keep every top-bar control fully visible and operable, with no clipped control and no horizontal page scrolling, and MAY wrap the top bar to two rows or collapse secondary labels to do so.
5. WHILE the viewport is at least 1280x720 px, THE Bastion_HUD SHALL show a right rail 300 to 340 px wide with four device cards labeled `[1]` to `[4]`, the telemetry inspector, and the syslog stream, and SHALL fit the whole HUD and topology without document scrolling (document scroll height and width not exceeding the viewport height and width).
6. WHILE a node is selected, THE Bastion_HUD SHALL show a `Decommission` control in `danger-sla` with the sell refund value returned by the Kernel `getSellRefund`, and WHEN the phase becomes `victory` or `defeat`, THE Bastion_HUD SHALL show the Run_Overlay within 100 ms, titled `INCIDENT RESOLVED` for `victory` or `SLA BREACHED` for `defeat`, with an operable retry control.
7. THE Bastion_Renderer SHALL draw the rack grid with 1 px lines and scanlines (each overlay at most 0.10 opacity), one continuous `link-trace` polyline through the center of every cell of each route in route order, and one reserved switch in each cell of `blueprint.map.blockedCells` and none elsewhere.
8. THE Bastion_Renderer SHALL draw an origin core cluster on every Origin_Cell, so that the current Blueprint shows exactly one at `(13, 2)` and one at `(13, 6)`, and SHALL NOT assume that the routes converge on a single cell.
9. WHILE the speed is `1x` or `2x`, THE Bastion_Renderer SHALL move packet dashes along each route toward its end between consecutive frames, at twice the distance per real second at `2x` as at `1x`, and WHILE the speed is `HALT`, SHALL keep every dash at an unchanged position across consecutive frames.
10. WHILE the pointer hovers a deployable cell (a grid cell not in `blueprint.map.blockedCells`), THE Bastion_Renderer SHALL draw a topology probe with a placement ghost, a range circle (radius in cell units from the hovered node, or from the Armed_Build_Type when the cell is empty), and the Coverage_Count as an integer label, including `0`, and IF the pointer hovers a blocked cell or leaves the grid, THEN THE Bastion_Renderer SHALL omit the circle and label from the next frame.
11. WHEN `threat_leaked` is emitted, THE Bastion_Renderer SHALL draw a `danger-sla` border for 600 ms, restarting the 600 ms on a later leak, and WHILE `integrity` is at most 30% of `maxIntegrity`, SHALL pulse the border opacity through one full cycle every 1000 ms and stop pulsing within one frame after `integrity` rises above that threshold.
12. THE Bastion_Renderer SHALL draw each device type with a silhouette whose outline differs from every other device type, and each anomaly type with a silhouette whose outline differs from every other anomaly type (difference not limited to color), SHALL draw each device's protocol code on it, and SHALL draw a health bar above each active threat filled to `hp / maxHp` clamped between 0 and 1.
13. WHEN `node_fired` is emitted, THE Bastion_Renderer SHALL draw a beam from the node center to `(targetX, targetY)` for 150 to 300 ms, colored `accent-healthy` for `edge_cdn`, `accent-throttle` for `rate_limiter`, `accent-waf` for `waf_engine`, and `text-phosphor` for `elastic_pool`, and WHEN `splashRadius` is above 0, SHALL also draw a ring in the beam color that grows from 0 to `splashRadius` cells within 300 ms.
14. WHILE a threat has `slowRemainingMs` above 0, THE Bastion_Renderer SHALL draw an `accent-throttle` zone of 0.5 cell radius around the threat and remove it in the first frame after the value reaches 0 or the threat becomes inactive.
15. WHEN `threat_eliminated` is emitted, THE Bastion_Renderer SHALL draw a floating popup showing `+` followed by the integer reward at the Requirement 6 position, visible for at least 600 ms and removed within 1200 ms.
16. WHILE audio is not muted, WHEN a `node_placed`, `node_fired`, `threat_leaked`, or `wave_cleared` event is emitted, THE Bastion_Audio_Engine SHALL start the matching cue within 100 ms of the event: a rack click of 20 to 80 ms for `node_placed`; for `node_fired`, a CDN cue of 80 to 250 ms, a WAF burst of 30 to 120 ms, a throttle hum of 100 to 400 ms, or a pool cue of 100 to 400 ms, with the pool cue differing from the others in waveform or by at least 200 Hz in fundamental frequency; an SLA breach alarm of 400 to 1200 ms for `threat_leaked`; and a confirmation cue of 100 to 600 ms, distinct from the alarm in waveform or frequency, for `wave_cleared`.
17. IF an event refers to a node or threat that the Renderer cannot resolve, or a `node_fired` comes from an unknown blueprint id, THEN THE Game_App SHALL skip only the dependent effect or sound, still produce all other effects and sounds for that event, leave the simulation state unchanged, keep the frame loop running, and throw no uncaught exception.

### Requirement 10: Kernel Contract and Domain Separation

**User Story:** As a repository owner, I want strict separation between the Kernel and the apps, so that the claim of one kernel driving two different games holds.

#### Acceptance Criteria

1. THE Kernel SHALL export from its package entry `createSimulation`, `applyCommand`, `stepSimulation`, `validateBlueprint`, `getUpgradeCost`, `getNodeDamage`, `getSellRefund`, `expandOrthogonalRoute`, and `sampleRoutePosition`, each with parameter types and return type identical to those declared before this spec's changes, such that `pnpm typecheck` and `pnpm test:core` pass without edits to existing call sites or tests.
2. THE Kernel SHALL declare `WorldBlueprint.domain` in `packages/flow-defense-core/src/types.ts` as type `string` with no string-literal union, and SHALL replace the "cloud defense node" comment with wording that contains none of the terms listed in criterion 3.
3. THE Kernel SHALL contain, in every file under `packages/flow-defense-core/src/` (code and comments), zero case-insensitive whole-word matches for DOM, Canvas, or WebAudio identifiers (for example `document`, `window`, `CanvasRenderingContext2D`, `AudioContext`) and for domain copy (for example `Soul`, `Crypt`, `Lantern`, `undead`, `CDN`, `WAF`, `SLA`, `DDoS`, `cloud`).
4. THE Kernel SHALL keep each file under `packages/flow-defense-core/src/` at 250 lines or fewer.
5. WHERE a Blueprint is tuned, THE Blueprint SHALL keep a grid 14 cells wide and 9 cells high, exactly 4 node types, exactly 4 threat types, and exactly 5 waves, and Balance_Tools SHALL run `analyze_wave_balance` on the tuned Blueprint and return a result without error before the change is accepted.
6. WHERE a Blueprint is tuned, `ROADMAP.md` SHALL record the `pressureRatio` of each of the 5 waves to 2 decimal places, as reported by `analyze_wave_balance` for the accepted Blueprint, and the warning count as an integer (0 if none), with a written reason naming wave number and warning type for each warning. The warning types are `pressureRatio` above 2.2, total HP at least 15% below the previous wave (wave 2 onward), and final-wave leak damage below `maxIntegrity`.

### Requirement 11: Automated Tests and Manual Checklist

**User Story:** As a maintainer, I want a small, focused test set, so that the winning path is provably reachable and the core invariants hold without brittle rendering tests.

#### Acceptance Criteria

1. WHEN `pnpm test` runs, THE Verification_Pipeline SHALL run the existing Kernel unit and `fast-check` property tests, the Smoke_Tests, the layout and pointer-mapping tests, and `pnpm test:power` (`power/scripts/self-test.mjs`), and a root `test:apps` script SHALL run the Smoke_Tests and the layout tests as part of `pnpm test`. IF any of these suites fails, THEN THE Verification_Pipeline SHALL exit with a non-zero status.
2. WHEN the Smoke_Tests run a victory script for either Blueprint, THE Smoke_Tests SHALL load the Blueprint in Node without a DOM, accept every command (at least one `PLACE_NODE` and one `UPGRADE_NODE`), issue one `START_WAVE` per wave for 5 waves, advance time with `stepSimulation` in fixed steps of at most 100 ms, and end in phase `victory` with `integrity` greater than 0 within 600,000 ms of simulated time.
3. WHEN the Smoke_Tests run a defeat script for either Blueprint, THE Smoke_Tests SHALL place no node, issue `START_WAVE` whenever the kernel accepts it, advance time in fixed steps of at most 100 ms, and end in phase `defeat` with `integrity` 0 within 600,000 ms of simulated time.
4. IF a scripted command is rejected, THEN THE Smoke_Tests SHALL fail with a message that contains the zero-based command index, the command type, and the `reason` returned by `applyCommand`.
5. FOR ALL generated command and `dtMs` sequences on either Blueprint (each property run for at least 100 cases, with 1 to 200 steps per sequence, every command type including invalid arguments, and integer `dtMs` from 0 to 1,000), THE Smoke_Tests SHALL assert that (a) replaying the sequence from a fresh `createSimulation` yields a deep-equal final state and identical ordered events, and (b) after every call `budget` is at least 0, `integrity` is between 0 and `maxIntegrity`, and `budget`, `integrity`, and `score` are finite.
6. FOR ALL generated layouts and pointer positions (each property run for at least 100 cases, container sizes from 320x180 to 3840x2160 CSS pixels, and pointer coordinates from -100 to 4,000 CSS pixels), THE layout tests SHALL assert that (a) `pointerToCell(cellCenter(x, y))` returns `(x, y)` for every in-grid cell, (b) out-of-grid pointers return `null`, (c) `cellSize * cols` is at most the container width and `cellSize * rows` is at most the container height, with the grid centered within 1 CSS pixel on each axis, and (d) a device pixel ratio of 0, a negative number, `NaN`, or `Infinity` falls back to 1.
7. FOR ALL generated sequences of 1 to 100 `Game` calls (each property run for at least 100 cases), THE Game_Logic tests SHALL assert that (a) a rejected dispatch leaves the same `Sim_State` reference, selection, and Armed_Build_Type, (b) the Event_Feed holds at most 50 lines after every call and never gains a line from `threat_spawned` or `node_fired`, and (c) clicking a node selects it and leaves the Armed_Build_Type unchanged.
8. THE layout tests SHALL include an example that `routeEnds` returns `(13, 2)` for the Crypt Blueprint and `(13, 2)` and `(13, 6)` for the Bastion Blueprint.
9. THE test suite SHALL contain no pixel-mask comparison, recording Canvas stub, or fake `AudioContext`, and each test file SHALL stay under 500 lines.
10. THE repository SHALL include `docs/MANUAL_QA.md` covering the visual, audio, and responsive-layout checks of Requirements 4 and 7 to 9, including layouts at 1280x720 and 1024 px wide, with each check written as a checklist item that states the expected observable result and a pass/fail outcome.

### Requirement 12: Verification, Preview Commands, and Documentation

**User Story:** As a repository owner, I want one command that verifies the monorepo, simple preview commands, and accurate docs, so that the submission is judge-ready.

#### Acceptance Criteria

1. WHEN `pnpm check` runs after `pnpm install --frozen-lockfile`, THE Verification_Pipeline SHALL run these steps in order: build the Kernel, type checks for the Kernel and both apps, the tests of Requirement 11, `pnpm validate:blueprints` for both Blueprints, and the production Vite builds that produce `dist/index.html` for each app. THE Verification_Pipeline SHALL exit with code 0 within 300 seconds when every step succeeds.
2. IF any step of `pnpm check` exits non-zero, THEN THE Verification_Pipeline SHALL NOT start any later step, SHALL print that step's output to the terminal, and SHALL exit non-zero.
3. THE Game_App SHALL define a `preview` script that runs `vite preview` with `--strictPort` on port `4173` for Crypt_App and `4174` for Bastion_App. IF that port is already in use, THEN the `preview` script SHALL exit non-zero and SHALL NOT start on another port. THE root `package.json` SHALL define `preview:crypt` and `preview:bastion`, each building the Kernel and then running the matching app `preview` script.
4. IF the `dist/index.html` file of the matching app is missing when `preview:crypt` or `preview:bastion` runs, THEN THE root preview script SHALL exit non-zero before starting `vite preview`. It SHALL print a message stating that the app must be built first, and SHALL NOT create `dist/`.
5. THE `README.md` SHALL describe both apps as implemented playable games and SHALL NOT contain the word "shell" (case-insensitive). THE `README.md` SHALL list `pnpm check`, `pnpm dev:crypt` (`http://localhost:5173`), `pnpm dev:bastion` (`http://localhost:5174`), `pnpm preview:crypt` (`http://localhost:4173`), and `pnpm preview:bastion` (`http://localhost:4174`), each with a one-line description. Every command it lists SHALL exist as a script in the root `package.json`.
6. THE `README.md` SHALL contain a section for each app that lists every hotkey with its action, the three targeting modes (`first`, `strongest`, `closest`), the upgrade behavior, selling with a 70% refund, the speed options, the mute toggle, and the Run_Overlay.
7. WHEN `pnpm check` exits with code 0 after the last code or documentation change of this spec, THE `ROADMAP.md` SHALL move the Phase 2 entry of each app to the recently completed section. Each moved entry SHALL carry a local-time `YYYY-MM-DD HH:mm` timestamp. THE `ROADMAP.md` SHALL also record the run date and time, the result (`pass`), and the vitest test file count and test case count reported by that run.
8. THE `README.md`, `ROADMAP.md`, `AGENTS.md`, and every file under `docs/` SHALL contain zero occurrences of the substrings `/Users/`, `/home/`, and `C:\Users\`. They SHALL also contain no `.env` file content and no `KEY=`, `TOKEN=`, `SECRET=`, or `PASSWORD=` assignments with a non-empty value.
