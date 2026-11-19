---
inclusion: always
---

# Product Vision & Skeleton Crew Boundaries

This repository is a **Kiroween 2026** (`Skeleton Crew` category) project built around a lean, deterministic simulation kernel (`@kiroween/flow-defense-core`), a custom Kiro Power (`power/`), and two distinct cross-domain web applications generated on top of that foundation:

1. **`apps/crypt-warden`** (Consumer Halloween Tower Defense): A gothic graveyard vigil where players place sanctified defense towers to stop undead waves before they breach the crypt ward.
2. **`apps/ddos-bastion`** (3AM Cloud SRE Traffic Defense Simulator): An observability-inspired network topology defense sandbox where players deploy Edge CDN, WAF, Rate Limiter, and Elastic Worker nodes against malicious traffic surges before SLA collapses.

## Core Invariants

- **Domain separation**: `@kiroween/flow-defense-core` must never contain Halloween lore, cloud SRE jargon, DOM APIs, or Canvas calls. All domain flavor lives strictly in `apps/<slug>/DESIGN.md`, `apps/<slug>/src/blueprint.json`, and each app's `src/` presentation layer.
- **Zero-login instant play**: Both web apps must load directly into an interactive battlefield in under 3 seconds with zero auth walls, zero backend dependencies, and zero external copyrighted audio/image assets.
- **Single source of simulation truth**: UI apps must dispatch `SimulationCommand` actions to `applyCommand()` and advance time via `stepSimulation()`. Never duplicate damage, cooldown, budget, or pathing logic inside UI code.
