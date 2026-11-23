# Implementation Plan: Flow Defense Apps Completion

## Overview

Turn `apps/crypt-warden` and `apps/ddos-bastion` into playable games on top of `@kiroween/flow-defense-core` (the Kernel). Work is split into four batches, and `pnpm check` is expected to pass at the end of Batch 4 (each earlier batch ends with a checkpoint that runs the commands relevant to it).

All code is TypeScript (strict, `noUncheckedIndexedAccess`). Constraints for every task: app and test files under 500 lines, Kernel files at most 250 lines, apps list only `@kiroween/flow-defense-core` under `dependencies`, apps import the Kernel only through that package specifier and never import each other, and `game.ts` contains no DOM, Canvas, or WebAudio reference. Property tests use `fast-check` with at least 100 runs and the tag `Feature: flow-defense-apps-completion, Property N: <title>`.

## Tasks

- [x] 1. Batch 1: Kernel domain relaxation, Blueprint smoke tests, preview scripts, test wiring
  - [x] 1.1 Relax the Kernel domain typing
    - In `packages/flow-defense-core/src/types.ts`, change `WorldBlueprint.domain` to `string` and replace the "cloud defense node" comment with neutral wording
    - Confirm `src/index.ts` exports `createSimulation`, `applyCommand`, `stepSimulation`, `validateBlueprint`, `getUpgradeCost`, `getNodeDamage`, `getSellRefund`, `expandOrthogonalRoute`, and `sampleRoutePosition` (add any missing export; no signature changes)
    - Confirm no DOM, Canvas, WebAudio, or domain words remain in `src/` and every file is at most 250 lines
    - _Requirements: 10.1, 10.2, 10.3, 10.4_

  - [x]* 1.2 Write the Kernel purity example test
    - Create `tests/apps/kernel-purity.test.ts`: scan `packages/flow-defense-core/src/*.ts` for line count, forbidden words, and `domain: string`
    - _Requirements: 10.2, 10.3, 10.4_

  - [x] 1.3 Add root Vitest config and `test:apps`
    - Create root `vitest.config.ts` with `include: ["tests/apps/**/*.test.ts"]` and an alias from `@kiroween/flow-defense-core` to `packages/flow-defense-core/src/index.ts`
    - Add `"test:apps": "vitest run --config vitest.config.ts"` and set `"test": "pnpm test:core && pnpm test:apps && pnpm test:power"` (keeps `test:power` and its `power/scripts/self-test.mjs` in the gate)
    - _Requirements: 11.1, 12.1_

  - [x] 1.4 Add preview scripts
    - Add `"preview": "vite preview --port 4173 --strictPort"` to `apps/crypt-warden/package.json` and the same with port `4174` to `apps/ddos-bastion/package.json`
    - Add root `preview:crypt` and `preview:bastion`: guard on `dist/index.html` (exit non-zero with a "build first" message, never create `dist/`), then build the Kernel, then run the matching app `preview`
    - _Requirements: 12.3, 12.4_

  - [x] 1.5 Write deterministic victory and defeat smoke tests for both Blueprints
    - Create `tests/tsconfig.json` (strict, DOM lib, `paths` to the Kernel source) and add `tsc -p tests/tsconfig.json --noEmit` to root `typecheck`
    - Create `tests/apps/apps.ts` (both Blueprint paths, read with `readFileSync` from `apps/crypt-warden/src/blueprint.json` and `apps/ddos-bastion/src/blueprint.json`) and `tests/apps/scripts.ts` (victory and defeat scripts, fixed `dtMs` of 50, rejection helper that throws `command #<index> <type> rejected: <reason>`)
    - Create `tests/apps/smoke.test.ts` with `describe.each` over both apps: victory (accepted `PLACE_NODE` and at least one `UPGRADE_NODE`, one `START_WAVE` per wave for 5 waves, `victory` with `integrity > 0` within 600,000 ms), defeat (no placements, `defeat` with `integrity` 0 within 600,000 ms), rejection failure message, replay-determinism example, and per-step `budget`/`integrity`/`score` bounds
    - Add a route-end example computed from `createSimulation(blueprint).expandedRoutes` (last cell of each route, deduplicated): Crypt `[(13,2)]`, Bastion `[(13,2),(13,6)]`
    - _Requirements: 11.2, 11.3, 11.4, 11.8, 11.9_

  - [x] 1.6 Tune a Blueprint only if its victory script fails
    - Use `validate_world_blueprint` and `analyze_wave_balance`; keep 14x9, 4 node types, 4 threat types, 5 waves, and do not rename any node, threat, or resource label
    - Run `pnpm validate:blueprints`; if a Blueprint changed, note each wave `pressureRatio` (2 decimals), the warning count, and a reason per warning for Task 4.4. If no tuning is needed, make no change
    - _Requirements: 10.5, 10.6, 9.2_

  - [x]* 1.7 Write property test for deterministic, bounded runs
    - **Property 1: Deterministic, bounded runs**
    - Add to `tests/apps/smoke.test.ts` with arbitrary command (including invalid arguments) and `dtMs` generators, 1 to 200 steps
    - **Validates: Requirements 11.5**

  - [x] 1.8 Checkpoint - Batch 1 green
    - Run `pnpm test:core`, `pnpm test:apps`, `pnpm test:power`, `pnpm typecheck`, and `pnpm validate:blueprints`. Ensure all tests pass, ask the user if questions arise.

- [ ] 2. Batch 2: Playable Crypt Warden (`apps/crypt-warden/src/`)
  - [ ] 2.1 Implement pure helpers in `game.ts`
    - `effectiveDpr`, `backingSize`, `computeLayout`, `cellCenter`, `pointerToCell`, `frameDt`, `routeEnds`, `coverageCount`, `isFreeCell`, and the `Speed`, `Layout` types
    - _Requirements: 1.5, 3.1, 3.2, 3.4, 3.5, 3.6, 8.8, 8.9_

  - [ ] 2.2 Implement `createGame` and `GameView` in `game.ts`
    - `dispatch` via `applyCommand` with Kernel-ordered `ingest`, `tick` scheduler, selection and armed-build state machine (`armBuild`, `hover`, `pointerDown`, `pointerUp`, `pointerCancel`, `clearSelection`), `startWave`, `setSpeed`, `upgradeSelected`, `sellSelected`, `setTargeting`, `inspect`, `retry`, `drainEvents`
    - Event feed (50 lines max, Crypt `VOCAB`), `nodeNames`, `lastSeen`, effects store with lifetimes, 3 s rejection toast, wave and elimination counts, `maxSlowMs`
    - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.6, 1.7, 1.8, 3.8, 4.1, 4.2, 4.6, 4.7, 4.8, 4.9, 4.10, 4.11, 4.13, 5.2, 5.3, 5.4, 5.5, 5.6, 5.7, 6.1, 6.2, 6.3, 6.4, 6.5, 6.6_

  - [ ] 2.3 Write layout and pointer tests (mandatory)
    - Create `tests/apps/games.ts` (registry of app `game.ts` modules and their route-end expectations; Crypt only for now) and `tests/apps/layout.test.ts` using `describe.each`
    - Examples: cell-center round trip, invalid device pixel ratio fallback, `routeEnds` returns `[(13,2)]` for Crypt, `coverageCount` including `0`
    - Properties (one test each, at least 100 runs): **Property 4: Pointer and cell mapping**, **Property 5: Layout fits the container**, **Property 8: Route ends are unique last cells**
    - **Validates: Requirements 3.1, 3.2, 3.4, 3.5, 3.6, 3.8, 9.8, 11.6, 11.8**
    - _Requirements: 3.1, 3.2, 3.4, 3.5, 3.6, 3.8, 11.6, 11.8_

  - [ ]* 2.4 Write `game.test.ts` examples
    - Create `tests/apps/game.test.ts` with `describe.each` over the registry: `nodeNames` retention after sale and raw-id fallback, `lastSeen` retention and popup position (skipped when absent), `retry()` resets every field, `pointerCancel` dispatches nothing, key index out of range, `Escape`
    - _Requirements: 4.2, 4.13, 3.8, 5.7, 6.4, 6.5, 6.6_

  - [ ]* 2.5 Write property test for rejected dispatch
    - **Property 2: Rejected dispatch changes nothing**
    - **Validates: Requirements 1.3, 11.7**

  - [ ]* 2.6 Write property test for the frame scheduler
    - **Property 3: Frame scheduler**
    - **Validates: Requirements 1.4, 1.5, 1.6, 5.4**

  - [ ]* 2.7 Write property test for event feed bound and content
    - **Property 6: Event feed bound and content**
    - **Validates: Requirements 6.1, 6.2, 6.3, 11.7**

  - [ ]* 2.8 Write property test for node click selection
    - **Property 7: Node click selects without disarming**
    - **Validates: Requirements 4.6, 4.7, 11.7**

  - [ ] 2.9 Add `theme.ts` and `styles.css`
    - Constants from `apps/crypt-warden/DESIGN.md` (`COLORS`, `FONTS`, `RADII`, `SPACING`, tower beam colors), no Bastion cyan or magenta
    - 100dvh no-scroll grid, 52 px single-row top bar at 1280 px and wider, wrapping from 1024 to 1279 px with secondary labels hidden, 300 to 340 px right rail, Run_Overlay, tabular numerals, serif only for title, wave banner, and overlay stamp
    - _Requirements: 2.5, 8.1, 8.2, 8.3, 8.4, 8.5_

  - [ ] 2.10 Implement `sprites.ts`
    - `drawNode`, `drawThreat`, `drawBlocked` (gravestone), `drawCore` (ward sigil): four pairwise-distinct tower silhouettes, four distinct undead silhouettes with looping poses (period 200 to 2000 ms), generic fallback for unknown ids
    - _Requirements: 8.7, 8.8, 8.10, 9.17_

  - [ ] 2.11 Implement `renderer.ts`
    - `createRenderer(canvas, container)` with DPR sizing and a per-frame size and ratio check, skipping drawing at 0 size
    - Lantern light, `route-earth` path with runes, mist, gravestones on `blockedCells`, ward sigil on every `routeEnds` cell with 600 ms leak flash, free-cell highlight, placement preview with dashed range circle, selected-node range circle, level numbers, health bars, beams, splash rings, frost halo and slow bar, reward popups; skip effects with missing references
    - _Requirements: 3.1, 3.3, 3.5, 4.5, 4.12, 8.7, 8.8, 8.9, 8.10, 8.11, 8.12, 8.13, 9.17_

  - [ ] 2.12 Implement `audio.ts`
    - `createAudio(profile)` with gesture unlock, no-op without `AudioContext`, mute with master gain 0, 8 `node_fired` voices per frame, 8-voice cap, Crypt palette (thud, four tower voices, chill pulse, breach alarm, bell)
    - _Requirements: 7.1, 7.2, 7.4, 7.5, 7.6, 7.7, 8.14, 8.16_

  - [ ] 2.13 Implement `hud.ts`
    - `createHud(root, blueprint, handlers)` with title, Soul, Crypt Ward, wave, score, speed control (`1x`, `2x`, `Pause`), mute toggle (`sound on` / `muted`), `Start Vigil Wave`, four tower cards with hotkey badges, inspector (targeting, upgrade and `Dismantle` with Kernel values), battle chronicle with own-container scroll, rejection toast, Run_Overlay with `Victory` or `Defeat` stamp and replay, `showBlueprintErrors`; update the DOM only when a value changes
    - _Requirements: 1.3, 2.4, 4.1, 4.3, 4.4, 4.8, 4.9, 4.10, 4.11, 5.1, 5.2, 5.3, 5.4, 5.6, 5.7, 6.3, 7.3, 8.2, 8.3, 8.5, 8.6, 8.15_

  - [ ] 2.14 Wire `main.ts`
    - Validate the Blueprint (show issues and stop on failure), create Renderer, Audio, HUD, and Game, route Pointer Events and keys `1` to `4` and `Escape`, run the `requestAnimationFrame` loop (first-frame delta 0), drain events to Audio each frame
    - Confirm `package.json` dependencies, no cross-app or Kernel `src/` imports, files under 500 lines, and `pnpm --filter @kiroween/crypt-warden build` passes
    - _Requirements: 1.4, 1.8, 2.1, 2.2, 2.3, 2.4, 2.5, 2.6, 2.7, 3.3, 3.7, 3.8, 4.13, 5.5, 7.2, 7.5_

  - [ ] 2.15 Checkpoint - Crypt Warden green
    - Run `pnpm typecheck`, `pnpm test:apps`, `pnpm test:power`, and `pnpm --filter @kiroween/crypt-warden build`. Ensure all tests pass, ask the user if questions arise.

- [ ] 3. Batch 3: Playable DDoS Bastion (`apps/ddos-bastion/src/`)
  - [ ] 3.1 Implement `game.ts`
    - Same interface and helpers as Crypt `game.ts` (`createGame`, `GameView`, layout and pointer math) with Bastion `VOCAB` (syslog lines, `INCIDENT RESOLVED`, `SLA BREACHED`, `TRIGGER TRAFFIC SURGE`); `routeEnds` returns `(13,2)` and `(13,6)` and never assumes one merged endpoint
    - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 1.7, 1.8, 3.1, 3.2, 3.4, 3.5, 3.6, 3.8, 4.1, 4.2, 4.6, 4.7, 4.8, 4.9, 4.13, 5.2, 5.3, 5.4, 5.5, 5.6, 5.7, 6.1, 6.2, 6.3, 6.4, 6.5, 6.6, 9.8, 9.10_

  - [ ] 3.2 Register Bastion in the shared tests (mandatory)
    - Add `apps/ddos-bastion/src/game.ts` to `tests/apps/games.ts` with expectation `[(13,2), (13,6)]`; the existing layout and game tests then run against both apps
    - Run `pnpm test:apps`; all layout tests (Properties 4, 5, 8) must pass for both apps
    - _Requirements: 9.8, 11.6, 11.8_

  - [ ] 3.3 Add `theme.ts` and `styles.css`
    - Constants from `apps/ddos-bastion/DESIGN.md` including `beamColor` (`edge_cdn` healthy, `rate_limiter` throttle, `waf_engine` waf, `elastic_pool` phosphor); no serif font, no `#e8e3d5`
    - 48 px single-row top bar, same responsive rules as Crypt, 300 to 340 px rail, no-scroll layout, Run_Overlay, tabular numerals
    - _Requirements: 2.5, 9.1, 9.2, 9.3, 9.4, 9.5_

  - [ ] 3.4 Implement `sprites.ts`
    - Four distinct device modules with protocol codes `CDN`, `LIM`, `WAF`, `POOL`, four distinct anomaly silhouettes, reserved switch, origin core cluster, generic fallback
    - _Requirements: 9.2, 9.7, 9.8, 9.12, 9.17_

  - [ ] 3.5 Implement `audio.ts`
    - Same engine rules as Crypt with a 16-voice cap and the Bastion palette: rack click, four device cues (`elastic_pool` distinct), silence for unknown ids, SLA breach alarm, and a distinct `wave_cleared` confirmation cue
    - _Requirements: 7.1, 7.2, 7.4, 7.5, 7.6, 7.7, 9.16, 9.17_

  - [ ] 3.6 Implement `renderer.ts`
    - DPR sizing and layout as in Crypt; rack grid and scanlines (each at most 0.10 opacity), one continuous `link-trace` polyline per route, packet dashes driven by `animClockMs` (frozen on `HALT`), reserved switches on `blockedCells`, an origin core cluster on every `routeEnds` cell (exactly `(13,2)` and `(13,6)`), probe with ghost, range circle and integer Coverage_Count (omitted on blocked cells or off-grid), SLA border (600 ms flash, 1000 ms pulse at 30% integrity or lower), health bars, beams by device id, rings, throttle zone, `+reward` popups; skip effects with missing references
    - _Requirements: 3.1, 3.3, 3.5, 4.5, 4.12, 9.7, 9.8, 9.9, 9.10, 9.11, 9.12, 9.13, 9.14, 9.15, 9.17_

  - [ ] 3.7 Implement `hud.ts`
    - Incident ID, `Compute`, `SLA %`, wave, score, speed control (`1x`, `2x`, `HALT`), mute toggle, `TRIGGER TRAFFIC SURGE`, four device cards with `CDN`, `LIM`, `WAF`, `POOL` codes and unchanged Blueprint names (`Edge CDN Cache`, `Token Bucket Limiter`, `WAF Rule Engine`, `Elastic Worker Pool`), telemetry inspector with `Decommission` and Kernel refund, syslog stream, rejection toast, Run_Overlay (`INCIDENT RESOLVED` or `SLA BREACHED`, retry), `showBlueprintErrors`
    - _Requirements: 1.3, 2.4, 4.1, 4.3, 4.4, 4.8, 4.9, 4.10, 4.11, 5.1, 5.2, 5.3, 5.4, 5.6, 5.7, 6.3, 7.3, 9.2, 9.3, 9.4, 9.5, 9.6_

  - [ ] 3.8 Wire `main.ts`
    - Same wiring and package checks as Task 2.14 for `apps/ddos-bastion`, draining events to the audio engine so `wave_cleared` plays
    - Confirm `pnpm --filter @kiroween/ddos-bastion build` passes
    - _Requirements: 1.4, 1.8, 2.1, 2.2, 2.3, 2.4, 2.5, 2.6, 2.7, 3.3, 3.7, 3.8, 4.13, 5.5, 7.2, 7.5, 9.16_

  - [ ] 3.9 Checkpoint - Both apps green
    - Run `pnpm typecheck`, `pnpm test:core`, `pnpm test:apps`, `pnpm test:power`, `pnpm validate:blueprints`, and both `pnpm --filter @kiroween/crypt-warden build` and `pnpm --filter @kiroween/ddos-bastion build`. Ensure all tests pass, ask the user if questions arise.

- [ ] 4. Batch 4: Documentation and full verification
  - [ ] 4.1 Write `docs/MANUAL_QA.md`
    - Per-app checklists (expected observable result plus pass/fail) for placement preview, range circles, effects, sounds, mute, 1280x720 and 1024 px layouts, and instant first frame
    - _Requirements: 11.10_

  - [ ] 4.2 Update `README.md`
    - Describe both apps as playable games (no "shell" wording); list `pnpm check`, `pnpm dev:crypt` (`http://localhost:5173`), `pnpm dev:bastion` (`http://localhost:5174`), `pnpm preview:crypt` (`http://localhost:4173`), `pnpm preview:bastion` (`http://localhost:4174`), each with a one-line description; confirm each exists in root `package.json`
    - Per app: every hotkey with its action, targeting modes (`first`, `strongest`, `closest`), upgrades, 70% sell refund, speed options, mute toggle, Run_Overlay
    - _Requirements: 12.5, 12.6, 12.8_

  - [ ] 4.3 Run the full `pnpm check` and fix failures
    - Run `pnpm check`; on any failing step, fix the cause and re-run until exit code 0 within 300 seconds
    - Note the vitest test file and test case counts reported by the run
    - _Requirements: 12.1, 12.2_

  - [ ] 4.4 Update `ROADMAP.md`
    - Move each app Phase 2 entry to recently completed with a `YYYY-MM-DD HH:mm` timestamp; add the run date and time, result `pass`, and the vitest file and case counts from Task 4.3
    - If Task 1.6 tuned a Blueprint, record each wave `pressureRatio` (2 decimals) and the warning count with a reason per warning
    - Check `README.md`, `ROADMAP.md`, `AGENTS.md`, and `docs/` for `/Users/`, `/home/`, `C:\Users\`, and secret-like assignments
    - _Requirements: 10.6, 12.7, 12.8_

  - [ ] 4.5 Checkpoint - Final verification
    - Re-run `pnpm check` after the documentation edits and confirm exit code 0 and unchanged counts. Ensure all tests pass, ask the user if questions arise.

## Notes

- Tasks marked with `*` are optional. Mandatory tests: `smoke.test.ts` (Task 1.5), `layout.test.ts` with Properties 4, 5, and 8 (Tasks 2.3, 3.2), and the Power self-test through `pnpm test:power` in every checkpoint.
- Optional tests: Kernel purity (1.2), Property 1 (1.7), and the `game.test.ts` examples and Properties 2, 3, 6, 7 (2.4 to 2.8). These run against both apps once Task 3.2 registers Bastion.
- No UI mock tests are planned (no pixel masks, recording Canvas stubs, or fake `AudioContext`); visuals and audio are covered by `docs/MANUAL_QA.md`.
- Task 1.6 is conditional and makes no change when both victory scripts pass.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1", "1.3"] },
    { "id": 1, "tasks": ["1.2", "1.4"] },
    { "id": 2, "tasks": ["1.5"] },
    { "id": 3, "tasks": ["1.6"] },
    { "id": 4, "tasks": ["1.7"] },
    { "id": 5, "tasks": ["1.8"] },
    { "id": 6, "tasks": ["2.1"] },
    { "id": 7, "tasks": ["2.2"] },
    { "id": 8, "tasks": ["2.3", "2.9"] },
    { "id": 9, "tasks": ["2.4", "2.10", "2.12"] },
    { "id": 10, "tasks": ["2.5", "2.11", "2.13"] },
    { "id": 11, "tasks": ["2.6", "2.14"] },
    { "id": 12, "tasks": ["2.7"] },
    { "id": 13, "tasks": ["2.8"] },
    { "id": 14, "tasks": ["2.15"] },
    { "id": 15, "tasks": ["3.1"] },
    { "id": 16, "tasks": ["3.2", "3.3"] },
    { "id": 17, "tasks": ["3.4", "3.5"] },
    { "id": 18, "tasks": ["3.6", "3.7"] },
    { "id": 19, "tasks": ["3.8"] },
    { "id": 20, "tasks": ["3.9"] },
    { "id": 21, "tasks": ["4.1", "4.2"] },
    { "id": 22, "tasks": ["4.3"] },
    { "id": 23, "tasks": ["4.4"] },
    { "id": 24, "tasks": ["4.5"] }
  ]
}
```
