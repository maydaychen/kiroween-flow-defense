# Design Document

## Overview

This design turns `apps/crypt-warden` and `apps/ddos-bastion` into playable games on top of `@kiroween/flow-defense-core` (the Kernel). Each app sends `SimulationCommand` values to `applyCommand()` and advances time with `stepSimulation()`. Damage, cooldown, budget, and pathing logic never appear in app code.

### Verified repository facts

- The Kernel index re-exports `createSimulation`, `applyCommand`, `stepSimulation`, `validateBlueprint`, `getUpgradeCost`, `getNodeDamage`, `getSellRefund`, `expandOrthogonalRoute`, `sampleRoutePosition`, and `cellKey`. No signature changes are needed.
- `validateBlueprint(input)` returns `{ valid, issues, occupiedRouteCells }`, not a typed blueprint, so the app casts after `valid`.
- `applyCommand` returns the same `state` reference on rejection and rejects everything in `victory` or `defeat`. `stepSimulation` is a no-op unless the phase is `running` and substeps at most 100 ms.
- `node_sold` is emitted after the node leaves `state.nodes`, and `threat_eliminated` after the threat leaves `state.threats`. Neither carries a position, which is why the `nodeNames` cache and `lastSeen` map exist.
- Both Blueprints are 14x9 with 4 node types, 4 threat types, and 5 waves. **Route endpoints differ per app:**

  | App | Route 0 end | Route 1 end | `routeEnds` result |
  | --- | --- | --- | --- |
  | Crypt | `(13, 2)` | `(13, 2)` | `[(13, 2)]` |
  | Bastion | `(13, 2)` | `(13, 6)` | `[(13, 2), (13, 6)]` |

  Bastion routes share only the segment `(5, 4)` to `(10, 4)`. No code may assume a single merged endpoint.
- The only domain leaks in `packages/flow-defense-core/src/` are `types.ts` line 15 (comment "cloud defense node") and line 67 (`domain: "gothic-td" | "cloud-sre" | string`). Every Kernel file is at most 186 lines.
- The root `package.json` has no `preview:*` or `test:apps` scripts, the app `package.json` files have no `preview` script, and there is no root `tests/` directory or `vitest.config.ts`. `vitest` and `fast-check` are already root devDependencies, so the lockfile does not change.

### Research notes

- Browsers keep an `AudioContext` suspended until a user gesture, so the engine creates or resumes it on the first `pointerdown` or `keydown` ([MDN: Web Audio best practices](https://developer.mozilla.org/en-US/docs/Web/API/Web_Audio_API/Best_practices)).
- A sharp canvas needs backing size equal to CSS size times `devicePixelRatio`, drawn through one context scale ([MDN: devicePixelRatio](https://developer.mozilla.org/en-US/docs/Web/API/Window/devicePixelRatio)). The ratio changes when a window moves between displays, so the renderer compares cached size and ratio at the start of every frame instead of relying on an event.
- `vite preview` serves `dist` and accepts `--port` and `--strictPort` ([Vite: static deploy](https://vite.dev/guide/static-deploy.html)). It does not build, so the root preview scripts guard on `dist/index.html`.

## Architecture

Each app has the same eight-file layout under `apps/<slug>/src/`, plus the existing `blueprint.json`. Every TypeScript file stays under 500 lines. The apps never import each other, so layout math exists once per app in `game.ts`.

| Module | Responsibility | Reqs |
| --- | --- | --- |
| `main.ts` | Validate Blueprint, build renderer, HUD, audio, and game, wire Pointer Events, keys, and the `requestAnimationFrame` loop. | 2, 3 |
| `game.ts` | DOM-free logic: Sim_State, command dispatch, frame scheduler, selection and armed build, event feed, `nodeNames`, `lastSeen`, effects store, layout and pointer math, `routeEnds`, `coverageCount`, `VOCAB` strings. No DOM, Canvas, or WebAudio reference. | 1, 3, 4, 5, 6 |
| `renderer.ts` | Per-frame Canvas 2D drawing in fixed layer order; sizing and DPR. | 3, 4, 8, 9 |
| `sprites.ts` | Pure drawing helpers keyed by blueprint id, with a generic fallback shape. | 8.10, 9.12, 9.17 |
| `hud.ts` | Builds HUD DOM, updates it from `view`, forwards clicks and keys, shows Blueprint errors. | 4, 5, 7.3, 8, 9 |
| `audio.ts` | Gesture-unlocked WebAudio synth, mute, voice caps. | 7, 8.14, 9.16 |
| `theme.ts` | `DESIGN.md` tokens as DOM-free constants, beam colors, protocol codes. | 8.1, 9.1 |
| `styles.css` | Grid shell, top bar, rail, overlay. Token values arrive as CSS variables set by `hud.ts` from `theme.ts`. | 8.3 to 8.5, 9.3 to 9.5 |

```mermaid
graph TD
  main[main.ts loop and input] --> game[game.ts]
  main --> renderer[renderer.ts]
  main --> hud[hud.ts]
  main --> audio[audio.ts]
  renderer --> sprites[sprites.ts]
  renderer --> theme[theme.ts]
  hud --> theme
  audio --> theme
  game --> kernel["@kiroween/flow-defense-core"]
  blueprint[blueprint.json] --> main
  tests["tests/apps (Vitest, no DOM)"] --> game
  tests --> kernel
```

```mermaid
sequenceDiagram
  participant R as requestAnimationFrame
  participant M as main.ts
  participant G as game.ts
  participant K as Kernel
  R->>M: frame(ts)
  M->>G: tick(deltaMs)
  G->>K: stepSimulation(sim, frameDt)
  K-->>G: state, events
  G->>G: ingest(events), record lastSeen
  M->>G: drainEvents()
  M->>audio: handle(events, nodeNames)
  M->>renderer: render(view)
  M->>hud: update(view)
  Note over M,G: Pointer and key input call game methods, which call applyCommand and ingest(events) the same way
```

### Key decisions

- **One logic module.** Everything testable without a DOM lives in `game.ts`. Renderer, HUD, and audio are thin adapters over `view`.
- **Ingest order.** Events are processed in Kernel order, then `lastSeen` is recorded from the new state. `node_placed` fills `nodeNames` before a later `node_fired` in the same batch is resolved. Each event reaches the feed, the effects store, and the audio queue exactly once (Req 1.8).
- **No pre-validation of placement.** A click on a free-looking cell always sends `PLACE_NODE` while a build is armed, and the Kernel `reason` is shown on rejection. `isFreeCell` only drives preview colors and cell highlights.
- **Origin cells from routes.** Renderers draw one ward sigil or origin core per `routeEnds(sim.expandedRoutes)` entry.
- **Two clocks.** `effectsClockMs` advances with capped real frame time and drives effect lifetimes, toast timeout, and the low-integrity pulse. `animClockMs` advances by `delta * speedFactor` and is frozen on pause, so packet dashes hold still on `HALT` (Req 9.9).
- **Kernel edit is minimal.** Only `types.ts` changes (see Kernel contract).

## Components and Interfaces

### `game.ts`

```ts
export type Speed = "1x" | "2x" | "pause";
export interface Layout { cellSize: number; offsetX: number; offsetY: number }

// Pure helpers (unit and property tested)
export function effectiveDpr(v: number): number;                // finite and > 0, else 1
export function backingSize(cssPx: number, dpr: number): number; // Math.round(cssPx * effectiveDpr(dpr))
export function computeLayout(w: number, h: number, cols: number, rows: number): Layout; // w or h <= 0: cellSize 0
export function cellCenter(l: Layout, x: number, y: number): { x: number; y: number };
export function pointerToCell(l: Layout, px: number, py: number, cols: number, rows: number): GridPoint | null;
export function frameDt(deltaMs: number, speed: Speed): number; // min(delta, 250) * factor; 0 when paused
export function routeEnds(routes: readonly GridPoint[][]): GridPoint[]; // unique last cells, by cellKey, first-seen order
export function coverageCount(routes: readonly GridPoint[][], cell: GridPoint, range: number): number;
export function isFreeCell(sim: SimulationState, cell: GridPoint): boolean;

export interface Game {
  readonly view: GameView;                      // mutated in place; sim replaced only by Kernel results
  tick(deltaMs: number): void;                  // 0 or 1 stepSimulation call
  dispatch(cmd: SimulationCommand): boolean;    // applyCommand + ingest; false on rejection
  ingest(events: SimulationEvent[]): void;      // feed, effects, nodeNames, audio queue
  armBuild(index: number): void;                // 1-based; out of range is a no-op
  clearSelection(): void;                       // Escape: selection and buildId
  hover(cell: GridPoint | null): void;
  pointerDown(cell: GridPoint | null): void;
  pointerUp(cell: GridPoint | null): void;      // acts only when the cell equals the pointerDown cell
  pointerCancel(): void;                        // clears hover and pending cell, no command
  startWave(): void;
  setSpeed(s: Speed): void;
  upgradeSelected(): void;
  sellSelected(): void;
  setTargeting(mode: TargetingMode): void;
  inspect(): Inspector | null;                  // node, damage, upgrade cost or null at max, refund (Kernel helpers)
  retry(): void;                                // createSimulation and full reset
  drainEvents(): SimulationEvent[];             // audio queue, each event once
}
export function createGame(blueprint: WorldBlueprint): Game;
```

`pointerUp` rules: a cell holding a node selects it and leaves `buildId` unchanged; any other in-grid cell dispatches one `PLACE_NODE` when a build is armed (staying armed whether accepted or not) and clears the selection otherwise; a `null` cell changes nothing (Req 3.8, 4.6, 4.7, 4.13).

### Frame scheduler

`tick(delta)` calls `stepSimulation` once with `frameDt(delta, speed)` only when `phase === "running"` and `speed !== "pause"`. The first frame uses delta 0. Commands stay available while paused (Req 5.5). Phase `wave_clear`, `victory`, `defeat`, and `idle` never step (Req 1.6).

### Renderer, HUD, and audio contracts

- `createRenderer(canvas, container): { layout, render(view, nowMs) }`. Each frame it compares container size and `devicePixelRatio` with cached values, recomputes `computeLayout` and `backingSize`, and applies `setTransform(dpr, 0, 0, dpr, 0, 0)`. It skips drawing while a container side is 0. The canvas sets `touch-action: none`. `main.ts` converts pointer positions (relative to the canvas rect) with `pointerToCell(renderer.layout, ...)`.
- `createHud(root, blueprint, handlers): { update(view), showBlueprintErrors(issues) }`. It caches the last string per field and touches the DOM only on change. Names, `budgetLabel`, and `integrityLabel` always come from the Blueprint, so Bastion keeps `Edge CDN Cache`, `Token Bucket Limiter`, `WAF Rule Engine`, and `Elastic Worker Pool` unchanged.
- `createAudio(profile): { unlock(), handle(events, nodeNames), beginFrame(), setMuted(b), muted }`.

### Per-app presentation

Layer order (back to front):

| Crypt | Bastion |
| --- | --- |
| Backdrop, radial lantern light | `bg-canvas`, rack grid (1 px lines), scanlines (at most 0.10 alpha) |
| `route-earth` path cells with a rune on each route cell | One `link-trace` polyline per route, packet dashes via `lineDashOffset` driven by `animClockMs` |
| Gravestone on each blocked cell | Reserved switch on each blocked cell |
| `accent-spectral` highlight on free cells while a build is armed | Origin core cluster on **every** `routeEnds` cell |
| Ward sigil on every `routeEnds` cell, `danger-blood` for 600 ms after a leak | Probe with placement ghost, range circle, and `coverageCount` label (omitted over blocked cells or off-grid) |
| Mist particles (at least 4 per path) moving toward the exit | Placed nodes with level and protocol code (`CDN`, `LIM`, `WAF`, `POOL`) |
| Placed nodes with level, selected-node range circle, placement preview | Threats with health bar, `accent-throttle` 0.5-cell zone while slowed |
| Threats with health bar, `accent-frost` halo and slow bar (`slowRemainingMs / maxSlowMs`) | Beams, rings, `+reward` popups |
| Beams, rings, `reward` popups | SLA border: 600 ms flash after a leak, 1000 ms pulse while `integrity <= 0.3 * maxIntegrity` |

Effect lifetimes: beams 200 ms (colored per tower in Crypt; `edge_cdn` `accent-healthy`, `rate_limiter` `accent-throttle`, `waf_engine` `accent-waf`, `elastic_pool` `text-phosphor` in Bastion), rings 500 ms (Crypt) or 300 ms (Bastion), popups 900 ms, leak flash 600 ms. Each sprite has a distinct silhouette per id and a generic fallback for unknown ids. Effects that need a missing node or threat are skipped when the event is ingested.

Audio cues (all synthesized; values fall inside the ranges of Req 8.14 and 9.16):

| Cue | Crypt | Bastion |
| --- | --- | --- |
| `node_placed` | sine thud 90 to 60 Hz, 200 ms | noise click, 40 ms |
| `node_fired` | `lantern` triangle 660 Hz; `frost_obelisk` sine 880 Hz; `silver_ballista` saw 220 Hz; `alchemical_mortar` square 110 Hz; extra filtered-noise chill pulse when the node Blueprint has `slowFactor < 1` and `slowDurationMs > 0` | `edge_cdn` triangle 520 Hz, 150 ms; `waf_engine` square 1200 Hz, 60 ms; `rate_limiter` sine 180 Hz, 250 ms; `elastic_pool` saw 330 Hz, 250 ms; unknown id silent |
| `threat_leaked` | alternating 220/165 Hz saw, 600 ms | alternating 880/660 Hz square, 800 ms |
| `wave_cleared` | two-partial bell, 1000 ms decay | two rising sine blips, 250 ms |

Voice rules: `beginFrame()` resets a per-frame counter, so at most 8 `node_fired` voices start per frame. A `node_fired` voice is also dropped when `activeVoices` reaches the cap (8 Crypt, 16 Bastion). `node_placed`, `threat_leaked`, and `wave_cleared` bypass the caps. `activeVoices` decrements in each source's `onended`. Before unlock or while muted, `handle` returns early and nothing is queued.

### HUD shell and responsive top bar

- Page shell: `height: 100dvh; overflow: hidden; display: grid; grid-template-columns: minmax(0, 1fr) clamp(300px, 26vw, 340px); grid-template-rows: auto minmax(0, 1fr)`. The top bar spans both columns, and the rail log is `flex: 1; min-height: 0; overflow-y: auto`.
- At 1280 px and wider the top bar is one row (`--topbar-h` 52 px Crypt, 48 px Bastion, `flex-wrap: nowrap`).
- From 1024 to 1279 px (`@media (max-width: 1279px)`) it uses `flex-wrap: wrap; height: auto; row-gap: 8px` and hides `.secondary-label` captions. Controls get no fixed width and no `overflow: hidden`, so none clips. Breakpoints are literals because media queries cannot read CSS variables.
- The Run_Overlay is `position: fixed; inset: 0` and appears on the first frame after the phase changes.

### Kernel contract

The only package edit is in `packages/flow-defense-core/src/types.ts`: line 15 becomes "Static blueprint specification for a defensive structure." and line 67 becomes `domain: string;`. Export names and signatures stay as listed in Verified repository facts, so existing tests and call sites compile unchanged. All Kernel files stay at 250 lines or fewer.

### Scripts and pipeline wiring

- App `package.json`: `"preview": "vite preview --port 4173 --strictPort"` (Crypt) and `--port 4174` (Bastion). A busy port exits non-zero.
- Root: `"preview:crypt": "test -f apps/crypt-warden/dist/index.html || { echo 'Run pnpm build first: apps/crypt-warden/dist/index.html is missing' >&2; exit 1; } && pnpm --filter @kiroween/flow-defense-core build && pnpm --filter @kiroween/crypt-warden preview"`, and the same for `preview:bastion`. The guard runs before `vite preview` and never creates `dist/`.
- Root: `"test:apps": "vitest run --config vitest.config.ts"` and `"test": "pnpm test:core && pnpm test:apps && pnpm test:power"`. `typecheck` also runs `tsc -p tests/tsconfig.json --noEmit`.
- `check` keeps its order: Kernel build and typecheck, tests, `validate:blueprints`, builds. Each step is `&&`-chained, so the first failure stops the run with that step's output and a non-zero exit (Req 12.1, 12.2).

### Documentation updates

- `README.md`: both apps described as playable games; the five commands (`pnpm check`, `dev:crypt`, `dev:bastion`, `preview:crypt`, `preview:bastion`) with URLs; one section per app listing hotkeys, targeting modes, upgrades, 70% sell refund, speed options, mute toggle, and Run_Overlay. It contains no "shell" and no personal paths.
- `ROADMAP.md`: Phase 2 entries move to recently completed with a `YYYY-MM-DD HH:mm` stamp after `pnpm check` passes, plus run date, result, and vitest file and test counts. If a Blueprint is tuned, it also records each wave's `pressureRatio` and the warning count with reasons (Req 10.6).
- `docs/MANUAL_QA.md`: new checklist for placement preview, range circles, effects, sounds, mute, and the 1280x720 and 1024 px layouts, each item with an expected result and pass/fail.

## Data Models

```ts
interface GameView {
  sim: SimulationState;
  speed: Speed;                                   // starts "1x"
  buildId: string | null;                         // Armed_Build_Type
  selectedNodeId: string | null;
  hover: GridPoint | null;
  feed: FeedLine[];                               // at most 50, oldest first
  effects: Effects;
  nodeNames: Map<string, { blueprintId: string; name: string }>; // kept after sale
  lastSeen: Map<string, { x: number; y: number }>;               // kept after removal
  wavesCleared: number;                           // wave_cleared count since createSimulation
  eliminated: number;                             // threat_eliminated count since createSimulation
  toast: { text: string; untilMs: number } | null;               // rejection reason, 3 s, restarted by a new rejection
  maxSlowMs: number;                              // largest slowDurationMs in the Blueprint
  effectsClockMs: number;
  animClockMs: number;
}
interface FeedLine { seq: number; text: string; kind: "info" | "good" | "bad" }
interface Effects {
  beams: { x0: number; y0: number; x1: number; y1: number; blueprintId: string; bornMs: number }[];
  rings: { x: number; y: number; radiusCells: number; blueprintId: string; bornMs: number }[];
  popups: { x: number; y: number; reward: number; bornMs: number }[];
  leakFlashUntilMs: number;                       // single value, so later leaks restart instead of stacking
}
```

`retry()` recreates `sim` with `createSimulation(blueprint)` and resets every field above, including speed `1x`. Expired effects are removed during `tick`. Popups use the `lastSeen` position from the previous `tick`, at most 250 ms times speed behind the kill. `VOCAB` (feed templates, overlay titles, button labels) lives in `game.ts`, and moves to `theme.ts` if `game.ts` nears 450 lines.

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system-essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

Properties cover only the DOM-free logic (Kernel runs, `game.ts`, and its pure helpers). Rendering, HUD, and audio have no properties.

### Property 1: Deterministic, bounded runs

For any Blueprint of the two apps and any sequence of 1 to 200 commands (including invalid arguments) and integer `dtMs` values from 0 to 1,000, replaying the sequence from a fresh `createSimulation` yields a deep-equal final state and identical ordered events, and after every call `budget >= 0`, `0 <= integrity <= maxIntegrity`, and `budget`, `integrity`, and `score` are finite.

**Validates: Requirements 11.5**

### Property 2: Rejected dispatch changes nothing

For any `Game` and any sequence of game calls, a `dispatch` that returns `false` leaves `view.sim` (same reference), `buildId`, and `selectedNodeId` unchanged, and appends one feed line containing the Kernel `reason` or the generic rejection text.

**Validates: Requirements 1.3, 11.7**

### Property 3: Frame scheduler

For any frame delta, speed, and phase, `tick` advances `sim.totalElapsedMs` by exactly `min(delta, 250) * factor` (1 for `1x`, 2 for `2x`) when the phase is `running`, the speed is not `pause`, and the step does not end the wave, and otherwise leaves `view.sim` the same reference.

**Validates: Requirements 1.4, 1.5, 1.6, 5.4**

### Property 4: Pointer and cell mapping

For any valid layout and grid size, `pointerToCell(cellCenter(x, y))` returns `(x, y)` for every in-grid cell, any pointer outside the grid rectangle returns `null`, and any pointer inside it returns a cell with `0 <= x < cols` and `0 <= y < rows`.

**Validates: Requirements 3.5, 3.6, 3.8, 11.6**

### Property 5: Layout fits the container

For any container from 320x180 to 3840x2160 CSS pixels and any grid size, `computeLayout` gives `cellSize * cols <= width` and `cellSize * rows <= height`, centers the grid within 1 CSS pixel per axis, and `effectiveDpr(v)` is finite and greater than 0 for any number `v` (1 for 0, negatives, `NaN`, and `Infinity`) so `backingSize` is a whole number.

**Validates: Requirements 3.1, 3.2, 3.4, 11.6**

### Property 6: Event feed bound and content

For any sequence of `SimulationEvent` values passed to `ingest`, the feed holds at most 50 lines, equals the last 50 lines produced by the nine feed-worthy event types in event order (one line each), and gains no line from `threat_spawned` or `node_fired`.

**Validates: Requirements 6.1, 6.2, 6.3, 11.7**

### Property 7: Node click selects without disarming

For any sequence of `armBuild`, `pointerDown`/`pointerUp`, `hover`, `pointerCancel`, and `clearSelection` calls, a `pointerUp` on a cell holding a node sets `selectedNodeId` to that node, leaves `buildId` unchanged, and dispatches no command (the feed and `sim` are unchanged), and an armed build stays armed after a `PLACE_NODE` on an empty cell whether it is accepted or rejected.

**Validates: Requirements 4.6, 4.7, 11.7**

### Property 8: Route ends are unique last cells

For any set of routes, `routeEnds` returns exactly the set of last cells of the non-empty routes, deduplicated by coordinates, with no duplicate entries.

**Validates: Requirements 9.8, 11.8**

## Error Handling

| Condition | Behavior |
| --- | --- |
| Blueprint fails `validateBlueprint` | `main.ts` calls `hud.showBlueprintErrors(issues)` (path and message per issue) and returns before creating game, loop, renderer frame, or audio. No command, no `stepSimulation`, no throw (Req 2.4). |
| `applyCommand` rejects | State, selection, and `buildId` stay. One feed line and a 3 s toast with `reason` (generic text when absent or empty); a new rejection replaces the toast and restarts the 3 s. |
| Pointer off-grid, `pointerleave`, `pointercancel` | Hover cleared before the next frame, no command, selection kept. |
| Frame delta above 250 ms (hidden tab) | Capped by `frameDt`. |
| Container side is 0 or `devicePixelRatio` invalid | Renderer skips drawing; `effectiveDpr` falls back to 1. |
| Event references a missing node, threat, or position | Only the dependent effect, popup, or sound is skipped; the feed line and other effects still happen. Unknown `nodeId` shows the raw id in the feed and uses the default voice. |
| No `AudioContext`, creation throws, or no gesture yet | Engine no-ops, the mute toggle stays visible, simulation and rendering continue. |
| Unknown blueprint id in a sprite or sound lookup | Generic sprite; Bastion sound silent; no error. |
| `preview:*` with missing `dist/index.html` | Non-zero exit with a "build first" message; `dist/` is not created. |

## Testing Strategy

PBT fits the DOM-free logic only. Rendering, HUD, CSS, and audio are covered by `docs/MANUAL_QA.md`, because meaningful "for all inputs" statements cannot be written for them.

**Automated suites:**

1. **Kernel tests** (existing): unit and `fast-check` tests in `packages/flow-defense-core/tests/`, run by `pnpm test:core`.
2. **App tests** in root `tests/apps/`, run by `pnpm test:apps` through a root `vitest.config.ts` (`include: ["tests/apps/**/*.test.ts"]`, alias `@kiroween/flow-defense-core` to `packages/flow-defense-core/src/index.ts`, so no Kernel build is needed). Files use `describe.each` over both apps' `game.ts` and read Blueprints with `readFileSync`. Each file stays under 500 lines.

   | File | Content |
   | --- | --- |
   | `smoke.test.ts` + `scripts.ts` | Victory and defeat playthroughs for both Blueprints; Property 1. |
   | `layout.test.ts` | Properties 4, 5, 8; `routeEnds` examples (Crypt `[(13, 2)]`, Bastion `[(13, 2), (13, 6)]`); `coverageCount` example including `0`. |
   | `game.test.ts` | Properties 2, 3, 6, 7; examples for `nodeNames` retention and fallback, `lastSeen` popup position and skip, `retry()` reset, `pointerCancel`, key index out of range, `Escape`. |
   | `kernel-purity.test.ts` | One example scan of Kernel source: at most 250 lines per file, no forbidden DOM or domain words, `domain: string`. |

3. **Power**: `pnpm test:power` runs `power/scripts/self-test.mjs`.
4. **Gate**: `pnpm validate:blueprints` and `pnpm check`.

**Playthrough scripts** (`tests/apps/scripts.ts`): both scripts drive the Kernel with fixed 50 ms steps and a 600,000 ms simulated-time limit, and route every command through one helper that throws `command #<index> <type> rejected: <reason>` on rejection.

- *Victory*: before each `START_WAVE`, greedy deterministic spending. Take the per-Blueprint priority list of node types (fixed in the script, in `nodeTypes` order of preference) and place the next affordable type on the free cell with the highest `coverageCount` (ties by lowest `y`, then `x`), up to a node cap. Then upgrade the lowest-level node whose upgrade cost fits the budget, until nothing is affordable. Issue `START_WAVE`, step until the phase leaves `running`, and repeat for 5 waves. Expect `victory`, `integrity > 0`, and at least one `PLACE_NODE` and one `UPGRADE_NODE`.
- *Defeat*: no placements, `START_WAVE` whenever accepted, step until `defeat` with `integrity` 0.
- If no priority list wins with accepted commands, the Blueprint is tuned through the Power balance tools (Req 10.5, 10.6) instead of weakening the test.

**Property test configuration:** `fast-check` with at least 100 runs per property, one test per property, tagged `Feature: flow-defense-apps-completion, Property N: <title>`. `tests/tsconfig.json` (strict, `paths` to the Kernel source) is typechecked by the root `typecheck` script.

**Not tested, on purpose:** pixel-mask or silhouette comparison, recording Canvas stubs, fake `AudioContext`, and DOM mock tests. Their risk is covered by the manual checklist and by `pnpm build`.
