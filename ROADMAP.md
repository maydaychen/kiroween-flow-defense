# Project Roadmap & Verification Snapshot

## Current Milestone

- **Phase 1 (Completed)**: Initialize repository foundation, zero-DOM `@kiroween/flow-defense-core` simulation kernel with `fast-check` PBT coverage, custom Kiro Power (`power/`), `.kiro/` steering/hooks, and two contract-ready Vite app shells (`apps/crypt-warden`, `apps/ddos-bastion`).
- **Phase 2 (Completed)**: Playable Canvas 2D battlefields, interactive HUDs, and procedural WebAudio SFX for both sub-apps, built from the native Kiro Spec `.kiro/specs/flow-defense-apps-completion/`.
- **Phase 3 (Submission)**: Deploy both `dist/` builds to public static URLs, record the `< 3` min YouTube walkthrough, publish the Kiroween blog/social posts, and submit on Devpost before `2026-12-04 14:00 PST`.

## 进行中

- 暂无进行中的开发项；Phase 3 提交准备见上方 Current Milestone。

## 最近完成

- `2026-11-26 00:30` 完成 **双游戏类型（Dual-Genre）Skeleton Crew 架构升级**：同一零 DOM 确定性内核 `@kiroween/flow-defense-core` 与双模式 Kiro Power (`power/`) 驱动两款完全不同类型且零共享 UI 的独立游戏：
  - **内核双模扩展（`packages/flow-defense-core/`）**：保留原有 `grid-flow` 塔防引擎零回归的同时，新增 `side-scroll-2d` 2D 横版动作平台引擎（`action-types.ts`、`action-validator.ts`、`action-sim.ts`、`action-physics.ts`、`action-skills.ts`、`action-enemies.ts`），与塔防共用 `computeActualDamage`（克制 `1.5x` / 抗性 `0.5x` / 护甲减免），支持 `<= 16ms` 子步 AABB 平台碰撞、土狼时间、跳跃缓冲、二段跳、Mario 式踩头弹跳、4 种主动技能（`dash_shield` / `slow_nova` / `pierce_beam` / `homing_volley`）及 `Lv.1->Lv.3` 升级、`JUMP_TO_BOSS` 与 Boss 击杀解锁终点胜利；全模块 `<= 250` 行且通过内核纯度门禁。
  - **World #1（`apps/crypt-warden`，`mode="grid-flow"`）**：保持 14x9 哥特墓园塔防零改动与零回归。
  - **World #2（`apps/ddos-bastion`，`mode="side-scroll-2d"`）**：重构为 Mario 风格 2D 横版赛博动作平台游戏（`3600x640` 三区走廊、`16` 个平台、`13` 枚 Compute/Heal 拾取物、`9` 处敌怪与 `SYN Flood Tsunami` Boss），4 项云服务（`CDN`/`LIM`/`WAF`/`POOL`）化身为 `[1]`-`[4]` 主动可升级（`Lv.1->Lv.3`）英雄技能，复用全部 `27` 项视觉资产与 `20` 项音频资产，并接入 `Boss Arena Demo`、`Live Blueprint Lab` 与 3 AM SRE Postmortem 导出。
  - **Kiro Power 与文档体系同步**：更新 `power/`（`plugin.json`、`mcp-server.mjs`、`validate-blueprint.mjs`、`self-test.mjs`、`SKILL.md`）以零外部依赖同时校验与平衡分析 `grid-flow` 与 `side-scroll-2d` 蓝图；同步更新 [apps/ddos-bastion/DESIGN.md](apps/ddos-bastion/DESIGN.md)、`.kiro/steering/{product,ddos-bastion,tech}.md`、[AGENTS.md](AGENTS.md)、[portal/index.html](portal/index.html) 与 [README.md](README.md)。

- `2026-11-25 23:30` 双世界 Lv.2 / Lv.3 进化塔与设备外观 + 升级爆发动效上线，专属视觉素材由 **38 项** 增至 **`54`（每世界 `27` 项）**（零修改 `packages/flow-defense-core/`、双端 `game.ts` / `hud.ts` / `audio*.ts`，双端保持零跨应用导入）：
  - **16 枚 `256x256` RGBA 进化精灵**：[apps/crypt-warden](apps/crypt-warden/src/sprite-assets.ts) 新增 `tower-{lantern,frost-obelisk,silver-ballista,alchemical-mortar}-lv2/lv3.png`，[apps/ddos-bastion](apps/ddos-bastion/src/sprite-assets.ts) 新增 `node-{edge-cdn,rate-limiter,waf-engine,elastic-pool}-lv2/lv3.png`；`NODE_TIER_URLS` 按 Lv.1 / Lv.2 / Lv.3 索引（`level <= 1 -> 0`、`2 -> 1`、`>= 3 -> 2`），启动时预载全部 `12` 个单位档位 URL，`getNodeSprite(id, level)` 在高档位尚未解码时逐级回退，升级时无解码闪烁；
  - **新增 `upgrade-fx.ts`（双端各一份）**：`UPGRADE_FX_MS = 700`、`nodeTierScale`（`1 / 1.07 / 1.14`）、连续有限的挤压弹出曲线 `upgradePopTransform`（蓄力压扁 -> 过冲弹起约 `1.28x` -> 阻尼回稳；`prefers-reduced-motion` 下缩放恒为 `1`）、Lv.2 旋转分段声望环 / Lv.3 鎏金双光环 + `4` 颗环绕光点（`drawTierPrestigeBase`）与 `drawUpgradeBurst`（上升光柱、双层冲击波、`12` 颗确定性粒子、`LV.2 ↑` / `LV.3 MAX!` 或 `TIER 2 ↑` / `TIER 3 MAX` 浮动标签；减弱动效时跳过粒子）；
  - **接入渲染层**：`sprites.ts` 的 `drawNode` 向后兼容地新增 `upgradeProgress?` 与 `reducedMotion`，并强化 Lv.2（鎏金描边）/ Lv.3（`#f5c84c` / `#ffd166` 金边金字 + 星冠 / 菱形徽记）等级徽章；`renderer.ts` 在 `observe()` 中处理 `node_upgraded`、`reset()` 清空，并在 `drawNodes` 之后、`drawThreats` 之前绘制前景爆发；
  - **测试**：新增 `tests/apps/upgrade-visuals.test.ts`（`16` 枚 PNG 魔数与 IHDR 尺寸、双端档位 URL 与钳制、`null` 兜底、动效数学连续性与过冲、`createRenderer` 的 `observe` / `reset` 行为），双端 `src/*.ts` 均 `<= 500` 行。

- `2026-11-25 22:36` 双世界循环 BGM 替换为 Google Gemini（Lyria）定制生成的纯器乐配乐并完成零跳变对拍精修：
  - [apps/crypt-warden](apps/crypt-warden/src/assets/audio/bgm-cemetery.mp3) 替换为 *《Vigil at the Iron Gate》*（Dark Orchestral Fantasy，`80.0 BPM` 对拍 `12` 小节 `36.000s` 无缝循环，`422.8 KB`，`mean=-20.6 dB` / `max=-5.5 dB`，解码接缝跳变降至 `L:0.0030 / R:0.0013`）；
  - [apps/ddos-bastion](apps/ddos-bastion/src/assets/audio/bgm-noc.mp3) 替换为 *《The 3 AM Perimeter》*（Dark Synthwave，`100.0 BPM` 对拍 `16` 小节 `38.400s` 无缝循环，`450.7 KB`，`mean=-20.1 dB` / `max=-6.2 dB`，解码接缝跳变降至 `L:0.0002 / R:0.0002`）；
  - 同期更新 [docs/AUDIO_CREDITS.md](docs/AUDIO_CREDITS.md)、[README.md](README.md) 与 [portal/index.html](portal/index.html)，明确区分 `39` 个 CC0 1.0 Foley 音效与 `2` 首受 Google 服务条款及生成式 AI 禁止使用政策约束（含 SynthID 水印、非 CC0）的 Gemini 定制配乐（代码层零改动）。
- `2026-11-25 00:05` 双世界音频引擎升级为“真实采样优先 + 无缝循环 BGM”，程序化合成器保留为零延迟兜底（零修改 `packages/flow-defense-core/`、双端 `game.ts` / `hud.ts` / `audio-voices.ts`，双端保持零跨应用导入）：
  - **41 个 CC0 `.mp3` 音频资产**：[apps/crypt-warden](apps/crypt-warden/src/audio-samples.ts) 接入 `21` 项（`19` 个 SFX：放置 `2`、4 类塔开火各 `2` 个变体、升级、出售、击杀 `2`、波次开始、波次清除、漏怪、胜利、失败；外加寒霜提示 `chill.mp3` 与 `80 BPM` 对拍、`36.00s` 的循环 BGM `bgm-cemetery.mp3`），[apps/ddos-bastion](apps/ddos-bastion/src/audio-samples.ts) 接入 `20` 项（`19` 个 SFX 与 `100 BPM` 对拍、`38.40s` 的循环 BGM `bgm-noc.mp3`）；素材来自 OpenGameArt / Kenney CC0 素材包，新增 `docs/AUDIO_CREDITS.md` 逐文件授权溯源表；仅 `audio-samples.ts` 静态导入 `.mp3`，仅 `main.ts` 导入该清单；
  - **采样器 `audio-sampler.ts`（双端各一份，均 `269` 行 / `<= 270` 行）**：`fetch` + `decodeAudioData` 预加载（BGM 优先、按 URL 去重）、变体轮询 `pickRoundRobinIndex`（不连续重复）、随机变调 `computePlaybackRate`（钳制于 `[0.75, 1.35]`）、立体声声像与混响发送；`throttleKey` 按发射单位限频（被限频的采样视为已播放，不再叠加合成蜂鸣）；蓝图驱动的寒霜提示 `chill` 采样层；BGM 淡入 `1.2s`，`duckGain` 作为独立乘法节点承担漏怪 / 胜负时的闪避压低与保持；`AbortController` 在 `close()` 时中止加载，`generation` 递增后完成的解码结果被丢弃；
  - **`audio.ts` 采样优先接入**：`createAudio(profile, blueprint?, samples?)` 在采样未解码或解码失败时回退原有 `request()` 合成；解码出的 BGM 接管环境氛围位并停掉合成底噪；`resetRun()` 取消在播 SFX 与 `eliminatedStep` 归零但不停 BGM；原 `buildBus` 抽出为 `audio-bus.ts` 以保持 `audio.ts` `<= 495` 行；变体轮播以 URL 追踪身份；
  - **测试与文档**：新增 `tests/apps/audio-samples.test.ts` 与 `tests/apps/fake-webaudio.ts`（辅助函数、磁盘素材完整性、伪造 `AudioContext` 集成测试），共 `32` 项测试；同步更新 `.kiro/steering/tech.md`、`README.md` 与 `portal/index.html`（音频说明与 CC0 署名）。验证结果见下方 `2026-11-25 00:38`。
- `2026-11-24 23:25` 完成双世界战场路旁实景全面升级，两个解耦世界的专属视觉素材由 **28 项** 增至 **`38`（每世界 `19` 项）**：
  - **实景全图底图与 2.5D 路旁景物（10 项新增素材）**：[apps/crypt-warden](apps/crypt-warden/src/scenery.ts) 新增 `1260x810` 手绘暗夜墓园全幅底图 `bg-cemetery-scene.jpg` 及 4 枚 `256x256` RGBA 透明 2.5D 摆件（扭曲古树 `scenery-gnarled-tree.png`、暖光南瓜丛 `scenery-pumpkin-patch.png`、苔藓残拱柱 `scenery-ruin-pillar.png`、荧光菌岩簇 `scenery-moss-boulders.png`）；[apps/ddos-bastion](apps/ddos-bastion/src/scenery.ts) 新增 `1260x810` 3 AM 云机房全幅地板底图 `bg-noc-scene.jpg` 及 4 枚 `256x256` RGBA 透明 2.5D 摆件（暗色待命机柜 `scenery-server-rack.png`、液冷机组 `scenery-cooling-pod.png`、光纤检修舱 `scenery-cable-bay.png`、运维终端台 `scenery-ops-console.png`）；
  - **自适应清场、落塔底座与离屏缓存**：纯规划函数 `planOffPathProps`（位于无资源引用的 `scenery-helpers.ts` / `scenery-geometry.ts`）按路线距离（邻路仅低矮景物）与奇偶边缘确定性散布，建塔/部署自动清除对应格景物、拆除后自动恢复；[apps/crypt-warden](apps/crypt-warden/src/scenery-props.ts) 与 [apps/ddos-bastion](apps/ddos-bastion/src/scenery-props.ts) 实现静/备建透明缓动（`0.86` / `0.78 -> 0.42` 突出可建高亮）、整层离屏缓存（大图 `64x64` 零重复绘制）与八角石台/机架金属安装底座（复用 `COLORS.bgElevated`）；同期更新 `README.md` 与 `portal/index.html`（38 项素材计数），并刷新 `docs/screenshots/{crypt-warden,ddos-bastion,portal}.png`。
- `2026-11-24 22:00` 完成双端程序化 WebAudio DSP 音效全面升级与微弱环境氛围底噪（涉及 [apps/crypt-warden](apps/crypt-warden/src/audio.ts) 与 [apps/ddos-bastion](apps/ddos-bastion/src/audio.ts) 的 `src/{audio-voices.ts,audio.ts,main.ts}`，仍为零音频文件、纯运行时合成）：
  - **音色库与混音引擎拆分**：`audio-voices.ts`（Crypt 387 行 / Bastion 388 行）承载全部音色，`audio.ts`（均 490 行）负责 WebAudio 混音；运行时生成白噪声、Kellet 粉噪声（余弦循环交叉淡化）与立体声阻尼混响脉冲响应（`ConvolverNode`：Crypt 为 `0.95s` 石厅、Bastion 为 `0.28s` 紧凑 NOC 机房）；总线为 `dry -> lowshelf -> highshelf -> DynamicsCompressorNode -> master`，并按网格列做立体声声像（`cellToPan` 限幅于 `[-0.65, 0.65]`）；
  - **多层音色替换单振荡器蜂鸣**：4 类防御塔（`lantern` / `frost_obelisk`（含寒霜碎裂声）/ `silver_ballista` / `alchemical_mortar`）与 4 类 NOC 组件（`edge_cdn` / `waf_engine` / `rate_limiter` / `elastic_pool`）均改为 FM、滤波音调与滤波噪声叠层；`wave_cleared` 为青铜教堂钟声，`threat_leaked` 为低沉战号 / 双音遥测警报；新增 6 个生命周期提示音（`wave_started`、`node_upgraded`、`node_sold`、限频五声音阶 `threat_eliminated`、`victory`、`defeat`）；
  - **环境氛围底噪**：与静音开关联动，Crypt 为墓园风声叠加 `73.4` / `110 Hz` 纯五度低鸣，Bastion 为冷通道气流叠加 `100` / `150 Hz` LFO 机架嗡鸣，且不占用玩法 `voiceCap`；
  - **状态与时序细节**：新增 `audio.resetRun()`（接入双端 `retry()`）、同帧 `node_sold` 保留声像、`node_upgraded` 排在 `node_placed` 之后、按帧等待缩短批量部署错峰（`< 100 ms`）；扩展 `tests/apps/enhancements.test.ts`（499 行 `<= 500`，不使用伪造 `AudioContext`）并更新 `docs/MANUAL_QA.md`。
- `2026-11-24 21:20` 为双世界战场补充 6 张精绘场景贴图并由 `kiro-cli`（Sonnet 5.5）实现独立场景渲染模块（全套游戏与场景素材增至 **28 张**）：
  - **素材补全**：新增墓园暗夜苔藓泥土 `tile-ground.png`、哥特石板路径 `tile-path.png` 与透明通道墓园出怪门 `prop-spawn-gate.png`；新增机房防静电金属地板 `tile-rack-floor.png`、透明光纤入口 `prop-ingress-port.png` 与低矮八角交换地垫 `prop-junction-hub.png`（均 `256x256` PNG，压暗留白确保前景单位高对比）；
  - **场景模块（`scenery.ts` 等）**：[apps/crypt-warden](apps/crypt-warden/src/scenery.ts) 实现离屏静态草地拼砖、冷月光晕、熟铁围栏与四角摇曳提灯、按实际连续路径边识别的石板路缘、路径前端符文、出怪传送门及 14 粒黄昏萤火虫；[apps/ddos-bastion](apps/ddos-bastion/src/scenery.ts) 实现离屏机房拼砖、微弱 PCB 纹理、内嵌角落青色角标与指示灯、自适应奇偶行号（含超 26 行 `AA` 等）、双层铠装光纤管道、流量驱动的 `IN-*` 入口脉冲与交叉汇聚点 `prop-junction-hub`（封包虚线绘制于顶层）；
  - **精确局部冲击波**：双端 `renderer.ts` 新增 `threatRouteById` 与 `recoilByEnd`，多出口场景下漏怪仅在对应失守出口播放局部抖动与冲击圈。
- `2026-11-24 17:30` 由 `kiro-cli`（Sonnet 5.5）完成 Codex 第 2 轮遗留 5 项收敛修复并扩展单测：
  - **稳定点击基准 + 终点局部冲击反馈**：移除对可交互网格 `layout` 的震动偏移，将 `180 ms` 漏怪受击微震与冲击波圈（`Recoil` 与 `drawShockRing`）仅作用于非交互的终点结界与源站图标层，保证帧间 `pointerDown` / `pointerUp` 与悬停预览坐标完全一致；
  - **显式整局历史清理 + 精度与键盘完善**：在双端 `hud.ts` 新增显式 `hud.resetRun()`（仅于 `retry()` 调用）以彻底保留首波前拆塔投资历史；`postmortem.ts` 防止有损通关四舍五入为 `100%`（显示一位小数或 `<100%`）并先于竖线转义反斜杠；双端 `.intel-bar` 支持 `tabindex="0"` 与内嵌焦点环，并在 `tests/apps/enhancements.test.ts` 新增 3 项回归用例。
- `2026-11-24 16:30` 针对 `c51b1d2..HEAD` 补齐两轮独立 `codex review` 交叉审查并严格通过 `kiro-cli`（Sonnet 5.5）完成全量 10 项修复（第 2 轮已收敛至 `0 P0 / 0 P1` 触发止损，保留 2 项次要 `P2` 与 3 项 `P3` 待决策）：
  - `studio.ts` 补齐 `nodeTypes[].role` 非空与 `weakTag` / `resistTag` 字符串严格校验并导出 `validateBlueprintJson`；`main.ts` 支持弹窗开启自动暂停仿真（保持原倍速）与关闭恢复、`AudioEngine.close()` 资源释放及点击启动 Boss Demo 同步解锁音效、Boss Demo 重试一键复原 4 塔并开波；
  - `renderer.ts` 将震动偏移纳入 `layout` 并对齐基准；`sprites.ts` 在结界受损闪烁时对护盾图标本身应用绯红滤镜；`styles.css` 为 `.intel-bar` 设置 `76px` 限高与纵向滚动；`preview-site.mjs` 对畸形 URL 编码捕获 `URIError` 并返回 `400 Bad Request`；
  - `postmortem.ts`、`hud.ts` 与相关文档重构结算指标：按实际剩余 SLA 比率生成标题、保留已拆除防御单位的整局投入与输出战绩、将 `MTTM` 统一更名为 `Incident Duration` 并对 Markdown 表格竖线与换行做转义，同时扩展 `tests/apps/enhancements.test.ts` 回归单测。
- `2026-11-24 11:26` 完成三大评审加分项收官打磨（零修改 `packages/flow-defense-core/` 与 `apps/*/src/game.ts`，保持双端 UI 零共享）：
  - **Tier 1**：修复 Codex Round 2 遗留的 2 项 P2（`main.ts` 组合键松开残留 `pendingCell` 防护与 `blur` 清理、`docs/MANUAL_QA.md` 1024px 描述对齐），重写面向评委的英文首屏 `README.md`（修正 `.kiro/specs/` 过时表述并嵌入 3 张实测截图）及补充 `docs/KIRO_PLAYBOOK.md` 英文完成态摘要；
  - **Tier 2**：在双端 `.stage` 底部接入 `Next-Wave Intel` 波次情报条（含 `20x20` 怪物缩略图与 `Weak:` / `Res:` 克制标签），在双端 `renderer.ts`（`observe` / `reset`）实现 `90ms` 受击闪白、`180ms` 漏怪微震（遵循 `prefers-reduced-motion`）与节流 `WEAK!` / `RESIST` 浮动提示；为 `DDoS Bastion` 新增 `postmortem.ts`（3 AM SRE 复盘统计 + `Copy Postmortem (.md)`）、为 `Crypt Warden` 结算页补充坚守时长与 MVP 防御塔，并在双端新增 1 键 `Play Boss Wave 5 Demo` 演示入口；
  - **Tier 3**：双端接入原生 `<dialog>` 模态框 `Live Blueprint Lab`（实时 `validateBlueprint()` 检查、`Validate & Apply` 单 RAF 热重载、键盘快捷键隔离），并新增统一展示入口 `portal/`、`scripts/build-site.mjs`、`scripts/preview-site.mjs`（`pnpm build:site` 生成 `dist-site/`，已纳入 `.gitignore`）及单元测试 `tests/apps/enhancements.test.ts`。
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

- `2026-11-28 00:03` GitHub 公开建库（`maydaychen/kiroween-flow-defense`）、Pages 自动部署流水线配置与三端实机浏览器复验通过：
  - **Pages 部署与真实外链**：新增 [deploy-pages.yml](.github/workflows/deploy-pages.yml)（`pnpm check` + `SITE_ORIGIN=https://maydaychen.github.io/kiroween-flow-defense pnpm build:site`），并于 [portal/index.html](portal/index.html) 与 [README.md](README.md) 补全真实仓库、`.kiro/` 索引及线上试玩链接；同步收敛 [tests/apps/enhancements.test.ts](tests/apps/enhancements.test.ts) 仅放行 `maydaychen/kiroween-flow-defense`；
  - **内置浏览器实机验收与截图刷新**：于 `http://localhost:4175/`（`1280x720`）逐页核验新版 Portal、Crypt Warden `?demo=boss`（`25` 张 `.webp` + 品牌 PNG、`KeyU` 升级、Lich Boss 血条与 `screen` 光晕）与 DDoS Bastion `?demo=boss`（`25` 张 `.webp`、无损平铺地砖、`scaleX` 冷却/Boss 血条与走廊进度条），全链路 `0` 控制台 / 页面 / 404 报错；三张实机截图均按标准 sRGB 重导出至 `docs/screenshots/`（总计 `1,062,714` bytes）；
  - **全量门禁通过**：`pnpm check && SITE_ORIGIN=https://maydaychen.github.io/kiroween-flow-defense pnpm build:site` 退出码 `0`（核心 `37` + 应用 `396` 全过）。

- `2026-11-27 10:12` 双游戏性能优化两批次（`8faffda` + 本次资源批）、Codex 交叉复审收敛与全量自动化门禁通过：
  - **批次 A（`8faffda`，渲染 / HUD / 音频 / MIME）**：[Crypt Warden](apps/crypt-warden/src/scenery-cache.ts) 拆出路径/底座/单灯固定尺寸 `screen` 光晕离屏缓存（`WeakMap` 静态拓扑签名）；[DDoS Bastion](apps/ddos-bastion/src/side-scroll-scenery.ts) 平台地砖改 `CanvasPattern` 单次填充并合并背景暗幕混合（`globalAlpha = 0.3025`），HUD 进度/血条/冷却条改用 `transform: scaleX()` 走合成层；双端用按需 `flash-cache.ts` 替换 `ctx.filter` 受击闪白，日志改增量 `feed-log.ts` 追加，`audio-sampler.ts` 按 `url@sampleRate` 安全缓存已解码 `AudioBuffer`；主画布保留完整设备原生 DPR，仅离屏缓存通过 `cacheDpr` 上限设为 `2`；[preview-site.mjs](scripts/preview-site.mjs) 补全 MIME 并用 `realpathSync` 支持符号链接启动；
  - **批次 B（无损 WebP 与分级预热）**：保留 `brand-spirit.png`、`brand-noc-spirit.png` 与 `docs/screenshots/portal.png`，将两端共 `50` 张 `256x256` 精灵与门户两张游戏截图（`crypt-warden` 先转 sRGB 再编码）用 `cwebp -lossless -z 9` 转为原尺寸无损 `.webp`（共缩减约 `1.62 MB` / `-31.4%`）；各端 `8` 张 `Lv.2 / Lv.3` 进化贴图延后至首帧后经 `requestIdleCallback` 分批预热，并在升级、`Blueprint Lab` 或 `?demo=boss` 需要时按需立即加载；
  - **Codex 两线复审与收敛**：批次 A（`0 P0 / 0 P1 / 2 P2 / 2 P3`）与批次 B（`0 P0 / 0 P1 / 1 P2 / 0 P3`）共 `3 P2 + 2 P3` 项已全数交由 `claude-opus-5.5` 修复并新增乱序与缓存隔离校验；
  - **全量自动化门禁通过**：`pnpm check && pnpm build:site` 退出码 `0`（`4` 套 TS `0` 错误、核心 `37` 用例、应用 `396` 用例含 `dwebp` 实解与乱序校验、Power 与双蓝图均通过）；内核与 `power/` 零改动，全部应用 `.ts <= 499` 行，零本机绝对路径残留；`http://localhost:4175/` 已重启加载并经 `curl` 验证 `.webp` / `.mp3` / `.png` 响应头正确（注：因当前会话未挂载 Hub 窗口，内置浏览器子代理在本次优化后实机视觉检查受阻，待重新挂载 Hub 窗口后可随时补看）。

- `2026-11-27 02:25` 双游戏全量体验升级（`C1`--`C6`、`D1`--`D10`、`G1`--`G7`）、Codex 两轮交叉复审修复与实时 Chromium 验收通过：
  - **内核与 Power 基础设施**：`applyCommand` / `applyActionCommand` 新增结构化 `RejectionCode`；`NodeBlueprint` 支持可选 `upgradeRangeBonus` / `upgradeIntervalScale`、`ThreatBlueprint` 支持可选 `spawnOnDeath`（入口压缩间距并分离分析器 `unopposedBreachDamage`）；`Action` 内核支持 Boss 50% 血量二阶段、踩 Boss 弹开、掉坑扣 `pitFallDamage` 并检查完整碰撞盒后于安全点重生、`stompDamage` / 跳跃物理参数与炮台 `windupRemainingMs`；
  - **Crypt Warden & DDoS Bastion & Portal**：塔防重平衡升级经济、`idle` 开局引导与 `Space`/`U`/`S`/`T`/右键取消、Lich 死亡分裂与顶部 Boss 血条、迫击炮抛物线/弩箭/后坐/灵魂粒子、`coverageCount` 按塔型静态缓存热力预览、Chronicle 按波汇总；横版平台 Boss 提至 `1150 HP` 并固定多 Boss 追踪血条、Bot 踩头一击秒杀、顿帧/微震/碎片粒子/落地压扁与弹簧音效、冷却零刷屏、走廊进度条与 `P`/`Esc` 暂停、死区朝向与 Boss 构图镜头；双端支持 `?demo=boss` 深链与防原型污染的 `localStorage` 最佳纪录；Portal 新增直达 Boss 按钮、Skeleton Crew 架构代码/平衡 JSON 对照区与安全 `buildSite()` 分享图装配；
  - **Codex 两轮复审与最终修复**：第 1 轮（`0 P0 / 0 P1 / 6 P2 / 6 P3`）与第 2 轮（`0 P0 / 2 P1 / 4 P2 / 4 P3`）问题（含 `buildSite` 凭据与清理范围防护、复活点碰撞盒校验、多 Boss 跟踪等）已全数由 `claude-opus-5.5` 修复；
  - **`pnpm check && pnpm build:site` 全量通过（退出码 `0`）**：`4` 套 TS `0` 错误、核心 `37` 用例、应用 `330` 用例、`Power` 双模自测、双蓝图与 `dist-site/` 装配均通过；内核 `<= 224` 行、应用 `<= 495` 行、Power `<= 472` 行，零本机绝对路径残留；
  - **实时 Chromium 全链路验收通过**（`http://localhost:4175/`，`1280x720`，`0` 控制台 / 页面 / 404 报错）：Portal 对比区与 `/og-portal.png`、双端 `?demo=boss` 直达、`Crypt Warden` `KeyU` 升级、`DDoS Bastion` 正常掉坑扣 `25 SLA %` 安全重生、Boss `1150 HP` 固定血条、冷却连按零刷屏与 `P` 键暂停均实测通过（第 2 轮 `P1`/`P2` 收尾微调后由自动化单测与静态站点重建完成复核）。

- `2026-11-27 00:15` `DDoS Bastion` 2D 横版镜头平滑优化与全量门禁通过：
  - **镜头与视差改良**：[game.ts](apps/ddos-bastion/src/game.ts) 移除转向 `±110px` 瞬跳前瞻，改为水平聚焦死区（`32%`--`50%`，初始 `40%`）与指数时间阻尼 `cameraAlpha(dtMs)`；[renderer.ts](apps/ddos-bastion/src/renderer.ts) 改按 `nowMs` 真实帧间隔驱动镜头阻尼；[side-scroll-scenery.ts](apps/ddos-bastion/src/side-scroll-scenery.ts) 下调背景网格视差倍率至 `0.32`、透明度至 `0.18` 并取消整数取整步进，消除高刷屏与转向晃动；
  - **回归门禁与本地构建**：[bastion-platformer.test.ts](tests/apps/bastion-platformer.test.ts) 新增死区转身稳态、边界追随与 `120Hz/60Hz` 时间阻尼等价测试；`pnpm check && pnpm build:site` 退出码 `0`，`dist-site/` 已重建并更新至在线预览端口 `4175`。

- `2026-11-26 08:27` `kiro-cli`（`claude-opus-5.5`）全量 P2 + 高价值 P3 修复、双视角交叉复审与实时 Chromium 冒烟验收通过：
  - **Opus 5.5 审查与两轮修复**：针对只读审查发现的 `7 P2` 与关键 `P3` 逐项修复（`HALT` 暂停禁施法、长按跳跃死亡触发 350ms 后置防误触、深渊跌落扣 SLA 与出生脚下实体支撑校验、可达拾取物与 `theoreticalBudgetCeiling` 统计语义、WAF 光束射程与 POOL 无人机发射态阶数快照、无效 Studio JSON 阻断 Boss Demo、`.kiro/specs/ddos-bastion-platformer/` 规格文档补全与 `README.md` 音频说明对齐）；
  - **双视角交叉复审收敛至 `0 P0 / 0 P1`（两轮止损）**：第 1 轮自身 Diff 审计 + `codex review --uncommitted` 发现 `5 P2 / 4 P3` 并由 `claude-opus-5.5` 全数修复；第 2 轮复审收敛至 **`0 P0 / 0 P1`**，按两轮止损保留 `4 P2 / 2 P3` 非阻塞极端边界项（拾取物 `28x28` 碰撞盒与中心点差异、高空 `y=10` 不可达拾取物理论上限标签、`8px` 小怪 `1400 px/s` 穿透 `8px` 平台、出生重叠浮点容差 `48.23 - 44`、`docs/MANUAL_QA.md` Boss 距离与声道措辞）；
  - **`pnpm check && pnpm build:site` 全量通过（退出码 `0`）**：`4` 套 TypeScript 检查 `0` 错误、`pnpm test:core`（`21` 用例）、`pnpm test:apps`（`207` 用例）、`pnpm test:power`（双模 MCP 自测）、`pnpm validate:blueprints` 与 `dist-site/` 构建均通过；`packages/flow-defense-core/src/*.ts` 最大 `239` 行、`apps/ddos-bastion/src/*.ts` 最大 `443` 行、`power/scripts/*.mjs` 最大 `451` 行，`apps/crypt-warden/` 零改动，无本机绝对路径残留；
  - **实时 Chromium 冒烟通过**（`http://localhost:4175/ddos-bastion/`，`1280x720`，`0` 控制台 / 页面 / 404 错误）：`HALT` 状态下按 `1` 无法触发 `Edge CDN`；长按 `KeyD` + `Space` 坠坑触发 `SLA BREACHED` 后继续按住并松开 `Space`，`3AM SRE POSTMORTEM` 弹窗保持开启未误触 Retry；重试进入 `Boss Arena Demo` 后释放 `3`（WAF `Lv.3`）与 `4`（POOL `Lv.2`）均正常冷却、追踪命中（`WEAK! -94`）并更新 `Syslog`。

- `2026-11-26 00:47` 双游戏类型（Dual-Genre）全量门禁、Codex 两轮交叉审查与实时 Chromium 浏览器验收通过：
  - **工程护栏全过**：`apps/crypt-warden/` Git 差异为空（零回归）；`packages/flow-defense-core/src/*.ts` 均 `<= 240` 行（上限 `250`）；`apps/*/src/*.ts` 均 `<= 495` 行（`ddos-bastion` `<= 441` 行，上限 `500`）；零跨应用导入、零本机绝对路径；
  - **`pnpm check && pnpm build:site` 全量通过（退出码 `0`）**：`4` 套 TypeScript 检查 `0` 错误、`pnpm test:core`（`3` 文件 / `17` 用例）、`pnpm test:apps`（`9` 文件 / `137` 用例）、`pnpm test:power`（`9` 次双模 MCP 请求）、`pnpm validate:blueprints`（`crypt-warden` + `ddos-bastion` `mode=side-scroll-2d` `0` 警告）与 `dist-site/` 装配均通过；
  - **Codex 两轮交叉审查收敛至 `0 P0 / 0 P1`**：第 1 轮发现 `1 P1 / 12 P2 / 4 P3`（均由对应负责人全数修复），第 2 轮复审收敛至 **`0 P0 / 0 P1`**（保留 `6 P2 / 4 P3` 非阻塞后续项）；
  - **实时 Chromium 浏览器验证通过**（`http://localhost:4175/`，`1280x720`，`0` 控制台 / 页面 / 404 错误）：Portal 双类型入口、Crypt Warden Boss Demo 零回归、以及 DDoS Bastion 2D 横版平台（`KeyD` + `Space` 二段跳、4 项技能释放与投射物渲染、Lv.2/Lv.3 升级、`Boss Arena Demo` 与 `Blueprint` Lab 热校验）均验证通过。

- `2026-11-26 00:31` 双模式 Kiro Power 与双世界蓝图门禁通过（全量 `pnpm check && pnpm build:site` 与真机浏览器验收交由 `@verifier` 统一执行）：
  - **`pnpm test:power`**：`plugin.json` / `mcp.json` / `SKILL.md` 校验通过，stdio MCP 端到端通过 `grid-flow`（`blueprint.template.json`、`crypt-warden`）与 `side-scroll-2d`（内联平台动作蓝图正反校验、技能效率分析、`ddos-bastion` 契约检查）共 `9` 次 JSON-RPC 请求；
  - **`pnpm validate:blueprints`**：`apps/crypt-warden/src/blueprint.json`（`14x9`、`90` 可建格、`5` 波次）与 `apps/ddos-bastion/src/blueprint.json`（`mode=side-scroll-2d`、`3600x640`、`16` 平台、`4` 技能、`9` 敌怪含 `1` Boss、`13` 拾取物、总可用预算 `947`）均 `0` 警告通过。

- `2026-11-25 23:50` 双世界 Lv.2 / Lv.3 进化外观与升级光效全量门禁、Codex 两轮复审与真机浏览器升级实测通过：
  - **16 枚进化 PNG 真透明像素校验通过**：全部为 `256x256` RGBA PNG（`bit=8, color=6`，四角透明度 `<= 1/255`，透明像素占比 `45.8%`--`75.5%`），目视核验与 Lv.1 风格统一且阶梯区分明确；
  - **Codex 两轮交叉审查收敛至 `0 P0 / 0 P1`**：第 1 轮（`0 P0 / 0 P1 / 2 P2 / 2 P3`）经 `kiro-cli` 全数修复（按蓝图实际 `maxLevel` 显示等级与 `MAX`、首行 `y=0` 升级标签越界翻转与四边钳制、`prefers-reduced-motion` 下光柱与冲击波定宽、战场首行 Lv.3 精灵顶边安全下移）；第 2 轮复审维持 **`0 P0 / 0 P1`**，按两轮止损保留 `2 P2 / 3 P3` 待后续决定（弹出峰值帧按缩放后边界限幅、`840x624` 窄视口首行标签全程选边不跳变、窄视口首行 `MAX` 菱形顶角余量、进化贴图延后于首屏资源预载、金色升级色值纳入各端 `DESIGN.md` 与 `theme.ts`）；
  - **`pnpm check && pnpm build:site` 全量通过（退出码 `0`）**：`4` 套 TypeScript 检查 `0` 错误、`pnpm test:core`（`2` 文件 / `9` 用例）、`pnpm test:apps`（`8` 文件 / `185` 用例，含新增 `tests/apps/upgrade-visuals.test.ts` 的 `49` 项断言）、`pnpm test:power`、`pnpm validate:blueprints` 与 `dist-site/` 装配均通过；`packages/flow-defense-core/` 与双端 `game.ts` / `hud.ts` / `audio*.ts` 保持 `0` 改动，全部 `.ts` 文件均 `<= 495` 行（零本机绝对路径）；
  - **内置浏览器实时升级实测通过**（`http://localhost:4175/`，`1280x720`）：双世界通过 `Blueprint` 临时上调预算至 `2000` 并部署全部 `4` 类防御单位，将其中两座升至 Lv.2、两座升至 Lv.3 MAX 后各自开启第 1 波交火；双方各 `8/8` 枚 `*-lv2` / `*-lv3` 资源均返回 HTTP `200`，`0` 控制台 / 页面 / 404 报错，Lv.2 / Lv.3 进化外形、`LV.3 MAX!` / `TIER 3 MAX` 上升光柱与双冲击波及常驻阶环目视清晰；预览服务保持在线供用户直接体验。

- `2026-11-25 22:36` Gemini 定制 BGM 替换后的音频解码、Codex 两轮复审、全量门禁与内置浏览器实测通过：
  - **音频解码与无缝接缝校验**：`ffmpeg` 实测两首成品 MP3 有效解码、`mean_volume` 约 `-20 dB`、跨接缝节拍间隔稳定且采样跳变 `<= 0.003`（解决上轮 `0.20` 接缝跳变问题）；
  - **Codex 两轮交叉审查收敛至 `0 P0 / 0 P1`**：第 1 轮（`0 P0 / 0 P1 / 2 P2 / 0 P3`）经 `kiro-cli` 修复（撤除已废止条款表述、指向 Google ToS / Prohibited Use Policy 并同步 `portal/index.html` 的 `39 + 2` 口径）；第 2 轮维持 **`0 P0 / 0 P1`**，按两轮止损保留 `1 P2 / 1 P3` 待后续决策（`docs/AUDIO_CREDITS.md` 中 MIT 源码再分发与 Google 条款之间的适用边界澄清，及 `dist-site/` 静态站补齐可点击 `AUDIO_CREDITS` 副本/外链）；
  - **`pnpm check && pnpm build:site` 全量通过**：4 套 TypeScript 检查 `0` 错误、`pnpm test:core`（`2` 文件 / `9` 用例）、`pnpm test:apps`（`7` 文件 / `136` 用例）、`pnpm test:power`、`pnpm validate:blueprints` 与 `dist-site/` 装配均通过；
  - **内置浏览器实测通过**（`http://localhost:4175/`，`1280x720`）：展示门户（`7/7` HTTP `200`）文案同步生效，Crypt Warden（`bgm-cemetery-CdKksV_I.mp3` 与全部 20 项外链 `.mp3` HTTP `200`）与 DDoS Bastion（`bgm-noc-CSIYUmBn.mp3` 与全部 14 项外链 `.mp3` HTTP `200`）均完成解锁与 Boss Demo、`0` 404 / 控制台 / 页面 / `decodeAudioData` 报错；本地预览服务保留在线以便用户直接试听。
- `2026-11-25 00:38` 真实采样音频升级全量门禁、Codex 两轮复审与真机浏览器运行时/解码验收通过：
  - **Codex 两轮交叉审查收敛至 `0 P0 / 0 P1`**：第 1 轮（`0 P0 / 1 P1 / 3 P2 / 3 P3`）已通过 `kiro-cli` 全数修复（补齐 `docs/AUDIO_CREDITS.md` 41 文件逐条 CC0 溯源、按发射单位 `throttleKey` 限频、蓝图驱动 `chill` 采样层、`80 / 100 BPM` 节拍对齐 BGM、独立 `duckGain` 乘法闪避与保持、`AbortController` 加载中止、URL 身份轮播）；第 2 轮复审维持 **`0 P0 / 0 P1`**，按两轮止损保留 `2 P2 / 2 P3` 待用户试听后决定是否继续精修（寒霜主音与 `chill` 合并共占 1 声部、`bgm-cemetery.mp3` `36s` 接缝尚存 `0.20` 波形跳变、Bastion 部署/WAF 采样时长略超早期合成规格以及击杀限频时间戳串联边界）；
  - **`pnpm check && pnpm build:site` 全量通过（退出码 `0`）**：4 套 TypeScript 检查 `0` 错误、`pnpm test:core`（`2` 文件 / `9` 用例）、`pnpm test:apps`（`7` 文件 / `136` 用例，含 `audio-samples.test.ts` `32` 项）、`pnpm test:power`、`pnpm validate:blueprints` 与 `dist-site/` 装配均通过；`packages/flow-defense-core/`、`game.ts`、`hud.ts` 与 `audio-voices.ts` 保持 `0` 改动，全部 `.ts` 文件均 `<= 500` 行；
  - **真机浏览器运行时与解码验收通过**（`http://localhost:4175/`，`1280x720`）：双世界完成点击解锁、建塔/部署、`Boss Wave 5 Demo` 战斗与升级/静音切换，Crypt Warden `20` 个独立 `.mp3` 外链与 `21` 项音频（含 `<4 KB` Vite 内联）、DDoS Bastion `14` 个独立 `.mp3` 外链与 `20` 项音频均正常加载与解码，`0` 404、`0` 控制台/页面/`decodeAudioData` 报错；预览服务继续保留运行以便人工听感验收。
- `2026-11-24 23:25` 路旁实景升级全量门禁、Codex 两轮复审与真机双分辨率视觉验收通过：
  - **Codex 两轮交叉审查收敛至 `0 P0 / 0 P1`**：第 1 轮（0 P0 / 0 P1 / 1 P2 / 2 P3）经 `kiro-cli` 修复（双端静态道具规划与离屏层缓存、`IN-*` 入口徽标置于道具之上、底座改用 `COLORS.bgElevated`）；第 2 轮复审维持 **0 P0 / 0 P1**，按双轮止损保留 1 项次要 `P2` 与 1 项 `P3`（共享入口 `IN-*` 标签置于底座之上及静态蓝图拓扑键惰性缓存）；
  - **`pnpm check && pnpm build:site` 全量通过（退出码 `0`）**：4 套 TypeScript 0 错误、`pnpm test:core`（2 文件 / 9 用例）、`pnpm test:apps`（6 文件 / 104 用例，含新增 `tests/apps/scenery.test.ts` 的 10 项路径隔离、邻路矮景、建塔清场/拆塔恢复与非标准地图边界测试）、`pnpm test:power`、`pnpm validate:blueprints` 与 `dist-site/` 装配均过；`packages/flow-defense-core/` 与双端 `game.ts` 保持 0 改动；
  - **真机浏览器双分辨率可视化验收通过**（`http://localhost:4175/`，`1024x768` & `1280x720`）：展示门户（`7/7` HTTP `200`，零横向滚动）、`crypt-warden`（`30/30` HTTP `200`，按 `1` 暗化景物、`(3, 3)` 建塔清场并生成石台，Boss Demo 实景交火清晰）与 `ddos-bastion`（`36/36` HTTP `200`，按 `1` 亮起青框、`(4, 4)` 清场并生成安装底板，Boss Demo `IN-0` / `IN-1` 与战斗反馈可读）均 `0` 报错，已刷新并目视核对全部 3 张实测截图，临时预览服务与监听端口均已清理。
- `2026-11-24 22:00` 音效 DSP 升级全量门禁、Codex 两轮复审与真机浏览器运行时联调通过：
  - **Codex 两轮交叉审查收敛至 `0 P0 / 0 P1`**：第 1 轮（0 P0 / 0 P1 / 0 P2 / 4 P3）经 `kiro-cli` 修复（`resetRun()` 取消残留延迟音、先处理 `node_sold` 再清位置缓存、同帧升级延后于部署、按帧等待缩短批量部署错峰预算）；第 2 轮复审维持 **0 P0 / 0 P1**，按两轮止损保留 1 项次要 `P2` 与 2 项 `P3`（`resetRun()` 未冲刷共享 `ConvolverNode` 混响尾音、上下文非 `running` 时静音走 `25 ms` 渐变及 `eliminatedStep` 未归零）待听感复核后裁决；
  - **`pnpm check && pnpm build:site` 全量通过（退出码 `0`）**：4 套 TypeScript 0 错误、`pnpm test:core`（2 文件 / 9 用例）、`pnpm test:apps`（5 文件 / 94 用例，含 `cellToPan`、Spec 时长/频段参数范围与无 `AudioContext` 静默回退测试）、`pnpm test:power`、`pnpm validate:blueprints` 与 `dist-site/` 构建全过；`packages/flow-defense-core/` 与双端 `game.ts` 保持 0 改动；
  - **真机浏览器运行时联调通过**（`http://localhost:4175/`，`1280x720`）：双端完成解锁、建塔/部署、`Boss Wave 5 Demo` 2x 激战与胜负重开、`sound on <-> muted` 切换与 `Blueprint` 热重载，0 控制台/页面报错、0 失败请求、**0 音频文件网络请求**（Crypt `33/33`、Bastion `25/25` 本地资源 HTTP `200`）；已关闭临时预览服务并确认无残留监听，物理扬声器实际听感需人工按 `docs/MANUAL_QA.md` 试听验收。
- `2026-11-24 21:20` 场景升级全量门禁、Codex 两轮复审与真机视觉验收通过：
  - **Codex 两轮交叉审查**：第 1 轮（3 P2 / 4 P3）由 `kiro-cli` 全数修复（连续边路缘、封包置顶、离屏地面缓存、门前符文、角灯内移、超 26 行编码与流量驱动光效）；第 2 轮复审确认上述 7 项全部解决并维持 **0 P0 / 0 P1**（触发 2 轮止损，保留 2 项次要 `P2` 与 4 项 `P3`：正常入站洋红脉冲色调、64x64 地图静态路面与几何缓存、场景氛围微粒同步 `animClockMs` 及 5 路合并长徽标限宽）；
  - **`pnpm check && pnpm build:site`**：退出码 `0`，4 套 TypeScript 检查 0 错误、`pnpm test:core`（2 文件 / 9 用例）、`pnpm test:apps`（5 文件 / 82 用例）、`pnpm test:power` 与 `pnpm validate:blueprints` 全过；双端 `.ts` 文件均 `<= 486` 行（`packages/flow-defense-core/` 与 `apps/*/src/game.ts` 0 改动）；
  - **真机浏览器实测与截图刷新**（`http://localhost:4175/`，`1280x720` & `1024x768`）：双端各 17 个本地资源及展示门户 7 个资源全部 HTTP `200`（`0` 控制台/页面/404 报错），悬停 `COV`/建塔光圈高对比无遮挡，已刷新 `docs/screenshots/{crypt-warden,ddos-bastion,portal}.png` 并关闭临时预览服务。
- `2026-11-24 17:30` `kiro-cli` 修复后全量门禁与 Codex 复核通过：
  - `pnpm check && pnpm build:site` 退出码 `0`：4 套 TypeScript 检查 0 错误、`pnpm test:core`（2 文件 / 9 用例）、`pnpm test:apps`（5 文件 / 82 用例，含新增 3 项精度与 GFM 转义回归测试）、`pnpm test:power`、`pnpm validate:blueprints` 与 `dist-site/` 装配均通过；双端 `.ts` 文件均 `<= 500` 行（最高 `renderer.ts` 499 行）；
  - `codex review --uncommitted` 复核确认原有 5 项均已解决并维持 **0 P0 / 0 P1**（剩余 1 P2：`ddos-bastion` 多出口中仅对失守出口播放局部冲击波；1 P3：反引号行内代码反斜杠转义权衡）。
- `2026-11-24 16:30` 两轮 `codex review` + `kiro-cli` 修复后全量验收通过：
  - `codex review --base c51b1d2`（0 P0 / 0 P1 / 7 P2 / 5 P3）-> `kiro-cli` 修复 -> `codex review --uncommitted` 复审收敛至 **0 P0 / 0 P1**（剩余 2 P2 / 3 P3：震动期间静止边缘点击坐标漂移与首波前全拆装置历史清理边界等次要项）；
  - `pnpm check && pnpm build:site` 退出码 `0`：4 套 TypeScript 检查 0 错误、`pnpm test:core`（2 文件 / 9 用例）、`pnpm test:apps`（5 文件 / 79 用例，含新增校验、历史保留与 Markdown 转义测试）、`pnpm test:power` 与 `pnpm validate:blueprints` 全过；双端 `.ts` 文件均 `<= 500` 行（最高 `renderer.ts` 499 行）；
  - `http://localhost:4175/` 运行时点检通过：`curl` 畸形路径 `/%E0%A4%A` 返回 `400` 且 `/` 保持 `200`；真实浏览器验证字段级拒收、`Blueprint` 弹窗冻结与保留 `2x` 恢复、结算显示 `Incident duration`、`RETRY INCIDENT` / `Keep Vigil Again` 完整复原 4 防线并重启第 1 波（`0` 控制台/页面/网络报错；已关闭临时预览进程）。
- `2026-11-24 11:26` 全量检查与统一展示站点真实浏览器端到端验证通过：
  - `pnpm check && pnpm build:site` 退出码 `0`：4 套 TypeScript 检查 0 错误、`pnpm test:core`（2 文件 / 9 用例）、`pnpm test:apps`（5 文件 / 65 用例，含新增 `tests/apps/enhancements.test.ts` 的 Boss Demo 与 SRE Postmortem 5 用例）、`pnpm test:power`、`pnpm validate:blueprints` 与 `dist-site/` 装配全部通过；双端所有 `.ts` 源码均 `<= 500` 行；
  - `http://localhost:4175/`（`pnpm preview:site`）真实浏览器全链路验收通过：
    - Portal `/`：`1280x720` 与 `1024x768` 零横向溢出、0 控制台/网络/404 报错（7/7 本地资源 `200`）、`Copy Kiro Prompt` 更新为 `Copied Prompt!`；
    - `/crypt-warden/`：`1280x720` 单行顶栏（52px）与 `1024x768` 零裁切换行（88.5px）、`.intel-bar` 显示图标与 `Weak:`/`Res:`、`Blueprint` 非法 JSON 禁用应用 / 合法 JSON 热重载（`Soul 500`）、`Boss Wave 5 Demo` 4 塔就位与巫妖领主交战；
    - `/ddos-bastion/`：`1280x720` 单行顶栏（48px）与 `1024x768` 零裁切换行（84.4px）、`Blueprint` 非法 JSON 禁用 / 合法 JSON 热重载（`Compute 420`）、`Boss Wave 5 Demo` 4 组件与 SYN Tsunami 交战（可见受击闪白、`WEAK!` 与 `RESIST` 提示）、`2x` 结算显示 `INC-8735 // 3AM SRE POSTMORTEM` 与 MVP 组件，点击 `Copy Postmortem (.md)` 显示 `Copied .md!`；
  - 已保存实测截图至 `docs/screenshots/{portal,crypt-warden,ddos-bastion}.png` 并关闭临时预览后台服务，释放 4175 端口（物理扬声器音频播放与 Devpost 视频/公开部署由人工后续执行）。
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
