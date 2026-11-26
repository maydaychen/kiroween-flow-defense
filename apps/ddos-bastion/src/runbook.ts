import {
  getSkillUpgradeCost,
  type ActionCommand,
  type ActionState,
  type ActionWorldBlueprint,
  type RejectionCode
} from "@kiroween/flow-defense-core";

/** Generic fallback when the kernel gives no structured code. */
export const RUNBOOK_FALLBACK = "[RUNBOOK] Action rejected -- operator input not applicable right now.";

/**
 * True when a rejection should stay silent in Syslog and Toast:
 * a skill tapped during cooldown only shakes its card and plays a short low pulse.
 */
export function isCooldownNudge(cmd: ActionCommand, code: RejectionCode | undefined): boolean {
  return cmd.type === "CAST_SKILL" && code === "ON_COOLDOWN";
}

/**
 * Maps a kernel `RejectionCode` to 3 AM NOC runbook copy.
 * Only player-facing skill names appear; internal skill ids never leak into the HUD.
 */
export function runbookMessage(
  cmd: ActionCommand,
  code: RejectionCode | undefined,
  state: Pick<ActionState, "phase" | "budget" | "skills">,
  blueprint: Pick<ActionWorldBlueprint, "skills" | "resources">
): string {
  const skillId = cmd.type === "CAST_SKILL" || cmd.type === "UPGRADE_SKILL" ? cmd.skillId : null;
  const bp = skillId === null ? undefined : blueprint.skills.find((s) => s.id === skillId);
  const name = bp?.name ?? "That service";
  const budgetLabel = blueprint.resources.budgetLabel;
  switch (code) {
    case "ON_COOLDOWN":
      return `[RUNBOOK] ${name} is still recovering -- wait for the cooldown sweep.`;
    case "INSUFFICIENT_BUDGET": {
      const slot = state.skills.find((s) => s.id === skillId);
      const cost = bp && slot ? getSkillUpgradeCost(bp, slot.level) : null;
      return cost === null
        ? `[RUNBOOK] Scale-up denied -- not enough ${budgetLabel}.`
        : `[RUNBOOK] Scale-up denied -- ${name} Lv.${(slot?.level ?? 1) + 1} needs ${cost} ${budgetLabel} (have ${Math.floor(state.budget)}).`;
    }
    case "MAX_LEVEL":
      return `[RUNBOOK] ${name} already runs at max tier (Lv.${bp?.maxLevel ?? 3}).`;
    case "INVALID_PHASE":
      if (state.phase === "victory" || state.phase === "defeat") {
        return "[RUNBOOK] Incident already closed -- retry to reopen the perimeter.";
      }
      return state.phase === "idle"
        ? "[RUNBOOK] Perimeter not live yet -- press LAUNCH RUN first."
        : "[RUNBOOK] Change freeze active -- action not allowed in this run state.";
    case "UNKNOWN_ENTITY":
      return "[RUNBOOK] Unknown service in this runbook -- check the Blueprint skill list.";
    default:
      return RUNBOOK_FALLBACK;
  }
}
