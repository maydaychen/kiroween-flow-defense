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

## Frontend & Audio Guardrails

- **Rendering**: HTML5 Canvas 2D scaled by `window.devicePixelRatio` paired with crisp semantic HTML/CSS HUD panels. Each world stays visually and mechanically decoupled (`0` shared UI files; `54` bespoke art assets total, `27` per world).
- **Audio**: Sample-first WebAudio engine (`audio-sampler.ts` + `audio-samples.ts`, `41` local `.mp3` files: `39` CC0 1.0 Foley SFX + `2` Gemini Lyria BGM loops documented in `docs/AUDIO_CREDITS.md`) with zero-latency procedural WebAudio synthesis fallback (`audio-voices.ts`) and an explicit mute toggle. Never bundle third-party audio/image assets without documented license provenance.
- **TypeScript**: Strict mode (`strict: true`, `noUncheckedIndexedAccess: true`). Keep modules concise (`<= 250` lines/file in `packages/flow-defense-core/src/`, `<= 500` lines/file in `apps/*/src/`).
- **Testing**: Core kernel invariants are verified with `vitest` and `fast-check` property-based tests (PBT). Run `pnpm check` after substantial edits.
