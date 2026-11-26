import type { ActionGame, Speed } from "./game";

/** Grace window after the Run_Overlay opens during which Retry ignores activation. */
export const RETRY_GUARD_MS = 350;

export type SkillKeyOutcome = "none" | "repeat" | "paused" | "cast" | "upgrade";

type SkillKeyEvent = Pick<KeyboardEvent, "code" | "key" | "shiftKey" | "repeat">;
type SkillKeyGame = Pick<ActionGame, "view" | "castSkill" | "upgradeSkill" | "startRun">;

/** Maps Digit1..Digit4 (or keys "1".."4") to a 1-based skill slot. */
export function digitSlotFromEvent(e: Pick<KeyboardEvent, "code" | "key">): number | null {
  if (e.code >= "Digit1" && e.code <= "Digit4") return Number(e.code.slice(5));
  if (e.key >= "1" && e.key <= "4") return Number(e.key);
  return null;
}

/** True when a skill may be cast right now: casting while HALTed would deal instant damage on a frozen field. */
export function canCastSkills(game: Pick<ActionGame, "view">): boolean {
  return game.view.speed !== "pause";
}

/**
 * Handles `1`-`4` (cast) and `Shift+1`-`4` (upgrade).
 * Auto-repeat events are swallowed so holding a digit never rapid-upgrades or floods the Syslog,
 * and casts are ignored while the simulation is paused. Any outcome other than "none" means the
 * caller should `preventDefault()` and stop handling the event.
 */
export function handleSkillKey(e: SkillKeyEvent, game: SkillKeyGame): SkillKeyOutcome {
  const slot = digitSlotFromEvent(e);
  if (slot === null) return "none";
  if (e.repeat) return "repeat";
  if (e.shiftKey) {
    game.upgradeSkill(slot);
    return "upgrade";
  }
  if (!canCastSkills(game)) return "paused";
  if (game.view.sim.phase === "idle") game.startRun();
  game.castSkill(slot);
  return "cast";
}

export interface RetryGuard {
  /** Call when the overlay opens. */
  open(nowMs: number): void;
  /** Call when the overlay closes. */
  close(): void;
  /** Whether a Retry activation at `nowMs` should be honored. */
  canActivate(nowMs: number): boolean;
  /**
   * Returns true exactly once per overlay opening, when focusing Retry is safe:
   * the grace window has elapsed and the jump key (Space) is no longer held.
   */
  takeFocus(nowMs: number, jumpHeld: boolean): boolean;
}

/** Prevents a held or released Space (jump) from instantly activating Retry and skipping the Postmortem. */
export function createRetryGuard(guardMs = RETRY_GUARD_MS): RetryGuard {
  let openedAt: number | null = null;
  let focused = false;
  return {
    open(nowMs: number): void {
      openedAt = nowMs;
      focused = false;
    },
    close(): void {
      openedAt = null;
      focused = false;
    },
    canActivate(nowMs: number): boolean {
      return openedAt !== null && nowMs - openedAt >= guardMs;
    },
    takeFocus(nowMs: number, jumpHeld: boolean): boolean {
      if (openedAt === null || focused || jumpHeld || nowMs - openedAt < guardMs) return false;
      focused = true;
      return true;
    }
  };
}

/** True for a `?demo=boss` deep link (case-insensitive value). */
export function isBossDemoLaunch(search: string): boolean {
  try {
    return (new URLSearchParams(search).get("demo") ?? "").trim().toLowerCase() === "boss";
  } catch {
    return false;
  }
}

/** `KeyP` / `Escape` toggle HALT; any running speed pauses and HALT resumes at 1x. */
export function togglePauseSpeed(current: Speed): Speed {
  return current === "pause" ? "1x" : "pause";
}

/**
 * Whether a key should toggle HALT: `P` or `Escape` without modifiers or auto-repeat,
 * only while neither the Blueprint Lab nor the Run_Overlay is open.
 */
export function isPauseKey(
  e: Pick<KeyboardEvent, "code" | "key" | "repeat" | "ctrlKey" | "metaKey" | "altKey">,
  ctx: { studioOpen: boolean; overlayOpen: boolean }
): boolean {
  if (ctx.studioOpen || ctx.overlayOpen || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return false;
  return e.code === "KeyP" || e.code === "Escape" || e.key === "Escape";
}
