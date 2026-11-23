# Kiroween Flow Defense (`Skeleton Crew` Entry)

A lean, deterministic flow-defense kernel, a custom **Kiro Power**, and two structurally decoupled web applications built on top of the same simulation core for **Kiroween 2026** (`Skeleton Crew` category).

## Architecture Overview

| Workspace / Folder | Role | Current Status |
| --- | --- | --- |
| `packages/flow-defense-core` | Zero-DOM TypeScript simulation kernel (`createSimulation`, `applyCommand`, `stepSimulation`, orthogonal pathing, blueprint validation) + `vitest` & `fast-check` PBT tests | Implemented & tested |
| `power/` | Portable Kiro Power (`flow-defense-power`) bundling `summon-defense-app` skill, starter template, and a zero-dependency stdio MCP server (`validate_world_blueprint`, `analyze_wave_balance`, `inspect_app_contract`) | Implemented & self-tested |
| `.kiro/` | Tracked Kiro `steering/` and `hooks/` rules (`.kiro/specs/` is intentionally left for native Kiro IDE spec runs) | Configured & tracked |
| `apps/crypt-warden` | App #1 -- Gothic graveyard tower defense (`DESIGN.md` + validated 5-wave `blueprint.json` + Canvas 2D battlefield, HUD, and WebAudio SFX) | Playable game |
| `apps/ddos-bastion` | App #2 -- 3 AM Cloud NOC DDoS mitigation simulator (`DESIGN.md` + validated 5-wave `blueprint.json` + Canvas 2D battlefield, HUD, and WebAudio SFX) | Playable game |

## Prerequisites

- Node.js `>= 22` (tested on Node `24`)
- `pnpm` `10.x`

## Quick Start

```bash
pnpm install
pnpm check
```

Commands:

```bash
pnpm check                # Full gate: typecheck, core + app + power tests, blueprint validation, builds
pnpm test:core            # Run @kiroween/flow-defense-core unit & fast-check PBT tests
pnpm test:apps            # Run app smoke, layout, and game tests against both Blueprints
pnpm test:power           # Validate power/plugin.json, mcp.json, SKILL.md & stdio MCP tools
pnpm validate:blueprints  # Validate grid connectivity & wave balance for both apps
pnpm dev:crypt            # Crypt Warden dev server at http://localhost:5173
pnpm dev:bastion          # DDoS Bastion dev server at http://localhost:5174
pnpm preview:crypt        # Serve the built Crypt Warden at http://localhost:4173 (run pnpm build first)
pnpm preview:bastion      # Serve the built DDoS Bastion at http://localhost:4174 (run pnpm build first)
```

## The Games

Both apps load straight into a playable 14x9 battlefield. They need no login, backend, or external assets, and they play five waves from a validated Blueprint. All simulation runs in `@kiroween/flow-defense-core`. The apps only draw the state and send commands.

### Crypt Warden

A gothic graveyard vigil. Place sanctified towers (Sanctum Lantern, Frost Obelisk, Silver Ballista, Alchemical Mortar) to stop the undead before they breach the Crypt Ward. Soul is the currency.

- **Hotkeys**: `[1]`-`[4]` arm the matching tower for placement. `Escape` clears the armed tower and the selection.
- **Start a wave**: `Start Vigil Wave`.
- **Targeting modes**: `first`, `strongest`, `closest`, set per tower in the inspector.
- **Upgrades**: `Empower` raises a selected tower one level at the Kernel's upgrade cost, up to its maximum level.
- **Selling**: `Dismantle` refunds 70% of the Soul invested in the tower, rounded down.
- **Speeds**: `1x`, `2x`, `Pause`.
- **Mute toggle**: top bar, `sound on` / `muted`. Sound is synthesized with WebAudio and starts after your first click or key press.
- **Run_Overlay**: when the run ends, a `Victory` or `Defeat` overlay shows the score, Crypt Ward, waves cleared, and eliminations, with `Keep Vigil Again` to restart.

### DDoS Bastion

A 3 AM cloud NOC. Deploy Edge CDN Cache (`CDN`), Token Bucket Limiter (`LIM`), WAF Rule Engine (`WAF`), and Elastic Worker Pool (`POOL`) against traffic surges before the SLA collapses. Compute is the currency.

- **Hotkeys**: `[1]`-`[4]` arm the matching device for placement. `Escape` clears the armed device and the selection.
- **Start a wave**: `TRIGGER TRAFFIC SURGE`.
- **Targeting modes**: `first`, `strongest`, `closest`, set per device in the telemetry inspector.
- **Upgrades**: `Upgrade` raises a selected device one level at the Kernel's upgrade cost, up to its maximum level.
- **Selling**: `Decommission` refunds 70% of the Compute invested in the device, rounded down.
- **Speeds**: `1x`, `2x`, `HALT`.
- **Mute toggle**: top bar, `sound on` / `muted`. Sound is synthesized with WebAudio and starts after your first click or key press.
- **Run_Overlay**: when the run ends, an `INCIDENT RESOLVED` or `SLA BREACHED` overlay shows the score, SLA, waves cleared, and eliminations, with `RETRY INCIDENT` to restart.

Visuals and sound are checked by hand with [`docs/MANUAL_QA.md`](./docs/MANUAL_QA.md).

## Installing the Kiro Power Locally

1. Open this repository in **Kiro IDE**.
2. Open the **Powers** panel -> **Add Custom Power** -> **Import power from a folder** and select `./power`.
3. Follow `docs/KIRO_PLAYBOOK.md` to summon or extend the Canvas 2D battlefields and WebAudio SFX for `apps/crypt-warden` and `apps/ddos-bastion` via native Kiro Specs.

## License

MIT -- see [`LICENSE`](./LICENSE).
