# Project Roadmap & Verification Snapshot

## Current Milestone

- **Phase 1 (Completed)**: Initialize repository foundation, zero-DOM `@kiroween/flow-defense-core` simulation kernel with `fast-check` PBT coverage, custom Kiro Power (`power/`), `.kiro/` steering/hooks, and two contract-ready Vite app shells (`apps/crypt-warden`, `apps/ddos-bastion`).
- **Phase 2 (Completed)**: Playable Canvas 2D battlefields, interactive HUDs, and procedural WebAudio SFX for both sub-apps, built from the native Kiro Spec `.kiro/specs/flow-defense-apps-completion/`.
- **Phase 3 (Submission)**: Deploy both `dist/` builds to public static URLs, record the `< 3` min YouTube walkthrough, publish the Kiroween blog/social posts, and submit on Devpost before `2026-12-04 14:00 PST`.

## 进行中

- 暂无进行中的开发项；Phase 3 提交准备见上方 Current Milestone。

## 最近完成

- `2026-11-24 08:09` 使用本机 `codex` 内置 `image_generation` 为 `apps/ddos-bastion` 生成全套 **11 张** 赛博萌系 × Kiro 幽灵灵感 `256x256` RGBA 透明 PNG 图标（顶栏 SRE 耳机小幽灵徽标与 Favicon、双源站守护灵舱、锁止交换机、4 类防线组件及 4 类异常流量魔灵），接入画布、协议标签叠加层与右侧面板并保留原矢量兜底。
- `2026-11-24 01:50` 融入 Kiro 小幽灵视觉灵感：新增手绘哥特风守护灵图标 `brand-spirit.png`（顶栏标题徽标 + 页面 Favicon）并升级 `prop-crypt-ward.png` 为“古石结界环护佑 Kiro 风小幽灵圣晶”形象。
- `2026-11-24 01:41` 使用本机 `codex` 内置 `image_generation` 为 `apps/crypt-warden` 生成 10 张暗黑可爱风（Spooky-Cute）`256x256` RGBA 透明 PNG 图标（4 座防御塔、4 种亡灵怪、墓碑与结界核心），保留原程序化矢量兜底并在画布、侧栏卡片与页面图标生效。
- `2026-11-24 01:16` 完成 Codex 两轮只读交叉审查与 P0/P1 修复（`c51b1d2`），并通过两个独立应用构建产物的真实浏览器预览验收（`4173` / `4174`）。
- `2026-11-24 00:44` `apps/crypt-warden` Phase 2 完成：HTML5 Canvas 2D 战场渲染、HUD（热键 `1`-`4`/`Escape`、索敌模式、升级、70% 出售返还、倍速、静音、Run_Overlay）与程序化 WebAudio 音效。
- `2026-11-24 00:44` `apps/ddos-bastion` Phase 2 完成：NOC 拓扑 Canvas 2D 渲染、遥测 HUD（同上交互与 Run_Overlay）与程序化 WebAudio 音效；新增 `docs/MANUAL_QA.md` 人工验收清单与 README 玩法说明。
- `2026-11-20 01:12` 初始化独立 Git 仓库（`main` 分支）、MIT `LICENSE`、合并 `.gitignore`（保留 `.kiro/` 与 `pnpm-lock.yaml`）与 `pnpm` monorepo 工作区配置。
- `2026-11-20 01:12` 实现零 DOM 依赖的 `@kiroween/flow-defense-core` 核心引擎（正交路径展开、蓝图边界校验、不可变命令派发、固定 `<= 100ms` 子步仿真、克制/护甲/减速/溅射结算）及 4 个单元测试 + 5 组 `fast-check` 属性测试。
- `2026-11-20 01:12` 完成零外部依赖 Kiro Power（`power/plugin.json`、`power/mcp.json`、`power/scripts/mcp-server.mjs`、`power/scripts/validate-blueprint.mjs`、`power/skills/summon-defense-app/SKILL.md`）及 `.kiro/steering/*.md`、`.kiro/hooks/*.json` 配置。
- `2026-11-20 01:12` 创建两个独立应用壳子 `apps/crypt-warden` 与 `apps/ddos-bastion`，各自包含 `DESIGN.md`、`src/blueprint.json`（5 波次、4 节点、4 威胁）及可编译的 Vite 入口壳子，并补充 `AGENTS.md`、`README.md` 与 `docs/KIRO_PLAYBOOK.md`。

## 最近验证

- `2026-11-24 08:09` `apps/ddos-bastion` 11 张透明图标接入后全量复检与实测通过：
  - 全部 11 张 `256x256` RGBA PNG 均通过 `sips` 与 Swift Alpha 校验（`63K`--`101K`，真实透明背景，无文字或棋盘底）；
  - `pnpm check` 全量通过（退出码 `0`）：`typecheck` 4 套配置 0 错误、`pnpm test:core` 2 文件 / 9 用例、`pnpm test:apps` 4 文件 / 60 用例、`pnpm test:power` 与 `pnpm validate:blueprints` 通过、`pnpm -r build` 全部成功，`dist/index.html` 已重写为 `./assets/brand-noc-spirit-DZ_kaj-v.png` ；
  - `http://localhost:4174/` 真实浏览器复检（`1280x720` 与 `1024x768`）通过：0 控制台与网络报错、11/11 资源 HTTP `200`、顶栏 `28x28` 徽标与 `40x40` 卡片图标无裁切、`1024x768` 零横向滚动，第 2 波 4 类防线协同抗压与双源站 `(13, 2)` / `(13, 6)` 守护灵渲染清晰。

- `2026-11-24 01:50` Kiro 风幽灵守护灵徽标与结界核心复检通过：
  - `brand-spirit.png`（`68K`）与新版 `prop-crypt-ward.png`（`99K`）均通过真实透明 Alpha 校验与目视复核；
  - `pnpm check` 全量通过（退出码 `0`）：`typecheck`、`pnpm test:core`（2 文件 / 9 用例）、`pnpm test:apps`（4 文件 / 60 用例）、`pnpm test:power`、`pnpm validate:blueprints` 与 `pnpm -r build` 全部成功，`dist/index.html` 已指向打包后的 Favicon；
  - `http://localhost:4173/` 真实浏览器复检（`1280x720` 与 `1024x768`）通过：0 控制台与网络报错，`1024x768` 无横向滚动或控件裁切，顶栏 `30x30` 守护灵徽标与终点 `(13, 2)` 结界神龛渲染清晰。

- `2026-11-24 01:41` `apps/crypt-warden` 图标接入后全量复检与实测通过：
  - 10 张 PNG 经 `sips` 与 RGBA Alpha 校验确认均含真实透明通道（`256x256`，单张体积 `56K`--`103K`）；
  - `pnpm check` 全量通过（退出码 `0`）：4 套 TypeScript 检查 0 错误、`pnpm test:core` 2 文件 / 9 用例、`pnpm test:apps` 4 文件 / 60 用例、`pnpm test:power` 与 `pnpm validate:blueprints` 通过、`pnpm -r build` 成功；
  - `http://localhost:4173/` 真实浏览器复检（`1280x720` 与 `1024x768`）通过：0 控制台报错、0 网络请求失败或外链请求，全部 10 张 PNG 正常加载（HTTP `200`/`304`），无横向滚动/控件裁切，第 2 波多塔实战画面与侧栏 `42x42` 图标渲染清晰。

- `2026-11-24 01:16` 提交 `c51b1d2` 复检、Codex 复审与真实浏览器实测验收通过：
  - `pnpm check` 全量通过（退出码 0）：`typecheck` 0 错误、`pnpm test:core` 2 文件 / 9 用例、`pnpm test:apps` 4 文件 / 60 用例、`pnpm test:power` 通过、`pnpm validate:blueprints` 0 警告、`pnpm -r build` 全部构建成功；
  - Codex 两轮只读交叉审查收敛至 `0 P0 / 0 P1`（保留 2 项低风险 P2 待确认）；
  - 本地构建产物预览（`http://localhost:4173` 与 `http://localhost:4174`）在 `1280x720` 与 `1024x768` 视口下 0 控制台报错、0 网络失败或外链请求，首屏即玩、无横向滚动/裁切、悬停预览、左键部署、右键忽略、Wave 1 交战清波、检查器索敌/升级/静音/70% 拆解返还链路均通过（实际物理扬声器耳测音频待人工核对）。

- `2026-11-24 00:44` 全量校验命令 `pnpm check` 通过（退出码 0）：
  - `pnpm test:core`：2 个测试文件、9 个测试用例全部通过；
  - `pnpm test:apps`：4 个测试文件、60 个测试用例全部通过（两个应用的确定性胜负冒烟、布局与指针属性测试）；
  - `pnpm test:power` 与 `pnpm validate:blueprints` 通过，两份蓝图均为 14x9 网格、5 波次、0 警告，未调整蓝图；
  - `pressureRatio`（W1-W5）：`crypt-warden` 0.20 / 0.27 / 0.19 / 0.23 / 0.22；`ddos-bastion` 0.23 / 0.31 / 0.20 / 0.25 / 0.29；
  - `pnpm build` 与两个应用的 `build` 均成功。

- `2026-11-20 01:11` 全量校验命令 `pnpm check` 通过：
  - `typecheck`（`packages/flow-defense-core`、`apps/crypt-warden`、`apps/ddos-bastion`）全部无错误通过；
  - `vitest run`（2 个测试文件、9 个测试用例，含 5 组 `fast-check` 每组 200 次随机采样）全部通过；
  - `node power/scripts/self-test.mjs` 通过 Kiro `AgentPluginLoader` 规范校验及 stdio MCP `initialize`、`tools/list` 和 3 个 `tools/call` 端到端调用；
  - `node power/scripts/validate-blueprint.mjs` 验证 `apps/crypt-warden/src/blueprint.json` 与 `apps/ddos-bastion/src/blueprint.json`（各 14x9 网格、90 可建格、5 波次）通过且 0 警告；
  - `pnpm -r build` 三个工作区均构建成功。
