import type { ActionWorldBlueprint, ValidationIssue } from "@kiroween/flow-defense-core";
import { createRetryGuard } from "./controls";
import { SLA_ALARM_RATIO, VOCAB, zoneForX, type ActionGameView, type SkillCardSummary, type Speed } from "./game";
import { buildPostmortem, formatDuration, formatPostmortemMarkdown, incidentIdFromBlueprint, type PostmortemSummary } from "./postmortem";
import { getBrandSpriteUrl, getNodeSpriteUrl, getThreatSpriteUrl } from "./sprite-assets";
import { cssVariables, protocolCode } from "./theme";

export interface HudHandlers {
  castSkill(index: number): void;
  upgradeSkill(index: number): void;
  startRun(): void;
  jumpToBoss(): void;
  setSpeed(s: Speed): void;
  openBlueprint(): void;
  toggleMute(): void;
  retry(): void;
  /** Whether the jump key (Space/W/Up) is currently held; Retry focus waits until it is released. */
  isJumpHeld?(): boolean;
}

export interface Hud {
  readonly canvas: HTMLCanvasElement;
  readonly stage: HTMLElement;
  update(view: ActionGameView, skills: readonly SkillCardSummary[]): void;
  setMuted(muted: boolean): void;
  resetRun(): void;
}

const SPEEDS: { id: Speed; label: string }[] = [
  { id: "1x", label: "1x" },
  { id: "2x", label: "2x" },
  { id: "pause", label: "HALT" }
];

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  cls = "",
  text = "",
  attrs: Record<string, string> = {}
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text) node.textContent = text;
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
  return node;
}

function applyTheme(): void {
  const style = document.documentElement.style;
  for (const [k, v] of Object.entries(cssVariables())) style.setProperty(k, v);
}

/** Shows each Blueprint issue with its path and message instead of the stage. */
export function showBlueprintErrors(root: HTMLElement, issues: readonly ValidationIssue[]): void {
  applyTheme();
  const box = el("section", "errors");
  box.append(el("h1", "", "NOC offline: blueprint rejected"));
  box.append(el("p", "", "The ActionWorldBlueprint failed validation:"));
  const list = el("ul");
  for (const issue of issues) list.append(el("li", "", `${issue.path}: ${issue.message}`));
  box.append(list);
  root.replaceChildren(box);
}

function stat(cls: string, label: string): { wrap: HTMLElement; value: HTMLElement } {
  const wrap = el("div", `stat ${cls}`);
  const value = el("output", "num", "0");
  wrap.append(el("span", "stat-label", label), value);
  return { wrap, value };
}

export function createHud(root: HTMLElement, blueprint: ActionWorldBlueprint, h: HudHandlers): Hud {
  applyTheme();
  const { budgetLabel, integrityLabel, maxIntegrity } = blueprint.resources;

  const top = el("header", "topbar");
  const title = el("h1", "title");
  title.append(
    el("img", "brand-icon", "", {
      src: getBrandSpriteUrl(),
      alt: "",
      width: "28",
      height: "28",
      decoding: "async"
    }),
    document.createTextNode("DDOS BASTION // NOC-03")
  );
  const incident = stat("incident", "Incident");
  incident.value.textContent = incidentIdFromBlueprint(blueprint.id);
  const compute = stat("compute", budgetLabel);
  const sla = stat("sla", integrityLabel);
  const zoneStat = stat("zone", "Zone");
  const score = stat("score", "Score");
  const timer = stat("time", "Time");

  const speed = el("div", "seg", "", { role: "radiogroup", "aria-label": "Simulation rate" });
  const blurOnMouse = (ev: MouseEvent): void => {
    if (ev.detail > 0 && ev.currentTarget instanceof HTMLElement) ev.currentTarget.blur();
  };
  const speedButtons = SPEEDS.map((s) => {
    const b = el("button", "", s.label, { type: "button", role: "radio", "aria-checked": "false" });
    b.addEventListener("click", (ev) => {
      blurOnMouse(ev);
      h.setSpeed(s.id);
    });
    speed.append(b);
    return b;
  });

  const bossBtn = el("button", "boss-btn", VOCAB.bossDemo, { type: "button", title: "Jump directly to Origin Core Boss Arena" });
  bossBtn.addEventListener("click", (ev) => {
    blurOnMouse(ev);
    h.jumpToBoss();
  });
  const studioBtn = el("button", "studio-btn", "Blueprint", { type: "button", title: "Live Blueprint Lab" });
  studioBtn.addEventListener("click", (ev) => {
    blurOnMouse(ev);
    h.openBlueprint();
  });
  const mute = el("button", "mute", "sound on", { type: "button", "aria-pressed": "false" });
  mute.addEventListener("click", (ev) => {
    blurOnMouse(ev);
    h.toggleMute();
  });
  const start = el("button", "start", VOCAB.startRun, { type: "button" });
  start.addEventListener("click", (ev) => {
    blurOnMouse(ev);
    if (start.dataset.mode === "restart") h.retry();
    else h.startRun();
  });
  top.append(
    title,
    incident.wrap,
    compute.wrap,
    sla.wrap,
    zoneStat.wrap,
    score.wrap,
    timer.wrap,
    el("span", "spacer"),
    speed,
    bossBtn,
    studioBtn,
    mute,
    start
  );

  const stage = el("main", "stage");
  const canvasWrap = el("div", "canvas-wrap");
  const canvas = el("canvas");
  const banner = el("div", "banner");
  const toast = el("div", "toast", "", { role: "status", "aria-live": "polite" });
  toast.hidden = true;
  canvasWrap.append(canvas, banner, toast);
  const intelBar = el("section", "intel-bar", "", { "aria-label": "Threat telemetry intel and controls", tabindex: "0" });
  stage.append(canvasWrap, intelBar);

  const rail = el("aside", "rail");
  const dockWrap = el("section");
  dockWrap.append(el("h2", "", "Cloud Service Skills"));
  const dock = el("div", "dock");

  interface CardRefs {
    card: HTMLElement;
    icon: HTMLImageElement;
    level: HTMLElement;
    role: HTMLElement;
    cdBar: HTMLElement;
    upBtn: HTMLButtonElement;
  }

  const cardRefs: CardRefs[] = blueprint.skills.map((sk, i) => {
    const card = el("div", "skill-card");
    const castBtn = el("button", "skill-cast", "", {
      type: "button",
      title: `Cast ${sk.name} (${i + 1})`
    });
    const iconUrl = getNodeSpriteUrl(sk.id, 1) ?? "";
    const icon = el("img", "card-icon", "", { src: iconUrl, alt: sk.name, width: "40", height: "40", decoding: "async" });
    const headRow = el("div", "skill-head");
    const name = el("span", "name");
    name.append(el("span", "badge", `[${i + 1}]`), document.createTextNode(sk.name));
    const level = el("span", "skill-lv num", "Lv.1");
    headRow.append(name, level);

    const role = el("div", "role");
    role.append(el("span", "code", protocolCode(sk.id)), document.createTextNode(` ${sk.damageTag} · ${sk.damage} dmg`));

    const cdTrack = el("div", "cd-track");
    const cdBar = el("div", "cd-fill");
    cdTrack.append(cdBar);
    castBtn.append(icon, headRow, role, cdTrack);
    castBtn.addEventListener("click", (ev) => {
      blurOnMouse(ev);
      h.castSkill(i + 1);
    });

    const upBtn = el("button", "skill-up", "UPGRADE", {
      type: "button",
      title: `Upgrade ${sk.name} (Shift+${i + 1})`
    });
    upBtn.addEventListener("click", (ev) => {
      blurOnMouse(ev);
      h.upgradeSkill(i + 1);
    });

    card.append(castBtn, upBtn);
    dock.append(card);
    return { card, icon, level, role, cdBar, upBtn };
  });
  dockWrap.append(dock);

  const controlsBox = el("section", "controls-box");
  controlsBox.append(
    el("h2", "", "Field Controls"),
    el("p", "controls-line", "A/D or Arrows: Move · W/Space: Jump & Double-Jump"),
    el("p", "controls-line", "1-4: Cast Skill · Shift+1-4 or Button: Upgrade Lv.1→3")
  );

  const chron = el("section", "chronicle");
  chron.append(el("h2", "", VOCAB.chronicle));
  const log = el("ol", "", "", { "aria-live": "off" });
  chron.append(log);
  rail.append(dockWrap, controlsBox, chron);

  const overlay = el("div", "overlay", "", { role: "dialog", "aria-modal": "true" });
  overlay.hidden = true;
  const sheet = el("div", "sheet");
  // Focusable programmatically only, so opening the overlay can pull focus off underlying top-bar buttons.
  sheet.tabIndex = -1;
  const oKicker = el("div", "overlay-kicker");
  const stamp = el("h2", "stamp");
  const oStatus = el("p", "postmortem-status");
  const oScore = el("dd", "num");
  const oSla = el("dd", "num");
  const oBoss = el("dd", "num");
  const oElim = el("dd", "num");
  const oDur = el("dd", "num");
  const oInvested = el("dd", "num");
  const oMvp = el("dd", "num");
  const oList = el("dl");
  for (const [label, dd] of [
    ["Score", oScore],
    [integrityLabel, oSla],
    ["SYN Tsunami Boss", oBoss],
    ["Anomalies mitigated", oElim],
    ["Incident duration", oDur],
    ["Compute invested", oInvested],
    ["MVP Cloud Skill", oMvp]
  ] as const) {
    oList.append(el("dt", "", label), dd);
  }
  const overlayActions = el("div", "overlay-actions");
  const copyPm = el("button", "copy-md", "Copy Postmortem (.md)", { type: "button" });
  const retry = el("button", "replay", VOCAB.replay, { type: "button" });
  const retryGuard = createRetryGuard();
  const clockMs = (): number => (typeof performance !== "undefined" ? performance.now() : Date.now());
  retry.addEventListener("click", () => {
    if (retryGuard.canActivate(clockMs())) h.retry();
  });
  overlayActions.append(copyPm, retry);
  sheet.append(oKicker, stamp, oStatus, oList, overlayActions);
  overlay.append(sheet);

  let latestPm: PostmortemSummary | null = null;
  let copyTimer = 0;
  copyPm.addEventListener("click", () => {
    if (!latestPm) return;
    window.clearTimeout(copyTimer);
    const md = formatPostmortemMarkdown(latestPm);
    if (!navigator.clipboard?.writeText) {
      copyPm.textContent = "Clipboard unavailable";
      copyTimer = window.setTimeout(() => { copyPm.textContent = "Copy Postmortem (.md)"; }, 2200);
      return;
    }
    void navigator.clipboard.writeText(md).then(
      () => {
        copyPm.textContent = "Copied .md!";
        copyTimer = window.setTimeout(() => { copyPm.textContent = "Copy Postmortem (.md)"; }, 2000);
      },
      () => {
        copyPm.textContent = "Copy blocked";
        copyTimer = window.setTimeout(() => { copyPm.textContent = "Copy Postmortem (.md)"; }, 2200);
      }
    );
  });

  const shell = el("div", "shell");
  shell.append(top, stage, rail, overlay);
  root.replaceChildren(shell);

  const cache = new Map<string, string>();
  const set = (key: string, value: string, apply: (v: string) => void): void => {
    if (cache.get(key) === value) return;
    cache.set(key, value);
    apply(value);
  };

  function updateIntel(view: ActionGameView): void {
    const boss = view.sim.enemies.find((e) => e.behavior === "boss");
    const bossKey = boss ? `${Math.round(boss.hp)}/${boss.maxHp}:${boss.engaged}` : "none";
    const zone = zoneForX(view.sim.player.x, blueprint.physics.worldWidth);
    set("intel", `${zone.index}:${bossKey}`, () => {
      const head = el("span", "intel-head");
      const tag = el("span", `intel-tag ${zone.index === 3 ? "active" : ""}`, `Z0${zone.index}`);
      head.append(tag, el("span", "intel-title", zone.label.replace(/^ZONE 0\d \/\/ /, "")));
      const chips = blueprint.enemyTypes.map((et) => {
        const chip = el("span", "intel-chip");
        const iconUrl = getThreatSpriteUrl(et.id);
        if (iconUrl) {
          chip.append(el("img", "intel-icon", "", { src: iconUrl, alt: "", width: "20", height: "20", decoding: "async" }));
        }
        chip.append(el("span", "intel-name", et.name));
        if (et.weakTag) chip.append(el("span", "intel-weak", `Weak:${et.weakTag}`));
        if (et.resistTag) chip.append(el("span", "intel-res", `Res:${et.resistTag}`));
        return chip;
      });
      intelBar.replaceChildren(head, ...chips);
    });
  }

  function updateLog(view: ActionGameView): void {
    const first = view.feed[0]?.seq ?? 0;
    const last = view.feed[view.feed.length - 1]?.seq ?? 0;
    set("log", `${first}:${last}:${view.feed.length}`, () => {
      log.replaceChildren(...view.feed.map((line) => el("li", line.kind === "info" ? "" : line.kind, line.text)));
      log.scrollTop = log.scrollHeight;
    });
  }

  function update(view: ActionGameView, skills: readonly SkillCardSummary[]): void {
    const { sim } = view;
    const slaPct = maxIntegrity > 0 ? Math.round((sim.integrity / maxIntegrity) * 100) : 0;
    set("compute", String(Math.round(sim.budget)), (v) => (compute.value.textContent = v));
    set("sla", String(slaPct), (v) => (sla.value.textContent = v));
    set("slaLow", String(sim.integrity <= maxIntegrity * SLA_ALARM_RATIO), (v) => sla.value.classList.toggle("low", v === "true"));
    const zone = zoneForX(sim.player.x, blueprint.physics.worldWidth);
    set("zone", `${zone.index}/3`, (v) => (zoneStat.value.textContent = v));
    set("score", String(Math.round(sim.score)), (v) => (score.value.textContent = v));
    set("timer", formatDuration(sim.elapsedMs), (v) => (timer.value.textContent = v));

    speedButtons.forEach((b, i) => {
      const id = SPEEDS[i]?.id ?? "1x";
      set(`speed${i}`, String(view.speed === id), (v) => b.setAttribute("aria-checked", v));
    });

    const isIdle = sim.phase === "idle";
    set("startBtn", isIdle ? "start" : "restart", (v) => {
      start.dataset.mode = v;
      start.textContent = v === "start" ? VOCAB.startRun : "RESTART";
    });

    const bossBanner = view.effectsClockMs < view.effects.bossBannerUntilMs;
    const introBanner = sim.phase === "running" && sim.elapsedMs < 2400;
    const bannerText = bossBanner ? "ALERT // SYN TSUNAMI BOSS ENGAGED" : introBanner ? zone.label : "";
    set("banner", bannerText, (v) => {
      banner.textContent = v;
      banner.classList.toggle("show", v !== "");
    });

    const toastText = view.toast && view.effectsClockMs < view.toast.untilMs ? view.toast.text : "";
    set("toast", toastText, (v) => {
      toast.textContent = v;
      toast.hidden = v === "";
    });

    skills.forEach((sk, i) => {
      const ref = cardRefs[i];
      if (!ref) return;
      const { slot, blueprint: bp, damage, upgradeCost } = sk;
      const cdFrac = bp.cooldownMs > 0 ? Math.min(1, Math.max(0, slot.cooldownRemainingMs / bp.cooldownMs)) : 0;
      ref.cdBar.style.width = `${Math.round((1 - cdFrac) * 100)}%`;
      set(`skReady${i}`, String(slot.cooldownRemainingMs <= 0), (v) => ref.card.classList.toggle("on-cd", v !== "true"));
      set(`skTier${i}`, String(slot.level), (v) => {
        const lv = Number(v);
        ref.level.textContent = `Lv.${lv}/${bp.maxLevel}`;
        ref.card.classList.toggle("tier-2", lv === 2);
        ref.card.classList.toggle("tier-3", lv >= 3);
        const url = getNodeSpriteUrl(bp.id, lv);
        if (url) ref.icon.src = url;
        ref.role.replaceChildren(
          el("span", "code", protocolCode(bp.id)),
          document.createTextNode(` ${bp.damageTag} · ${Math.round(damage)} dmg`)
        );
      });
      const upLabel = upgradeCost === null ? VOCAB.maxLevel : `UP ${upgradeCost}`;
      set(`skUpLabel${i}`, upLabel, (v) => (ref.upBtn.textContent = v));
      const cantUp = upgradeCost === null || sim.budget < upgradeCost || sim.phase === "victory" || sim.phase === "defeat";
      set(`skUpDis${i}`, String(cantUp), (v) => (ref.upBtn.disabled = v === "true"));
    });

    updateIntel(view);
    updateLog(view);

    const over = sim.phase === "victory" || sim.phase === "defeat";
    set("overlay", over ? sim.phase : "", (v) => {
      overlay.hidden = v === "";
      overlay.classList.toggle("victory", v === "victory");
      overlay.classList.toggle("defeat", v === "defeat");
      stamp.textContent = v === "victory" ? VOCAB.victory : v === "defeat" ? VOCAB.defeat : "";
      if (v === "") {
        latestPm = null;
        copyPm.textContent = "Copy Postmortem (.md)";
        retryGuard.close();
      } else {
        retryGuard.open(clockMs());
        // Move focus off any top-bar button (e.g. RESTART) so Enter cannot bypass the Retry guard window.
        sheet.focus();
      }
    });
    // Focus Retry only after the grace window and once Space is released, so a held jump never auto-clicks it.
    // Leave focus alone if the player already tabbed to Copy Postmortem.
    if (over && retryGuard.takeFocus(clockMs(), h.isJumpHeld?.() ?? false) && document.activeElement !== copyPm) retry.focus();
    if (over) {
      const pm = buildPostmortem(view, blueprint);
      latestPm = pm;
      set("oKicker", `${pm.incidentId} // 3AM SRE POSTMORTEM`, (v) => (oKicker.textContent = v));
      set("oStatus", pm.headline, (v) => (oStatus.textContent = v));
      set("oScore", String(pm.score), (v) => (oScore.textContent = v));
      set("oSla", pm.slaRemaining, (v) => (oSla.textContent = v));
      set("oBoss", pm.bossStatus, (v) => (oBoss.textContent = v));
      set("oElim", String(pm.anomaliesMitigated), (v) => (oElim.textContent = v));
      set("oDur", pm.durationLabel, (v) => (oDur.textContent = v));
      set("oInvested", String(pm.computeInvested), (v) => (oInvested.textContent = v));
      set("oMvp", pm.mvpSkill, (v) => (oMvp.textContent = v));
    }
  }

  function setMuted(muted: boolean): void {
    mute.textContent = muted ? "muted" : "sound on";
    mute.setAttribute("aria-pressed", String(muted));
  }

  function resetRun(): void {
    cache.clear();
  }

  return { canvas, stage: canvasWrap, update, setMuted, resetRun };
}
