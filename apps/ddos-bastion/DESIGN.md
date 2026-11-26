---
version: alpha
name: ddos-bastion-design
description: 3 AM Cloud NOC CRT phosphor telemetry design system for DDoS Bastion 2D side-scrolling cyber action platformer.
colors:
  bg-canvas: "#05070a"
  bg-surface: "#0b1117"
  bg-elevated: "#121b24"
  border-telemetry: "#1f3042"
  text-phosphor: "#e2f1ff"
  text-muted: "#7c94ab"
  accent-healthy: "#22d3ee"
  accent-waf: "#f59e0b"
  accent-throttle: "#38bdf8"
  danger-sla: "#ec4899"
  link-trace: "#13293d"
typography:
  display:
    fontFamily: "\"JetBrains Mono\", ui-monospace, SFMono-Regular, monospace"
    fontSize: "20px"
    fontWeight: 700
    lineHeight: "1.2"
    letterSpacing: "0.06em"
  body:
    fontFamily: "\"Inter\", system-ui, -apple-system, sans-serif"
    fontSize: "13px"
    fontWeight: 400
    lineHeight: "1.45"
    letterSpacing: "0"
  telemetry:
    fontFamily: "\"JetBrains Mono\", ui-monospace, SFMono-Regular, monospace"
    fontSize: "12px"
    fontWeight: 600
    lineHeight: "1.35"
    letterSpacing: "0.03em"
rounded:
  sm: "2px"
  md: "4px"
  lg: "6px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "12px"
  lg: "20px"
components:
  telemetry-strip:
    backgroundColor: "#0b1117"
    textColor: "#e2f1ff"
    typography: telemetry
    rounded: "4px"
    padding: "10px 14px"
    height: "48px"
  skill-action-card:
    backgroundColor: "#121b24"
    textColor: "#e2f1ff"
    typography: telemetry
    rounded: "4px"
    padding: "8px 10px"
  incident-alert:
    backgroundColor: "#ec4899"
    textColor: "#05070a"
    typography: telemetry
    rounded: "2px"
    padding: "6px 10px"
---

# DDoS Bastion Design System

## Overview

`DDoS Bastion // NOC-03` is a **2D side-scrolling cyber action platformer** (`mode: "side-scroll-2d"`) set inside a 3:00 AM Cloud Network Operations Center (NOC). The player pilots the SRE Guardian Hero across elevated server-rack platforms, double-jumping and head-stomping malicious traffic anomalies while casting and upgrading four active cloud-defense skills (`CDN`, `LIM`, `WAF`, `POOL`) from `Lv.1` to `Lv.3` to defeat the `SYN Flood Tsunami` Boss and reach the Origin Core Goal. The interface preserves high-density CRT phosphor observability terminal styling: crisp rectilinear framing, real-time telemetry traces, and functional SLA alarm states where every glow maps to cooldown, damage, integrity, or boss telemetry.

## Colors

- **Void Ground (`bg-canvas`, `#05070a`)**: Pure terminal black behind parallax NOC floorscapes so hero silhouettes, platform ledges, pickups, and projectile traces remain legible at high speed.
- **NOC Panels (`bg-surface`, `#0b1117` / `bg-elevated`, `#121b24`)**: Razor-thin `1px solid #1f3042` console panes with high information density.
- **Healthy Link Cyan (`#22d3ee`)**: `Edge CDN` dash shields, goal beacon framing, valid blueprint checks, and healthy SLA readout.
- **WAF Amber (`#f59e0b`)**: `WAF Rule Engine` pierce beams, Compute budget numerals, and `Lv.2` / `Lv.3` evolved prestige highlights.
- **Throttle Sky (`#38bdf8`)**: `Token Bucket Limiter` slow-nova shockwaves and airborne movement/jump telemetry.
- **SLA Breach Magenta (`#ec4899`)**: Critical integrity drops, invulnerability hit alerts, `SYN Flood Tsunami` boss hazards, and defeat states.

## Typography

- **Display & Telemetry (`JetBrains Mono`)**: Monospace uppercase headings (`DDOS BASTION // NOC-03`), skill hotkeys `[1]`--`[4]`, tier badges (`LV.1`--`LV.3`), and mandatory `font-variant-numeric: tabular-nums` across Compute Budget, SLA %, Run Timer, and Score.
- **Body (`Inter` / `system-ui`)**: Concise tactical descriptions of active cloud skills, platformer controls, enemy behaviors, and SRE postmortem summaries.

## Layout & Spacing

- High-density single-screen NOC action layout (`1280x720+`, responsive down to `1024x768`):
  - **Hero Telemetry Strip** (`48px` top bar): Incident ID & SRE Guardian icon, `Compute` budget, `SLA %` integrity, Zone progress, Score, Run Timer, Simulation Rate (`1x` / `HALT`, also toggled with `P` / `Esc`), **`Boss Arena Demo`** shortcut, **`Blueprint`** Lab button, Sound Toggle, and **`LAUNCH RUN`** / Restart CTA.
  - **Side-Scroll Viewport**: Full-bleed Canvas 2D platformer viewport (`devicePixelRatio`-scaled) across the 3-zone `3600x640` corridor (`Ingress Edge`, `Middleware Catwalks`, `Origin Core Boss Arena`) with smooth horizontal camera tracking, parallax NOC floorscape (`bg-noc-scene`), tiled rack platforms (`tile-rack-floor`), locked core props, 13 Compute/Heal pickups, hero sprite with jump/stomp/landing-squash/invulnerability animations, patrolling/charging/turret anomalies (SQLi turrets show a muzzle charge ring during their `350ms` windup) + Boss health bar, damage numbers on every hit with highlighted `WEAK!` / `RESIST` / `STOMP!` callouts, a `55ms` hit-stop on stomps and boss hits, `4`--`6px` / `120ms` canvas-only shake and pixel debris on defeats (both off under `prefers-reduced-motion`), and evolved `Lv.2`/`Lv.3` skill burst VFX.
  - **Threat Intel Bar** (below the viewport): `3600px` corridor progress track with player, Boss, and Origin Core markers; fixed `SYN Flood Tsunami` meter (`STANDBY` / `ENGAGED` / `PHASE 2 // SURGE` / `MITIGATED`) that only updates its fill width and text; Weak/Res chips ordered by the current Zone's threats.
  - **4-Skill Action Dock (`[1]`--`[4]`) & Upgrade Rail**: Right-rail / action dock displaying the four active cloud hero skills (`CDN` Dash Shield, `LIM` Slow Nova, `WAF` Pierce Beam, `POOL` Homing Volley), live cooldown sweep, `damageTag`, current tier (`Lv.1`..`Lv.3` evolved icon), and one-click / `Shift+[1]..[4]` **Upgrade** (`Lv.1 -> Lv.2 -> Lv.3`) actions.
  - **Live Syslog & Tactical Controls**: Real-time monospace syslog driven by `ActionEvent[]`, concise platformer control hints (`A/D` or Arrows to move, `Space/W/Up` to jump/double-jump, `1-4` to cast, `Shift+1-4` or card button to upgrade `Lv.1..Lv.3`), **Boss Arena Demo** (`JUMP_TO_BOSS`), **Live Blueprint Lab** (`<dialog>` JSON validator & hot-reload), and **3 AM SRE Postmortem** overlay with `Copy Postmortem (.md)`.

## Elevation & Depth

- Flat phosphor-on-black contrast with `1px` crisp borders, parallax depth planes on the side-scroll backdrop, and subtle Canvas scanline/grid overlays; avoid soft consumer-app blur shadows.

## Shapes

- Sharp technical bevels (`2px`--`4px` radii) echoing rack switches, terminal telemetry strips, and Grafana/CloudWatch panels.

## Components

- **Skill Action Cards (`[1]`--`[4]`)**: Show hotkey `[1]`..`[4]`, protocol code (`CDN`, `LIM`, `WAF`, `POOL`), `damageTag`, live cooldown fill, current tier (`Lv.1`--`Lv.3` evolved sprite), and `UPG` cost button (`Lv.1 -> Lv.2 -> Lv.3`). A cast during cooldown shakes the card for `220ms` with a short low pulse instead of a Syslog line or Toast; other rejections show Runbook copy mapped from the kernel `RejectionCode`.
- **Live Blueprint Lab (`<dialog>`)**: Validates inline `ActionWorldBlueprint` (`mode: "side-scroll-2d"`) JSON live via `@kiroween/flow-defense-core` and hot-reloads the running stage on **`Validate & Apply`**.
- **Boss Arena Demo**: Repositions the hero into the final `SYN Flood Tsunami` boss arena with upgraded `Lv.2`/`Lv.3` skills for instant 1-click showcase play. `?demo=boss` deep-links straight into it.
- **Run_Overlay personal best**: Victories update a per-blueprint `localStorage` record (best score, fastest clear; Boss Demo clears use a separate slot) and show a `NEW BEST!` badge; the record line is included in the copied postmortem `.md`.

## Do's and Don'ts

- **Do** keep the NOC platformer immediately playable without API keys, AWS credentials, or login forms.
- **Do** render distinct visual signatures per attack family (`Bot Scraper`, `Cache Stampede`, `SQLi Payload`, `SYN Tsunami`) and per evolved skill tier (`Lv.1`--`Lv.3`).
- **Don't** duplicate physics, stomp, cooldown, damage, or upgrade rules in UI code -- dispatch `ActionCommand` actions exclusively to `@kiroween/flow-defense-core`.
- **Don't** reuse gothic serif fonts or parchment colors from `crypt-warden`.
