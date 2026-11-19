---
version: alpha
name: crypt-warden-design
description: Gothic nocturnal graveyard vigil design system for Crypt Warden tower defense.
colors:
  bg-canvas: "#0a0d12"
  bg-surface: "#121721"
  bg-elevated: "#1a2230"
  border-stone: "#2a3548"
  text-parchment: "#e8e3d5"
  text-ash: "#94a0b8"
  accent-lantern: "#f59e0b"
  accent-spectral: "#34d399"
  accent-frost: "#60a5fa"
  danger-blood: "#ef4444"
  route-earth: "#1e2430"
typography:
  display:
    fontFamily: "\"Cinzel\", \"Palatino Linotype\", Georgia, serif"
    fontSize: "24px"
    fontWeight: 700
    lineHeight: "1.2"
    letterSpacing: "0.04em"
  body:
    fontFamily: "system-ui, -apple-system, \"Segoe UI\", sans-serif"
    fontSize: "14px"
    fontWeight: 400
    lineHeight: "1.5"
    letterSpacing: "0"
  telemetry:
    fontFamily: "\"JetBrains Mono\", ui-monospace, SFMono-Regular, monospace"
    fontSize: "13px"
    fontWeight: 600
    lineHeight: "1.4"
    letterSpacing: "0.02em"
rounded:
  sm: "4px"
  md: "8px"
  lg: "12px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "16px"
  lg: "24px"
components:
  hud-bar:
    backgroundColor: "#121721"
    textColor: "#e8e3d5"
    typography: telemetry
    rounded: "8px"
    padding: "12px 16px"
    height: "52px"
  tower-card:
    backgroundColor: "#1a2230"
    textColor: "#e8e3d5"
    typography: body
    rounded: "8px"
    padding: "12px"
  danger-button:
    backgroundColor: "#ef4444"
    textColor: "#0a0d12"
    typography: telemetry
    rounded: "6px"
    padding: "8px 12px"
---

# Crypt Warden Design System

## Overview

`Crypt Warden` adopts a nocturnal gothic graveyard vigil aesthetic inspired by classic hand-crafted Flash tower defense titles (*Kingdom Rush*, *Cursed Treasure*) elevated with crisp dark-mode contrast. Spooky visual elements must never exist purely as Halloween stickers: lantern glow encodes attack radius, spectral mist indicates slowed enemies, and crypt ward runes pulse only when integrity drops.

## Colors

- **Primary Ground (`bg-canvas`, `#0a0d12`)**: Deep obsidian slate behind the battlefield canvas so consecrated projectiles and spectral monsters pop effortlessly.
- **Stone Panels (`bg-surface`, `#121721` / `bg-elevated`, `#1a2230`)**: Chiseled dark slate HUD containers separated by `1px solid #2a3548` borders rather than heavy blur shadows.
- **Sanctum Amber (`#f59e0b`)**: Primary interactive CTA ("Start Vigil Wave"), Soul budget currency, and Sanctum Lantern accents.
- **Spectral Emerald (`#34d399`)**: Valid placement highlights, wave-clear confirmation, and undead aura indicators.
- **Frost Sapphire (`#60a5fa`)**: Chill/slow status bars and Frost Obelisk shockwaves.
- **Blood Crimson (`#ef4444`)**: Invalid placement overlays, breach alerts, and dismantle/sell actions.

## Typography

- **Display (`Cinzel` / Georgia Serif)**: Used exclusively for the game title, wave banners, and Victory/Defeat seals.
- **Body (`system-ui`)**: Concise descriptions in tower tooltips and event feed entries.
- **Tabular Telemetry (`JetBrains Mono`)**: Mandatory `font-variant-numeric: tabular-nums` on Soul count, Ward HP, wave counters, DPS, and upgrade costs so ticking numbers never jitter.

## Layout & Spacing

- Single-viewport non-scrolling layout on desktop (`1280x720+`):
  - **Top HUD Strip** (`52px`): Title badge, Soul budget, Crypt Ward integrity, Wave progress, Speed (`1x` / `2x` / `Pause`), Mute toggle, and primary "Start Wave" button.
  - **Center Battlefield Canvas**: Takes ~72% width, maintaining exact aspect ratio of the `14x9` grid.
  - **Right Command Rail** (`300px`--`340px`): Tower build dock (`1`--`4` hotkeys), selected tower inspector (targeting priority, upgrade, 70% refund sell), and compact combat chronicle ticker.

## Elevation & Depth

- Rely on layered slate luminance steps (`#0a0d12` -> `#121721` -> `#1a2230`) plus subtle radial lantern lighting on the Canvas rather than multi-layer CSS box shadows.

## Shapes

- Angular carved stone silhouette (`4px`--`8px` corners) with crisp `1px` inset highlights on active build cards.

## Components

- **Tower Build Cards**: Display keybind badge (`[1]`..`[4]`), tower sigil, Soul cost, `damageTag`, and one-line tactical role; dim automatically when Soul budget is insufficient.
- **Canvas Placement Ghost**: Hovering a buildable cell draws a translucent tower preview plus a dashed range ring (`range * tileSize`); hovering a route or gravestones turns the footprint crimson.

## Do's and Don'ts

- **Do** keep HUD concise and readable at 3-second glance distance for judges and demo recordings.
- **Do** synthesize procedural WebAudio chimes/thuds on placement, firing, and breaches.
- **Don't** gate gameplay behind login screens, prose walls, or unrequested SaaS sidebars.
- **Don't** use neon cyberpunk cyan/magenta here (reserved for `ddos-bastion`).
