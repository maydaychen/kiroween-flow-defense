import { isFiniteNum, isIntInRange, isNonEmptyString, isRecord, validateResources } from "./validate-shared.mjs";

/**
 * Zero-dependency side-scroll-2d (ActionWorldBlueprint) validation and balance analysis.
 * Mirrors `validateActionBlueprint` in @kiroween/flow-defense-core; the parity test in
 * tests/apps/ asserts both return the same `valid` boolean.
 */

const VALID_SKILL_KINDS = new Set(["dash_shield", "slow_nova", "pierce_beam", "homing_volley"]);
const VALID_ENEMY_BEHAVIORS = new Set(["patrol", "charger", "turret", "boss"]);
/** Kernel player hitbox and fixed physics substep (see action-physics.ts). */
export const PLAYER_WIDTH = 34;
export const PLAYER_HEIGHT = 44;
export const MAX_ACTION_SUBSTEP_MS = 16;
/** Share of the reachable run budget at which full skill upgrades are flagged as tight. */
const UPGRADE_BUDGET_WARN_RATIO = 0.9;

function rectsOverlap(ax, ay, aw, ah, bx, by, bw, bh) {
  return ax < bx + bw && ax + aw > bx && ay < by + bh && ay + ah > by;
}

function validateRect(raw, fieldPath, code, push) {
  if (
    !isRecord(raw) ||
    !isFiniteNum(raw.x) ||
    !isFiniteNum(raw.y) ||
    !isFiniteNum(raw.width) || raw.width <= 0 ||
    !isFiniteNum(raw.height) || raw.height <= 0
  ) {
    push(code, fieldPath, `${fieldPath} must define finite x, y and positive width, height.`);
    return false;
  }
  return true;
}

function inWorld(x, y, dims) {
  return !dims || (x >= 0 && x <= dims.worldWidth && y >= 0 && y <= dims.worldHeight);
}

function validatePhysics(phys, push) {
  if (!isRecord(phys)) {
    push("INVALID_PHYSICS", "physics", "physics must be an object.");
    return null;
  }
  if (
    !isFiniteNum(phys.worldWidth) || phys.worldWidth < 200 ||
    !isFiniteNum(phys.worldHeight) || phys.worldHeight < 200 ||
    !isFiniteNum(phys.gravity) || phys.gravity <= 0 ||
    !isFiniteNum(phys.moveSpeed) || phys.moveSpeed <= 0 ||
    !isFiniteNum(phys.jumpVelocity) || phys.jumpVelocity >= 0 ||
    !isFiniteNum(phys.maxFallSpeed) || phys.maxFallSpeed <= 0 ||
    !isFiniteNum(phys.coyoteMs) || phys.coyoteMs < 0 ||
    !isFiniteNum(phys.jumpBufferMs) || phys.jumpBufferMs < 0 ||
    !isIntInRange(phys.maxJumps, 1, 5)
  ) {
    push(
      "INVALID_PHYSICS_STATS",
      "physics",
      "physics requires positive dimensions/gravity/speeds, negative jumpVelocity, and maxJumps in [1, 5]."
    );
  }
  validatePhysicsTuning(phys, push);
  return isFiniteNum(phys.worldWidth) && isFiniteNum(phys.worldHeight)
    ? { worldWidth: phys.worldWidth, worldHeight: phys.worldHeight }
    : null;
}

/** Optional jump/stomp/pit tuning mirrored from the kernel: [field, min, min exclusive?, inclusive max]. */
const PHYSICS_TUNING_BOUNDS = [
  ["pitFallDamage", 0, false, Infinity],
  ["stompDamage", 0, true, Infinity],
  ["jumpCutGravityScale", 1, false, 5],
  ["fallGravityScale", 0, true, 5],
  ["apexHangThreshold", 0, false, Infinity]
];

function validatePhysicsTuning(phys, push) {
  for (const [field, min, exclusiveMin, max] of PHYSICS_TUNING_BOUNDS) {
    const value = phys[field];
    if (value === undefined) continue;
    if (!isFiniteNum(value) || value < min || (exclusiveMin && value === min) || value > max) {
      const range = `${exclusiveMin ? "(" : "["}${min}, ${max === Infinity ? "Infinity)" : `${max}]`}`;
      push("INVALID_PHYSICS_TUNING", `physics.${field}`, `physics.${field} must be a finite number in ${range}.`);
    }
  }
}

/** Spawn must fit the player hitbox inside the world, not overlap solid platforms, and stand above some in-world ground. */
function validateSpawn(spawn, dims, platforms, push) {
  if (!isRecord(spawn) || !isFiniteNum(spawn.x) || !isFiniteNum(spawn.y)) {
    push("INVALID_SPAWN", "spawn", "spawn must define finite x and y.");
    return;
  }
  const { x, y } = spawn;
  if (dims && (x < 0 || x > dims.worldWidth - PLAYER_WIDTH || y < 0 || y > dims.worldHeight - PLAYER_HEIGHT)) {
    push("SPAWN_OUT_OF_BOUNDS", "spawn", `spawn must keep the ${PLAYER_WIDTH}x${PLAYER_HEIGHT} player hitbox within world bounds.`);
    return;
  }
  if (platforms.some((p) => rectsOverlap(x, y, PLAYER_WIDTH, PLAYER_HEIGHT, p.x, p.y, p.width, p.height))) {
    push("SPAWN_INSIDE_PLATFORM", "spawn", "spawn player hitbox must not overlap a platform.");
  } else if (
    platforms.length > 0 &&
    !platforms.some((p) => (!dims || p.y <= dims.worldHeight) && p.y >= y + PLAYER_HEIGHT && p.x < x + PLAYER_WIDTH && p.x + p.width > x)
  ) {
    push("SPAWN_NO_GROUND", "spawn", "spawn must have a platform somewhere below the player hitbox.");
  }
}

function validateFallSpeed(maxFallSpeed, platforms, push) {
  if (!isFiniteNum(maxFallSpeed) || maxFallSpeed <= 0 || platforms.length === 0) return;
  // Loop instead of Math.min(...spread) so huge platform arrays cannot overflow the call stack.
  let minPlatformHeight = Infinity;
  for (const p of platforms) if (p.height < minPlatformHeight) minPlatformHeight = p.height;
  const limit = PLAYER_HEIGHT + minPlatformHeight;
  if (maxFallSpeed * (MAX_ACTION_SUBSTEP_MS / 1000) >= limit) {
    push(
      "FALL_SPEED_TUNNELING",
      "physics.maxFallSpeed",
      `maxFallSpeed must stay below ${(limit * 1000) / MAX_ACTION_SUBSTEP_MS} px/s so a ${MAX_ACTION_SUBSTEP_MS}ms substep cannot tunnel through a ${minPlatformHeight}px platform.`
    );
  }
}

function validateSkills(skills, push) {
  if (!Array.isArray(skills) || skills.length === 0) {
    push("EMPTY_SKILLS", "skills", "At least one skill is required.");
    return;
  }
  const skillIds = new Set();
  skills.forEach((skill, idx) => {
    const p = `skills[${idx}]`;
    if (
      !isRecord(skill) ||
      !isNonEmptyString(skill.id) ||
      !isNonEmptyString(skill.name) ||
      !isNonEmptyString(skill.damageTag) ||
      !isNonEmptyString(skill.kind) ||
      !VALID_SKILL_KINDS.has(skill.kind)
    ) {
      push("INVALID_SKILL", p, "Skill must define id, name, damageTag, and valid kind.");
      return;
    }
    if (skillIds.has(skill.id)) push("DUPLICATE_SKILL_ID", `${p}.id`, `Duplicate skill id '${skill.id}'.`);
    skillIds.add(skill.id);
    if (
      !isFiniteNum(skill.cooldownMs) || skill.cooldownMs <= 0 ||
      !isFiniteNum(skill.damage) || skill.damage <= 0 ||
      !isFiniteNum(skill.range) || skill.range <= 0 ||
      !isFiniteNum(skill.durationMs) || skill.durationMs <= 0 ||
      !isFiniteNum(skill.upgradeBaseCost) || skill.upgradeBaseCost <= 0 ||
      !isFiniteNum(skill.upgradeCostScale) || skill.upgradeCostScale < 1 ||
      !isFiniteNum(skill.upgradeDamageScale) || skill.upgradeDamageScale < 1 ||
      !isIntInRange(skill.maxLevel, 1, 10)
    ) {
      push("INVALID_SKILL_STATS", p, "Skill combat and upgrade stats must be finite positive numbers.");
    }
    if (skill.slowFactor !== undefined && (!isFiniteNum(skill.slowFactor) || skill.slowFactor <= 0 || skill.slowFactor > 1)) {
      push("INVALID_SLOW_FACTOR", `${p}.slowFactor`, "slowFactor must be in (0, 1].");
    }
    if (skill.slowDurationMs !== undefined && (!isFiniteNum(skill.slowDurationMs) || skill.slowDurationMs < 0)) {
      push("INVALID_SLOW_DURATION", `${p}.slowDurationMs`, "slowDurationMs must be >= 0.");
    }
  });
}

function validateEnemyTypes(enemyTypes, push) {
  const enemyTypeMap = new Map();
  if (!Array.isArray(enemyTypes) || enemyTypes.length === 0) {
    push("EMPTY_ENEMY_TYPES", "enemyTypes", "At least one enemyType is required.");
    return enemyTypeMap;
  }
  enemyTypes.forEach((et, idx) => {
    const p = `enemyTypes[${idx}]`;
    if (
      !isRecord(et) ||
      !isNonEmptyString(et.id) ||
      !isNonEmptyString(et.name) ||
      !isNonEmptyString(et.behavior) ||
      !VALID_ENEMY_BEHAVIORS.has(et.behavior)
    ) {
      push("INVALID_ENEMY_TYPE", p, "Enemy type must define id, name, and valid behavior.");
      return;
    }
    if (enemyTypeMap.has(et.id)) push("DUPLICATE_ENEMY_TYPE_ID", `${p}.id`, `Duplicate enemyType id '${et.id}'.`);
    enemyTypeMap.set(et.id, et);
    if (
      !isFiniteNum(et.maxHp) || et.maxHp <= 0 ||
      !isFiniteNum(et.speed) || et.speed < 0 ||
      !isFiniteNum(et.contactDamage) || et.contactDamage < 0 ||
      !isFiniteNum(et.reward) || et.reward < 0 ||
      !isFiniteNum(et.armor) || et.armor < 0 ||
      !isFiniteNum(et.width) || et.width <= 0 ||
      !isFiniteNum(et.height) || et.height <= 0
    ) {
      push("INVALID_ENEMY_STATS", p, "Enemy type stats and dimensions must be finite non-negative/positive.");
    }
    if (et.weakTag !== undefined && !isNonEmptyString(et.weakTag)) {
      push("INVALID_WEAK_TAG", `${p}.weakTag`, "weakTag must be a non-empty string when set.");
    }
    if (et.resistTag !== undefined && !isNonEmptyString(et.resistTag)) {
      push("INVALID_RESIST_TAG", `${p}.resistTag`, "resistTag must be a non-empty string when set.");
    }
  });
  return enemyTypeMap;
}

function validateEnemySpawns(enemies, enemyTypeMap, dims, push) {
  let bossCount = 0;
  if (!Array.isArray(enemies)) {
    push("INVALID_ENEMIES", "enemies", "enemies must be an array.");
    return bossCount;
  }
  const enemyInstanceIds = new Set();
  enemies.forEach((sp, idx) => {
    const p = `enemies[${idx}]`;
    if (!isRecord(sp) || !isNonEmptyString(sp.enemyTypeId) || !isFiniteNum(sp.x) || !isFiniteNum(sp.y)) {
      push("INVALID_ENEMY_SPAWN", p, "Enemy spawn requires enemyTypeId and finite x, y.");
      return;
    }
    if (!inWorld(sp.x, sp.y, dims)) {
      push("ENEMY_OUT_OF_BOUNDS", p, "Enemy spawn x, y must lie within [0, worldWidth] x [0, worldHeight].");
    }
    if (sp.id !== undefined && !isNonEmptyString(sp.id)) {
      push("INVALID_ENEMY_SPAWN_ID", `${p}.id`, "Enemy spawn id must be non-empty when set.");
    } else {
      const resolvedId = isNonEmptyString(sp.id) ? sp.id : `enemy-${idx + 1}`;
      if (enemyInstanceIds.has(resolvedId)) {
        push("DUPLICATE_ENEMY_ID", `${p}.id`, `Duplicate enemy instance id '${resolvedId}'.`);
      }
      enemyInstanceIds.add(resolvedId);
    }
    const et = enemyTypeMap.get(sp.enemyTypeId);
    if (!et) {
      push("UNKNOWN_ENEMY_TYPE", `${p}.enemyTypeId`, `Unknown enemyTypeId '${sp.enemyTypeId}'.`);
    } else if (et.behavior === "boss") {
      bossCount += 1;
    }
    if (sp.patrolMinX !== undefined && !isFiniteNum(sp.patrolMinX)) {
      push("INVALID_PATROL_MIN", `${p}.patrolMinX`, "patrolMinX must be a finite number.");
    }
    if (sp.patrolMaxX !== undefined && !isFiniteNum(sp.patrolMaxX)) {
      push("INVALID_PATROL_MAX", `${p}.patrolMaxX`, "patrolMaxX must be a finite number.");
    }
    if (isFiniteNum(sp.patrolMinX) && isFiniteNum(sp.patrolMaxX) && sp.patrolMinX > sp.patrolMaxX) {
      push("INVALID_PATROL_RANGE", p, "patrolMinX cannot exceed patrolMaxX.");
    }
  });
  return bossCount;
}

function validatePickups(pickups, dims, push) {
  if (!Array.isArray(pickups)) {
    push("INVALID_PICKUPS", "pickups", "pickups must be an array.");
    return;
  }
  pickups.forEach((pk, idx) => {
    const p = `pickups[${idx}]`;
    if (!isRecord(pk) || !isFiniteNum(pk.x) || !isFiniteNum(pk.y) || !isFiniteNum(pk.value) || pk.value < 0) {
      push("INVALID_PICKUP", p, "Pickup requires finite x, y and value >= 0.");
      return;
    }
    if (!inWorld(pk.x, pk.y, dims)) {
      push("PICKUP_OUT_OF_BOUNDS", p, "Pickup x, y must lie within [0, worldWidth] x [0, worldHeight].");
    }
    if (pk.id !== undefined && !isNonEmptyString(pk.id)) {
      push("INVALID_PICKUP_ID", `${p}.id`, "Pickup id must be non-empty when set.");
    }
    if (pk.heal !== undefined && (!isFiniteNum(pk.heal) || pk.heal < 0)) {
      push("INVALID_PICKUP_HEAL", `${p}.heal`, "Pickup heal must be >= 0.");
    }
  });
}

/** Validates an ActionWorldBlueprint (mode === "side-scroll-2d") JSON object. */
export function validateActionBlueprint(bp) {
  const issues = [];
  const push = (code, fieldPath, message) => issues.push({ code, path: fieldPath, message });

  if (!isRecord(bp)) {
    push("INVALID_ROOT", "", "ActionWorldBlueprint must be a JSON object.");
    return { valid: false, issues, metrics: null };
  }
  if (!isNonEmptyString(bp.id) || !isNonEmptyString(bp.title) || !isNonEmptyString(bp.domain)) {
    push("INVALID_METADATA", "metadata", "Blueprint id, title, and domain are required.");
  }
  if (bp.mode !== "side-scroll-2d") {
    push("INVALID_MODE", "mode", "mode must be 'side-scroll-2d'.");
  }
  validateResources(bp.resources, push);
  const dims = validatePhysics(bp.physics, push);

  if (validateRect(bp.goal, "goal", "INVALID_GOAL", push) && dims) {
    if (bp.goal.x < 0 || bp.goal.y < 0 || bp.goal.x + bp.goal.width > dims.worldWidth || bp.goal.y + bp.goal.height > dims.worldHeight) {
      push("GOAL_OUT_OF_BOUNDS", "goal", "goal rect must lie within world bounds.");
    }
  }

  const platforms = [];
  if (!Array.isArray(bp.platforms) || bp.platforms.length === 0) {
    push("EMPTY_PLATFORMS", "platforms", "At least one platform is required.");
  } else {
    bp.platforms.forEach((plat, idx) => {
      if (validateRect(plat, `platforms[${idx}]`, "INVALID_PLATFORM", push)) platforms.push(plat);
    });
  }
  validateSpawn(bp.spawn, dims, platforms, push);
  validateFallSpeed(isRecord(bp.physics) ? bp.physics.maxFallSpeed : undefined, platforms, push);

  validateSkills(bp.skills, push);
  const enemyTypeMap = validateEnemyTypes(bp.enemyTypes, push);
  const bossCount = validateEnemySpawns(bp.enemies, enemyTypeMap, dims, push);
  validatePickups(bp.pickups, dims, push);

  const metrics = dims
    ? {
        mode: "side-scroll-2d",
        worldWidth: dims.worldWidth,
        worldHeight: dims.worldHeight,
        platformCount: Array.isArray(bp.platforms) ? bp.platforms.length : 0,
        skillCount: Array.isArray(bp.skills) ? bp.skills.length : 0,
        enemyTypeCount: Array.isArray(bp.enemyTypes) ? bp.enemyTypes.length : 0,
        enemySpawnCount: Array.isArray(bp.enemies) ? bp.enemies.length : 0,
        bossCount,
        pickupCount: Array.isArray(bp.pickups) ? bp.pickups.length : 0
      }
    : null;

  return { valid: issues.length === 0, issues, metrics };
}

/** True when a pickup point lies strictly inside a solid platform, where the player hitbox can never touch it. */
function isEmbeddedInPlatform(pk, platforms) {
  return platforms.some((p) => pk.x > p.x && pk.x < p.x + p.width && pk.y > p.y && pk.y < p.y + p.height);
}

function fullUpgradeCostOf(s) {
  let cost = 0;
  for (let lvl = 1; lvl < s.maxLevel; lvl += 1) {
    cost += Math.max(1, Math.round(s.upgradeBaseCost * Math.pow(s.upgradeCostScale, lvl - 1)));
  }
  return cost;
}

/** Computes skill efficiency and stage economy for an already-validated ActionWorldBlueprint. */
export function analyzeActionBalance(bp, validation) {
  const enemyMap = new Map(bp.enemyTypes.map((e) => [e.id, e]));
  const skillEfficiency = bp.skills.map((s) => {
    const baseVolleyCount = s.kind === "homing_volley" ? 2 : 1;
    const maxVolleyCount = s.kind === "homing_volley" ? s.maxLevel + 1 : 1;
    const baseDps = (s.damage * baseVolleyCount * 1000) / s.cooldownMs;
    const maxLevelDamage = s.damage * Math.pow(s.upgradeDamageScale, Math.max(0, s.maxLevel - 1));
    return {
      id: s.id,
      name: s.name,
      kind: s.kind,
      damageTag: s.damageTag,
      baseVolleyCount,
      maxVolleyCount,
      baseDps: Number(baseDps.toFixed(2)),
      maxLevel: s.maxLevel,
      maxLevelDamage: Number(maxLevelDamage.toFixed(1)),
      maxLevelBurstDamage: Number((maxLevelDamage * maxVolleyCount).toFixed(1)),
      fullUpgradeCost: fullUpgradeCostOf(s)
    };
  });

  let totalEnemyHp = 0;
  let totalReward = 0;
  let totalBossHp = 0;
  let bossCount = 0;
  for (const sp of bp.enemies) {
    const et = enemyMap.get(sp.enemyTypeId);
    totalEnemyHp += et.maxHp;
    totalReward += et.reward;
    if (et.behavior === "boss") {
      bossCount += 1;
      totalBossHp += et.maxHp;
    }
  }

  let pickupBudgetTotal = 0;
  let reachablePickupBudget = 0;
  let embeddedPickupCount = 0;
  let pickupHealTotal = 0;
  for (const pk of bp.pickups) {
    pickupBudgetTotal += pk.value;
    pickupHealTotal += pk.heal ?? 0;
    if (isEmbeddedInPlatform(pk, bp.platforms)) embeddedPickupCount += 1;
    else reachablePickupBudget += pk.value;
  }

  // Ceiling counts every authored pickup; the reachable budget excludes pickups sealed inside solid platforms.
  const theoreticalBudgetCeiling = bp.resources.startingBudget + pickupBudgetTotal + totalReward;
  const totalAvailableBudget = bp.resources.startingBudget + reachablePickupBudget + totalReward;
  const totalUpgradeCostAllSkills = skillEfficiency.reduce((acc, s) => acc + s.fullUpgradeCost, 0);
  // maxLevel === 1 everywhere means nothing to buy: report a 0 ratio instead of Infinity/NaN.
  const upgradeBudgetRatio =
    totalUpgradeCostAllSkills <= 0 ? 0 : totalAvailableBudget > 0 ? totalUpgradeCostAllSkills / totalAvailableBudget : Infinity;
  const warnings = [];
  if (bp.enemies.length === 0) warnings.push("Stage defines zero enemy spawns.");
  if (bossCount === 0) warnings.push("Stage defines no boss spawn; victory requires only reaching goal.");
  if (embeddedPickupCount > 0) {
    warnings.push(
      `${embeddedPickupCount} pickup(s) sit inside solid platforms and are unreachable; excluded from the reachable run budget.`
    );
  }
  if (totalUpgradeCostAllSkills > 0) {
    let minLv2Cost = Infinity;
    for (const s of bp.skills) {
      if (s.maxLevel > 1) minLv2Cost = Math.min(minLv2Cost, Math.max(1, Math.round(s.upgradeBaseCost)));
    }
    if (totalAvailableBudget < minLv2Cost) {
      warnings.push(`Reachable stage budget (${totalAvailableBudget}) is below cheapest skill upgrade (${minLv2Cost}).`);
    }
    if (totalUpgradeCostAllSkills > totalAvailableBudget) {
      warnings.push(
        `Full skill upgrade cost (${totalUpgradeCostAllSkills}) exceeds the reachable run budget (${totalAvailableBudget}); players cannot max every skill.`
      );
    } else if (upgradeBudgetRatio >= UPGRADE_BUDGET_WARN_RATIO) {
      warnings.push(
        `Full skill upgrade cost (${totalUpgradeCostAllSkills}) uses ${Math.round(upgradeBudgetRatio * 100)}% of the reachable run budget (${totalAvailableBudget}); maxing every skill requires a near-perfect run.`
      );
    }
  }

  return {
    valid: true,
    mode: "side-scroll-2d",
    issues: [],
    metrics: validation.metrics,
    nodeEfficiency: [],
    skillEfficiency,
    waves: [],
    stageSummary: {
      enemyCount: bp.enemies.length,
      bossCount,
      totalEnemyHp,
      totalBossHp,
      totalReward,
      pickupCount: bp.pickups.length,
      pickupBudgetTotal,
      reachablePickupBudget,
      embeddedPickupCount,
      pickupHealTotal,
      startingBudget: bp.resources.startingBudget,
      theoreticalBudgetCeiling,
      totalAvailableBudget,
      totalUpgradeCostAllSkills,
      upgradeBudgetRatio: Number.isFinite(upgradeBudgetRatio) ? Number(upgradeBudgetRatio.toFixed(3)) : null
    },
    warnings
  };
}

/** Formats the CLI PASS lines for a valid side-scroll-2d balance report. */
export function formatActionReport(target, parsed, report) {
  const m = report.metrics;
  const s = report.stageSummary;
  const lines = [
    `[PASS] ${target} | mode=side-scroll-2d | domain=${parsed.domain} | world=${m.worldWidth}x${m.worldHeight} | platforms=${m.platformCount} | skills=${m.skillCount} | enemies=${s.enemyCount} (bosses=${s.bossCount}) | pickups=${s.pickupCount}`
  ];
  for (const sk of report.skillEfficiency) {
    const volleyNote = sk.maxVolleyCount > 1 ? ` (${sk.baseVolleyCount}->${sk.maxVolleyCount}x volley, burst=${sk.maxLevelBurstDamage})` : "";
    lines.push(
      `       Skill [${sk.id}] (${sk.kind}, ${sk.damageTag}): baseDps=${sk.baseDps}, maxDmg=${sk.maxLevelDamage} (Lv.${sk.maxLevel})${volleyNote}, fullUpgradeCost=${sk.fullUpgradeCost}`
    );
  }
  lines.push(
    `       Stage budget: start=${s.startingBudget}, pickups=${s.reachablePickupBudget}/${s.pickupBudgetTotal} reachable (embedded=${s.embeddedPickupCount}), kills=${s.totalReward}, reachable=${s.totalAvailableBudget}, ceiling=${s.theoreticalBudgetCeiling}, allUpgrades=${s.totalUpgradeCostAllSkills}, totalHp=${s.totalEnemyHp} (bossHp=${s.totalBossHp})`
  );
  return lines;
}
