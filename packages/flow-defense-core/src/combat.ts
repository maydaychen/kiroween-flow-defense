import type {
  ActiveThreat,
  NodeBlueprint,
  PlacedNode,
  SimulationEvent,
  ThreatBlueprint
} from "./types.js";

/** Computes the resource cost required to upgrade a node from `currentLevel` to `currentLevel + 1`. */
export function getUpgradeCost(bp: NodeBlueprint, currentLevel: number): number {
  return Math.max(1, Math.round(bp.cost * Math.pow(bp.upgradeCostScale, currentLevel)));
}

/** Computes effective damage per shot for a node at `level`. */
export function getNodeDamage(bp: NodeBlueprint, level: number): number {
  return bp.damage * Math.pow(bp.upgradeDamageScale, Math.max(0, level - 1));
}

/** Computes targeting range (cells) for a node at `level`, including optional per-level range bonus. */
export function getNodeRange(bp: NodeBlueprint, level: number): number {
  return bp.range + (bp.upgradeRangeBonus ?? 0) * Math.max(0, level - 1);
}

/** Computes the fire interval (ms) for a node at `level`, floored at 80ms. */
export function getNodeIntervalMs(bp: NodeBlueprint, level: number): number {
  return Math.max(80, Math.round(bp.fireIntervalMs * Math.pow(bp.upgradeIntervalScale ?? 1, Math.max(0, level - 1))));
}

/** Computes the budget refunded when dismantling a placed node (70% of total invested). */
export function getSellRefund(totalInvested: number): number {
  if (!Number.isFinite(totalInvested) || totalInvested <= 0) {
    return 0;
  }
  return Math.min(totalInvested, Math.floor(totalInvested * 0.7));
}

/** Selects the primary target within node range according to `node.targetingMode`. */
export function selectPrimaryTarget(
  node: PlacedNode,
  nodeBp: NodeBlueprint,
  threats: readonly ActiveThreat[]
): ActiveThreat | undefined {
  const nx = node.x + 0.5;
  const ny = node.y + 0.5;
  const range = getNodeRange(nodeBp, node.level);
  let best: ActiveThreat | undefined;
  let bestDist = Infinity;

  for (const threat of threats) {
    if (threat.hp <= 0 || threat.reachedEnd) continue;
    const dist = Math.hypot(threat.x - nx, threat.y - ny);
    if (dist > range) continue;

    if (!best) {
      best = threat;
      bestDist = dist;
      continue;
    }

    if (node.targetingMode === "first") {
      if (threat.progressCells > best.progressCells) {
        best = threat;
        bestDist = dist;
      }
    } else if (node.targetingMode === "strongest") {
      if (threat.hp > best.hp || (threat.hp === best.hp && threat.progressCells > best.progressCells)) {
        best = threat;
        bestDist = dist;
      }
    } else {
      if (dist < bestDist || (dist === bestDist && threat.progressCells > best.progressCells)) {
        best = threat;
        bestDist = dist;
      }
    }
  }

  return best;
}

/** Structural target contract shared by grid-flow threats and action enemies. */
export interface DamageTargetSpec {
  armor: number;
  weakTag?: string;
  resistTag?: string;
}

/** Computes post-multiplier, post-armor damage (weakTag=1.5x, resistTag=0.5x, min 1). */
export function computeActualDamage(
  rawDamage: number,
  damageTag: string,
  target: DamageTargetSpec
): number {
  let multiplier = 1;
  if (target.weakTag === damageTag) {
    multiplier = 1.5;
  } else if (target.resistTag === damageTag) {
    multiplier = 0.5;
  }
  return Math.max(1, Math.round(rawDamage * multiplier - target.armor));
}

/** Computes the resource cost required to upgrade a skill from `currentLevel` to `currentLevel + 1`. */
export function getSkillUpgradeCost(
  bp: { upgradeBaseCost: number; upgradeCostScale: number },
  currentLevel: number
): number {
  return Math.max(1, Math.round(bp.upgradeBaseCost * Math.pow(bp.upgradeCostScale, Math.max(0, currentLevel - 1))));
}

/** Computes effective base damage for a skill at `level`. */
export function getSkillDamage(
  bp: { damage: number; upgradeDamageScale: number },
  level: number
): number {
  return bp.damage * Math.pow(bp.upgradeDamageScale, Math.max(0, level - 1));
}

/** Executes one shot from `node` against `primary` (and optional splash targets). */
export function resolveNodeAttack(
  node: PlacedNode,
  nodeBp: NodeBlueprint,
  primary: ActiveThreat,
  threats: readonly ActiveThreat[],
  threatBpMap: ReadonlyMap<string, ThreatBlueprint>
): {
  events: SimulationEvent[];
  budgetGain: number;
  scoreGain: number;
} {
  const events: SimulationEvent[] = [];
  let budgetGain = 0;
  let scoreGain = 0;
  const rawDamage = getNodeDamage(nodeBp, node.level);
  const splashRadius = nodeBp.splashRadius ?? 0;

  const targets =
    splashRadius > 0
      ? threats.filter(
          (t) =>
            t.hp > 0 &&
            !t.reachedEnd &&
            (t.id === primary.id || Math.hypot(t.x - primary.x, t.y - primary.y) <= splashRadius)
        )
      : [primary];

  let primaryDamage = 0;
  for (const target of targets) {
    const threatBp = threatBpMap.get(target.blueprintId);
    if (!threatBp) continue;

    const dmg = computeActualDamage(rawDamage, nodeBp.damageTag, threatBp);
    if (target.id === primary.id) {
      primaryDamage = dmg;
    }
    target.hp = Math.max(0, target.hp - dmg);
    node.totalDamageDealt += dmg;

    if (
      target.hp > 0 &&
      nodeBp.slowFactor !== undefined &&
      nodeBp.slowFactor < 1 &&
      (nodeBp.slowDurationMs ?? 0) > 0
    ) {
      target.slowFactor = Math.min(target.slowFactor, nodeBp.slowFactor);
      target.slowRemainingMs = Math.max(target.slowRemainingMs, nodeBp.slowDurationMs ?? 0);
    }
  }

  events.push({
    type: "node_fired",
    nodeId: node.id,
    targetId: primary.id,
    targetX: primary.x,
    targetY: primary.y,
    damage: primaryDamage,
    damageTag: nodeBp.damageTag,
    ...(splashRadius > 0 ? { splashRadius } : {})
  });

  for (const target of targets) {
    if (target.hp > 0) continue;
    const threatBp = threatBpMap.get(target.blueprintId);
    if (!threatBp) continue;
    node.kills += 1;
    budgetGain += threatBp.reward;
    scoreGain += threatBp.reward * 10;
    events.push({
      type: "threat_eliminated",
      threatId: target.id,
      blueprintId: target.blueprintId,
      reward: threatBp.reward,
      byNodeId: node.id,
      x: target.x,
      y: target.y
    });
  }

  return { events, budgetGain, scoreGain };
}
