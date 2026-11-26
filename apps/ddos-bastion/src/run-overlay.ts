import type { ActionWorldBlueprint } from "@kiroween/flow-defense-core";
import { createRetryGuard } from "./controls";
import { el, type CachedSetter } from "./dom";
import { VOCAB, type ActionGameView } from "./game";
import { buildPostmortem, formatPostmortemMarkdown, type PostmortemSummary } from "./postmortem";
import { defaultStorage, describeRecord, getBest, recordBucket, recordVictory, type RecordNote, type StorageLike } from "./records";

export interface RunOverlayHandlers {
  retry(): void;
  isJumpHeld?(): boolean;
}

export interface RunOverlay {
  readonly root: HTMLElement;
  update(view: ActionGameView): void;
  /** Personal best note for the open overlay, or null while it is closed. */
  readonly record: RecordNote | null;
}

const COPY_LABEL = "Copy Postmortem (.md)";

/** Victory/defeat Run_Overlay with the 3 AM SRE postmortem, personal best badge, Copy .md, and guarded Retry. */
export function createRunOverlay(
  blueprint: ActionWorldBlueprint,
  set: CachedSetter,
  h: RunOverlayHandlers,
  storage?: StorageLike | null
): RunOverlay {
  const { integrityLabel } = blueprint.resources;
  const overlay = el("div", "overlay", "", { role: "dialog", "aria-modal": "true" });
  overlay.hidden = true;
  const sheet = el("div", "sheet");
  // Focusable programmatically only, so opening the overlay can pull focus off underlying top-bar buttons.
  sheet.tabIndex = -1;
  const oKicker = el("div", "overlay-kicker");
  const stamp = el("h2", "stamp");
  const bestBadge = el("div", "best-badge", "NEW BEST!", { role: "status" });
  bestBadge.hidden = true;
  const oStatus = el("p", "postmortem-status");
  const dds: Record<string, HTMLElement> = {};
  const oList = el("dl");
  for (const [key, label] of [
    ["score", "Score"],
    ["sla", integrityLabel],
    ["boss", "SYN Tsunami Boss"],
    ["elim", "Anomalies mitigated"],
    ["dur", "Incident duration"],
    ["invested", "Compute invested"],
    ["mvp", "MVP Cloud Skill"],
    ["best", "Personal best"]
  ] as const) {
    const dd = el("dd", "num");
    dds[key] = dd;
    oList.append(el("dt", "", label), dd);
  }
  const actions = el("div", "overlay-actions");
  const copyPm = el("button", "copy-md", COPY_LABEL, { type: "button" });
  const retry = el("button", "replay", VOCAB.replay, { type: "button" });
  const retryGuard = createRetryGuard();
  const clockMs = (): number => (typeof performance !== "undefined" ? performance.now() : Date.now());
  retry.addEventListener("click", () => {
    if (retryGuard.canActivate(clockMs())) h.retry();
  });
  actions.append(copyPm, retry);
  sheet.append(oKicker, stamp, bestBadge, oStatus, oList, actions);
  overlay.append(sheet);

  let latestPm: PostmortemSummary | null = null;
  let record: RecordNote | null = null;
  let copyTimer = 0;
  const flashCopy = (text: string, ms: number): void => {
    copyPm.textContent = text;
    copyTimer = window.setTimeout(() => { copyPm.textContent = COPY_LABEL; }, ms);
  };
  copyPm.addEventListener("click", () => {
    if (!latestPm) return;
    window.clearTimeout(copyTimer);
    const md = formatPostmortemMarkdown(latestPm);
    if (!navigator.clipboard?.writeText) {
      flashCopy("Clipboard unavailable", 2200);
      return;
    }
    void navigator.clipboard.writeText(md).then(
      () => flashCopy("Copied .md!", 2000),
      () => flashCopy("Copy blocked", 2200)
    );
  });

  // Tests inject a storage (or null); the browser resolves localStorage lazily and safely.
  const store = (): StorageLike | null => (storage === undefined ? defaultStorage() : storage);

  function update(view: ActionGameView): void {
    const { sim } = view;
    const over = sim.phase === "victory" || sim.phase === "defeat";
    set("overlay", over ? sim.phase : "", (v) => {
      overlay.hidden = v === "";
      overlay.classList.toggle("victory", v === "victory");
      overlay.classList.toggle("defeat", v === "defeat");
      stamp.textContent = v === "victory" ? VOCAB.victory : v === "defeat" ? VOCAB.defeat : "";
      if (v === "") {
        latestPm = null;
        record = null;
        copyPm.textContent = COPY_LABEL;
        retryGuard.close();
        return;
      }
      // Records update exactly once per overlay opening; Boss Arena Demo clears use their own slot.
      // Without storage the records module falls back to an in-memory session table.
      const bucket = recordBucket(view.bossDemo);
      const s = store();
      record =
        v === "victory"
          ? describeRecord(recordVictory(blueprint.id, sim.score, sim.elapsedMs, s, bucket))
          : describeRecord(null, getBest(blueprint.id, s, bucket));
      bestBadge.hidden = !record?.newBest;
      retryGuard.open(clockMs());
      // Move focus off any top-bar button (e.g. RESTART) so Enter cannot bypass the Retry guard window.
      sheet.focus();
    });
    // Focus Retry only after the grace window and once Space is released, so a held jump never auto-clicks it.
    if (over && retryGuard.takeFocus(clockMs(), h.isJumpHeld?.() ?? false) && document.activeElement !== copyPm) retry.focus();
    if (!over) return;
    const pm = buildPostmortem(view, blueprint, record);
    latestPm = pm;
    const write = (key: string, value: string): void => set(`o-${key}`, value, (x) => { if (dds[key]) dds[key].textContent = x; });
    set("oKicker", `${pm.incidentId} // 3AM SRE POSTMORTEM`, (x) => (oKicker.textContent = x));
    set("oStatus", pm.headline, (x) => (oStatus.textContent = x));
    write("score", String(pm.score));
    write("sla", pm.slaRemaining);
    write("boss", pm.bossStatus);
    write("elim", String(pm.anomaliesMitigated));
    write("dur", pm.durationLabel);
    write("invested", String(pm.computeInvested));
    write("mvp", pm.mvpSkill);
    write("best", pm.personalBest ?? "Records unavailable");
  }

  return {
    root: overlay,
    update,
    get record(): RecordNote | null {
      return record;
    }
  };
}
