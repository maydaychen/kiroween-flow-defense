import type { ValidationIssue, WorldBlueprint } from "./types.js";
import {
  isFiniteNumber,
  isIntInRange,
  isNonEmptyString,
  isRecord,
  pushIssue,
  validateMap
} from "./validate-map.js";

function validateNodeTypes(rawNodes: unknown, issues: ValidationIssue[]): Set<string> {
  const ids = new Set<string>();
  if (!Array.isArray(rawNodes) || rawNodes.length === 0) {
    pushIssue(issues, "EMPTY_NODE_TYPES", "nodeTypes", "At least one nodeType is required.");
    return ids;
  }

  rawNodes.forEach((node, idx) => {
    const path = `nodeTypes[${idx}]`;
    if (!isRecord(node) || !isNonEmptyString(node.id) || !isNonEmptyString(node.name) || !isNonEmptyString(node.damageTag)) {
      pushIssue(issues, "INVALID_NODE_TYPE", path, "Node must define non-empty id, name, and damageTag.");
      return;
    }
    if (ids.has(node.id)) {
      pushIssue(issues, "DUPLICATE_NODE_ID", `${path}.id`, `Duplicate node id '${node.id}'.`);
    }
    ids.add(node.id);

    if (
      !isFiniteNumber(node.cost) || node.cost <= 0 ||
      !isFiniteNumber(node.range) || node.range <= 0 ||
      !isFiniteNumber(node.fireIntervalMs) || node.fireIntervalMs <= 0 ||
      !isFiniteNumber(node.damage) || node.damage <= 0 ||
      !isIntInRange(node.maxLevel, 1, 20) ||
      !isFiniteNumber(node.upgradeCostScale) || node.upgradeCostScale < 1 ||
      !isFiniteNumber(node.upgradeDamageScale) || node.upgradeDamageScale < 1
    ) {
      pushIssue(issues, "INVALID_NODE_STATS", path, "Node combat and upgrade stats must be finite positive numbers.");
    }

    if (node.slowFactor !== undefined && (!isFiniteNumber(node.slowFactor) || node.slowFactor <= 0 || node.slowFactor > 1)) {
      pushIssue(issues, "INVALID_SLOW_FACTOR", `${path}.slowFactor`, "slowFactor must be in (0, 1].");
    }
    if (node.slowDurationMs !== undefined && (!isFiniteNumber(node.slowDurationMs) || node.slowDurationMs < 0)) {
      pushIssue(issues, "INVALID_SLOW_DURATION", `${path}.slowDurationMs`, "slowDurationMs must be >= 0.");
    }
    if (node.splashRadius !== undefined && (!isFiniteNumber(node.splashRadius) || node.splashRadius < 0)) {
      pushIssue(issues, "INVALID_SPLASH_RADIUS", `${path}.splashRadius`, "splashRadius must be >= 0.");
    }
    if (node.upgradeRangeBonus !== undefined && (!isFiniteNumber(node.upgradeRangeBonus) || node.upgradeRangeBonus < 0)) {
      pushIssue(issues, "INVALID_UPGRADE_RANGE_BONUS", `${path}.upgradeRangeBonus`, "upgradeRangeBonus must be a finite number >= 0.");
    }
    if (
      node.upgradeIntervalScale !== undefined &&
      (!isFiniteNumber(node.upgradeIntervalScale) || node.upgradeIntervalScale <= 0 || node.upgradeIntervalScale > 1)
    ) {
      pushIssue(issues, "INVALID_UPGRADE_INTERVAL_SCALE", `${path}.upgradeIntervalScale`, "upgradeIntervalScale must be in (0, 1].");
    }
  });

  return ids;
}

function validateThreatTypes(rawThreats: unknown, issues: ValidationIssue[]): Set<string> {
  const ids = new Set<string>();
  if (!Array.isArray(rawThreats) || rawThreats.length === 0) {
    pushIssue(issues, "EMPTY_THREAT_TYPES", "threatTypes", "At least one threatType is required.");
    return ids;
  }

  rawThreats.forEach((threat, idx) => {
    const path = `threatTypes[${idx}]`;
    if (!isRecord(threat) || !isNonEmptyString(threat.id) || !isNonEmptyString(threat.name)) {
      pushIssue(issues, "INVALID_THREAT_TYPE", path, "Threat must define non-empty id and name.");
      return;
    }
    if (ids.has(threat.id)) {
      pushIssue(issues, "DUPLICATE_THREAT_ID", `${path}.id`, `Duplicate threat id '${threat.id}'.`);
    }
    ids.add(threat.id);

    if (
      !isFiniteNumber(threat.maxHp) || threat.maxHp <= 0 ||
      !isFiniteNumber(threat.speed) || threat.speed <= 0 ||
      !isFiniteNumber(threat.reward) || threat.reward < 0 ||
      !isIntInRange(threat.integrityLoss, 1, 1000) ||
      !isFiniteNumber(threat.armor) || threat.armor < 0
    ) {
      pushIssue(issues, "INVALID_THREAT_STATS", path, "Threat stats must be finite and within valid ranges.");
    }
  });

  validateSpawnOnDeath(rawThreats, ids, issues);
  return ids;
}

/** Checks `spawnOnDeath` count (1..6), target id, and rejects any reference chain that loops back on itself. */
function validateSpawnOnDeath(rawThreats: unknown[], threatIds: ReadonlySet<string>, issues: ValidationIssue[]): void {
  const edges = new Map<string, string>();
  rawThreats.forEach((threat, idx) => {
    if (!isRecord(threat) || threat.spawnOnDeath === undefined) return;
    const path = `threatTypes[${idx}].spawnOnDeath`;
    const spec = threat.spawnOnDeath;
    if (!isRecord(spec) || !isNonEmptyString(spec.threatTypeId) || !isIntInRange(spec.count, 1, 6)) {
      pushIssue(issues, "INVALID_SPAWN_ON_DEATH", path, "spawnOnDeath must define threatTypeId and integer count in 1..6.");
      return;
    }
    if (!threatIds.has(spec.threatTypeId)) {
      pushIssue(issues, "UNKNOWN_SPAWN_ON_DEATH_THREAT", `${path}.threatTypeId`, `Unknown threatTypeId '${spec.threatTypeId}'.`);
      return;
    }
    if (isNonEmptyString(threat.id) && !edges.has(threat.id)) edges.set(threat.id, spec.threatTypeId);
  });
  rawThreats.forEach((threat, idx) => {
    if (!isRecord(threat) || !isNonEmptyString(threat.id) || !edges.has(threat.id)) return;
    const seen = new Set<string>();
    let cursor: string | undefined = edges.get(threat.id);
    while (cursor !== undefined && !seen.has(cursor) && cursor !== threat.id) {
      seen.add(cursor);
      cursor = edges.get(cursor);
    }
    if (cursor === threat.id) {
      pushIssue(issues, "SPAWN_ON_DEATH_CYCLE", `threatTypes[${idx}].spawnOnDeath`, `spawnOnDeath chain from '${threat.id}' loops back to itself.`);
    }
  });
}

function validateWaves(
  rawWaves: unknown,
  threatIds: ReadonlySet<string>,
  routeCount: number,
  issues: ValidationIssue[]
): void {
  if (!Array.isArray(rawWaves) || rawWaves.length === 0) {
    pushIssue(issues, "EMPTY_WAVES", "waves", "At least one wave is required.");
    return;
  }

  rawWaves.forEach((wave, wIdx) => {
    const path = `waves[${wIdx}]`;
    if (!isRecord(wave) || !isIntInRange(wave.waveNumber, 1, 999) || !isNonEmptyString(wave.title)) {
      pushIssue(issues, "INVALID_WAVE", path, "Wave must define positive integer waveNumber and title.");
      return;
    }
    if (!isFiniteNumber(wave.clearBonus) || wave.clearBonus < 0) {
      pushIssue(issues, "INVALID_CLEAR_BONUS", `${path}.clearBonus`, "clearBonus must be >= 0.");
    }
    if (!Array.isArray(wave.groups) || wave.groups.length === 0) {
      pushIssue(issues, "EMPTY_WAVE_GROUPS", `${path}.groups`, "Each wave must contain at least one spawn group.");
      return;
    }

    wave.groups.forEach((group, gIdx) => {
      const gPath = `${path}.groups[${gIdx}]`;
      if (!isRecord(group) || !isNonEmptyString(group.threatTypeId)) {
        pushIssue(issues, "INVALID_WAVE_GROUP", gPath, "Wave group must reference threatTypeId.");
        return;
      }
      if (!threatIds.has(group.threatTypeId)) {
        pushIssue(
          issues,
          "UNKNOWN_THREAT_TYPE",
          `${gPath}.threatTypeId`,
          `Unknown threatTypeId '${group.threatTypeId}'.`
        );
      }
      if (!isIntInRange(group.count, 1, 1000) || !isFiniteNumber(group.intervalMs) || group.intervalMs < 1) {
        pushIssue(issues, "INVALID_GROUP_CADENCE", gPath, "Group count must be >= 1 and intervalMs >= 1.");
      }
      if (group.delayMs !== undefined && (!isFiniteNumber(group.delayMs) || group.delayMs < 0)) {
        pushIssue(issues, "INVALID_GROUP_DELAY", `${gPath}.delayMs`, "delayMs must be >= 0.");
      }
      if (group.routeIndex !== undefined && (routeCount === 0 || !isIntInRange(group.routeIndex, 0, routeCount - 1))) {
        pushIssue(issues, "INVALID_ROUTE_INDEX", `${gPath}.routeIndex`, "routeIndex out of map.routes bounds.");
      }
    });
  });
}

/** Validates an untrusted WorldBlueprint payload once at the trust boundary. */
export function validateBlueprint(input: unknown): {
  valid: boolean;
  issues: ValidationIssue[];
  occupiedRouteCells: Set<string>;
} {
  const issues: ValidationIssue[] = [];
  if (!isRecord(input)) {
    pushIssue(issues, "INVALID_ROOT", "", "Blueprint must be a JSON object.");
    return { valid: false, issues, occupiedRouteCells: new Set() };
  }

  if (!isNonEmptyString(input.id) || !isNonEmptyString(input.title) || !isNonEmptyString(input.domain)) {
    pushIssue(issues, "INVALID_METADATA", "metadata", "Blueprint id, title, and domain are required.");
  }

  const res = input.resources;
  if (
    !isRecord(res) ||
    !isNonEmptyString(res.budgetLabel) ||
    !isNonEmptyString(res.integrityLabel) ||
    !isFiniteNumber(res.startingBudget) || res.startingBudget < 0 ||
    !isIntInRange(res.maxIntegrity, 1, 10000)
  ) {
    pushIssue(
      issues,
      "INVALID_RESOURCES",
      "resources",
      "resources must specify labels, startingBudget >= 0, and integer maxIntegrity >= 1."
    );
  }

  const { occupiedRouteCells, routeCount } = validateMap(input.map, issues);
  validateNodeTypes(input.nodeTypes, issues);
  const threatIds = validateThreatTypes(input.threatTypes, issues);
  validateWaves(input.waves, threatIds, routeCount, issues);

  return {
    valid: issues.length === 0,
    issues,
    occupiedRouteCells
  };
}

export type VerifiedBlueprint = WorldBlueprint;
