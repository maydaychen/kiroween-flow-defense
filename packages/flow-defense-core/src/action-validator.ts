import type { ActionWorldBlueprint } from "./action-types.js";
import type { ValidationIssue } from "./types.js";
import { isFiniteNumber, isIntInRange, isNonEmptyString, isRecord, pushIssue } from "./validate-map.js";

const VALID_SKILL_KINDS = new Set(["dash_shield", "slow_nova", "pierce_beam", "homing_volley"]);
const VALID_ENEMY_BEHAVIORS = new Set(["patrol", "charger", "turret", "boss"]);

function validateRect(raw: unknown, path: string, code: string, issues: ValidationIssue[]): raw is { x: number; y: number; width: number; height: number } {
  if (!isRecord(raw) || !isFiniteNumber(raw.x) || !isFiniteNumber(raw.y) || !isFiniteNumber(raw.width) || raw.width <= 0 || !isFiniteNumber(raw.height) || raw.height <= 0) {
    pushIssue(issues, code, path, `${path} must define finite x, y and positive width, height.`);
    return false;
  }
  return true;
}

function validatePhysics(raw: unknown, issues: ValidationIssue[]): { worldWidth: number; worldHeight: number } | null {
  if (!isRecord(raw)) {
    pushIssue(issues, "INVALID_PHYSICS", "physics", "physics must be an object.");
    return null;
  }
  if (
    !isFiniteNumber(raw.worldWidth) || raw.worldWidth < 200 ||
    !isFiniteNumber(raw.worldHeight) || raw.worldHeight < 200 ||
    !isFiniteNumber(raw.gravity) || raw.gravity <= 0 ||
    !isFiniteNumber(raw.moveSpeed) || raw.moveSpeed <= 0 ||
    !isFiniteNumber(raw.jumpVelocity) || raw.jumpVelocity >= 0 ||
    !isFiniteNumber(raw.maxFallSpeed) || raw.maxFallSpeed <= 0 ||
    !isFiniteNumber(raw.coyoteMs) || raw.coyoteMs < 0 ||
    !isFiniteNumber(raw.jumpBufferMs) || raw.jumpBufferMs < 0 ||
    !isIntInRange(raw.maxJumps, 1, 5)
  ) {
    pushIssue(issues, "INVALID_PHYSICS_STATS", "physics", "physics stats out of range.");
  }
  return isFiniteNumber(raw.worldWidth) && isFiniteNumber(raw.worldHeight) ? { worldWidth: raw.worldWidth, worldHeight: raw.worldHeight } : null;
}

function validateSkills(rawSkills: unknown, issues: ValidationIssue[]): void {
  if (!Array.isArray(rawSkills) || rawSkills.length === 0) {
    pushIssue(issues, "EMPTY_SKILLS", "skills", "At least one skill is required.");
    return;
  }
  const ids = new Set<string>();
  rawSkills.forEach((skill, idx) => {
    const path = `skills[${idx}]`;
    if (!isRecord(skill) || !isNonEmptyString(skill.id) || !isNonEmptyString(skill.name) || !isNonEmptyString(skill.damageTag) || !isNonEmptyString(skill.kind) || !VALID_SKILL_KINDS.has(skill.kind)) {
      pushIssue(issues, "INVALID_SKILL", path, "Skill must define id, name, damageTag, and valid kind.");
      return;
    }
    if (ids.has(skill.id)) pushIssue(issues, "DUPLICATE_SKILL_ID", `${path}.id`, `Duplicate skill id '${skill.id}'.`);
    ids.add(skill.id);

    if (
      !isFiniteNumber(skill.cooldownMs) || skill.cooldownMs <= 0 ||
      !isFiniteNumber(skill.damage) || skill.damage <= 0 ||
      !isFiniteNumber(skill.range) || skill.range <= 0 ||
      !isFiniteNumber(skill.durationMs) || skill.durationMs <= 0 ||
      !isFiniteNumber(skill.upgradeBaseCost) || skill.upgradeBaseCost <= 0 ||
      !isFiniteNumber(skill.upgradeCostScale) || skill.upgradeCostScale < 1 ||
      !isFiniteNumber(skill.upgradeDamageScale) || skill.upgradeDamageScale < 1 ||
      !isIntInRange(skill.maxLevel, 1, 10)
    ) {
      pushIssue(issues, "INVALID_SKILL_STATS", path, "Skill combat and upgrade stats must be finite positive numbers.");
    }
    if (skill.slowFactor !== undefined && (!isFiniteNumber(skill.slowFactor) || skill.slowFactor <= 0 || skill.slowFactor > 1)) {
      pushIssue(issues, "INVALID_SLOW_FACTOR", `${path}.slowFactor`, "slowFactor must be in (0, 1].");
    }
    if (skill.slowDurationMs !== undefined && (!isFiniteNumber(skill.slowDurationMs) || skill.slowDurationMs < 0)) {
      pushIssue(issues, "INVALID_SLOW_DURATION", `${path}.slowDurationMs`, "slowDurationMs must be >= 0.");
    }
  });
}

function validateEnemyTypes(rawTypes: unknown, issues: ValidationIssue[]): Set<string> {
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
  });
  return ids;
}

function validateSpawnsAndPickups(
  rawEnemies: unknown,
  rawPickups: unknown,
  enemyTypeIds: ReadonlySet<string>,
  issues: ValidationIssue[]
): void {
  if (!Array.isArray(rawEnemies)) {
    pushIssue(issues, "INVALID_ENEMIES", "enemies", "enemies must be an array.");
  } else {
    const seenEnemyIds = new Set<string>();
    rawEnemies.forEach((sp, idx) => {
      const path = `enemies[${idx}]`;
      if (!isRecord(sp) || !isNonEmptyString(sp.enemyTypeId) || !isFiniteNumber(sp.x) || !isFiniteNumber(sp.y)) {
        pushIssue(issues, "INVALID_ENEMY_SPAWN", path, "Enemy spawn requires enemyTypeId and finite x, y.");
        return;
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

  if (!Array.isArray(rawPickups)) {
    pushIssue(issues, "INVALID_PICKUPS", "pickups", "pickups must be an array.");
  } else {
    rawPickups.forEach((pk, idx) => {
      const path = `pickups[${idx}]`;
      if (!isRecord(pk) || !isFiniteNumber(pk.x) || !isFiniteNumber(pk.y) || !isFiniteNumber(pk.value) || pk.value < 0) {
        pushIssue(issues, "INVALID_PICKUP", path, "Pickup requires finite x, y and value >= 0.");
        return;
      }
      if (pk.id !== undefined && !isNonEmptyString(pk.id)) {
        pushIssue(issues, "INVALID_PICKUP_ID", `${path}.id`, "Pickup id must be non-empty when set.");
      }
      if (pk.heal !== undefined && (!isFiniteNumber(pk.heal) || pk.heal < 0)) {
        pushIssue(issues, "INVALID_PICKUP_HEAL", `${path}.heal`, "Pickup heal must be >= 0.");
      }
    });
  }
}

/** Validates an untrusted ActionWorldBlueprint payload once at the trust boundary. */
export function validateActionBlueprint(bp: unknown): { valid: boolean; issues: ValidationIssue[] } {
  const issues: ValidationIssue[] = [];
  if (!isRecord(bp)) {
    pushIssue(issues, "INVALID_ROOT", "", "ActionWorldBlueprint must be a JSON object.");
    return { valid: false, issues };
  }
  if (!isNonEmptyString(bp.id) || !isNonEmptyString(bp.title) || !isNonEmptyString(bp.domain)) {
    pushIssue(issues, "INVALID_METADATA", "metadata", "Blueprint id, title, and domain are required.");
  }
  if (bp.mode !== "side-scroll-2d") {
    pushIssue(issues, "INVALID_MODE", "mode", "mode must be 'side-scroll-2d'.");
  }
  const res = bp.resources;
  if (
    !isRecord(res) ||
    !isNonEmptyString(res.budgetLabel) ||
    !isNonEmptyString(res.integrityLabel) ||
    !isFiniteNumber(res.startingBudget) || res.startingBudget < 0 ||
    !isIntInRange(res.maxIntegrity, 1, 10000)
  ) {
    pushIssue(issues, "INVALID_RESOURCES", "resources", "resources must define labels, startingBudget >= 0, and integer maxIntegrity.");
  }

  const dims = validatePhysics(bp.physics, issues);
  if (!isRecord(bp.spawn) || !isFiniteNumber(bp.spawn.x) || !isFiniteNumber(bp.spawn.y)) {
    pushIssue(issues, "INVALID_SPAWN", "spawn", "spawn must define finite x and y.");
  } else if (dims && (bp.spawn.x < 0 || bp.spawn.x > dims.worldWidth || bp.spawn.y < 0 || bp.spawn.y > dims.worldHeight)) {
    pushIssue(issues, "SPAWN_OUT_OF_BOUNDS", "spawn", "spawn must lie within world bounds.");
  }

  if (validateRect(bp.goal, "goal", "INVALID_GOAL", issues) && dims) {
    if (bp.goal.x < 0 || bp.goal.y < 0 || bp.goal.x + bp.goal.width > dims.worldWidth || bp.goal.y + bp.goal.height > dims.worldHeight) {
      pushIssue(issues, "GOAL_OUT_OF_BOUNDS", "goal", "goal rect must lie within world bounds.");
    }
  }

  if (!Array.isArray(bp.platforms) || bp.platforms.length === 0) {
    pushIssue(issues, "EMPTY_PLATFORMS", "platforms", "At least one platform is required.");
  } else {
    bp.platforms.forEach((plat, idx) => validateRect(plat, `platforms[${idx}]`, "INVALID_PLATFORM", issues));
  }

  validateSkills(bp.skills, issues);
  const enemyTypeIds = validateEnemyTypes(bp.enemyTypes, issues);
  validateSpawnsAndPickups(bp.enemies, bp.pickups, enemyTypeIds, issues);

  return { valid: issues.length === 0, issues };
}

export type VerifiedActionBlueprint = ActionWorldBlueprint;
