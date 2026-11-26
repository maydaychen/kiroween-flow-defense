import type { RejectionCode, SimulationCommand, SimulationState } from "@kiroween/flow-defense-core";

const ROMAN: readonly [number, string][] = [[10, "X"], [9, "IX"], [5, "V"], [4, "IV"], [1, "I"]];

/** Roman tier numeral for 1..39 (blueprints cap maxLevel at 20). */
export function tierNumeral(level: number): string {
  let n = Math.floor(level);
  let out = "";
  for (const [value, glyph] of ROMAN) {
    while (n >= value) {
      out += glyph;
      n -= value;
    }
  }
  return out;
}

/** maxLevel of the ward an UPGRADE_NODE command targets, or undefined for any other command. */
export function upgradeTargetMaxLevel(cmd: SimulationCommand, sim: SimulationState): number | undefined {
  if (cmd.type !== "UPGRADE_NODE") return undefined;
  const node = sim.nodes.find((n) => n.id === cmd.nodeId);
  return node ? sim.blueprint.nodeTypes.find((t) => t.id === node.blueprintId)?.maxLevel : undefined;
}

/** Gothic vigil wording for every kernel rejection code. Kernel ids and reason text never reach the player. */
export function rejectionText(
  cmd: SimulationCommand,
  code: RejectionCode | undefined,
  sim: SimulationState,
  budgetLabel: string,
  /** The rejected ward's blueprint maxLevel, used for MAX_LEVEL wording; derived from `sim` when omitted. */
  maxLevel: number | undefined = upgradeTargetMaxLevel(cmd, sim)
): string {
  switch (code) {
    case "INSUFFICIENT_BUDGET":
      return `Insufficient ${budgetLabel} for this rite.`;
    case "MAX_LEVEL":
      return typeof maxLevel === "number" && Number.isInteger(maxLevel) && maxLevel >= 1 && maxLevel < 40
        ? `This ward has already reached Tier ${tierNumeral(maxLevel)}.`
        : "This ward has already reached its final tier.";
    case "CELL_OCCUPIED":
      if (cmd.type === "PLACE_NODE" && !sim.nodes.some((n) => n.x === cmd.x && n.y === cmd.y)) {
        return "Hallowed paths and graves cannot hold a ward.";
      }
      return "That plot already holds a ward.";
    case "INVALID_PHASE":
      if (cmd.type === "START_WAVE") {
        return sim.phase === "running" ? "The undead already march; hold the line." : "No vigil wave remains to begin.";
      }
      return "The vigil has ended; keep vigil again to build anew.";
    case "UNKNOWN_ENTITY":
      return "No such ward keeps this vigil.";
    case "ON_COOLDOWN":
      return "That rite is still gathering strength.";
    case "INVALID_COMMAND":
      return cmd.type === "PLACE_NODE" ? "That plot lies beyond the cemetery walls." : "The vigil refuses that command.";
    default:
      return "The vigil refuses that command.";
  }
}

/** Per-wave tally of laid-to-rest undead, written to the Chronicle as one summary line. */
export interface WaveTally {
  kills: number;
  reward: number;
}

export function emptyTally(): WaveTally {
  return { kills: 0, reward: 0 };
}

/** `9 undead laid to rest (+210 Soul)`, or an empty string when nothing fell. */
export function tallyText(t: WaveTally, budgetLabel: string): string {
  if (t.kills <= 0) return "";
  const noun = t.kills === 1 ? "undead soul" : "undead";
  return `${t.kills} ${noun} laid to rest (+${Math.round(t.reward)} ${budgetLabel})`;
}

/** `Wave 3 cleared: 9 undead laid to rest (+210 Soul), +90 Soul bonus`. */
export function waveClearedLine(waveNumber: number, bonus: number, t: WaveTally, budgetLabel: string): string {
  const rest = tallyText(t, budgetLabel);
  return rest
    ? `Wave ${waveNumber} cleared: ${rest}, +${bonus} ${budgetLabel} bonus`
    : `Wave ${waveNumber} cleared, +${bonus} ${budgetLabel} bonus`;
}

/** `Defeat: the ward fell on wave 3 (4 undead laid to rest (+48 Soul))`. */
export function defeatLine(waveNumber: number, t: WaveTally, budgetLabel: string): string {
  const rest = tallyText(t, budgetLabel);
  return rest ? `Defeat: the ward fell on wave ${waveNumber} after ${rest}` : `Defeat: the ward fell on wave ${waveNumber}`;
}
