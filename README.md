# Kiroween Flow Defense (`Skeleton Crew` Entry)

**1 Zero-DOM Dual-Genre Kernel. 1 Kiro Power. 2 Completely Different Genres & Worlds.**

An open-source **Kiroween 2026 (`Skeleton Crew`)** submission pairing a deterministic dual-genre TypeScript simulation engine (`@kiroween/flow-defense-core`), a custom dual-mode **Kiro Power** (`flow-defense-power` with stdio MCP tools & skill), `@kiro-cli/steering` (`.kiro/steering/`) + hooks + completed native **Kiro Specs** (`.kiro/specs/`), and two visually & mechanically decoupled browser games of **two completely different genres** sharing **zero** UI files:

- **World #1 (`apps/crypt-warden`)**: Gothic graveyard **Grid Tower Defense** (`mode: "grid-flow"`)
- **World #2 (`apps/ddos-bastion`)**: Mario-style **2D Side-Scrolling Cyber Action Platformer** (`mode: "side-scroll-2d"`) where the 4 cloud services (`CDN`, `LIM`, `WAF`, `POOL`) are active, upgradable `Lv.1 -> Lv.3` hero skills

## Live Playable Demo (No Login Required)

| Entry | Link |
| --- | --- |
| Unified Showcase Portal | <https://maydaychen.github.io/kiroween-flow-defense/> |
| Crypt Warden (`grid-flow`) -- Boss Wave 5 Demo (`?demo=boss`) | <https://maydaychen.github.io/kiroween-flow-defense/crypt-warden/?demo=boss> |
| DDoS Bastion (`side-scroll-2d`) -- Boss Arena Demo (`?demo=boss`) | <https://maydaychen.github.io/kiroween-flow-defense/ddos-bastion/?demo=boss> |
| Public Source Repo | <https://github.com/maydaychen/kiroween-flow-defense> |

The site is rebuilt and deployed by [`.github/workflows/deploy-pages.yml`](./.github/workflows/deploy-pages.yml) on every push to `main` (after `pnpm check` passes). Drop `?demo=boss` from either game URL to play from the start.

![Unified Dual-World Showcase Portal](docs/screenshots/portal.png)

## Why Skeleton Crew? Architecture at a Glance

| Workspace / Folder | Role | Verification & Status |
| --- | --- | --- |
| `packages/flow-defense-core` | Zero-DOM dual-genre TypeScript simulation kernel (`grid-flow` TD engine + `side-scroll-2d` action platformer engine, shared `computeActualDamage`, blueprint validators) + `vitest` & `fast-check` PBT tests | Tested (`vitest` + `fast-check`; every source file `<= 250` lines, zero DOM/domain words) |
| `power/` | Portable dual-mode Kiro Power (`flow-defense-power`) bundling the `summon-defense-app` skill, starter templates, and zero-dependency stdio MCP server (`validate_world_blueprint`, `analyze_wave_balance`, `inspect_app_contract` for both `grid-flow` & `side-scroll-2d`) | Self-tested (`node power/scripts/self-test.mjs`) |
| `.kiro/` | Tracked `@kiro-cli/steering` docs (`steering/`), workspace hooks (`hooks/`), and completed native Specs (`.kiro/specs/flow-defense-apps-completion/`, `.kiro/specs/ddos-bastion-platformer/`) | Configured, completed, & tracked in Git |
| `apps/crypt-warden` | **World #1** -- Gothic graveyard Grid Tower Defense (`mode="grid-flow"`, `27` bespoke art assets: `11` spooky-cute sprites (`brand-spirit.png` + `10` lossless WebP) + `8` lossless WebP Lv.2/Lv.3 evolved tower sprites (idle-warmed after the first frame) with prestige ring & upgrade burst VFX + `3` scenery textures/props + `14:9` churchyard backdrop + `4` clearable 2.5D props, `21` audio files (`20` CC0 SFX + `1` Gemini Lyria BGM loop), Live Blueprint Lab, Boss Wave 5 Demo) | Playable & verified (`0` shared UI files) |
| `apps/ddos-bastion` | **World #2** -- 3 AM Cloud NOC 2D Side-Scrolling Cyber Action Platformer (`mode="side-scroll-2d"`, `27` bespoke art assets: `11` cyber-cute Kiro NOC sprites (`brand-noc-spirit.png` + `10` lossless WebP) + `8` lossless WebP Lv.2/Lv.3 evolved skill/service sprites (idle-warmed after the first frame) + `3` platform/portal textures + parallax NOC floorscape + `4` corridor 2.5D props, `4` active upgradable `Lv.1->Lv.3` hero skills (`CDN`/`LIM`/`WAF`/`POOL`), Mario-style head-stomp & double-jump physics, `20` audio files (`19` CC0 SFX + `1` Gemini Lyria BGM loop), Live Blueprint Lab, Boss Arena Demo, 3 AM SRE Postmortem `.md` exporter) | Playable & verified (`0` shared UI files) |
| `portal/` + `scripts/` | Static Dual-Genre Showcase Portal bundling `/` + `./crypt-warden/` + `./ddos-bastion/` into `dist-site/` | Built (`pnpm build:site`) & verified (`HTTP 200`, zero 404s) |

## Quick Start & Commands

**Prerequisites**: Node.js `>= 22` (tested on Node `24`) + `pnpm` `10.x`.

```bash
pnpm install
pnpm check         # Typecheck + core/app/power tests + dual-mode blueprint validation + builds
pnpm build:site    # Build both apps and assemble dist-site/ (portal + ./crypt-warden/ + ./ddos-bastion/)
                   # Set SITE_ORIGIN (or PUBLIC_BASE_URL) to your real publish base to emit absolute og:image / twitter:image URLs
pnpm preview:site  # Launch unified Showcase Portal at http://localhost:4175
```

Individual developer workflows:

```bash
pnpm test:core            # Core unit + fast-check property tests (grid-flow & side-scroll-2d)
pnpm test:apps            # Smoke, layout/pointer PBT, kernel-purity, platformer, Boss Demo & SRE Postmortem tests
pnpm test:power           # Validate power/plugin.json, mcp.json, SKILL.md & dual-mode stdio MCP tools
pnpm validate:blueprints  # Validate blueprints & pacing balance for both grid-flow & side-scroll-2d worlds
pnpm dev:crypt            # Crypt Warden Vite dev server at http://localhost:5173
pnpm dev:bastion          # DDoS Bastion Vite dev server at http://localhost:5174
pnpm preview:crypt        # Serve built Crypt Warden at http://localhost:4173
pnpm preview:bastion      # Serve built DDoS Bastion at http://localhost:4174
```

## Two Completely Different Genres & Worlds

| Feature | World #1: **Crypt Warden** | World #2: **DDoS Bastion // NOC-03** |
| --- | --- | --- |
| **Genre / Mode** | Gothic Midnight Graveyard **Tower Defense** (`mode="grid-flow"`) | 3 AM Cloud NOC **2D Side-Scrolling Cyber Action Platformer** (`mode="side-scroll-2d"`) |
| **Economy / Integrity** | `Soul` & `Crypt Ward` (`20`) | `Compute` & `SLA %` (`100`) |
| **Player Actions** | Place & upgrade 4 sanctified towers (`Sanctum Lantern`, `Frost Obelisk`, `Silver Ballista`, `Alchemical Mortar`), targeting priority & 70% sell refund | Run (`A`/`D` or Arrows), double-jump (`Space`/`W`/`Up`), Mario-style head-stomp enemies, collect `13` pickups across `16` platforms (`3600x640` 3-zone corridor), and cast (`1`--`4`) / upgrade (`Shift+1`--`4` or button) 4 active hero skills (`CDN` Dash Shield, `LIM` Slow Nova, `WAF` Pierce Beam, `POOL` Homing Volley; `Lv.1 -> Lv.3`) |
| **Enemies & Boss** | Crypt Crawler, Mist Wraith, Bone Juggernaut, Necromancer Lich | Bot Scraper Swarm (patrol), Cache Stampede (charger), SQLi Payload (turret), SYN Flood Tsunami (Boss) |
| **Bespoke Visuals** (`54` art assets total) | `27` bespoke art assets: `11` spooky-cute unit/brand sprites (brand PNG + lossless WebP) + `8` Lv.2 / Lv.3 evolved tower sprites (`tower-*-lv2` / `tower-*-lv3`) + `3` scenery textures/props + `14:9` churchyard backdrop (`bg-cemetery-scene`) + `4` clearable 2.5D props (`scenery-*`) with upgrade burst VFX & spectral mist | `27` bespoke art assets: `11` cyber-cute NOC unit/brand sprites (brand PNG + lossless WebP) + `8` Lv.2 / Lv.3 evolved skill/service sprites (`node-*-lv2` / `node-*-lv3`) + `3` platform/portal textures + parallax NOC floorscape (`bg-noc-scene`) + `4` corridor 2.5D props (`scenery-*`) with upgrade burst VFX & action particles |
| **Audio** (`41` `.mp3` files: `39` CC0 1.0 Foley SFX + `2` Google Gemini (Lyria) instrumental BGM loops) | `21` `.mp3` files: `20` CC0 mastered SFX (placement, `4` tower fire cues with `2` variants each, `chill` shimmer, upgrade, sell, `2` elimination variants, wave start/clear, leak, victory, defeat) + looping `bgm-cemetery.mp3` (*Vigil at the Iron Gate*, Gemini (Lyria), `36.00 s` at `80 BPM`) | `20` `.mp3` files: `19` CC0 mastered SFX (landing, `2` pickup variants, `4` skill cast cues with `2` variants each, upgrade, `2` elimination variants, damage, run start, boss alert, victory, defeat) + looping `bgm-noc.mp3` (*The 3 AM Perimeter*, Gemini (Lyria), `38.40 s` at `100 BPM`); jumping and enemy hits (including stomps) use procedural WebAudio synth voices (`audio-voices.ts`), not samples |
| **Signature Tooling** | Next-Wave Intel bar + `WEAK!`/`RESIST` callouts + Live Blueprint Lab | Hero Telemetry Strip + `[1]`-`[4]` Skill Action Dock (`Lv.1->Lv.3`) + `Boss Arena Demo` + 3 AM SRE Postmortem & `Copy Postmortem (.md)` |

### Crypt Warden -- Boss Wave 5 Combat

![Crypt Warden Boss Wave 5 Demo](docs/screenshots/crypt-warden.webp)

### DDoS Bastion -- 2D Cyber Action Platformer & Boss Arena

![DDoS Bastion Boss Arena Demo](docs/screenshots/ddos-bastion.webp)

## Judge Interactive Highlights (No Login Required)

1. **Try Both Boss Showcases in 1 Click**: Click **`Blueprint`** in either game's top bar and choose **`Play Boss Wave 5 Demo`** (Crypt Warden) or click **`Boss Arena Demo`** directly in **DDoS Bastion**'s top bar (or inside its **`Blueprint`** modal). Crypt Warden deploys all 4 tower types against the **Necromancer Lich**; DDoS Bastion drops the SRE Guardian Hero right outside the **SYN Flood Tsunami** arena with upgraded `Lv.2`/`Lv.3` skills ready.
2. **Edit Live Blueprint JSON**: Inside **`Blueprint`**, tweak `startingBudget`, enemy speed, tower/skill damage, platforms, or spawns live. Every keystroke runs `@kiroween/flow-defense-core` validation (`validateBlueprint` or `validateActionBlueprint`); invalid edits block submission with exact issue paths, and **`Validate & Apply`** hot-reloads the running game without restarting the server.
3. **Play Both Genres Side-by-Side**: Defend the 14x9 cemetery grid in **Crypt Warden**, then jump into **DDoS Bastion // NOC-03** to run, double-jump, head-stomp anomalies, cast `[1]`-`[4]` active cloud skills, and upgrade them from `Lv.1` to `Lv.3`.
4. **Export a 3 AM SRE Postmortem**: Finish any run in **DDoS Bastion** to get a generated incident postmortem (`INC-XXXX`, SLA summary, Incident Duration, Compute invested, MVP skill) with 1-click **`Copy Postmortem (.md)`**.

Visuals, responsive layouts (`1280x720` & `1024x768`), and manual sound checks are tracked in [`docs/MANUAL_QA.md`](./docs/MANUAL_QA.md).

## Audio Engine & Credits

Both worlds play **real Foley SFX and a seamless looping BGM** through a sample-first WebAudio engine (`apps/<slug>/src/audio-sampler.ts`, manifest in `audio-samples.ts`). Samples are fetched and decoded after the first click or key press. Each cue rotates round-robin between its variants with randomized pitch, stereo pan, a light reverb send, per-cue rate limits, and BGM ducking on damage/leaks and endings. The original procedural synthesizer (`audio-voices.ts`) stays as a zero-latency fallback while samples decode and whenever decoding fails. In DDoS Bastion, jumping and enemy hits (including head stomps) always use procedural synth voices (they have no sample), while every other cue plays from the CC0 sample bank over the Gemini BGM.

- **Custom music**: drop a seamless loop over `apps/crypt-warden/src/assets/audio/bgm-cemetery.mp3` or `apps/ddos-bastion/src/assets/audio/bgm-noc.mp3` and rebuild.
- **Audio credits**: the `41` bundled `.mp3` files (`21` for Crypt Warden, `20` for DDoS Bastion) are `39` CC0 1.0 Foley SFX plus `2` Google Gemini (Lyria) instrumental BGM loops. The `39` SFX are edited and normalized with `ffmpeg` from CC0 1.0 originals on OpenGameArt (including Kenney packs) and need no attribution. The `2` loops (`bgm-cemetery.mp3` *Vigil at the Iron Gate*, `bgm-noc.mp3` *The 3 AM Perimeter*) are bespoke instrumentals generated with Google Gemini (Lyria), then edited, beat-locked, and crossfaded with `ffmpeg`. Google claims no ownership in generated outputs under the [Google Terms of Service](https://policies.google.com/terms), and the project authors distribute these two tracks with the MIT-licensed build, subject to those Terms and the [Generative AI Prohibited Use Policy](https://policies.google.com/terms/generative-ai/use-policy). They carry SynthID watermarks and are **not** CC0 (pure AI output may also lack independent copyright protection in some jurisdictions). Forks and commercial redistributors must comply with Google's Terms and Prohibited Use Policy, or replace both files with their own CC0 or separately licensed loops. Every file's source, origin, and license is listed in [docs/AUDIO_CREDITS.md](./docs/AUDIO_CREDITS.md).

## Installing & Reusing the Kiro Power

1. Open this repository in **Kiro IDE** (`@kiro-cli/steering` `.kiro/steering/*.md`, `.kiro/hooks/*.json`, and `.kiro/specs/` load automatically).
2. Open the **Powers** panel -> **Add Custom Power** -> **Import power from a folder** and select `./power`.
3. See [`docs/KIRO_PLAYBOOK.md`](./docs/KIRO_PLAYBOOK.md) for the exact Kiro Spec prompts used to summon decoupled worlds onto `@kiroween/flow-defense-core`.

## License

MIT -- see [`LICENSE`](./LICENSE).
