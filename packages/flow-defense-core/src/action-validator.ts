import { MAX_ACTION_SUBSTEP_MS, PLAYER_HEIGHT, PLAYER_WIDTH, rectsOverlap } from "./action-physics.js";
import type { ActionWorldBlueprint, PlatformRect } from "./action-types.js";
import { validateEnemyTypes, validateSpawnsAndPickups, type WorldDims } from "./action-validate-entities.js";
import type { ValidationIssue } from "./types.js";
import { isFiniteNumber, isIntInRange, isNonEmptyString, isRecord, pushIssue } from "./validate-map.js";

const VALID_SKILL_KINDS = new Set(["dash_shield", "slow_nova", "pierce_beam", "homing_volley"]);

function validateRect(raw: unknown, path: string, code: string, issues: ValidationIssue[]): raw is { x: number; y: number; width: number; height: number } {
  if (!isRecord(raw) || !isFiniteNumber(raw.x) || !isFiniteNumber(raw.y) || !isFiniteNumber(raw.width) || raw.width <= 0 || !isFiniteNumber(raw.height) || raw.height <= 0) {
    pushIssue(issues, code, path, `${path} must define finite x, y and positive width, height.`);
    return false;
  }
  return true;
}

function validatePhysics(raw: unknown, issues: ValidationIssue[]): WorldDims | null {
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
  validatePhysicsTuning(raw, issues);
  return isFiniteNumber(raw.worldWidth) && isFiniteNumber(raw.worldHeight) ? { worldWidth: raw.worldWidth, worldHeight: raw.worldHeight } : null;
}

/** Optional jump/stomp/pit tuning: [field, inclusive min, min exclusive?, inclusive max]. */
const PHYSICS_TUNING_BOUNDS: readonly [string, number, boolean, number][] = [
  ["pitFallDamage", 0, false, Infinity],
  ["stompDamage", 0, true, Infinity],
  ["jumpCutGravityScale", 1, false, 5],
  ["fallGravityScale", 0, true, 5],
  ["apexHangThreshold", 0, false, Infinity]
];

function validatePhysicsTuning(raw: Record<string, unknown>, issues: ValidationIssue[]): void {
  for (const [field, min, exclusiveMin, max] of PHYSICS_TUNING_BOUNDS) {
    const value = raw[field];
    if (value === undefined) continue;
    if (!isFiniteNumber(value) || value < min || (exclusiveMin && value === min) || value > max) {
      const range = `${exclusiveMin ? "(" : "["}${min}, ${max === Infinity ? "Infinity)" : `${max}]`}`;
      pushIssue(issues, "INVALID_PHYSICS_TUNING", `physics.${field}`, `physics.${field} must be a finite number in ${range}.`);
    }
  }
}

/** Spawn must fit the player hitbox inside the world, not overlap solid platforms, and stand above some in-world ground. */
function validateSpawn(raw: unknown, dims: WorldDims | null, platforms: readonly PlatformRect[], issues: ValidationIssue[]): void {
  if (!isRecord(raw) || !isFiniteNumber(raw.x) || !isFiniteNumber(raw.y)) {
    pushIssue(issues, "INVALID_SPAWN", "spawn", "spawn must define finite x and y.");
    return;
  }
  const { x, y } = raw;
  if (dims && (x < 0 || x > dims.worldWidth - PLAYER_WIDTH || y < 0 || y > dims.worldHeight - PLAYER_HEIGHT)) {
    pushIssue(issues, "SPAWN_OUT_OF_BOUNDS", "spawn", `spawn must keep the ${PLAYER_WIDTH}x${PLAYER_HEIGHT} player hitbox within world bounds.`);
    return;
  }
  if (platforms.some((p) => rectsOverlap(x, y, PLAYER_WIDTH, PLAYER_HEIGHT, p.x, p.y, p.width, p.height))) {
    pushIssue(issues, "SPAWN_INSIDE_PLATFORM", "spawn", "spawn player hitbox must not overlap a platform.");
  } else if (platforms.length > 0 && !platforms.some((p) => (!dims || p.y <= dims.worldHeight) && p.y >= y + PLAYER_HEIGHT && p.x < x + PLAYER_WIDTH && p.x + p.width > x)) {
    pushIssue(issues, "SPAWN_NO_GROUND", "spawn", "spawn must have a platform somewhere below the player hitbox.");
  }
}

/** One fixed substep of falling must stay shorter than player height + thinnest platform to rule out tunneling. */
function validateFallSpeed(maxFallSpeed: unknown, platforms: readonly PlatformRect[], issues: ValidationIssue[]): void {
  if (!isFiniteNumber(maxFallSpeed) || maxFallSpeed <= 0 || platforms.length === 0) return;
  // Loop instead of Math.min(...spread) so huge platform arrays cannot overflow the call stack.
  let minPlatformHeight = Infinity;
  for (const p of platforms) if (p.height < minPlatformHeight) minPlatformHeight = p.height;
  const limit = PLAYER_HEIGHT + minPlatformHeight;
  if (maxFallSpeed * (MAX_ACTION_SUBSTEP_MS / 1000) >= limit) {
    pushIssue(issues, "FALL_SPEED_TUNNELING", "physics.maxFallSpeed", `maxFallSpeed must stay below ${(limit * 1000) / MAX_ACTION_SUBSTEP_MS} px/s so a ${MAX_ACTION_SUBSTEP_MS}ms substep cannot tunnel through a ${minPlatformHeight}px platform.`);
  }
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
  if (validateRect(bp.goal, "goal", "INVALID_GOAL", issues) && dims) {
    if (bp.goal.x < 0 || bp.goal.y < 0 || bp.goal.x + bp.goal.width > dims.worldWidth || bp.goal.y + bp.goal.height > dims.worldHeight) {
      pushIssue(issues, "GOAL_OUT_OF_BOUNDS", "goal", "goal rect must lie within world bounds.");
    }
  }

  const platforms: PlatformRect[] = [];
  if (!Array.isArray(bp.platforms) || bp.platforms.length === 0) {
    pushIssue(issues, "EMPTY_PLATFORMS", "platforms", "At least one platform is required.");
  } else {
    bp.platforms.forEach((plat, idx) => {
      if (validateRect(plat, `platforms[${idx}]`, "INVALID_PLATFORM", issues)) platforms.push(plat);
    });
  }
  validateSpawn(bp.spawn, dims, platforms, issues);
  validateFallSpeed(isRecord(bp.physics) ? bp.physics.maxFallSpeed : undefined, platforms, issues);

  validateSkills(bp.skills, issues);
  const enemyTypeIds = validateEnemyTypes(bp.enemyTypes, issues);
  validateSpawnsAndPickups(bp.enemies, bp.pickups, enemyTypeIds, dims, issues);

  return { valid: issues.length === 0, issues };
}

export type VerifiedActionBlueprint = ActionWorldBlueprint;
