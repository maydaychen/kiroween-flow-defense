---
inclusion: always
---

# Technical Stack & Engine API Contract

## Shared Dual-Genre Simulation Kernel (`@kiroween/flow-defense-core`)

Import simulation primitives strictly from `@kiroween/flow-defense-core`:

### Mode 1: Grid-Flow Tower Defense (`WorldBlueprint`, default / `mode="grid-flow"`)

- `createSimulation(blueprint: WorldBlueprint): SimulationState`
- `applyCommand(state: SimulationState, cmd: SimulationCommand): { state: SimulationState; accepted: boolean; reason?: string; code?: RejectionCode; events: SimulationEvent[] }`
  - Commands: `START_WAVE`, `PLACE_NODE`, `UPGRADE_NODE`, `SELL_NODE`, `SET_TARGETING` (`"first" | "strongest" | "closest"`)
- `stepSimulation(state: SimulationState, dtMs: number): { state: SimulationState; events: SimulationEvent[] }`
- `getUpgradeCost(bp: NodeBlueprint, currentLevel: number): number`
- `getNodeRange(bp, level)` = `range + (upgradeRangeBonus ?? 0) * (level - 1)`; `getNodeIntervalMs(bp, level)` = `max(80, round(fireIntervalMs * (upgradeIntervalScale ?? 1) ^ (level - 1)))`. The simulation uses both for targeting and fire cadence.
- `getSellRefund(totalInvested: number): number`
- `validateBlueprint(input: unknown)`

Optional grid-flow fields: `NodeBlueprint.upgradeRangeBonus` (`>= 0`), `NodeBlueprint.upgradeIntervalScale` (`(0, 1]`), and `ThreatBlueprint.spawnOnDeath { threatTypeId, count }` (`count` integer `1..6`, known target, no reference cycles). An eliminated threat with `spawnOnDeath` spawns `count` children on the same route at its death progress (staggered up to `0.15` cells back, compressed to `progress / count`; when that gap is below `0.03` cells, as at the entrance, they fan forward by `0.15 / count` instead so no two overlap), each emitting `threat_spawned`; the wave clears only after the children are gone.

Grid coordinate convention: grid cell `(x, y)` spans `[x, x + 1) x [y, y + 1)` with its center at `(x + 0.5, y + 0.5)`. Range values in `NodeBlueprint` are expressed in cell units.

### Mode 2: 2D Side-Scrolling Action Platformer (`ActionWorldBlueprint`, `mode="side-scroll-2d"`)

- `createActionSimulation(blueprint: ActionWorldBlueprint): ActionState`
- `applyActionCommand(state: ActionState, cmd: ActionCommand): { state: ActionState; accepted: boolean; reason?: string; code?: RejectionCode; events: ActionEvent[] }`
  - Commands: `START_RUN`, `SET_INPUT` (`{ left, right, jumpPressed, jumpHeld }`), `CAST_SKILL` (`{ skillId }`), `UPGRADE_SKILL` (`{ skillId }`), `JUMP_TO_BOSS`
- `stepActionSimulation(state: ActionState, dtMs: number): { state: ActionState; events: ActionEvent[] }`
- `getSkillUpgradeCost(bp: SkillBlueprint, currentLevel: number): number`
- `getSkillDamage(bp: SkillBlueprint, level: number): number`
- `computeActualDamage(rawDamage: number, damageTag: string, target: DamageTargetSpec): number` (shared across both genres)
- `validateActionBlueprint(input: unknown): { valid: boolean; issues: ValidationIssue[] }`

Rejections from both `applyCommand` and `applyActionCommand` keep the text `reason` and add `code: RejectionCode` (`"INVALID_PHASE" | "INSUFFICIENT_BUDGET" | "ON_COOLDOWN" | "MAX_LEVEL" | "CELL_OCCUPIED" | "UNKNOWN_ENTITY" | "INVALID_COMMAND"`). Branch UI logic on `code`, not on `reason` text.

2D platformer coordinate convention: world pixel space `[0, worldWidth] x [0, worldHeight]` with `PlatformRect { x, y, width, height }`, `<= 16ms` physics substeps, AABB collisions, coyote time, jump buffer, double-jump (`maxJumps`), head stomp bounce (bosses included), and boss-gated goal victory.

Action rules worth knowing before touching the kernel or an app:

- **Head stomp**: landing on an enemy from above (`player.vy > 0` and previous bottom `<= enemy.y + tolerance`; tolerance is `16px` for bosses and `max(16, 0.58 * height)` otherwise) deals `physics.stompDamage ?? 25` `stomp` damage, lifts the player clear of the enemy top, bounces it (`vy = jumpVelocity * 0.72`), and resets `jumpsUsed = 0`. A stomp never also triggers contact damage, including on the boss.
- **Jump feel** (optional `physics` fields, defaults keep legacy behavior): `jumpCutGravityScale` (default `1.55`, `[1, 5]`) while rising with jump released; `apexHangThreshold` (default `0` = off, `>= 0`) scales airborne gravity by `0.6` when `|vy|` is below it and no jump cut applies; `fallGravityScale` (default `1`, `(0, 5]`) while falling.
- **Boss phase 2**: at `hp <= maxHp * 0.5` the boss moves `1.28x` faster and each attack fires a three-bolt fan (`-0.25, 0, +0.25` rad) instead of one bolt.
- **Turret windup**: an in-range turret with a clear cooldown charges for `350ms` (`windupRemainingMs`) before firing and starting its `1900ms` cooldown. Leaving range cancels the charge.
- **`JUMP_TO_BOSS` is a demo/showcase command** (Boss Arena Demo): it teleports the player next to the boss arena, raises skill levels, tops up budget and integrity, and forces `phase = "running"`. Normal play and scripted playthrough tests must use only `START_RUN`, `SET_INPUT`, `CAST_SKILL`, and `UPGRADE_SKILL`.
- **Spawn grounding**: a spawn resting exactly on a platform top starts with `player.grounded = true`, so frame 1 emits no `player_landed`.
- **Pit fall**: falling below `worldHeight + 32` costs `min(integrity, physics.pitFallDamage ?? 25)` and emits `player_damaged` (`source: "pit"`). With integrity left, the player respawns at `(lastSafeX, lastSafeY)` (recorded while grounded, inset `24px` from platform edges or centered on narrow platforms, falling back to the standing spot and then the previous safe point when the full hitbox would overlap another platform; initialized to the spawn and by `JUMP_TO_BOSS`) with zero velocity and `1200ms` invulnerability. Only when integrity reaches `0` does the run end with `defeat` (`pit_fall`). Non-boss enemies that fall below `worldHeight` are removed; bosses are returned to a safe arena platform.
- **Validation** (`validateActionBlueprint`, mirrored by `power/scripts/validate-action.mjs`): `spawn` keeps the `34x44` player hitbox inside the world, off every platform, and above some ground; `enemies[i]` and `pickups[i]` lie in `[0, worldWidth] x [0, worldHeight]`; optional `weakTag` / `resistTag` are non-empty strings; `maxFallSpeed * 0.016 < 44 + thinnest platform height` (no substep tunneling); optional `pitFallDamage` (`>= 0`), `stompDamage` (`> 0`), `jumpCutGravityScale` (`[1, 5]`), `fallGravityScale` (`(0, 5]`), and `apexHangThreshold` (`>= 0`) must be finite and in range (`INVALID_PHYSICS_TUNING`).

## Frontend & Audio Guardrails

- **Rendering**: HTML5 Canvas 2D scaled by `window.devicePixelRatio` paired with crisp semantic HTML/CSS HUD panels. Each world stays visually and mechanically decoupled (`0` shared UI files; `54` bespoke art assets total, `27` per world).
- **Audio**: Sample-first WebAudio engine (`audio-sampler.ts` + `audio-samples.ts`, `41` local `.mp3` files: `39` CC0 1.0 Foley SFX + `2` Gemini Lyria BGM loops documented in `docs/AUDIO_CREDITS.md`) with zero-latency procedural WebAudio synthesis fallback (`audio-voices.ts`) and an explicit mute toggle. Never bundle third-party audio/image assets without documented license provenance.
- **TypeScript**: Strict mode (`strict: true`, `noUncheckedIndexedAccess: true`). Keep modules concise (`<= 250` lines/file in `packages/flow-defense-core/src/`, `<= 500` lines/file in `apps/*/src/`).
- **Testing**: Core kernel invariants are verified with `vitest` and `fast-check` property-based tests (PBT). Run `pnpm check` after substantial edits.
