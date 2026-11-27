import type { ActionWorldBlueprint, ValidationIssue } from "@kiroween/flow-defense-core";
import { createCachedSetter, el } from "./dom";
import { FEED_LIMIT, SLA_ALARM_RATIO, VOCAB, zoneForX, type ActionGameView, type SkillCardSummary, type Speed } from "./game";
import { createFeedLog } from "./feed-log";
import { createIntelBar } from "./intel-bar";
import { formatDuration, incidentIdFromBlueprint } from "./postmortem";
import { createRunOverlay } from "./run-overlay";
import { getBrandSpriteUrl, getNodeSpriteUrl } from "./sprite-assets";
import { cssVariables, protocolCode } from "./theme";

// Re-exported so callers keep importing HUD helpers from "./hud".
export { BOSS_PHASE_LABELS, bossPhaseKey, corridorPercent, threatOrderForZone } from "./intel-bar";

/** Duration of the CSS shake on a skill card tapped during cooldown. */
export const COOLDOWN_SHAKE_MS = 220;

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
  setMuted(muted: boolean, locked?: boolean): void;
  resetRun(): void;
}

/** Only 1x and HALT are offered; `game.ts` keeps the "2x" Speed for tests and tooling. */
export const SPEEDS: readonly { id: Speed; label: string }[] = [
  { id: "1x", label: "1x" },
  { id: "pause", label: "HALT" }
];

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
    el("p", "controls-line", "1-4: Cast Skill · Shift+1-4 or Button: Upgrade Lv.1→3"),
    el("p", "controls-line", "P / Esc: HALT or resume the incident clock")
  );

  const chron = el("section", "chronicle");
  chron.append(el("h2", "", VOCAB.chronicle));
  const log = el("ol", "", "", { "aria-live": "off" });
  const feedLog = createFeedLog(log, FEED_LIMIT, (line) => el("li", line.kind === "info" ? "" : line.kind, line.text));
  chron.append(log);
  rail.append(dockWrap, controlsBox, chron);

  const cache = new Map<string, string>();
  const set = createCachedSetter(cache);
  const overlay = createRunOverlay(blueprint, set, { retry: () => h.retry(), isJumpHeld: () => h.isJumpHeld?.() ?? false });
  const intel = createIntelBar(intelBar, blueprint, set);

  const shell = el("div", "shell");
  shell.append(top, stage, rail, overlay.root);
  root.replaceChildren(shell);

  /** Restarts the 220ms CSS shake on a card tapped during cooldown. */
  let lastNudgeSeq = 0;
  // One pending clear per card: a repeat tap cancels the old timer so the new shake runs its full length.
  const nudgeTimers = new Map<number, number>();
  function nudgeCard(view: ActionGameView): void {
    const n = view.cooldownNudge;
    if (!n || n.seq === lastNudgeSeq) return;
    lastNudgeSeq = n.seq;
    const idx = blueprint.skills.findIndex((sk) => sk.id === n.skillId);
    const card = cardRefs[idx]?.card;
    if (!card) return;
    const pending = nudgeTimers.get(idx);
    if (pending !== undefined) window.clearTimeout(pending);
    card.classList.remove("cd-nudge");
    void card.offsetWidth;
    card.classList.add("cd-nudge");
    nudgeTimers.set(
      idx,
      window.setTimeout(() => {
        nudgeTimers.delete(idx);
        card.classList.remove("cd-nudge");
      }, COOLDOWN_SHAKE_MS + 40)
    );
  }

  function updateLog(view: ActionGameView): void {
    feedLog.sync(view.feed);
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
      // Compositor-only fill: scaleX on a full-width bar instead of a layout-triggering width.
      set(`skCd${i}`, `scaleX(${Math.round((1 - cdFrac) * 100) / 100})`, (v) => (ref.cdBar.style.transform = v));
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

    intel.update(view);
    updateLog(view);
    nudgeCard(view);
    overlay.update(view);
  }

  function setMuted(muted: boolean, locked = false): void {
    const mode = muted ? "muted" : locked ? "locked" : "on";
    set("mute", mode, (m) => {
      mute.textContent = m === "muted" ? "muted" : m === "locked" ? "enable sound" : "sound on";
      mute.setAttribute("aria-pressed", String(m === "muted"));
      mute.classList.toggle("locked", m === "locked");
      mute.title = m === "locked" ? "Browser paused autoplay -- click once to enable sound" : "";
    });
  }

  function resetRun(): void {
    cache.clear();
    feedLog.reset(); // retry / Boss Demo restart the feed at seq 1.
  }

  return { canvas, stage: canvasWrap, update, setMuted, resetRun };
}
