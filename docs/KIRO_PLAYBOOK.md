# Kiro.app Playbook & Spec Evidence (`KIRO_PLAYBOOK.md`)

> **Judge Summary (Completed Workflow)**: All native Kiro Spec stages (`requirements.md` -> `design.md` -> `tasks.md`) have been completed in [`.kiro/specs/flow-defense-apps-completion/`](../.kiro/specs/flow-defense-apps-completion/) (original dual-app delivery) and [`.kiro/specs/ddos-bastion-platformer/`](../.kiro/specs/ddos-bastion-platformer/) (dual-genre kernel extension that rebuilt DDoS Bastion as a `side-scroll-2d` action platformer), alongside active `.kiro/steering/*.md` guardrails, `.kiro/hooks/*.json` automations, and the custom `./power` MCP bundle. Both decoupled apps (`apps/crypt-warden` and `apps/ddos-bastion`) plus the unified showcase portal (`pnpm build:site`) are built, tested, and verified end-to-end. The Chinese playbook and verbatim English Kiro Spec prompts below are preserved for full reproducibility.

---

# Kiro.app 实操与冲刺手册 (`KIRO_PLAYBOOK.md`)

本手册用于在 **Kiro.app** 中一键接入本仓库内置的 `flow-defense-power`，并通过 Kiro 原生 **Spec-Driven Development** 为两个子应用生成完整可玩的 Canvas 2D 游戏界面与 WebAudio 音效，同时在 `.kiro/specs/` 下留下真实参赛开发痕迹。

---

## 一、在 Kiro.app 中导入项目与 Custom Power

1. **打开工作区**：用 `Kiro.app` 打开当前仓库根目录 `kiroween-flow-defense`。
   - Kiro 会自动加载 `.kiro/steering/*.md` 与 `.kiro/hooks/*.json`（保存 `packages/flow-defense-core` 代码或 `blueprint.json` 时自动触发校验）。
2. **导入内置 Power（零外部依赖，开箱即用）**：
   - 点击侧边栏 **Powers** 面板（闪电／幽灵图标） -> **Add Custom Power** -> **Import power from a folder**；
   - 选择当前仓库下的 `./power` 目录并确认安装；
   - 确认状态栏已识别 `flow-defense-power`，且 MCP Server `flow-defense-tools` 处于可用状态（包含 `validate_world_blueprint`、`analyze_wave_balance`、`inspect_app_contract` 三个工具）。

---

## 二、在 Kiro.app 中使用 Spec 模式生成两个子应用

> 建议为每个应用分别新建原生 Kiro Spec，先走完 `requirements.md` -> `design.md` -> `tasks.md`，再逐步执行任务，确保官方评分项 `Spec-driven development` 留痕扎实。本仓库实际留存的 Spec 为 `.kiro/specs/flow-defense-apps-completion/`（双端首版交付）与 `.kiro/specs/ddos-bastion-platformer/`（内核双模扩展 + DDoS Bastion 2D 横版动作闯关重构）。

### 提示词 1：生成 `apps/crypt-warden`（暗黑哥特墓园塔防）

直接复制下面英文提示词粘贴到 Kiro Spec 对话框：

```text
Use the `summon-defense-app` skill and `flow-defense-tools` MCP tools to create a full Spec and implement the playable web game inside `apps/crypt-warden`.

Requirements:
1. First inspect `apps/crypt-warden/DESIGN.md`, `apps/crypt-warden/src/blueprint.json`, and run `inspect_app_contract` + `analyze_wave_balance` for `crypt-warden`.
2. Drive all simulation state exclusively through `@kiroween/flow-defense-core` (`createSimulation`, `applyCommand`, `stepSimulation`, `getUpgradeCost`, `getSellRefund`). Do NOT duplicate combat, pathing, or budget formulas in UI code.
3. Implement an HTML5 Canvas 2D battlefield scaled for devicePixelRatio inside `apps/crypt-warden/src/`:
   - Render the 14x9 dark cemetery grid, consecrated stone paths with animated spectral mist particles, blocked ancient gravestones, buildable tile highlights, and hover placement ghost with dashed attack range rings.
   - Render distinct visual silhouettes and animations for all 4 tower types (`lantern`, `frost_obelisk`, `silver_ballista`, `alchemical_mortar`) and 4 undead threats (`crypt_crawler`, `mist_wraith`, `bone_juggernaut`, `necromancer_lich`), plus projectile tracers, splash rings, slow frost halos, and floating damage/reward popups.
4. Implement the HUD and controls strictly matching `apps/crypt-warden/DESIGN.md` tokens:
   - Zero-login instant play landing straight into the battlefield with an obvious "Start Vigil Wave" button and a "Restart" button on Victory/Defeat overlay.
   - Top bar: Soul budget, Crypt Ward integrity, Wave progress, Score, Speed toggle (`1x` / `2x` / `Pause`), and Audio Mute toggle.
   - Right rail: Tower build dock with `[1]`-`[4]` keyboard shortcuts, selected tower inspector (targeting priority `first` / `strongest` / `closest`, Upgrade button, Dismantle 70% refund button), and compact combat event feed.
5. Add a zero-dependency procedural WebAudio synthesizer (`src/audio.ts`) for build thuds, radiant/frost/silver/mortar shots, wave clear chimes, and breach alarms, unlocked on first pointer/key interaction.
6. Keep code modular (concise TypeScript files), and verify with `pnpm --filter @kiroween/crypt-warden typecheck` and `pnpm --filter @kiroween/crypt-warden build`.
```

### 提示词 2：生成 `apps/ddos-bastion`（3 AM 云 NOC 2D 横版动作闯关）

第一个应用验收完后，新建第二个 Spec 粘贴以下英文提示词：

```text
Use the `summon-defense-app` skill and `flow-defense-tools` MCP tools to create a full Spec and implement the playable 2D side-scrolling cyber action platformer inside `apps/ddos-bastion` (`mode: "side-scroll-2d"`).

Requirements:
1. First inspect `apps/ddos-bastion/DESIGN.md` and `apps/ddos-bastion/src/blueprint.json` (an `ActionWorldBlueprint`; start from `power/skills/summon-defense-app/templates/action-blueprint.template.json` if missing), then run `inspect_app_contract`, `validate_world_blueprint`, and `analyze_wave_balance` for `ddos-bastion`.
2. Drive all simulation state exclusively through the `side-scroll-2d` API of `@kiroween/flow-defense-core` (`createActionSimulation`, `applyActionCommand` with `START_RUN` / `SET_INPUT` / `CAST_SKILL` / `UPGRADE_SKILL`, `stepActionSimulation`, `getSkillUpgradeCost`, `getSkillDamage`). `JUMP_TO_BOSS` is only for the Boss Arena Demo. Do NOT duplicate physics, collision, stomp, cooldown, damage, or budget math in UI code. Keep `apps/ddos-bastion` completely decoupled from `apps/crypt-warden` with zero shared UI files.
3. Implement a devicePixelRatio-scaled Canvas 2D side-scrolling renderer inside `apps/ddos-bastion/src/`:
   - Parallax 3 AM NOC backdrop, a 3600x640 three-zone corridor (Ingress Edge, Middleware Catwalks, Origin Core Arena), textured platforms, pickups, and the Origin Core goal portal.
   - The SRE hero (run / jump / double-jump / head-stomp / invulnerability blink), 4 anomalies (`bot_scraper` patrol, `cache_stampede` charger, `sqli_payload` turret, `syn_tsunami` boss with HP bar), and skill VFX driven by kernel state: `edge_cdn` dash shield, `rate_limiter` slow nova, `waf_engine` pierce beam sized to the skill range, and `elastic_pool` homing drones drawn from live projectiles, plus `WEAK!` / `RESIST` / `STOMP!` callouts.
4. Implement the NOC HUD strictly matching `apps/ddos-bastion/DESIGN.md` tokens:
   - Instant play with zero login/API setup; top telemetry strip (`Incident`, `Compute`, `SLA %`, `Zone`, `Score`, `Time`, `1x/2x/HALT`, `Boss Arena Demo`, `Blueprint`, `Sound`, `LAUNCH RUN`).
   - Skill dock `[1]`-`[4]` with cooldown sweeps and `Lv.1 -> Lv.3` upgrades (`Shift+1`-`4` or button), ignoring key auto-repeat and blocking casts while halted; monospace Syslog stream; Live Blueprint Lab; 3 AM SRE Postmortem overlay with `Copy Postmortem (.md)` and a Retry button guarded against a held `Space`.
5. Use a sample-first WebAudio engine with procedural synth fallback (jump and stomp stay procedural) and an explicit mute toggle; document every bundled file in `docs/AUDIO_CREDITS.md`.
6. Verify with `pnpm --filter @kiroween/ddos-bastion typecheck`, `pnpm --filter @kiroween/ddos-bastion build`, and `pnpm test:apps` (including the scripted full-level playthrough).
```

---

## 三、可复现的交付检查与静态打包说明

1. **已完成的 Spec 与双端构建**：`.kiro/specs/flow-defense-apps-completion/` 已包含完整的双端需求、设计与任务清单；`apps/crypt-warden` 与 `apps/ddos-bastion` 均已在保持零跨应用 UI 共享的前提下接入 Canvas 2D、WebAudio（`41` 个本地音频文件）与 `54` 张 bespoke 美术资源（每个世界 `27` 张）、`Live Blueprint Lab`，以及 Crypt Warden 的 `Boss Wave 5 Demo` 和 DDoS Bastion 的 `Boss Arena Demo` 与 3 AM SRE 复盘导出；`.kiro/specs/ddos-bastion-platformer/` 记录了 DDoS Bastion 重构为 `side-scroll-2d` 横版动作闯关的需求、设计与任务。
2. **一键打包统一部署产物（`dist-site/`）**：运行 `pnpm check && pnpm build:site`，即可在仓库根目录生成包含展示门户（`/`）、`./crypt-warden/` 与 `./ddos-bastion/`（附 `.nojekyll`）的统一静态站点目录，可直接部署至 GitHub Pages、Cloudflare Pages 或 Netlify。
3. **最终提交流程（人工操作）**：
   - 在 **2026-12-02 04:00（北京时间）前** 申领 Kiro credits（如适用）；
   - 确认 GitHub 公开仓库根目录完整保留 `.kiro/`（包含 `steering/`、`hooks/`、`specs/`）与 `LICENSE`；
   - **2026-12-05 06:00（北京时间）前** 在 Devpost 提交表单（主赛道选 `Skeleton Crew`，按需勾选 `Bonus Blog`、`Social Blitz`、`Best Demo`）。
