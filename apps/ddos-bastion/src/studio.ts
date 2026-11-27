import { validateActionBlueprint, type ActionWorldBlueprint } from "@kiroween/flow-defense-core";
import { warmUpgradeAssets } from "./sprite-assets";

export interface StudioCallbacks {
  onApply(blueprint: ActionWorldBlueprint): void;
  onBossDemo(blueprint: ActionWorldBlueprint): void;
}

export interface BlueprintStudio {
  open(current: ActionWorldBlueprint): void;
  close(): void;
  isOpen(): boolean;
  destroy(): void;
}

export type ParseResult =
  | { ok: true; blueprint: ActionWorldBlueprint; summary: string }
  | { ok: false; error: string };

/**
 * Parses and strictly validates ActionWorldBlueprint JSON for the Live Blueprint Lab.
 * All field rules (names, weakTag/resistTag, bounds) live in the kernel's `validateActionBlueprint`.
 */
export function validateBlueprintJson(raw: string): ParseResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return { ok: false, error: `JSON syntax error: ${msg}` };
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return { ok: false, error: "Root JSON value must be an ActionWorldBlueprint object." };
  }
  const bp = parsed as ActionWorldBlueprint;
  const check = validateActionBlueprint(bp);
  if (!check.valid) {
    const preview = check.issues.slice(0, 3).map((i) => `${i.path}: ${i.message}`).join(" | ");
    const extra = check.issues.length > 3 ? ` (+${check.issues.length - 3} more)` : "";
    return { ok: false, error: `${preview}${extra}` };
  }
  const summary = `VALID SPEC (${bp.physics.worldWidth}x${bp.physics.worldHeight}, ${bp.platforms.length} platforms, ${bp.skills.length} skills, ${bp.enemies.length} enemies)`;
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

/** Creates a native modal Blueprint Lab for live JSON validation, hot-reload, and 1-click Boss Arena Demo. */
export function createBlueprintStudio(
  defaultBlueprint: ActionWorldBlueprint,
  callbacks: StudioCallbacks
): BlueprintStudio {
  const titleId = "bastion-studio-title";
  const dialog = el("dialog", "studio-modal", "", {
    "aria-labelledby": titleId,
    closedby: "any"
  });

  const head = el("div", "studio-head");
  const titleWrap = el("div", "studio-title-wrap");
  titleWrap.append(
    el("h1", "studio-title", "LIVE BLUEPRINT LAB // NOC-03", { id: titleId }),
    el("p", "studio-sub", "Modify physics, gravity, skill damage, or enemies -- validated live by @kiroween/flow-defense-core before hot-reloading.")
  );
  const closeBtn = el("button", "studio-close", "CLOSE", { type: "button", "aria-label": "Close Blueprint Lab" });
  head.append(titleWrap, closeBtn);

  const editor = el("textarea", "studio-editor", "", {
    spellcheck: "false",
    "aria-label": "ActionWorldBlueprint JSON",
    autofocus: ""
  });
  const status = el("div", "studio-status", "", { role: "status", "aria-live": "polite" });

  const footer = el("div", "studio-actions");
  const bossBtn = el("button", "studio-boss", "Boss Arena Demo", {
    type: "button",
    title: "Runs the Boss Arena on the blueprint currently in the editor"
  });
  const resetBtn = el("button", "studio-reset", "Reset Default", { type: "button" });
  const applyBtn = el("button", "studio-apply", "Validate & Apply", { type: "button" });
  footer.append(bossBtn, el("span", "spacer"), resetBtn, applyBtn);

  dialog.append(head, editor, status, footer);
  document.body.append(dialog);

  let latestValid: ActionWorldBlueprint | null = null;

  const refresh = (): void => {
    const res = validateBlueprintJson(editor.value);
    if (res.ok) {
      latestValid = res.blueprint;
      status.className = "studio-status valid";
      status.textContent = res.summary;
      applyBtn.disabled = false;
      bossBtn.disabled = false;
    } else {
      latestValid = null;
      status.className = "studio-status invalid";
      status.textContent = `${res.error} -- fix the JSON to enable Validate & Apply and Boss Arena Demo.`;
      applyBtn.disabled = true;
      bossBtn.disabled = true;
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
    // Never silently fall back to the default world: the demo only runs the validated editor blueprint.
    if (!latestValid) return;
    const target = structuredClone(latestValid);
    dialog.close("boss");
    callbacks.onBossDemo(target);
  });

  resetBtn.addEventListener("click", () => {
    const clean = structuredClone(defaultBlueprint);
    editor.value = JSON.stringify(clean, null, 2);
    refresh();
    dialog.close("reset");
    callbacks.onApply(clean);
  });

  return {
    open(current: ActionWorldBlueprint): void {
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
