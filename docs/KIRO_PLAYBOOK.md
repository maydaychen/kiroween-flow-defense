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

> 建议为两个应用分别新建原生 Kiro Spec（`.kiro/specs/crypt-warden-ui/` 与 `.kiro/specs/ddos-bastion-ui/`），先走完 `requirements.md` -> `design.md` -> `tasks.md`，再逐步执行任务，确保官方评分项 `Spec-driven development` 留痕扎实。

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

### 提示词 2：生成 `apps/ddos-bastion`（3 AM 云架构抗压 NOC 沙盘）

第一个应用验收完后，新建第二个 Spec 粘贴以下英文提示词：

```text
Use the `summon-defense-app` skill and `flow-defense-tools` MCP tools to create a full Spec and implement the playable NOC defense simulator inside `apps/ddos-bastion`.

Requirements:
1. First inspect `apps/ddos-bastion/DESIGN.md`, `apps/ddos-bastion/src/blueprint.json`, and run `inspect_app_contract` + `analyze_wave_balance` for `ddos-bastion`.
2. Drive all simulation state exclusively through `@kiroween/flow-defense-core`. Keep `apps/ddos-bastion` completely decoupled from `apps/crypt-warden` with zero shared UI files.
3. Implement a 3 AM Cloud NOC topology Canvas 2D renderer inside `apps/ddos-bastion/src/`:
   - Render the 14x9 dark rack-grid with CRT scanline grid accents, dual ingress traffic pipelines with animated packet-flow dashes, reserved core switches (`blockedCells`), and hover topology probes showing intersected route coverage.
   - Render distinct tactical modules for all 4 defense appliances (`edge_cdn`, `rate_limiter`, `waf_engine`, `elastic_pool`) and 4 anomaly waves (`bot_scraper`, `cache_stampede`, `sqli_payload`, `syn_tsunami`), including telemetry beam pulses, throttle deceleration fields, and SLA breach flash alerts.
4. Implement the high-density NOC HUD strictly matching `apps/ddos-bastion/DESIGN.md` tokens:
   - Instant play with zero login/API setup, top telemetry strip (`Compute`, `SLA %`, `Wave`, `Score`, `1x/2x/HALT`, `Sound`, `TRIGGER TRAFFIC SURGE`), appliance dock (`[1]`-`[4]`), node inspector (`first` / `strongest` / `closest`, Upgrade, Decommission 70%), and monospace syslog event stream.
5. Add a procedural WebAudio telemetry SFX module (`src/audio.ts`) with distinct synth clicks, rate-limit pulses, WAF intercepts, and SLA alarms.
6. Verify with `pnpm --filter @kiroween/ddos-bastion typecheck` and `pnpm --filter @kiroween/ddos-bastion build`.
```

---

## 三、最后两周节奏建议与交卷清单

1. **第 1--4 天**：在 `Kiro.app` 跑通 Spec #1 生成 `apps/crypt-warden` 完整可玩版本，并在浏览器实测 5 波次平衡性（必要时用 MCP `analyze_wave_balance` 微调 `blueprint.json`）。
2. **第 5--8 天**：在 `Kiro.app` 跑通 Spec #2 生成 `apps/ddos-bastion` 完整可玩版本，突出和 `crypt-warden` 的风格与受众反差（ToC 游戏 vs ToB SRE 演练）。
3. **第 9--11 天**：将两个应用的 `dist/` 分别部署到免费静态托管（如 GitHub Pages 子路径或 Cloudflare Pages / Netlify），确保评委免登录点开即玩；录制 `< 3` 分钟 YouTube 英文演示视频（前 45 秒讲骨架 + Power + PBT，中间 70 秒演 `Crypt Warden`，最后 55 秒切入 `DDoS Bastion`）。
4. **第 12--14 天**：补充一篇英文构建复盘博客与以 `#KiroweenHackathon26` 开头的社交动态，并在 **2026-12-02 04:00（北京时间）前**记得申领 4,000 Kiro credits。
5. **交卷前自查**：
   - `LICENSE` 已被 GitHub 右上角 About 栏识别；
   - `.kiro/`（包含 `steering/`、`hooks/`、`specs/`）完整提交在 GitHub 公开仓库根目录，**未出现在 `.gitignore` 中**；
   - `apps/crypt-warden` 与 `apps/ddos-bastion` 两个独立文件夹均可通过 `pnpm check` 与线上访问测试；
   - **2026-12-05 06:00（北京时间）前**在 Devpost 提交表单（选 `Skeleton Crew` 主赛道，顺手勾选 `Bonus Blog`、`Social Blitz`、`Best Demo`；如符合条件可勾选 `Best Startup Project`）。
