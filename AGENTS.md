# Kiroween Flow Defense -- Project Guide

## Positioning

`kiroween-flow-defense` is a **Kiroween 2026** (`Skeleton Crew` category) monorepo built around a zero-DOM **dual-genre simulation kernel** (`@kiroween/flow-defense-core`), a custom Kiro Power (`power/`), `@kiro-cli/steering` (`.kiro/steering/`), and two independent domain web apps of completely different genres (`apps/crypt-warden` and `apps/ddos-bastion`).

## Repository Layout

- `.kiro/`: Tracked Kiro steering docs (`steering/*.md` for `@kiro-cli/steering`), workspace hooks (`hooks/*.json`), and native Kiro specs. **Never add `.kiro/` or any subfolder to `.gitignore`.**
- `packages/flow-defense-core/`: Pure TypeScript dual-genre simulation kernel (`src/*.ts`, <= 250 lines/file) supporting `grid-flow` tower defense and `side-scroll-2d` action platformers, verified by `vitest` + `fast-check` property-based tests (`tests/`).
- `power/`: Zero-dependency Agent Plugins Power (`plugin.json`, `mcp.json`, dual-mode stdio MCP tools and balance scripts in `scripts/`, and `skills/summon-defense-app/`).
- `apps/crypt-warden/`: Independent Vite + TypeScript app #1 (World #1: Gothic graveyard tower defense, `mode="grid-flow"`) with its own `DESIGN.md`, `src/blueprint.json`, `27` bespoke art assets, and `21` audio files.
- `apps/ddos-bastion/`: Independent Vite + TypeScript app #2 (World #2: 3 AM Cloud NOC 2D side-scrolling cyber action platformer, `mode="side-scroll-2d"`, where `CDN`/`LIM`/`WAF`/`POOL` are active, upgradable `Lv.1->Lv.3` hero skills) with its own `DESIGN.md`, `src/blueprint.json`, `27` bespoke art assets, and `20` audio files.
- `portal/` + `scripts/`: Unified static Showcase Portal (`pnpm build:site` -> `dist-site/`).
- `docs/`: Developer playbooks (`KIRO_PLAYBOOK.md`), `MANUAL_QA.md`, and `AUDIO_CREDITS.md`.

## Verification & Workflow Commands

- Full workspace check: `pnpm check`
- Kernel build & typecheck: `pnpm typecheck`
- Core unit + PBT suite: `pnpm test:core`
- App unit + smoke + asset + purity suite: `pnpm test:apps`
- Power manifest + dual-mode MCP stdio end-to-end self-test: `pnpm test:power`
- Dual-mode blueprint validation & balance analysis: `pnpm validate:blueprints`
- App dev servers: `pnpm dev:crypt` and `pnpm dev:bastion`
- Unified showcase build & preview: `pnpm build:site` and `pnpm preview:site`

## Engineering Boundaries & Red Lines

1. **Kernel purity**: Never import DOM APIs, Canvas, or domain-specific copy into `packages/flow-defense-core`. Every `.ts` file in `packages/flow-defense-core/src/` must remain `<= 250` lines.
2. **Power portability**: Scripts inside `power/scripts/` must use Node.js built-in modules only so the Power runs directly after GitHub installation without external packages.
3. **Design separation**: Every `apps/<slug>` edit must follow that app's local `DESIGN.md` tokens and validated `src/blueprint.json`, with zero cross-app UI imports.
4. **Public repository hygiene**: Never commit secrets, `.env` files, personal machine paths, or private credentials.
5. **Commit conventions**: Use Conventional Commits with Chinese subject lines (`feat(core): ...`, `feat(power): ...`, `docs(repo): ...`) and no `Co-Authored-By` trailers.
