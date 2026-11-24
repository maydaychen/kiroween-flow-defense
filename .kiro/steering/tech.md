---
inclusion: always
---

# Technical Stack & Engine API Contract

## Shared Simulation Kernel (`@kiroween/flow-defense-core`)

Import simulation primitives strictly from `@kiroween/flow-defense-core`:

- `createSimulation(blueprint: WorldBlueprint): SimulationState`
- `applyCommand(state: SimulationState, cmd: SimulationCommand): { state: SimulationState; accepted: boolean; reason?: string; events: SimulationEvent[] }`
  - Commands: `START_WAVE`, `PLACE_NODE`, `UPGRADE_NODE`, `SELL_NODE`, `SET_TARGETING` (`"first" | "strongest" | "closest"`)
- `stepSimulation(state: SimulationState, dtMs: number): { state: SimulationState; events: SimulationEvent[] }`
- `getUpgradeCost(bp: NodeBlueprint, currentLevel: number): number`
- `getSellRefund(totalInvested: number): number`
- `validateBlueprint(input: unknown)`

World coordinate convention: grid cell `(x, y)` spans `[x, x + 1) x [y, y + 1)` with its center at `(x + 0.5, y + 0.5)`. Range values in `NodeBlueprint` are expressed in cell units.

## Frontend & Audio Guardrails

- **Rendering**: HTML5 Canvas 2D scaled by `window.devicePixelRatio` paired with crisp semantic HTML/CSS HUD panels.
- **Audio**: Procedural WebAudio API synthesis (`AudioContext` oscillators/noise buffers unlocked on first user interaction) with a visible mute toggle. Never bundle third-party MP3/WAV assets without clear license provenance (record every bundled file in `docs/AUDIO_CREDITS.md`).
- **TypeScript**: Strict mode (`strict: true`, `noUncheckedIndexedAccess: true`). Do not introduce external UI component frameworks unless strictly necessary; keep bundles lightweight and offline-capable.
- **Testing**: Core kernel invariants are verified with `vitest` and `fast-check` property-based tests (PBT). Run `pnpm check` after substantial edits.
