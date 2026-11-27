import { validateBlueprint, type WorldBlueprint } from "@kiroween/flow-defense-core";
import { warmUpgradeAssets } from "./sprite-assets";

export interface BossPlacement {
  blueprintId: string;
  x: number;
  y: number;
  upgrade?: boolean;
}

export const BOSS_DEMO_PLACEMENTS: readonly BossPlacement[] = [
  { blueprintId: "lantern", x: 3, y: 3 },
  { blueprintId: "frost_obelisk", x: 5, y: 5 },
  { blueprintId: "silver_ballista", x: 8, y: 4, upgrade: true },
  { blueprintId: "alchemical_mortar", x: 8, y: 5 }
];

/** Builds a 1-wave Boss Showcase Blueprint passing strict kernel validation. */
export function buildBossDemoBlueprint(base: WorldBlueprint): WorldBlueprint {
  const clone = structuredClone(base);
  clone.id = `${base.id}-boss-demo`;
  clone.title = `${base.title.split(":")[0] ?? base.title}: Boss Wave 5 Demo`;
  clone.resources.startingBudget = 680;
  clone.waves = [
    {
      waveNumber: 1,
      title: "Lich Sovereign [Boss Demo]",
      clearBonus: 200,
      groups: [
        { threatTypeId: "mist_wraith", count: 4, intervalMs: 850, routeIndex: 0 },
        { threatTypeId: "bone_juggernaut", count: 3, intervalMs: 1500, delayMs: 600, routeIndex: 1 },
        { threatTypeId: "necromancer_lich", count: 2, intervalMs: 2600, delayMs: 400, routeIndex: 0 }
      ]
    }
  ];
  return clone;
}

/** True for a `?demo=boss` deep link (case-insensitive value). */
export function isBossDemoLaunch(search: string): boolean {
  try {
    return (new URLSearchParams(search).get("demo") ?? "").trim().toLowerCase() === "boss";
  } catch {
    return false;
  }
}

export interface StudioCallbacks {
  onApply(blueprint: WorldBlueprint): void;
  onBossDemo(blueprint: WorldBlueprint): void;
}

export interface BlueprintStudio {
  open(current: WorldBlueprint): void;
  close(): void;
  isOpen(): boolean;
  destroy(): void;
}

export type ParseResult = { ok: true; blueprint: WorldBlueprint; summary: string } | { ok: false; error: string };

function isNonEmptyString(value: unknown): boolean {
  return typeof value === "string" && value.trim().length > 0;
}

/** Field checks beyond kernel validation: the UI renders role and tag text directly. */
function collectFieldIssues(bp: WorldBlueprint): string[] {
  const issues: string[] = [];
  bp.nodeTypes.forEach((nt, i) => {
    if (!isNonEmptyString((nt as { role?: unknown }).role)) issues.push(`nodeTypes[${i}].role: must be a non-empty string`);
  });
  bp.threatTypes.forEach((tt, i) => {
    const { weakTag, resistTag } = tt as { weakTag?: unknown; resistTag?: unknown };
    if (weakTag !== undefined && !isNonEmptyString(weakTag)) issues.push(`threatTypes[${i}].weakTag: must be a non-empty string`);
    if (resistTag !== undefined && !isNonEmptyString(resistTag)) issues.push(`threatTypes[${i}].resistTag: must be a non-empty string`);
  });
  return issues;
}

/** Parses and strictly validates Blueprint Lab JSON. Exported for regression tests. */
export function validateBlueprintJson(raw: string): ParseResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return { ok: false, error: `JSON syntax error: ${msg}` };
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return { ok: false, error: "Root JSON value must be a WorldBlueprint object." };
  }
  const bp = parsed as WorldBlueprint;
  const check = validateBlueprint(bp);
  if (!check.valid) {
    const preview = check.issues.slice(0, 3).map((i) => `${i.path}: ${i.message}`).join(" | ");
    const extra = check.issues.length > 3 ? ` (+${check.issues.length - 3} more)` : "";
    return { ok: false, error: `${preview}${extra}` };
  }
  const fieldIssues = collectFieldIssues(bp);
  if (fieldIssues.length > 0) {
    const more = fieldIssues.length > 3 ? ` (+${fieldIssues.length - 3} more)` : "";
    return { ok: false, error: `${fieldIssues.slice(0, 3).join(" | ")}${more}` };
  }
  const summary = `Valid WorldBlueprint (${bp.map.width}x${bp.map.height}, ${bp.nodeTypes.length} towers, ${bp.threatTypes.length} threats, ${bp.waves.length} waves)`;
  return { ok: true, blueprint: bp, summary };
}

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

/** Creates a native modal Blueprint Lab for live JSON validation, hot-reload, and 1-click Boss Demo. */
export function createBlueprintStudio(
  defaultBlueprint: WorldBlueprint,
  callbacks: StudioCallbacks
): BlueprintStudio {
  const titleId = "crypt-studio-title";
  const dialog = el("dialog", "studio-modal", "", {
    "aria-labelledby": titleId,
    closedby: "any"
  });

  const head = el("div", "studio-head");
  const titleWrap = el("div", "studio-title-wrap");
  titleWrap.append(
    el("h1", "studio-title", "Live Blueprint Lab", { id: titleId }),
    el("p", "studio-sub", "Edit this WorldBlueprint JSON -- validated live by @kiroween/flow-defense-core before hot-reloading the vigil.")
  );
  const closeBtn = el("button", "studio-close", "Close", { type: "button", "aria-label": "Close Blueprint Lab" });
  head.append(titleWrap, closeBtn);

  const editor = el("textarea", "studio-editor", "", {
    spellcheck: "false",
    "aria-label": "WorldBlueprint JSON",
    autofocus: ""
  });
  const status = el("div", "studio-status", "", { role: "status", "aria-live": "polite" });

  const footer = el("div", "studio-actions");
  const bossBtn = el("button", "studio-boss", "Play Boss Wave 5 Demo", { type: "button" });
  const resetBtn = el("button", "studio-reset", "Reset Default", { type: "button" });
  const applyBtn = el("button", "studio-apply", "Validate & Apply", { type: "button" });
  footer.append(bossBtn, el("span", "spacer"), resetBtn, applyBtn);

  dialog.append(head, editor, status, footer);
  document.body.append(dialog);

  let latestValid: WorldBlueprint | null = null;

  const refresh = (): void => {
    const res = validateBlueprintJson(editor.value);
    if (res.ok) {
      latestValid = res.blueprint;
      status.className = "studio-status valid";
      status.textContent = res.summary;
      applyBtn.disabled = false;
    } else {
      latestValid = null;
      status.className = "studio-status invalid";
      status.textContent = res.error;
      applyBtn.disabled = true;
    }
  };

  editor.addEventListener("input", refresh);
  closeBtn.addEventListener("click", () => dialog.close("close"));
  dialog.addEventListener("close", () => {
    dialog.returnValue = "";
  });

  if (!("closedBy" in HTMLDialogElement.prototype)) {
    const outside = (e: PointerEvent): boolean => {
      const r = dialog.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };
    let pressedOutside = false;
    dialog.addEventListener("pointerdown", (e) => {
      pressedOutside = outside(e);
    });
    dialog.addEventListener("pointerup", (e) => {
      if (pressedOutside && outside(e)) dialog.close("backdrop");
      pressedOutside = false;
    });
  }

  applyBtn.addEventListener("click", () => {
    if (!latestValid) return;
    const next = structuredClone(latestValid);
    dialog.close("apply");
    callbacks.onApply(next);
  });

  bossBtn.addEventListener("click", () => {
    const demoBp = buildBossDemoBlueprint(defaultBlueprint);
    editor.value = JSON.stringify(demoBp, null, 2);
    refresh();
    dialog.close("boss");
    callbacks.onBossDemo(demoBp);
  });

  resetBtn.addEventListener("click", () => {
    const clean = structuredClone(defaultBlueprint);
    editor.value = JSON.stringify(clean, null, 2);
    refresh();
    dialog.close("reset");
    callbacks.onApply(clean);
  });

  return {
    open(current: WorldBlueprint): void {
      // The Lab edits tier stats, so start loading the Lv.2 / Lv.3 sprites before the player returns to the field.
      warmUpgradeAssets();
      editor.value = JSON.stringify(current, null, 2);
      refresh();
      if (!dialog.open) dialog.showModal();
    },
    close(): void {
      if (dialog.open) dialog.close();
    },
    isOpen(): boolean {
      return dialog.open;
    },
    destroy(): void {
      if (dialog.open) dialog.close();
      dialog.remove();
    }
  };
}
