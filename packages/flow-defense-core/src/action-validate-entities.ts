import type { ValidationIssue } from "./types.js";
import { isFiniteNumber, isNonEmptyString, isRecord, pushIssue } from "./validate-map.js";

const VALID_ENEMY_BEHAVIORS = new Set(["patrol", "charger", "turret", "boss"]);

export interface WorldDims {
  worldWidth: number;
  worldHeight: number;
}

function isOptionalTag(value: unknown): boolean {
  return value === undefined || isNonEmptyString(value);
}

function inWorld(x: number, y: number, dims: WorldDims | null): boolean {
  return !dims || (x >= 0 && x <= dims.worldWidth && y >= 0 && y <= dims.worldHeight);
}

/** Validates enemy archetypes and returns the set of declared ids. */
export function validateEnemyTypes(rawTypes: unknown, issues: ValidationIssue[]): Set<string> {
  const ids = new Set<string>();
  if (!Array.isArray(rawTypes) || rawTypes.length === 0) {
    pushIssue(issues, "EMPTY_ENEMY_TYPES", "enemyTypes", "At least one enemyType is required.");
    return ids;
  }
  rawTypes.forEach((et, idx) => {
    const path = `enemyTypes[${idx}]`;
    if (
      !isRecord(et) ||
      !isNonEmptyString(et.id) ||
      !isNonEmptyString(et.name) ||
      !isNonEmptyString(et.behavior) ||
      !VALID_ENEMY_BEHAVIORS.has(et.behavior)
    ) {
      pushIssue(issues, "INVALID_ENEMY_TYPE", path, "Enemy type must define id, name, and valid behavior.");
      return;
    }
    if (ids.has(et.id)) {
      pushIssue(issues, "DUPLICATE_ENEMY_TYPE_ID", `${path}.id`, `Duplicate enemyType id '${et.id}'.`);
    }
    ids.add(et.id);
    if (
      !isFiniteNumber(et.maxHp) || et.maxHp <= 0 ||
      !isFiniteNumber(et.speed) || et.speed < 0 ||
      !isFiniteNumber(et.contactDamage) || et.contactDamage < 0 ||
      !isFiniteNumber(et.reward) || et.reward < 0 ||
      !isFiniteNumber(et.armor) || et.armor < 0 ||
      !isFiniteNumber(et.width) || et.width <= 0 ||
      !isFiniteNumber(et.height) || et.height <= 0
    ) {
      pushIssue(issues, "INVALID_ENEMY_STATS", path, "Enemy type stats and dimensions must be finite non-negative/positive.");
    }
    if (!isOptionalTag(et.weakTag)) {
      pushIssue(issues, "INVALID_WEAK_TAG", `${path}.weakTag`, "weakTag must be a non-empty string when set.");
    }
    if (!isOptionalTag(et.resistTag)) {
      pushIssue(issues, "INVALID_RESIST_TAG", `${path}.resistTag`, "resistTag must be a non-empty string when set.");
    }
  });
  return ids;
}

function validateEnemySpawns(
  rawEnemies: unknown,
  enemyTypeIds: ReadonlySet<string>,
  dims: WorldDims | null,
  issues: ValidationIssue[]
): void {
  if (!Array.isArray(rawEnemies)) {
    pushIssue(issues, "INVALID_ENEMIES", "enemies", "enemies must be an array.");
    return;
  }
  const seenEnemyIds = new Set<string>();
  rawEnemies.forEach((sp, idx) => {
    const path = `enemies[${idx}]`;
    if (!isRecord(sp) || !isNonEmptyString(sp.enemyTypeId) || !isFiniteNumber(sp.x) || !isFiniteNumber(sp.y)) {
      pushIssue(issues, "INVALID_ENEMY_SPAWN", path, "Enemy spawn requires enemyTypeId and finite x, y.");
      return;
    }
    if (!inWorld(sp.x, sp.y, dims)) {
      pushIssue(issues, "ENEMY_OUT_OF_BOUNDS", path, "Enemy spawn x, y must lie within [0, worldWidth] x [0, worldHeight].");
    }
    if (sp.id !== undefined && !isNonEmptyString(sp.id)) {
      pushIssue(issues, "INVALID_ENEMY_SPAWN_ID", `${path}.id`, "Enemy spawn id must be non-empty when set.");
    } else {
      const finalId = isNonEmptyString(sp.id) ? sp.id : `enemy-${idx + 1}`;
      if (seenEnemyIds.has(finalId)) {
        pushIssue(issues, "DUPLICATE_ENEMY_ID", `${path}.id`, `Duplicate enemy id '${finalId}'.`);
      }
      seenEnemyIds.add(finalId);
    }
    if (!enemyTypeIds.has(sp.enemyTypeId)) {
      pushIssue(issues, "UNKNOWN_ENEMY_TYPE", `${path}.enemyTypeId`, `Unknown enemyTypeId '${sp.enemyTypeId}'.`);
    }
    if (sp.patrolMinX !== undefined && !isFiniteNumber(sp.patrolMinX)) {
      pushIssue(issues, "INVALID_PATROL_MIN", `${path}.patrolMinX`, "patrolMinX must be finite when set.");
    }
    if (sp.patrolMaxX !== undefined && !isFiniteNumber(sp.patrolMaxX)) {
      pushIssue(issues, "INVALID_PATROL_MAX", `${path}.patrolMaxX`, "patrolMaxX must be finite when set.");
    }
    if (isFiniteNumber(sp.patrolMinX) && isFiniteNumber(sp.patrolMaxX) && sp.patrolMinX > sp.patrolMaxX) {
      pushIssue(issues, "INVALID_PATROL_RANGE", path, "patrolMinX cannot exceed patrolMaxX.");
    }
  });
}

function validatePickups(rawPickups: unknown, dims: WorldDims | null, issues: ValidationIssue[]): void {
  if (!Array.isArray(rawPickups)) {
    pushIssue(issues, "INVALID_PICKUPS", "pickups", "pickups must be an array.");
    return;
  }
  rawPickups.forEach((pk, idx) => {
    const path = `pickups[${idx}]`;
    if (!isRecord(pk) || !isFiniteNumber(pk.x) || !isFiniteNumber(pk.y) || !isFiniteNumber(pk.value) || pk.value < 0) {
      pushIssue(issues, "INVALID_PICKUP", path, "Pickup requires finite x, y and value >= 0.");
      return;
    }
    if (!inWorld(pk.x, pk.y, dims)) {
      pushIssue(issues, "PICKUP_OUT_OF_BOUNDS", path, "Pickup x, y must lie within [0, worldWidth] x [0, worldHeight].");
    }
    if (pk.id !== undefined && !isNonEmptyString(pk.id)) {
      pushIssue(issues, "INVALID_PICKUP_ID", `${path}.id`, "Pickup id must be non-empty when set.");
    }
    if (pk.heal !== undefined && (!isFiniteNumber(pk.heal) || pk.heal < 0)) {
      pushIssue(issues, "INVALID_PICKUP_HEAL", `${path}.heal`, "Pickup heal must be >= 0.");
    }
  });
}

/** Validates enemy spawn placements and pickups, including world-bounds checks. */
export function validateSpawnsAndPickups(
  rawEnemies: unknown,
  rawPickups: unknown,
  enemyTypeIds: ReadonlySet<string>,
  dims: WorldDims | null,
  issues: ValidationIssue[]
): void {
  validateEnemySpawns(rawEnemies, enemyTypeIds, dims, issues);
  validatePickups(rawPickups, dims, issues);
}
