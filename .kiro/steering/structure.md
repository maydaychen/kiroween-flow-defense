---
inclusion: always
---

# Workspace Structure & Contribution Hygiene

## Directory Map

- `.kiro/`: Tracked Kiro steering, hooks, and native specs created inside Kiro IDE. **NEVER add `.kiro/` or any subfolder to `.gitignore`.**
- `packages/flow-defense-core/`: Zero-DOM deterministic simulation kernel (`src/*.ts`, strictly <= 250 lines per source file) + unit & `fast-check` PBT tests (`tests/`).
- `power/`: Portable Kiro Power (`plugin.json`, `mcp.json`, zero-dependency stdio MCP tools in `scripts/`, and `skills/summon-defense-app/`).
- `apps/crypt-warden/`: Independent Vite + TypeScript app #1 (Gothic Tower Defense) with its own `DESIGN.md` and `src/blueprint.json`.
- `apps/ddos-bastion/`: Independent Vite + TypeScript app #2 (Cloud SRE Defense Simulator) with its own `DESIGN.md` and `src/blueprint.json`.
- `docs/`: Playbooks and developer notes (`KIRO_PLAYBOOK.md`).

## Verification Commands

- Full workspace gate: `pnpm check`
- Kernel unit + PBT tests: `pnpm test:core`
- Power manifest + MCP stdio end-to-end test: `pnpm test:power`
- Blueprint schema + wave balance validation: `pnpm validate:blueprints`
- Dev servers: `pnpm dev:crypt` and `pnpm dev:bastion`

## File Discipline

- Keep individual TypeScript/JavaScript source modules concise (< 500 lines; < 250 lines inside `packages/flow-defense-core/src/`).
- Never commit secrets, personal local paths, tokens, or `.env` files.
