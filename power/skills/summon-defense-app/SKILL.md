---
name: summon-defense-app
description: Generate or upgrade a playable browser grid-flow tower defense or side-scroll-2d cyber action platformer web app inside apps/<slug> using @kiroween/flow-defense-core, DESIGN.md tokens, and validated blueprint JSON.
---

# Summon Defense App

Use this workflow whenever creating, regenerating, or upgrading a domain application built on the dual-genre `@kiroween/flow-defense-core` kernel (`mode: "grid-flow"` tower defense OR `mode: "side-scroll-2d"` 2D side-scrolling action platformer).

## Step 1: Read the App Contracts First

1. Read `apps/<slug>/DESIGN.md` to capture the exact color palette, typography, elevation, HUD layout density, and anti-patterns.
2. Read `apps/<slug>/src/blueprint.json`, or initialize one from a starter template:
   - `grid-flow` tower defense: `templates/blueprint.template.json` (`WorldBlueprint`, `mode` omitted or `"grid-flow"`).
   - `side-scroll-2d` action platformer: `templates/action-blueprint.template.json` (`ActionWorldBlueprint`, `mode: "side-scroll-2d"`).
3. Call the MCP tool `inspect_app_contract` passing an absolute `appDir` (or `{ "appSlug": "<slug>", "workspaceRoot": "<absolute-repo-root>" }`) to detect `mode` (`grid-flow` vs `side-scroll-2d`) and identify missing modules or contract violations before editing (installed Power MCP servers run with cwd in `~/.kiro/powers/installed/`, not the workspace root).

## Step 2: Validate Geometry, Platforms, and Balance

1. Call `validate_world_blueprint` with the absolute `blueprintPath` to `<repo-root>/apps/<slug>/src/blueprint.json` (or pass the parsed `blueprint` object) to confirm:
   - **`grid-flow` mode**: grid dimensions sit between `4x4` and `64x64`, route segments are orthogonal with buildable cells, and all `nodeTypes`, `threatTypes`, and `waves` references resolve cleanly. Optional `upgradeRangeBonus` (`>= 0`) and `upgradeIntervalScale` (`(0, 1]`) tune per-level node upgrades; optional `threatTypes[i].spawnOnDeath { threatTypeId, count }` needs an integer `count` in `1..6`, a known target, and no reference cycles.
   - **`side-scroll-2d` mode**: `physics` (`worldWidth >= 200`, `worldHeight >= 200`, `gravity > 0`, `jumpVelocity < 0`, `maxJumps` in `1..5`, and `maxFallSpeed * 0.016 < 44 + thinnest platform height` so a 16 ms substep cannot tunnel), `spawn` keeps the `34x44` player hitbox inside the world without overlapping a platform and with ground below it, `goal` within bounds, non-empty `platforms`, `skills` (`dash_shield | slow_nova | pierce_beam | homing_volley`), `enemyTypes` (`patrol | charger | turret | boss`, optional `weakTag` / `resistTag` must be non-empty strings), and every `enemies[i]` / `pickups[i]` position inside `[0, worldWidth] x [0, worldHeight]`. Optional physics tuning must stay in range: `pitFallDamage >= 0` (default `25`), `stompDamage > 0` (default `25`), `jumpCutGravityScale` in `[1, 5]` (default `1.55`), `fallGravityScale` in `(0, 5]` (default `1`), `apexHangThreshold >= 0` (default `0`).
   - An unrecognized `mode` is rejected by `validate_world_blueprint` and reported as `mode: "unknown"` by `inspect_app_contract`.
2. Call `analyze_wave_balance` with the same absolute `blueprintPath` (or inline `blueprint` object) and inspect `pressureRatio` / `nodeEfficiency` (`grid-flow`) or `skillEfficiency` / `stageSummary` (`side-scroll-2d`, including `totalUpgradeCostAllSkills` vs the reachable `totalAvailableBudget`, which excludes pickups embedded inside solid platforms; `theoreticalBudgetCeiling` counts every authored pickup), resolving any `warnings`.

## Step 3: Build on `@kiroween/flow-defense-core` (Zero Duplicated Rules)

Never reimplement pathing, physics, collision, stomp, cooldown, damage, or budget accounting in UI files.

- **`grid-flow` Tower Defense API**:
  - `createSimulation(blueprint)`
  - `applyCommand(state, cmd)` (`START_WAVE`, `PLACE_NODE`, `UPGRADE_NODE`, `SELL_NODE`, `SET_TARGETING`)
  - `stepSimulation(state, dtMs)`
  - `getUpgradeCost(bp, level)`, `getSellRefund(totalInvested)`, `computeActualDamage(...)`
- **`side-scroll-2d` Action Platformer API**:
  - `createActionSimulation(blueprint)`
  - `applyActionCommand(state, cmd)` (`START_RUN`, `SET_INPUT`, `CAST_SKILL`, `UPGRADE_SKILL`; `JUMP_TO_BOSS` is a demo/showcase shortcut, not part of normal play)
  - `stepActionSimulation(state, dtMs)`
  - `getSkillUpgradeCost(bp, level)`, `getSkillDamage(bp, level)`, `computeActualDamage(...)`

### Required Interactive Experience

- **Zero-Login Instant Play**: Boot straight into playable gameplay with zero auth walls and zero cross-app UI sharing.
- **HTML5 Canvas 2D Viewport (`devicePixelRatio`-scaled)**:
  - `grid-flow`: orthogonal routes, buildable highlights, range previews, Lv.1..Lv.3 towers, projectiles, and HP/slow bars.
  - `side-scroll-2d`: parallax side-scrolling backdrop, platforms, pickups, hero sprite (run/jump/double-jump/head-stomp/invuln), enemies + Boss HP bar, active skill VFX (dash shield, slow nova, pierce beam, homing volley), and `WEAK!` / `RESIST` / `STOMP!` callouts.
- **Domain-Matched HUD & Controls**:
  - Top bar: budget (`resources.budgetLabel`), integrity (`resources.integrityLabel`), wave or stage/boss progress, score, speed toggle (`1x` / `2x` / `Pause`), sound toggle, Live Blueprint Lab modal, and 1-click Boss Demo.
  - Action/Build dock (`[1]`-`[4]`) + upgrades (`Lv.1 -> Lv.3`) + event ticker/syslog driven strictly by kernel events.
- **Sample-First WebAudio + Procedural Synth Fallback**:
  - Unlock on first user gesture with an explicit mute toggle, documenting any bundled audio files in `docs/AUDIO_CREDITS.md`.

## Step 4: Verify Before Completing

1. Run `pnpm --filter @kiroween/<slug> typecheck` and `pnpm --filter @kiroween/<slug> build`.
2. Run `node power/scripts/validate-blueprint.mjs apps/<slug>/src/blueprint.json` (dispatches `side-scroll-2d` blueprints to `power/scripts/validate-action.mjs`) and `pnpm test:power`.
3. Verify the rendered app interactively in a browser (`1280x720` & `1024x768`) with zero console/page/404 errors.
