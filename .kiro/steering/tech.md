---
inclusion: always
---

# Technical Stack & Engine API Contract

## Shared Dual-Genre Simulation Kernel (`@kiroween/flow-defense-core`)

Import simulation primitives strictly from `@kiroween/flow-defense-core`:

### Mode 1: Grid-Flow Tower Defense (`WorldBlueprint`, default / `mode="grid-flow"`)

- `createSimulation(blueprint: WorldBlueprint): SimulationState`
- `applyCommand(state: SimulationState, cmd: SimulationCommand): { state: SimulationState; accepted: boolean; reason?: string; events: SimulationEvent[] }`
  - Commands: `START_WAVE`, `PLACE_NODE`, `UPGRADE_NODE`, `SELL_NODE`, `SET_TARGETING` (`"first" | "strongest" | "closest"`)
- `stepSimulation(state: SimulationState, dtMs: number): { state: SimulationState; events: SimulationEvent[] }`
- `getUpgradeCost(bp: NodeBlueprint, currentLevel: number): number`
- `getSellRefund(totalInvested: number): number`
- `validateBlueprint(input: unknown)`

Grid coordinate convention: grid cell `(x, y)` spans `[x, x + 1) x [y, y + 1)` with its center at `(x + 0.5, y + 0.5)`. Range values in `NodeBlueprint` are expressed in cell units.

### Mode 2: 2D Side-Scrolling Action Platformer (`ActionWorldBlueprint`, `mode="side-scroll-2d"`)

- `createActionSimulation(blueprint: ActionWorldBlueprint): ActionState`
- `applyActionCommand(state: ActionState, cmd: ActionCommand): { state: ActionState; accepted: boolean; reason?: string; events: ActionEvent[] }`
  - Commands: `START_RUN`, `SET_INPUT` (`{ left, right, jumpPressed, jumpHeld }`), `CAST_SKILL` (`{ skillId }`), `UPGRADE_SKILL` (`{ skillId }`), `JUMP_TO_BOSS`
- `stepActionSimulation(state: ActionState, dtMs: number): { state: ActionState; events: ActionEvent[] }`
- `getSkillUpgradeCost(bp: SkillBlueprint, currentLevel: number): number`
- `getSkillDamage(bp: SkillBlueprint, level: number): number`
- `computeActualDamage(rawDamage: number, damageTag: string, target: DamageTargetSpec): number` (shared across both genres)
- `validateActionBlueprint(input: unknown): { valid: boolean; issues: ValidationIssue[] }`

2D platformer coordinate convention: world pixel space `[0, worldWidth] x [0, worldHeight]` with `PlatformRect { x, y, width, height }`, `<= 16ms` physics substeps, AABB collisions, coyote time, jump buffer, double-jump (`maxJumps`), non-boss head stomp bounce, and boss-gated goal victory.

Action rules worth knowing before touching the kernel or an app:

- **Head stomp**: landing on a non-boss enemy from above deals `stomp` damage, bounces the player (`vy = jumpVelocity * 0.72`), and resets `jumpsUsed = 0`, so the full double-jump is available again after every stomp. Bosses cannot be stomped.
- **`JUMP_TO_BOSS` is a demo/showcase command** (Boss Arena Demo): it teleports the player next to the boss arena, raises skill levels, tops up budget and integrity, and forces `phase = "running"`. Normal play and scripted playthrough tests must use only `START_RUN`, `SET_INPUT`, `CAST_SKILL`, and `UPGRADE_SKILL`.
- **Spawn grounding**: a spawn resting exactly on a platform top starts with `player.grounded = true`, so frame 1 emits no `player_landed`.
- **Pit fall**: falling below `worldHeight + 32` sets integrity to `0`, emits `player_damaged` with the integrity actually lost, then `defeat` (`pit_fall`). Non-boss enemies that fall below `worldHeight` are removed; bosses are returned to a safe arena platform.
- **Validation** (`validateActionBlueprint`, mirrored by `power/scripts/validate-action.mjs`): `spawn` keeps the `34x44` player hitbox inside the world, off every platform, and above some ground; `enemies[i]` and `pickups[i]` lie in `[0, worldWidth] x [0, worldHeight]`; optional `weakTag` / `resistTag` are non-empty strings; `maxFallSpeed * 0.016 < 44 + thinnest platform height` (no substep tunneling).

## Frontend & Audio Guardrails

- **Rendering**: HTML5 Canvas 2D scaled by `window.devicePixelRatio` paired with crisp semantic HTML/CSS HUD panels. Each world stays visually and mechanically decoupled (`0` shared UI files; `54` bespoke art assets total, `27` per world).
- **Audio**: Sample-first WebAudio engine (`audio-sampler.ts` + `audio-samples.ts`, `41` local `.mp3` files: `39` CC0 1.0 Foley SFX + `2` Gemini Lyria BGM loops documented in `docs/AUDIO_CREDITS.md`) with zero-latency procedural WebAudio synthesis fallback (`audio-voices.ts`) and an explicit mute toggle. Never bundle third-party audio/image assets without documented license provenance.
- **TypeScript**: Strict mode (`strict: true`, `noUncheckedIndexedAccess: true`). Keep modules concise (`<= 250` lines/file in `packages/flow-defense-core/src/`, `<= 500` lines/file in `apps/*/src/`).
- **Testing**: Core kernel invariants are verified with `vitest` and `fast-check` property-based tests (PBT). Run `pnpm check` after substantial edits.
