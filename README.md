# Kiroween Flow Defense (`Skeleton Crew` Entry)

A lean, deterministic flow-defense kernel, a custom **Kiro Power**, and two structurally decoupled web applications built on top of the same simulation core for **Kiroween 2026** (`Skeleton Crew` category).

## Architecture Overview

| Workspace / Folder | Role | Current Status |
| --- | --- | --- |
| `packages/flow-defense-core` | Zero-DOM TypeScript simulation kernel (`createSimulation`, `applyCommand`, `stepSimulation`, orthogonal pathing, blueprint validation) + `vitest` & `fast-check` PBT tests | Implemented & tested |
| `power/` | Portable Kiro Power (`flow-defense-power`) bundling `summon-defense-app` skill, starter template, and a zero-dependency stdio MCP server (`validate_world_blueprint`, `analyze_wave_balance`, `inspect_app_contract`) | Implemented & self-tested |
| `.kiro/` | Tracked Kiro `steering/` and `hooks/` rules (`.kiro/specs/` is intentionally left for native Kiro IDE spec runs) | Configured & tracked |
| `apps/crypt-warden` | App #1 -- Gothic graveyard tower defense (`DESIGN.md` + validated 5-wave `blueprint.json` + Vite core-linked shell) | Contract & shell ready for UI spec generation |
| `apps/ddos-bastion` | App #2 -- 3 AM Cloud NOC DDoS mitigation simulator (`DESIGN.md` + validated 5-wave `blueprint.json` + Vite core-linked shell) | Contract & shell ready for UI spec generation |

## Prerequisites

- Node.js `>= 22` (tested on Node `24`)
- `pnpm` `10.x`

## Quick Start

```bash
pnpm install
pnpm check
```

Individual commands:

```bash
pnpm test:core            # Run @kiroween/flow-defense-core unit & fast-check PBT tests
pnpm test:power           # Validate power/plugin.json, mcp.json, SKILL.md & stdio MCP tools
pnpm validate:blueprints  # Validate grid connectivity & wave balance for both apps
pnpm dev:crypt            # Start apps/crypt-warden dev server (port 5173)
pnpm dev:bastion          # Start apps/ddos-bastion dev server (port 5174)
```

## Installing the Kiro Power Locally

1. Open this repository in **Kiro IDE**.
2. Open the **Powers** panel -> **Add Custom Power** -> **Import power from a folder** and select `./power`.
3. Follow `docs/KIRO_PLAYBOOK.md` to summon the interactive Canvas 2D battlefields and WebAudio SFX for both `apps/crypt-warden` and `apps/ddos-bastion` via native Kiro Specs.

## License

MIT -- see [`LICENSE`](./LICENSE).
