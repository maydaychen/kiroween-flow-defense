---
inclusion: always
---

# Product Vision & Skeleton Crew Boundaries

This repository is a **Kiroween 2026** (`Skeleton Crew` category) project built around a lean, zero-DOM **dual-genre simulation kernel** (`@kiroween/flow-defense-core`), a dual-mode custom Kiro Power (`flow-defense-power` in `power/`), and `@kiro-cli/steering` (`.kiro/steering/`) powering **two completely different game genres** that share zero UI files:

1. **`apps/crypt-warden`** (World #1 -- Gothic Graveyard Tower Defense, `mode: "grid-flow"`): A tactical 14x9 cemetery vigil where players place and evolve sanctified defense towers (`Lv.1` -> `Lv.3`) to stop undead waves before they breach the crypt ward.
2. **`apps/ddos-bastion`** (World #2 -- 2D Side-Scrolling Cyber Action Platformer, `mode: "side-scroll-2d"`): A Mario-style 3:00 AM Cloud NOC action platformer where players run, double-jump, head-stomp traffic anomalies, collect pickups, and cast/upgrade four cloud service hero skills (`CDN`, `LIM`, `WAF`, `POOL` from `Lv.1` to `Lv.3`) to defeat the `SYN Flood Tsunami` Boss and reach the Origin Core Goal.

## Core Invariants

- **Domain & presentation separation**: `@kiroween/flow-defense-core` must never contain Halloween lore, cloud SRE jargon, DOM APIs, or Canvas calls. All domain flavor lives strictly in `apps/<slug>/DESIGN.md`, `apps/<slug>/src/blueprint.json`, and each app's `src/` presentation layer.
- **Zero-login instant play**: Both web apps must boot straight into playable gameplay in under 3 seconds with zero auth walls and zero backend dependencies, backed by `54` bespoke art assets (`27` per world) and `41` local audio files (`39` CC0 1.0 Foley SFX + `2` Gemini Lyria BGM loops with procedural WebAudio fallback).
- **Single source of simulation truth**: UI apps must dispatch `SimulationCommand` (`grid-flow`) or `ActionCommand` (`side-scroll-2d`) actions to the kernel and advance time via `stepSimulation()` / `stepActionSimulation()`. Never duplicate physics, pathing, damage, cooldown, or budget math inside UI code.
