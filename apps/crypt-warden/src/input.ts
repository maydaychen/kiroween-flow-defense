/** Keyboard shortcut resolution, kept DOM-light so it can be unit tested without a browser. */

export type ShortcutAction =
  | { type: "arm"; index: number }
  | { type: "cancel" }
  | { type: "start" }
  | { type: "upgrade" }
  | { type: "sell" }
  | { type: "cycleTarget" };

export interface KeyInfo {
  key: string;
  code: string;
  ctrlKey?: boolean;
  metaKey?: boolean;
  altKey?: boolean;
  /** True for OS auto-repeat keydowns while the key is held. */
  repeat?: boolean;
}

/** Actions that spend budget or advance the vigil; holding the key must not fire them again. */
const ONE_SHOT_ACTIONS: ReadonlySet<ShortcutAction["type"]> = new Set(["start", "upgrade", "sell", "cycleTarget"]);

export function isOneShotAction(action: ShortcutAction): boolean {
  return ONE_SHOT_ACTIONS.has(action.type);
}

export interface ShortcutContext {
  /** Focus sits on a button, link, or form control that handles Space/Enter itself. */
  interactiveFocus: boolean;
  /** The victory/defeat sheet is showing. */
  overlayOpen: boolean;
}

interface TargetLike {
  tagName?: unknown;
  isContentEditable?: unknown;
  getAttribute?: (name: string) => string | null;
  hasAttribute?: (name: string) => boolean;
}

const EDITABLE_TAGS = new Set(["INPUT", "TEXTAREA", "SELECT"]);
const INTERACTIVE_TAGS = new Set(["BUTTON", "SUMMARY", "DIALOG", ...EDITABLE_TAGS]);
const INTERACTIVE_ROLES = new Set(["button", "radio", "checkbox", "switch", "tab", "menuitem", "option", "link", "textbox"]);

function asTarget(target: unknown): TargetLike | null {
  return target && typeof target === "object" && typeof (target as TargetLike).tagName === "string" ? (target as TargetLike) : null;
}

/** Text-entry targets where no shortcut may fire. */
export function isEditableTarget(target: unknown): boolean {
  const t = asTarget(target);
  if (!t) return false;
  return EDITABLE_TAGS.has(String(t.tagName).toUpperCase()) || t.isContentEditable === true;
}

/** Targets that already activate on Space/Enter, so the global Start Wave key must stay out of the way. */
export function isInteractiveTarget(target: unknown): boolean {
  const t = asTarget(target);
  if (!t) return false;
  const tag = String(t.tagName).toUpperCase();
  if (INTERACTIVE_TAGS.has(tag) || t.isContentEditable === true) return true;
  if (tag === "A" && t.hasAttribute?.("href")) return true;
  const role = t.getAttribute?.("role");
  return typeof role === "string" && INTERACTIVE_ROLES.has(role);
}

/** Maps a keydown to a Crypt Warden action, or null when the key is not a shortcut here (or is a held one-shot key). */
export function resolveShortcut(e: KeyInfo, ctx: ShortcutContext): ShortcutAction | null {
  const action = resolveKey(e, ctx);
  return action && e.repeat === true && isOneShotAction(action) ? null : action;
}

function resolveKey(e: KeyInfo, ctx: ShortcutContext): ShortcutAction | null {
  if (e.ctrlKey || e.metaKey || e.altKey) return null;
  if (e.key === "Escape") return { type: "cancel" };
  if (e.key >= "1" && e.key <= "4" && e.key.length === 1) return { type: "arm", index: Number(e.key) };
  if (e.code === "Space" || e.key === " " || e.key === "Enter") {
    return ctx.interactiveFocus || ctx.overlayOpen ? null : { type: "start" };
  }
  if (ctx.overlayOpen) return null;
  if (e.code === "KeyU") return { type: "upgrade" };
  if (e.code === "KeyS" || e.key === "Delete" || e.key === "Backspace") return { type: "sell" };
  if (e.code === "KeyT") return { type: "cycleTarget" };
  return null;
}
