---
version: alpha
name: ddos-bastion-design
description: 3 AM Cloud NOC CRT phosphor telemetry design system for DDoS Bastion SRE traffic defense simulator.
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
  node-module:
    backgroundColor: "#121b24"
    textColor: "#e2f1ff"
    typography: telemetry
    rounded: "4px"
    padding: "10px"
  incident-alert:
    backgroundColor: "#ec4899"
    textColor: "#05070a"
    typography: telemetry
    rounded: "2px"
    padding: "6px 10px"
---

# DDoS Bastion Design System

## Overview

`DDoS Bastion` simulates a 3:00 AM Cloud Network Operations Center (NOC) mitigating live malicious traffic surges. The interface is styled after high-density CRT phosphor observability terminals: crisp rectilinear gridlines, sub-pixel packet flow traces, and functional SLA alarm states where every glow maps to real throughput, latency, or breach telemetry.

## Colors

- **Void Ground (`bg-canvas`, `#05070a`)**: Pure terminal black behind topology links so animated ingress packet streams remain legible under load.
- **NOC Panels (`bg-surface`, `#0b1117` / `bg-elevated`, `#121b24`)**: Razor-thin `1px solid #1f3042` console panes with high information density.
- **Healthy Link Cyan (`#22d3ee`)**: Normal Edge CDN mitigation beams, valid deployment slots, and healthy SLA readout.
- **WAF Amber (`#f59e0b`)**: Deep packet inspection spikes and active rule triggers.
- **Throttle Sky (`#38bdf8`)**: Token-bucket rate-limit slow zones along ingress pipelines.
- **SLA Breach Magenta (`#ec4899`)**: Critical integrity drops, SYN flood saturation alerts, and decommission/sell triggers.

## Typography

- **Display & Telemetry (`JetBrains Mono`)**: Monospace uppercase headings (`DDOS BASTION // NOC-03`), IP-style status tags, and mandatory `font-variant-numeric: tabular-nums` across Compute Budget, SLA %, and incident counters.
- **Body (`Inter` / `system-ui`)**: Concise tactical descriptions of defense appliances and anomaly types.

## Layout & Spacing

- High-density single-screen NOC layout (`1280x720+`):
  - **Top Telemetry Strip** (`48px`): Incident ID, Compute Budget, SLA %, Wave / Anomaly Stage, Simulation Rate (`1x` / `2x` / `HALT`), Sound Toggle, and `"TRIGGER TRAFFIC SURGE"` button.
  - **Center Topology Canvas**: `14x9` rack-grid showing dual ingress lines converging onto the core origin cluster.
  - **Right Runbook Rail** (`300px`--`340px`): Appliance deployment dock (`[1]`--`[4]`), selected node telemetry & targeting policy (`first` / `strongest` / `closest`), upgrade/decommission actions, and live syslog incident stream.

## Elevation & Depth

- Flat phosphor-on-black contrast with `1px` crisp borders and subtle Canvas scanline/grid overlays; avoid soft consumer-app blur shadows.

## Shapes

- Sharp technical bevels (`2px`--`4px` radii) echoing rack switches and Grafana/CloudWatch terminal panels.

## Components

- **Appliance Cards**: Show hotkey `[1]`..`[4]`, short protocol code (`CDN`, `LIM`, `WAF`, `POOL`), Compute cost, `damageTag`, and throughput role.
- **Topology Hover Probe**: Hovering a grid slot renders deployment footprint, range radius ring, and ingress coverage intersection count.

## Do's and Don'ts

- **Do** keep the NOC terminal immediately playable without API keys, AWS credentials, or login forms.
- **Do** render distinct visual signatures per attack family (`Bot Scraper`, `Cache Stampede`, `SQLi Payload`, `SYN Tsunami`).
- **Don't** reuse gothic serif fonts or parchment colors from `crypt-warden`.
