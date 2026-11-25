# Kiroween Flow Defense (`Skeleton Crew` Entry)

**1 Zero-DOM Kernel. 1 Kiro Power. 2 Completely Different Worlds.**

An open-source **Kiroween 2026 (`Skeleton Crew`)** submission pairing a deterministic TypeScript flow-defense simulation engine (`@kiroween/flow-defense-core`), a custom **Kiro Power** (`flow-defense-power` with stdio MCP tools & skill), completed native **Kiro Specs** (`.kiro/specs/`), and two visually & mechanically decoupled browser games sharing **zero** UI files.

![Unified Dual-World Showcase Portal](docs/screenshots/portal.png)

## Why Skeleton Crew? Architecture at a Glance

| Workspace / Folder | Role | Verification & Status |
| --- | --- | --- |
| `packages/flow-defense-core` | Zero-DOM TypeScript simulation kernel (`createSimulation`, `applyCommand`, `stepSimulation`, orthogonal pathing, blueprint validation) + `vitest` & `fast-check` PBT tests | Tested (`2` files, `9` tests; every source file `<= 250` lines, zero DOM/domain words) |
| `power/` | Portable Kiro Power (`flow-defense-power`) bundling the `summon-defense-app` skill, starter template, and zero-dependency stdio MCP server (`validate_world_blueprint`, `analyze_wave_balance`, `inspect_app_contract`) | Self-tested (`node power/scripts/self-test.mjs`) |
| `.kiro/` | Tracked Kiro `steering/`, `hooks/`, and completed native Specs (`.kiro/specs/flow-defense-apps-completion/`) | Configured, completed, & tracked in Git |
| `apps/crypt-warden` | **World #1** -- Gothic graveyard tower defense (`27` bespoke art assets: `11` spooky-cute transparent PNGs + Kiro guardian spirit, `8` Lv.2 / Lv.3 evolved tower sprites with a prestige ring and upgrade burst VFX, `3` scenery textures/props, a `14:9` hand-painted churchyard backdrop, and `4` clearable off-path 2.5D props, offscreen-cached Canvas 2D scenery layers, Canvas 2D renderer, `21` audio files (`20` CC0 SFX + `1` Gemini (Lyria) BGM loop) with a sample-first WebAudio engine, Live Blueprint Lab, Boss Demo) | Playable & verified (`0` shared UI files) |
| `apps/ddos-bastion` | **World #2** -- 3 AM Cloud NOC defense (`27` bespoke art assets: `11` cyber-cute Kiro NOC PNGs, `8` Lv.2 / Lv.3 evolved appliance sprites with a telemetry ring and upgrade burst VFX, `3` scenery textures/props, a `14:9` hand-painted NOC floorscape backdrop, and `4` clearable off-path 2.5D props, offscreen-cached server-room scenery layers, route `COV` topology probe, `20` audio files (`19` CC0 SFX + `1` Gemini (Lyria) BGM loop) with a sample-first WebAudio engine, Live Blueprint Lab, Boss Demo, 3 AM SRE Postmortem `.md` exporter) | Playable & verified (`0` shared UI files) |
| `portal/` + `scripts/` | Static Dual-World Showcase Portal bundling `/` + `./crypt-warden/` + `./ddos-bastion/` into `dist-site/` | Built (`pnpm build:site`) & verified (`HTTP 200`, zero 404s) |

## Quick Start & Commands

**Prerequisites**: Node.js `>= 22` (tested on Node `24`) + `pnpm` `10.x`.

```bash
pnpm install
pnpm check         # Typecheck (4 configs) + core/app/power tests + blueprint validation + builds
pnpm build:site    # Build both apps and assemble dist-site/ (portal + ./crypt-warden/ + ./ddos-bastion/)
pnpm preview:site  # Launch unified Showcase Portal at http://localhost:4175
```

Individual developer workflows:

```bash
pnpm test:core            # Core unit + fast-check property tests
pnpm test:apps            # Smoke, layout/pointer PBT, kernel-purity, Boss Demo & SRE Postmortem tests
pnpm test:power           # Validate power/plugin.json, mcp.json, SKILL.md & stdio MCP tools
pnpm validate:blueprints  # Validate grid connectivity & wave pressure balance for both blueprints
pnpm dev:crypt            # Crypt Warden Vite dev server at http://localhost:5173
pnpm dev:bastion          # DDoS Bastion Vite dev server at http://localhost:5174
pnpm preview:crypt        # Serve built Crypt Warden at http://localhost:4173
pnpm preview:bastion      # Serve built DDoS Bastion at http://localhost:4174
```

## Two Completely Different Worlds

| Feature | World #1: **Crypt Warden** | World #2: **DDoS Bastion // NOC-03** |
| --- | --- | --- |
| **Genre / Theme** | Gothic Midnight Graveyard Vigil | 3 AM Cloud Infrastructure NOC Defense |
| **Economy / Integrity** | `Soul` & `Crypt Ward` (`20`) | `Compute` & `SLA %` (`100`) |
| **Defense Units** | Sanctum Lantern, Frost Obelisk, Silver Ballista, Alchemical Mortar | Edge CDN Cache (`CDN`), Token Bucket Limiter (`LIM`), WAF Engine (`WAF`), Elastic Pool (`POOL`) |
| **Threat Waves & Boss** | Crypt Crawler, Mist Wraith, Bone Juggernaut, Necromancer Lich | Bot Scraper Swarm, Cache Stampede, SQLi Payload, SYN Flood Tsunami |
| **Bespoke Visuals** (54 art assets total) | 27 bespoke art assets: 11 spooky-cute unit/brand PNGs + 8 Lv.2 / Lv.3 evolved tower sprites (`tower-*-lv2` / `tower-*-lv3`, swapped in on upgrade with a rotating amber prestige ring, gilded Lv.3 halo and an upgrade burst of radiant pillar, double shockwave, 12 rising embers and a `LV.2 ↑` / `LV.3 MAX!` label, static under reduced motion) + 3 scenery textures/props (`tile-ground`, `tile-path`, `prop-spawn-gate`) + a 14:9 hand-painted scenic backdrop (`bg-cemetery-scene`) + 4 clearable off-path 2.5D props (`scenery-gnarled-tree`, `scenery-pumpkin-patch`, `scenery-ruin-pillar`, `scenery-moss-boulders`) on an offscreen-cached scenery layer with carved stone curbs & twilight fireflies + spectral mist + Kiro shrine ward | 27 bespoke art assets: 11 cyber-cute NOC unit/brand PNGs + 8 Lv.2 / Lv.3 evolved appliance sprites (`node-*-lv2` / `node-*-lv3`, swapped in on upgrade with a cyan-gold telemetry ring, gilded Lv.3 halo and an upgrade burst of radiant pillar, double shockwave, 12 rising hex-shards and a `TIER 2 ↑` / `TIER 3 MAX` label, static under reduced motion) + 3 scenery textures/props (`tile-rack-floor`, `prop-ingress-port`, `prop-junction-hub`) + a 14:9 hand-painted scenic backdrop (`bg-noc-scene`) + 4 clearable off-path 2.5D props (`scenery-server-rack`, `scenery-cooling-pod`, `scenery-cable-bay`, `scenery-ops-console`) on an offscreen-cached scenery layer with raised server-room coordinates & fiber-optic bus conduits + live packet-dash link traces + dual Kiro origin pods |
| **Audio** (41 `.mp3` files: 39 CC0 1.0 Foley SFX + 2 Google Gemini (Lyria) instrumental BGM loops) | `21` `.mp3` files: `20` CC0 mastered SFX (placement, `4` tower fire cues with `2` variants each, a `chill` shimmer layered over any slowing tower, upgrade, sell, `2` elimination variants, wave start/clear, leak, victory, defeat) + looping `bgm-cemetery.mp3` (*Vigil at the Iron Gate*, Gemini (Lyria), `36.00 s` at `80 BPM`) | `20` `.mp3` files: `19` CC0 mastered SFX (placement, `4` appliance fire cues with `2` variants each, upgrade, sell, `2` elimination variants, wave start/clear, leak, victory, defeat) + looping `bgm-noc.mp3` (*The 3 AM Perimeter*, Gemini (Lyria), `38.40 s` at `100 BPM`) |
| **Signature Tooling** | Next-Wave Intel bar + `WEAK!`/`RESIST` callouts + Live Blueprint Lab | Route `COV` probe + `WEAK!`/`RESIST` + 3 AM SRE Postmortem & `Copy Postmortem (.md)` |

### Crypt Warden -- Boss Wave 5 Combat

![Crypt Warden Boss Wave 5 Demo](docs/screenshots/crypt-warden.png)

### DDoS Bastion -- Boss Wave 5 Combat

![DDoS Bastion Boss Wave 5 Demo](docs/screenshots/ddos-bastion.png)

## Judge Interactive Highlights (No Login Required)

1. **Try Boss Wave 5 in 1 Click**: Click **`Blueprint`** in either game's top bar and choose **`Play Boss Wave 5 Demo`**. It loads a validated showcase Blueprint, deploys all four defense types on valid tactical cells, and immediately starts combat against the **Necromancer Lich** or **SYN Flood Tsunami**.
2. **Edit Live Blueprint JSON**: Inside **`Blueprint`**, tweak `startingBudget`, enemy speed, tower damage, or wave spawns live. Every keystroke runs `@kiroween/flow-defense-core` `validateBlueprint()`; invalid edits block submission with exact issue paths, and **`Validate & Apply`** hot-reloads the running game without restarting the server.
3. **Read the Battlefield**: Check the bottom **Next-Wave Intel** bar for upcoming wave composition, sprite previews, and `Weak:` / `Res:` damage-tag counters, and watch live **hit-flash**, **reduced-motion-safe breach shake**, and **`WEAK!` / `RESIST`** callouts during engagements.
4. **Export a 3 AM SRE Postmortem**: Finish any run in **DDoS Bastion** to get a generated incident postmortem (`INC-XXXX`, PagerDuty SLA summary, Incident Duration, Compute invested, MVP appliance) with 1-click **`Copy Postmortem (.md)`**.

Visuals, responsive layouts (`1280x720` & `1024x768`), and manual sound checks are tracked in [`docs/MANUAL_QA.md`](./docs/MANUAL_QA.md).

## Audio Engine & Credits

Both worlds play **real Foley SFX and a seamless looping BGM** through a sample-first WebAudio engine (`apps/<slug>/src/audio-sampler.ts`, manifest in `audio-samples.ts`). Samples are fetched and decoded after the first click or key press. Each cue rotates round-robin between its variants with randomized pitch, stereo pan by grid column, a light reverb send, per-cue rate limits, and BGM ducking on leaks and endings. The original procedural synthesizer (`audio-voices.ts`) stays as a zero-latency fallback while samples decode and whenever decoding fails.

- **Custom music**: drop a seamless loop over `apps/crypt-warden/src/assets/audio/bgm-cemetery.mp3` or `apps/ddos-bastion/src/assets/audio/bgm-noc.mp3` and rebuild.
- **Audio credits**: the `41` bundled `.mp3` files (`21` for Crypt Warden, `20` for DDoS Bastion) are `39` CC0 1.0 Foley SFX plus `2` Google Gemini (Lyria) instrumental BGM loops. The `39` SFX are edited and normalized with `ffmpeg` from CC0 1.0 originals on OpenGameArt (including Kenney packs) and need no attribution. The `2` loops (`bgm-cemetery.mp3` *Vigil at the Iron Gate*, `bgm-noc.mp3` *The 3 AM Perimeter*) are bespoke instrumentals generated with Google Gemini (Lyria), then edited, beat-locked, and crossfaded with `ffmpeg`. Google claims no ownership in generated outputs under the [Google Terms of Service](https://policies.google.com/terms), and the project authors distribute these two tracks with the MIT-licensed build, subject to those Terms and the [Generative AI Prohibited Use Policy](https://policies.google.com/terms/generative-ai/use-policy). They carry SynthID watermarks and are **not** CC0 (pure AI output may also lack independent copyright protection in some jurisdictions). Forks and commercial redistributors must comply with Google's Terms and Prohibited Use Policy, or replace both files with their own CC0 or separately licensed loops. Every file's source, origin, and license is listed in [docs/AUDIO_CREDITS.md](./docs/AUDIO_CREDITS.md).

## Installing & Reusing the Kiro Power

1. Open this repository in **Kiro IDE** (`.kiro/steering/*.md`, `.kiro/hooks/*.json`, and `.kiro/specs/` load automatically).
2. Open the **Powers** panel -> **Add Custom Power** -> **Import power from a folder** and select `./power`.
3. See [`docs/KIRO_PLAYBOOK.md`](./docs/KIRO_PLAYBOOK.md) for the exact Kiro Spec prompts used to summon decoupled worlds onto `@kiroween/flow-defense-core`.

## License

MIT -- see [`LICENSE`](./LICENSE).
