import type { PlacedNode, TargetingMode, ValidationIssue, WorldBlueprint } from "@kiroween/flow-defense-core";
import { FEED_LIMIT, VOCAB, type GameView, type Inspector, type Speed } from "./game";
import { getBrandSpriteUrl, getNodeSpriteUrl, getThreatSpriteUrl } from "./sprite-assets";
import { createFeedLog } from "./feed-log";
import { KEYS_TEXT, bannerFor } from "./guidance";
import { formatElapsed, type RecordOutcome } from "./records";
import { drawNode } from "./sprites";
import { cssVariables } from "./theme";

export interface HudHandlers {
  arm(index: number): void;
  startWave(): void;
  setSpeed(s: Speed): void;
  openBlueprint(): void;
  toggleMute(): void;
  setTargeting(mode: TargetingMode): void;
  upgrade(): void;
  sell(): void;
  retry(): void;
}

export interface Hud {
  readonly canvas: HTMLCanvasElement;
  readonly stage: HTMLElement;
  update(view: GameView, inspector: Inspector | null): void;
  setMuted(muted: boolean, locked?: boolean): void;
  /** Shows (or clears, with null) the best-record panel on the victory sheet. */
  setRecord(outcome: RecordOutcome | null): void;
  /** Clears the whole-run appliance history. Call when a run restarts. */
  resetRun(): void;
}

const TARGET_MODES: TargetingMode[] = ["first", "strongest", "closest"];
const SPEEDS: { id: Speed; label: string }[] = [
  { id: "1x", label: "1x" },
  { id: "2x", label: "2x" },
  { id: "pause", label: "Pause" }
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

/** Shows each Blueprint issue with its path and message instead of the battlefield. */
export function showBlueprintErrors(root: HTMLElement, issues: readonly ValidationIssue[]): void {
  applyTheme();
  const box = el("section", "errors");
  box.append(el("h1", "", "The vigil cannot begin"));
  box.append(el("p", "", "The Blueprint failed validation:"));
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

function sigil(blueprintId: string): HTMLElement {
  const url = getNodeSpriteUrl(blueprintId);
  if (url) {
    return el("img", "card-icon", "", {
      src: url,
      alt: "",
      width: "42",
      height: "42",
      decoding: "async"
    });
  }
  const c = el("canvas");
  const dpr = Math.max(1, Math.round(window.devicePixelRatio || 1));
  c.width = 42 * dpr;
  c.height = 42 * dpr;
  const ctx = c.getContext("2d");
  if (ctx) {
    ctx.scale(dpr, dpr);
    drawNode(ctx, blueprintId, 21, 21, 38, 0, 0);
  }
  return c;
}

export function createHud(root: HTMLElement, blueprint: WorldBlueprint, h: HudHandlers): Hud {
  applyTheme();
  const { budgetLabel, integrityLabel, maxIntegrity } = blueprint.resources;
  const totalWaves = blueprint.waves.length;

  /* top bar */
  const top = el("header", "topbar");
  const title = el("h1", "title");
  title.append(
    el("img", "brand-icon", "", {
      src: getBrandSpriteUrl(),
      alt: "",
      width: "30",
      height: "30",
      decoding: "async"
    }),
    document.createTextNode(blueprint.title.split(":")[0] ?? blueprint.title)
  );
  const soul = stat("soul", budgetLabel);
  const ward = stat("ward", integrityLabel);
  const wave = stat("wave", "Wave");
  const waveName = el("span", "secondary-label");
  wave.wrap.append(waveName);
  const score = stat("score", "Score");
  const speed = el("div", "seg", "", { role: "radiogroup", "aria-label": "Speed" });
  const speedButtons = SPEEDS.map((s) => {
    const b = el("button", "", s.label, { type: "button", role: "radio", "aria-checked": "false" });
    b.addEventListener("click", () => h.setSpeed(s.id));
    speed.append(b);
    return b;
  });
  const studioBtn = el("button", "studio-btn", "Blueprint", { type: "button", title: "Live Blueprint Lab & Boss Demo" });
  studioBtn.addEventListener("click", () => h.openBlueprint());
  const mute = el("button", "mute", "sound on", { type: "button", "aria-pressed": "false" });
  mute.addEventListener("click", () => h.toggleMute());
  const start = el("button", "start", VOCAB.startWave, { type: "button" });
  start.addEventListener("click", () => h.startWave());
  top.append(title, soul.wrap, ward.wrap, wave.wrap, score.wrap, el("span", "spacer"), speed, studioBtn, mute, start);

  /* stage */
  const stage = el("main", "stage");
  const canvasWrap = el("div", "canvas-wrap");
  const canvas = el("canvas");
  const banner = el("div", "banner");
  const toast = el("div", "toast", "", { role: "status", "aria-live": "polite" });
  toast.hidden = true;
  canvasWrap.append(canvas, banner, toast);
  const intelBar = el("section", "intel-bar", "", { "aria-label": "Wave intelligence", tabindex: "0" });
  stage.append(canvasWrap, intelBar);

  /* rail */
  const rail = el("aside", "rail");
  const dockWrap = el("section");
  dockWrap.append(el("h2", "", "Sanctum Arms"));
  const dock = el("div", "dock");
  const cards = blueprint.nodeTypes.map((nt, i) => {
    const card = el("button", "card", "", { type: "button", "aria-pressed": "false" });
    const name = el("span", "name");
    name.append(el("span", "badge", `[${i + 1}]`), document.createTextNode(nt.name));
    const cost = el("span", "cost num", `${nt.cost}`);
    card.append(sigil(nt.id), name, cost, el("span", "role", `${nt.damageTag} \u00b7 ${nt.role}`));
    card.addEventListener("click", () => h.arm(i + 1));
    dock.append(card);
    return card;
  });
  dockWrap.append(dock, el("p", "keys", "1-4 Select \u00b7 Space Start Vigil"));

  const insp = el("section", "inspector");
  insp.append(el("h2", "", "Inspector"));
  const hint = el("p", "hint", "Select a tower to inspect it.");
  const detail = el("div", "detail");
  detail.hidden = true;
  const dName = el("b");
  const dLevel = el("span", "num");
  const dRow = el("div", "row");
  dRow.append(dName, dLevel);
  const dDamage = el("dd", "num");
  const dKills = el("dd", "num");
  const dTotal = el("dd", "num");
  const stats = el("dl", "stats");
  for (const [label, dd] of [["Damage / shot", dDamage], ["Kills", dKills], ["Total damage", dTotal]] as const) {
    stats.append(el("dt", "", label), dd);
  }
  const targeting = el("div", "seg", "", { role: "group", "aria-label": "Targeting" });
  const targetButtons = TARGET_MODES.map((m) => {
    const b = el("button", "", m, { type: "button", "aria-pressed": "false" });
    b.addEventListener("click", () => h.setTargeting(m));
    targeting.append(b);
    return b;
  });
  const upgrade = el("button", "upgrade", VOCAB.upgrade, { type: "button" });
  upgrade.addEventListener("click", () => h.upgrade());
  const sell = el("button", "sell", VOCAB.dismantle, { type: "button" });
  sell.addEventListener("click", () => h.sell());
  const actions = el("div", "actions");
  actions.append(upgrade, sell);
  detail.append(dRow, stats, targeting, actions);
  insp.append(hint, detail, el("p", "keys", KEYS_TEXT));

  const chron = el("section", "chronicle");
  chron.append(el("h2", "", VOCAB.chronicle));
  const log = el("ol", "", "", { "aria-live": "off" });
  const feedLog = createFeedLog(log, FEED_LIMIT, (line) => el("li", line.kind === "info" ? "" : line.kind, line.text));
  chron.append(log);
  rail.append(dockWrap, insp, chron);

  /* overlay */
  const overlay = el("div", "overlay", "", { role: "dialog", "aria-modal": "true" });
  overlay.hidden = true;
  const sheet = el("div", "sheet");
  const stamp = el("h2", "stamp");
  const oScore = el("dd", "num");
  const oWard = el("dd", "num");
  const oWaves = el("dd", "num");
  const oElim = el("dd", "num");
  const oDuration = el("dd", "num");
  const oTopArm = el("dd", "num");
  const oList = el("dl");
  for (const [label, dd] of [
    ["Score", oScore],
    [integrityLabel, oWard],
    ["Waves cleared", oWaves],
    ["Undead laid to rest", oElim],
    ["Vigil duration", oDuration],
    ["Top Sanctum Arm", oTopArm]
  ] as const) {
    oList.append(el("dt", "", label), dd);
  }
  const replay = el("button", "replay", VOCAB.replay, { type: "button" });
  replay.addEventListener("click", () => h.retry());
  const record = el("div", "record");
  record.hidden = true;
  const recordBadge = el("span", "record-badge", "NEW BEST!");
  const recordText = el("p", "record-text num");
  record.append(recordBadge, recordText);
  sheet.append(stamp, oList, record, replay);
  overlay.append(sheet);

  const shell = el("div", "shell");
  shell.append(top, stage, rail, overlay);
  root.replaceChildren(shell);

  /* Whole-run appliance history so dismantled appliances keep their stats in the end sheet. */
  const runNodes = new Map<string, PlacedNode>();

  /* cached updates: the DOM is touched only when a value changes */
  const cache = new Map<string, string>();
  const set = (key: string, value: string, apply: (v: string) => void): void => {
    if (cache.get(key) === value) return;
    cache.set(key, value);
    apply(value);
  };

  function update(view: GameView, inspector: Inspector | null): void {
    const sim = view.sim;
    for (const n of sim.nodes) runNodes.set(n.id, { ...n });
    set("soul", String(Math.round(sim.budget)), (v) => (soul.value.textContent = v));
    set("ward", `${Math.round(sim.integrity)}/${maxIntegrity}`, (v) => (ward.value.textContent = v));
    set("wardLow", String(sim.integrity <= maxIntegrity * 0.3), (v) => ward.value.classList.toggle("low", v === "true"));
    const current = sim.phase === "victory" ? totalWaves : Math.min(sim.currentWaveIndex + 1, totalWaves);
    set("wave", `${current}/${totalWaves}`, (v) => (wave.value.textContent = v));
    const nextTitle = blueprint.waves[Math.min(current, totalWaves) - 1]?.title ?? "";
    set("waveName", nextTitle, (v) => (waveName.textContent = v));
    set("score", String(Math.round(sim.score)), (v) => (score.value.textContent = v));

    speedButtons.forEach((b, i) => {
      const id = SPEEDS[i]?.id ?? "1x";
      set(`speed${i}`, String(view.speed === id), (v) => b.setAttribute("aria-checked", v));
    });
    const canStart = sim.phase === "idle" || sim.phase === "wave_clear";
    set("start", String(canStart), (v) => (start.disabled = v !== "true"));

    const b = bannerFor(view, `Wave ${current} \u00b7 ${nextTitle}`);
    set("banner", b ? `${b.kind}|${b.text}` : "", (v) => {
      banner.textContent = b?.text ?? "";
      banner.classList.toggle("show", v !== "");
      banner.classList.toggle("boss", b?.kind === "boss");
      banner.classList.toggle("guide", b?.kind === "guide");
    });
    const toastText = view.toast && view.effectsClockMs < view.toast.untilMs ? view.toast.text : "";
    set("toast", toastText, (v) => {
      toast.textContent = v;
      toast.hidden = v === "";
    });

    blueprint.nodeTypes.forEach((nt, i) => {
      const card = cards[i];
      if (!card) return;
      set(`armed${i}`, String(view.buildId === nt.id), (v) => card.setAttribute("aria-pressed", v));
      set(`poor${i}`, String(sim.budget < nt.cost), (v) => card.classList.toggle("poor", v === "true"));
    });

    updateInspector(view, inspector);
    updateIntel(view);
    updateLog(view);

    const over = sim.phase === "victory" || sim.phase === "defeat";
    set("overlay", over ? sim.phase : "", (v) => {
      overlay.hidden = v === "";
      overlay.classList.toggle("victory", v === "victory");
      overlay.classList.toggle("defeat", v === "defeat");
      stamp.textContent = v === "victory" ? VOCAB.victory : v === "defeat" ? VOCAB.defeat : "";
      if (v !== "") replay.focus();
    });
    if (over) {
      set("oScore", String(Math.round(sim.score)), (v) => (oScore.textContent = v));
      set("oWard", `${Math.round(sim.integrity)}/${maxIntegrity}`, (v) => (oWard.textContent = v));
      set("oWaves", `${view.wavesCleared}/${totalWaves}`, (v) => (oWaves.textContent = v));
      set("oElim", String(view.eliminated), (v) => (oElim.textContent = v));
      const sec = Math.max(0, Math.round(sim.totalElapsedMs / 1000));
      const dur = `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, "0")}`;
      set("oDuration", dur, (v) => (oDuration.textContent = v));
      const history = [...runNodes.values()];
      let mvp = history[0];
      for (const n of history) {
        if (!mvp || n.totalDamageDealt > mvp.totalDamageDealt) mvp = n;
      }
      const mvpText = mvp
        ? `${blueprint.nodeTypes.find((t) => t.id === mvp.blueprintId)?.name ?? mvp.blueprintId} (${Math.round(mvp.totalDamageDealt)} dmg)`
        : "None placed";
      set("oTopArm", mvpText, (v) => (oTopArm.textContent = v));
    }
  }

  function updateIntel(view: GameView): void {
    const sim = view.sim;
    const waveIdx =
      sim.phase === "victory" ? Math.max(0, totalWaves - 1) : Math.min(sim.currentWaveIndex, Math.max(0, totalWaves - 1));
    const tagMode = sim.phase === "victory" ? "cleared" : sim.phase === "running" ? "active" : "next";
    set("intel", `${waveIdx}:${tagMode}`, () => {
      const wb = blueprint.waves[waveIdx];
      if (!wb) {
        intelBar.replaceChildren();
        return;
      }
      const tagLabel =
        tagMode === "cleared" ? "CLEARED" : tagMode === "active" ? `ACTIVE W${wb.waveNumber}` : `NEXT W${wb.waveNumber}`;
      const head = el("span", "intel-head");
      head.append(el("span", `intel-tag ${tagMode}`, tagLabel), el("span", "intel-title", wb.title));
      const counts = new Map<string, number>();
      for (const g of wb.groups) counts.set(g.threatTypeId, (counts.get(g.threatTypeId) ?? 0) + g.count);
      const chips = [...counts.entries()].map(([id, count]) => {
        const tb = blueprint.threatTypes.find((t) => t.id === id);
        const chip = el("span", "intel-chip");
        const iconUrl = getThreatSpriteUrl(id);
        if (iconUrl) {
          chip.append(el("img", "intel-icon", "", { src: iconUrl, alt: "", width: "20", height: "20", decoding: "async" }));
        }
        chip.append(el("span", "intel-name", `${tb?.name ?? id} \u00d7${count}`));
        if (tb?.weakTag) chip.append(el("span", "intel-weak", `Weak:${tb.weakTag}`));
        if (tb?.resistTag) chip.append(el("span", "intel-res", `Res:${tb.resistTag}`));
        return chip;
      });
      intelBar.replaceChildren(head, ...chips);
    });
  }

  function updateInspector(view: GameView, i: Inspector | null): void {
    set("inspOn", String(i !== null), (v) => {
      hint.hidden = v === "true";
      detail.hidden = v !== "true";
    });
    if (!i) return;
    set("dName", i.name, (v) => (dName.textContent = v));
    set("dLevel", `Lv ${i.node.level}/${i.blueprint.maxLevel}`, (v) => (dLevel.textContent = v));
    set("dDamage", i.damage.toFixed(1), (v) => (dDamage.textContent = v));
    set("dKills", String(i.node.kills), (v) => (dKills.textContent = v));
    set("dTotal", String(Math.round(i.node.totalDamageDealt)), (v) => (dTotal.textContent = v));
    targetButtons.forEach((b, k) => {
      set(`mode${k}`, String(i.node.targetingMode === TARGET_MODES[k]), (v) => b.setAttribute("aria-pressed", v));
    });
    const upLabel = i.upgradeCost === null ? VOCAB.maxLevel : `${VOCAB.upgrade} ${i.upgradeCost}`;
    set("upLabel", upLabel, (v) => (upgrade.textContent = v));
    const cannot = i.upgradeCost === null || view.sim.budget < i.upgradeCost;
    set("upOff", String(cannot), (v) => (upgrade.disabled = v === "true"));
    set("sellLabel", `${VOCAB.dismantle} +${Math.round(i.refund)}`, (v) => (sell.textContent = v));
  }

  function updateLog(view: GameView): void {
    feedLog.sync(view.feed);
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

  function setRecord(o: RecordOutcome | null): void {
    record.hidden = o === null;
    if (!o) return;
    recordBadge.hidden = !o.isNewBest;
    const best = `Best ${o.best.score} pts \u00b7 ${formatElapsed(o.best.bestElapsedMs)}`;
    const prev = o.previous ? ` (was ${o.previous.score} pts \u00b7 ${formatElapsed(o.previous.bestElapsedMs)})` : " (first clear)";
    const note = o.persisted ? "" : " \u00b7 this session only";
    recordText.textContent = `${o.isNewBest ? `${best}${prev}` : best}${note}`;
  }

  function resetRun(): void {
    runNodes.clear();
    feedLog.reset(); // retry / Boss Demo restart the feed at seq 1.
    setRecord(null);
  }

  return { canvas, stage: canvasWrap, update, setMuted, setRecord, resetRun };
}
