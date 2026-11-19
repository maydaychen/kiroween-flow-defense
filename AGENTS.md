# Kiroween Flow Defense -- Project Guide

## Positioning

`kiroween-flow-defense` is a **Kiroween 2026** (`Skeleton Crew` category) monorepo built around a zero-DOM deterministic flow-defense kernel (`@kiroween/flow-defense-core`), a custom Kiro Power (`power/`), and two independent domain web apps (`apps/crypt-warden` and `apps/ddos-bastion`).

## Repository Layout

- `.kiro/`: Tracked Kiro steering docs (`steering/*.md`), workspace hooks (`hooks/*.json`), and native Kiro specs. **Never add `.kiro/` or any subfolder to `.gitignore`.**
- `packages/flow-defense-core/`: Pure TypeScript simulation kernel (`src/*.ts`, <= 250 lines/file) and `vitest` + `fast-check` property-based tests (`tests/`).
- `power/`: Zero-dependency Agent Plugins Power (`plugin.json`, `mcp.json`, stdio MCP tools and balance scripts in `scripts/`, and `skills/summon-defense-app/`).
- `apps/crypt-warden/`: Independent Vite + TypeScript app #1 (Gothic cemetery tower defense) with its own `DESIGN.md` and `src/blueprint.json`.
- `apps/ddos-bastion/`: Independent Vite + TypeScript app #2 (3 AM cloud NOC traffic defense simulator) with its own `DESIGN.md` and `src/blueprint.json`.
- `docs/`: Developer playbooks (`KIRO_PLAYBOOK.md`).

## Verification & Workflow Commands

- Full workspace check: `pnpm check`
- Kernel build & typecheck: `pnpm typecheck`
- Core unit + PBT suite: `pnpm test:core`
- Power manifest + MCP stdio end-to-end self-test: `pnpm test:power`
- Blueprint geometry + wave balance validation: `pnpm validate:blueprints`
- App dev servers: `pnpm dev:crypt` and `pnpm dev:bastion`

## Engineering Boundaries & Red Lines

1. **Kernel purity**: Never import DOM APIs, Canvas, or domain-specific copy into `packages/flow-defense-core`.
2. **Power portability**: Scripts inside `power/scripts/` must use Node.js built-in modules only so the Power runs directly after GitHub installation without external packages.
3. **Design separation**: Every `apps/<slug>` edit must follow that app's local `DESIGN.md` tokens and validated `src/blueprint.json`.
4. **Public repository hygiene**: Never commit secrets, `.env` files, personal machine paths, or private credentials.
5. **Commit conventions**: Use Conventional Commits with Chinese subject lines (`feat(core): ...`, `feat(power): ...`, `docs(repo): ...`) and no `Co-Authored-By` trailers.
