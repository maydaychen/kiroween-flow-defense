---
inclusion: always
---

# Workspace Structure & Contribution Hygiene

## Directory Map

- `.kiro/`: Tracked Kiro steering, hooks, and native specs created inside Kiro IDE (`specs/flow-defense-apps-completion/`, `specs/ddos-bastion-platformer/`). **NEVER add `.kiro/` or any subfolder to `.gitignore`.**
- `packages/flow-defense-core/`: Zero-DOM deterministic dual-genre simulation kernel (`grid-flow` tower defense + `side-scroll-2d` action platformer; `src/*.ts`, strictly <= 250 lines per source file) + unit & `fast-check` PBT tests (`tests/`).
- `power/`: Portable Kiro Power (`plugin.json`, `mcp.json`, `skills/summon-defense-app/` with `templates/blueprint.template.json` and `templates/action-blueprint.template.json`) and zero-dependency stdio MCP tools in `scripts/`:
  - `mcp-server.mjs`: stdio MCP server (`validate_world_blueprint`, `analyze_wave_balance`, `inspect_app_contract`).
  - `validate-blueprint.mjs`: `grid-flow` validation + balance, mode dispatch, and the `pnpm validate:blueprints` CLI.
  - `validate-action.mjs`: `side-scroll-2d` validation + balance (kept in parity with the kernel's `validateActionBlueprint`).
  - `validate-shared.mjs`: shared predicates. `self-test.mjs`: manifest + MCP end-to-end self-test.
- `apps/crypt-warden/`: Independent Vite + TypeScript app #1 (Gothic graveyard grid tower defense, `mode: "grid-flow"`) with its own `DESIGN.md` and `src/blueprint.json`.
- `apps/ddos-bastion/`: Independent Vite + TypeScript app #2 (3 AM Cloud NOC 2D side-scrolling cyber action platformer, `mode: "side-scroll-2d"`) with its own `DESIGN.md` and `src/blueprint.json`.
- `tests/apps/`: App unit, smoke, scripted playthrough, kernel-purity, asset, and core-vs-Power validator parity tests.
- `portal/` + `scripts/`: Unified static Showcase Portal (`pnpm build:site` -> `dist-site/`).
- `docs/`: Playbooks and developer notes (`KIRO_PLAYBOOK.md`, `MANUAL_QA.md`, `AUDIO_CREDITS.md`).

## Verification Commands

- Full workspace gate: `pnpm check`
- Kernel unit + PBT tests: `pnpm test:core`
- App tests (including the scripted DDoS Bastion playthrough and validator parity): `pnpm test:apps`
- Power manifest + MCP stdio end-to-end test: `pnpm test:power`
- Dual-mode blueprint schema + balance validation: `pnpm validate:blueprints`
- Dev servers: `pnpm dev:crypt` and `pnpm dev:bastion`

## File Discipline

- Keep individual TypeScript/JavaScript source modules concise (< 500 lines; <= 250 lines inside `packages/flow-defense-core/src/`; < 500 lines for every `power/scripts/*.mjs`, which use Node.js built-in modules only).
- Any rule added to the kernel's `validateActionBlueprint` must be mirrored in `power/scripts/validate-action.mjs` (enforced by `tests/apps/power-parity.test.ts`).
- Never commit secrets, personal local paths, tokens, or `.env` files.
