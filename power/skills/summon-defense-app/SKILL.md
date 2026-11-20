---
name: summon-defense-app
description: Generate or upgrade a playable browser tower/flow defense web app inside apps/<slug> using @kiroween/flow-defense-core, DESIGN.md tokens, and validated WorldBlueprint JSON.
---

# Summon Defense App

Use this workflow whenever creating, regenerating, or upgrading a domain application built on `@kiroween/flow-defense-core`.

## Step 1: Read the App Contracts First

1. Read `apps/<slug>/DESIGN.md` to capture the exact color palette, typography, elevation, HUD layout density, and anti-patterns.
2. Read `apps/<slug>/src/blueprint.json` (or initialize one from `templates/blueprint.template.json` when creating a brand-new domain).
3. Call the MCP tool `inspect_app_contract` passing an absolute `appDir` (or `{ "appSlug": "<slug>", "workspaceRoot": "<absolute-repo-root>" }`) to identify missing modules or contract violations before editing (installed Power MCP servers run with cwd in `~/.kiro/powers/installed/`, not the workspace root).

## Step 2: Validate Geometry and Wave Pacing

1. Call `validate_world_blueprint` with the absolute `blueprintPath` to `<repo-root>/apps/<slug>/src/blueprint.json` (or pass the parsed `blueprint` object) to confirm:
   - Grid dimensions sit between `4x4` and `64x64`.
   - Every route segment is orthogonal (horizontal or vertical only) and leaves buildable cells.
   - All wave `threatTypeId` and `routeIndex` references resolve cleanly.
2. Call `analyze_wave_balance` with the same absolute `blueprintPath` (or inline `blueprint` object) and inspect `pressureRatio`, `nodeEfficiency`, and `warnings`. Adjust wave HP, starting budget, or clear bonuses until every warning is resolved or intentionally justified.

## Step 3: Build on `@kiroween/flow-defense-core` (Zero Duplicated Rules)

Never reimplement pathing, damage calculation, slow timers, or budget accounting in UI files. Drive all gameplay exclusively through:

- `createSimulation(blueprint)`
- `applyCommand(state, cmd)` (`START_WAVE`, `PLACE_NODE`, `UPGRADE_NODE`, `SELL_NODE`, `SET_TARGETING`)
- `stepSimulation(state, dtMs)`
- `getUpgradeCost(bp, level)` and `getSellRefund(totalInvested)`

### Required Interactive Experience

- **Zero-Login Instant Play**: Boot straight into a playable battlefield with a non-intrusive 1-click "Start Wave" CTA and clear buildable cell highlights.
- **HTML5 Canvas 2D Battlefield**:
  - Render orthogonal routes, animated flow particles along paths, buildable cell hover previews (including range circle and placement validity color), placed towers/nodes with level indicators, projectiles/tracers, splash rings, and crisp HP/slow bars.
  - Scale properly on `devicePixelRatio` and keep the canvas responsive on desktop and tablet viewports.
- **Domain-Matched HUD & Controls**:
  - Top bar: budget (`resources.budgetLabel`), integrity (`resources.integrityLabel`), current wave / total waves, score, simulation speed toggle (`1x` / `2x` / `Pause`), and audio mute toggle.
  - Build dock: selectable `nodeTypes` cards with keyboard shortcuts (`1`..`4`), cost, damage tag, and role summary.
  - Inspector panel: inspect selected placed node, switch targeting mode (`first` / `strongest` / `closest`), upgrade, or dismantle for 70% refund.
  - Event ticker: concise feed driven by `SimulationEvent[]` returned from `stepSimulation` / `applyCommand`.
- **Procedural WebAudio SFX (Zero External Assets)**:
  - Synthesize subtle click, placement thud, firing zap/chime, threat leak alarm, and wave-clear fanfare via `AudioContext` oscillators and gain envelopes unlocked on the first user gesture, plus an explicit mute toggle.

## Step 4: Verify Before Completing

1. Run `pnpm --filter @kiroween/<slug> typecheck` and `pnpm --filter @kiroween/<slug> build`.
2. Run `node power/scripts/validate-blueprint.mjs apps/<slug>/src/blueprint.json`.
3. Verify the rendered app interactively in a browser: place nodes, trigger Wave 1, confirm threats spawn/move/take damage, test upgrade/sell, and check zero console errors.
