---
inclusion: fileMatch
fileMatchPattern: "apps/ddos-bastion/**"
---

# DDoS Bastion App Steering

When implementing or modifying `apps/ddos-bastion`:

1. Read `apps/ddos-bastion/DESIGN.md` first and adhere strictly to its 3 AM cloud NOC / CRT phosphor terminal palette (`#05070a`, `#0b1117`, `#22d3ee`, `#f59e0b`, `#38bdf8`, `#ec4899`), `JetBrains Mono` / `Inter` typography, and side-scrolling action platformer HUD layout.
2. Read `apps/ddos-bastion/src/blueprint.json` (`mode: "side-scroll-2d"`) and run `validate_world_blueprint` / `analyze_wave_balance` via the `flow-defense-tools` MCP server (or `pnpm validate:blueprints`) before modifying platforms, physics, enemy spawns, pickups, or skill stats.
3. Frame all gameplay terms in cloud reliability/SRE action vocabulary (`Compute` budget, `SLA %` integrity, `Edge CDN` Dash Shield, `Token Bucket Limiter` Slow Nova, `WAF Rule Engine` Pierce Beam, `Elastic Worker Pool` Homing Volley, `Lv.1 -> Lv.3` skill upgrades, and `SYN Flood Tsunami` Boss), driven purely by `@kiroween/flow-defense-core`'s `side-scroll-2d` simulation API (`createActionSimulation`, `applyActionCommand`, `stepActionSimulation`).
4. Every visual effect (cooldown sweeps, dash-shield bursts, throttle slow novas, pierce beams, homing volleys, head-stomp bounces, invulnerability blinks, and `WEAK!` / `RESIST` callouts) must reflect real kernel `ActionState` and `ActionEvent` telemetry rather than decorative noise.
