import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

const MIN_GRID = 4;
const MAX_GRID = 64;
const VALID_SKILL_KINDS = new Set(["dash_shield", "slow_nova", "pierce_beam", "homing_volley"]);
const VALID_ENEMY_BEHAVIORS = new Set(["patrol", "charger", "turret", "boss"]);

function isRecord(v) {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function isNonEmptyString(v) {
  return typeof v === "string" && v.trim().length > 0;
}

function isFiniteNum(v) {
  return typeof v === "number" && Number.isFinite(v);
}

function isIntInRange(v, min, max) {
  return typeof v === "number" && Number.isInteger(v) && v >= min && v <= max;
}

function expandRoute(waypoints) {
  if (!Array.isArray(waypoints) || waypoints.length === 0) return [];
  const cells = [{ x: waypoints[0].x, y: waypoints[0].y }];
  for (let i = 1; i < waypoints.length; i += 1) {
    const prev = cells[cells.length - 1];
    const target = waypoints[i];
    const dx = Math.sign(target.x - prev.x);
    const dy = Math.sign(target.y - prev.y);
    let cx = prev.x;
    let cy = prev.y;
    while (cx !== target.x || cy !== target.y) {
      cx += dx;
      cy += dy;
      cells.push({ x: cx, y: cy });
    }
  }
  return cells;
}

function validateResources(res, push) {
  if (
    !isRecord(res) ||
    !isNonEmptyString(res.budgetLabel) ||
    !isNonEmptyString(res.integrityLabel) ||
    !isFiniteNum(res.startingBudget) || res.startingBudget < 0 ||
    !isIntInRange(res.maxIntegrity, 1, 10000)
  ) {
    push("INVALID_RESOURCES", "resources", "resources must define labels, startingBudget >= 0, and maxIntegrity >= 1.");
  }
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

  let worldDims = null;
  const phys = bp.physics;
  if (!isRecord(phys)) {
    push("INVALID_PHYSICS", "physics", "physics must be an object.");
  } else {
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
    if (isFiniteNum(phys.worldWidth) && isFiniteNum(phys.worldHeight)) {
      worldDims = { worldWidth: phys.worldWidth, worldHeight: phys.worldHeight };
    }
  }

  if (!isRecord(bp.spawn) || !isFiniteNum(bp.spawn.x) || !isFiniteNum(bp.spawn.y)) {
    push("INVALID_SPAWN", "spawn", "spawn must define finite x and y.");
  } else if (worldDims && (bp.spawn.x < 0 || bp.spawn.x > worldDims.worldWidth || bp.spawn.y < 0 || bp.spawn.y > worldDims.worldHeight)) {
    push("SPAWN_OUT_OF_BOUNDS", "spawn", "spawn must lie within world bounds.");
  }

  if (validateRect(bp.goal, "goal", "INVALID_GOAL", push) && worldDims) {
    if (bp.goal.x < 0 || bp.goal.y < 0 || bp.goal.x + bp.goal.width > worldDims.worldWidth || bp.goal.y + bp.goal.height > worldDims.worldHeight) {
      push("GOAL_OUT_OF_BOUNDS", "goal", "goal rect must lie within world bounds.");
    }
  }

  if (!Array.isArray(bp.platforms) || bp.platforms.length === 0) {
    push("EMPTY_PLATFORMS", "platforms", "At least one platform is required.");
  } else {
    bp.platforms.forEach((plat, idx) => validateRect(plat, `platforms[${idx}]`, "INVALID_PLATFORM", push));
  }

  const skillIds = new Set();
  if (!Array.isArray(bp.skills) || bp.skills.length === 0) {
    push("EMPTY_SKILLS", "skills", "At least one skill is required.");
  } else {
    bp.skills.forEach((skill, idx) => {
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

  const enemyTypeMap = new Map();
  if (!Array.isArray(bp.enemyTypes) || bp.enemyTypes.length === 0) {
    push("EMPTY_ENEMY_TYPES", "enemyTypes", "At least one enemyType is required.");
  } else {
    bp.enemyTypes.forEach((et, idx) => {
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
    });
  }

  let bossCount = 0;
  const enemyInstanceIds = new Set();
  if (!Array.isArray(bp.enemies)) {
    push("INVALID_ENEMIES", "enemies", "enemies must be an array.");
  } else {
    bp.enemies.forEach((sp, idx) => {
      const p = `enemies[${idx}]`;
      if (!isRecord(sp) || !isNonEmptyString(sp.enemyTypeId) || !isFiniteNum(sp.x) || !isFiniteNum(sp.y)) {
        push("INVALID_ENEMY_SPAWN", p, "Enemy spawn requires enemyTypeId and finite x, y.");
        return;
      }
      if (sp.id !== undefined && !isNonEmptyString(sp.id)) {
        push("INVALID_ENEMY_SPAWN_ID", `${p}.id`, "Enemy spawn id must be non-empty when set.");
      }
      const resolvedId = isNonEmptyString(sp.id) ? sp.id : `enemy-${idx + 1}`;
      if (enemyInstanceIds.has(resolvedId)) {
        push("DUPLICATE_ENEMY_ID", `${p}.id`, `Duplicate enemy instance id '${resolvedId}'.`);
      }
      enemyInstanceIds.add(resolvedId);
      const et = enemyTypeMap.get(sp.enemyTypeId);
      if (!et) {
        push("UNKNOWN_ENEMY_TYPE", `${p}.enemyTypeId`, `Unknown enemyTypeId '${sp.enemyTypeId}'.`);
      } else if (et.behavior === "boss") {
        bossCount += 1;
      }
      if (sp.patrolMinX !== undefined && !isFiniteNum(sp.patrolMinX)) {
        push("INVALID_PATROL_RANGE", `${p}.patrolMinX`, "patrolMinX must be a finite number.");
      }
      if (sp.patrolMaxX !== undefined && !isFiniteNum(sp.patrolMaxX)) {
        push("INVALID_PATROL_RANGE", `${p}.patrolMaxX`, "patrolMaxX must be a finite number.");
      }
      if (
        isFiniteNum(sp.patrolMinX) &&
        isFiniteNum(sp.patrolMaxX) &&
        sp.patrolMinX > sp.patrolMaxX
      ) {
        push("INVALID_PATROL_RANGE", p, "patrolMinX cannot exceed patrolMaxX.");
      }
    });
  }

  if (!Array.isArray(bp.pickups)) {
    push("INVALID_PICKUPS", "pickups", "pickups must be an array.");
  } else {
    bp.pickups.forEach((pk, idx) => {
      const p = `pickups[${idx}]`;
      if (!isRecord(pk) || !isFiniteNum(pk.x) || !isFiniteNum(pk.y) || !isFiniteNum(pk.value) || pk.value < 0) {
        push("INVALID_PICKUP", p, "Pickup requires finite x, y and value >= 0.");
        return;
      }
      if (pk.id !== undefined && !isNonEmptyString(pk.id)) {
        push("INVALID_PICKUP_ID", `${p}.id`, "Pickup id must be non-empty when set.");
      }
      if (pk.heal !== undefined && (!isFiniteNum(pk.heal) || pk.heal < 0)) {
        push("INVALID_PICKUP_HEAL", `${p}.heal`, "Pickup heal must be >= 0.");
      }
    });
  }

  const metrics = worldDims
    ? {
        mode: "side-scroll-2d",
        worldWidth: worldDims.worldWidth,
        worldHeight: worldDims.worldHeight,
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

/** Validates either a grid-flow WorldBlueprint or a side-scroll-2d ActionWorldBlueprint. */
export function validateWorldBlueprint(bp) {
  const issues = [];
  const push = (code, fieldPath, message) => issues.push({ code, path: fieldPath, message });

  if (!isRecord(bp)) {
    push("INVALID_ROOT", "", "Blueprint must be a JSON object.");
    return { valid: false, issues, metrics: null };
  }

  if (bp.mode === "side-scroll-2d") {
    return validateActionBlueprint(bp);
  }
  if (bp.mode !== undefined && bp.mode !== "grid-flow") {
    push("INVALID_MODE", "mode", "mode must be 'grid-flow' (or omitted) or 'side-scroll-2d'.");
    return { valid: false, issues, metrics: null };
  }

  if (!isNonEmptyString(bp.id) || !isNonEmptyString(bp.title) || !isNonEmptyString(bp.domain)) {
    push("INVALID_METADATA", "metadata", "id, title, and domain must be non-empty strings.");
  }

  validateResources(bp.resources, push);

  const occupied = new Set();
  const blocked = new Set();
  const routeLengths = [];
  let routeCount = 0;
  let totalCells = 0;

  if (!isRecord(bp.map)) {
    push("INVALID_MAP", "map", "map must be an object.");
  } else {
    const { width, height, routes, blockedCells } = bp.map;
    if (!isIntInRange(width, MIN_GRID, MAX_GRID) || !isIntInRange(height, MIN_GRID, MAX_GRID)) {
      push("INVALID_MAP_SIZE", "map", `map width and height must be integers between ${MIN_GRID} and ${MAX_GRID}.`);
    } else {
      totalCells = width * height;
      if (!Array.isArray(routes) || routes.length === 0) {
        push("EMPTY_ROUTES", "map.routes", "map.routes must contain at least one route.");
      } else {
        routeCount = routes.length;
        routes.forEach((route, rIdx) => {
          if (!Array.isArray(route) || route.length < 2) {
            push("ROUTE_TOO_SHORT", `map.routes[${rIdx}]`, "Each route needs at least 2 waypoints.");
            return;
          }
          let ok = true;
          for (let i = 0; i < route.length; i += 1) {
            const pt = route[i];
            if (!isRecord(pt) || !isIntInRange(pt.x, 0, width - 1) || !isIntInRange(pt.y, 0, height - 1)) {
              push("WAYPOINT_OUT_OF_BOUNDS", `map.routes[${rIdx}][${i}]`, "Waypoint is outside map bounds.");
              ok = false;
            } else if (i > 0 && pt.x !== route[i - 1].x && pt.y !== route[i - 1].y) {
              push("DIAGONAL_ROUTE_SEGMENT", `map.routes[${rIdx}][${i}]`, "Route segments must be orthogonal.");
              ok = false;
            }
          }
          if (!ok) return;
          const expanded = expandRoute(route);
          if (expanded.length < 2) {
            push("DEGENERATE_ROUTE", `map.routes[${rIdx}]`, "Route must cover at least 2 cells.");
            return;
          }
          routeLengths.push(expanded.length);
          for (const c of expanded) occupied.add(`${c.x},${c.y}`);
        });
      }

      if (blockedCells !== undefined) {
        if (!Array.isArray(blockedCells)) {
          push("INVALID_BLOCKED_CELLS", "map.blockedCells", "blockedCells must be an array.");
        } else {
          blockedCells.forEach((pt, bIdx) => {
            if (!isRecord(pt) || !isIntInRange(pt.x, 0, width - 1) || !isIntInRange(pt.y, 0, height - 1)) {
              push("BLOCKED_CELL_OUT_OF_BOUNDS", `map.blockedCells[${bIdx}]`, "Blocked cell outside bounds.");
            } else {
              blocked.add(`${pt.x},${pt.y}`);
            }
          });
        }
      }

      const nonBuildable = new Set([...occupied, ...blocked]).size;
      if (nonBuildable >= totalCells) {
        push("NO_BUILDABLE_CELLS", "map", "Map has zero buildable cells.");
      }
    }
  }

  const nodeIds = new Set();
  if (!Array.isArray(bp.nodeTypes) || bp.nodeTypes.length === 0) {
    push("EMPTY_NODE_TYPES", "nodeTypes", "At least one nodeType is required.");
  } else {
    bp.nodeTypes.forEach((node, idx) => {
      const p = `nodeTypes[${idx}]`;
      if (!isRecord(node) || !isNonEmptyString(node.id) || !isNonEmptyString(node.name) || !isNonEmptyString(node.damageTag)) {
        push("INVALID_NODE_TYPE", p, "Node requires non-empty id, name, and damageTag.");
        return;
      }
      if (nodeIds.has(node.id)) push("DUPLICATE_NODE_ID", `${p}.id`, `Duplicate node id '${node.id}'.`);
      nodeIds.add(node.id);
      if (
        !isFiniteNum(node.cost) || node.cost <= 0 ||
        !isFiniteNum(node.range) || node.range <= 0 ||
        !isFiniteNum(node.fireIntervalMs) || node.fireIntervalMs <= 0 ||
        !isFiniteNum(node.damage) || node.damage <= 0 ||
        !isIntInRange(node.maxLevel, 1, 20) ||
        !isFiniteNum(node.upgradeCostScale) || node.upgradeCostScale < 1 ||
        !isFiniteNum(node.upgradeDamageScale) || node.upgradeDamageScale < 1
      ) {
        push("INVALID_NODE_STATS", p, "Node combat/upgrade stats must be finite positive numbers.");
      }
      if (node.slowFactor !== undefined && (!isFiniteNum(node.slowFactor) || node.slowFactor <= 0 || node.slowFactor > 1)) {
        push("INVALID_SLOW_FACTOR", `${p}.slowFactor`, "slowFactor must be in (0, 1].");
      }
    });
  }

  const threatIds = new Set();
  if (!Array.isArray(bp.threatTypes) || bp.threatTypes.length === 0) {
    push("EMPTY_THREAT_TYPES", "threatTypes", "At least one threatType is required.");
  } else {
    bp.threatTypes.forEach((t, idx) => {
      const p = `threatTypes[${idx}]`;
      if (!isRecord(t) || !isNonEmptyString(t.id) || !isNonEmptyString(t.name)) {
        push("INVALID_THREAT_TYPE", p, "Threat requires non-empty id and name.");
        return;
      }
      if (threatIds.has(t.id)) push("DUPLICATE_THREAT_ID", `${p}.id`, `Duplicate threat id '${t.id}'.`);
      threatIds.add(t.id);
      if (
        !isFiniteNum(t.maxHp) || t.maxHp <= 0 ||
        !isFiniteNum(t.speed) || t.speed <= 0 ||
        !isFiniteNum(t.reward) || t.reward < 0 ||
        !isIntInRange(t.integrityLoss, 1, 1000) ||
        !isFiniteNum(t.armor) || t.armor < 0
      ) {
        push("INVALID_THREAT_STATS", p, "Threat stats out of valid numeric ranges.");
      }
    });
  }

  if (!Array.isArray(bp.waves) || bp.waves.length === 0) {
    push("EMPTY_WAVES", "waves", "At least one wave is required.");
  } else {
    bp.waves.forEach((w, wIdx) => {
      const p = `waves[${wIdx}]`;
      if (!isRecord(w) || !isIntInRange(w.waveNumber, 1, 999) || !isNonEmptyString(w.title)) {
        push("INVALID_WAVE", p, "Wave requires integer waveNumber >= 1 and title.");
        return;
      }
      if (!isFiniteNum(w.clearBonus) || w.clearBonus < 0) {
        push("INVALID_CLEAR_BONUS", `${p}.clearBonus`, "clearBonus must be >= 0.");
      }
      if (!Array.isArray(w.groups) || w.groups.length === 0) {
        push("EMPTY_WAVE_GROUPS", `${p}.groups`, "Wave requires at least one spawn group.");
        return;
      }
      w.groups.forEach((g, gIdx) => {
        const gp = `${p}.groups[${gIdx}]`;
        if (!isRecord(g) || !isNonEmptyString(g.threatTypeId) || !threatIds.has(g.threatTypeId)) {
          push("UNKNOWN_THREAT_TYPE", `${gp}.threatTypeId`, `Unknown threatTypeId '${g?.threatTypeId ?? ""}'.`);
        }
        if (!isIntInRange(g?.count, 1, 1000) || !isFiniteNum(g?.intervalMs) || g.intervalMs < 1) {
          push("INVALID_GROUP_CADENCE", gp, "Group count must be >= 1 and intervalMs >= 1.");
        }
        if (g?.routeIndex !== undefined && (routeCount === 0 || !isIntInRange(g.routeIndex, 0, routeCount - 1))) {
          push("INVALID_ROUTE_INDEX", `${gp}.routeIndex`, "routeIndex out of bounds.");
        }
      });
    });
  }

  const nonBuildableCount = new Set([...occupied, ...blocked]).size;
  const buildableCount = Math.max(0, totalCells - nonBuildableCount);
  const metrics = totalCells > 0
    ? {
        mode: "grid-flow",
        gridCells: totalCells,
        buildableCells: buildableCount,
        buildableRatio: Number((buildableCount / totalCells).toFixed(3)),
        routeLengths,
        nodeTypes: Array.isArray(bp.nodeTypes) ? bp.nodeTypes.length : 0,
        threatTypes: Array.isArray(bp.threatTypes) ? bp.threatTypes.length : 0,
        waveCount: Array.isArray(bp.waves) ? bp.waves.length : 0
      }
    : null;

  return { valid: issues.length === 0, issues, metrics };
}

function analyzeActionBalance(bp, validation) {
  const enemyMap = new Map(bp.enemyTypes.map((e) => [e.id, e]));
  const skillEfficiency = bp.skills.map((s) => {
    const baseVolleyCount = s.kind === "homing_volley" ? 2 : 1;
    const maxVolleyCount = s.kind === "homing_volley" ? s.maxLevel + 1 : 1;
    const baseDps = (s.damage * baseVolleyCount * 1000) / s.cooldownMs;
    const maxLevelDamage = s.damage * Math.pow(s.upgradeDamageScale, Math.max(0, s.maxLevel - 1));
    const maxLevelBurstDamage = maxLevelDamage * maxVolleyCount;
    let fullUpgradeCost = 0;
    for (let lvl = 1; lvl < s.maxLevel; lvl += 1) {
      fullUpgradeCost += Math.max(1, Math.round(s.upgradeBaseCost * Math.pow(s.upgradeCostScale, lvl - 1)));
    }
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
      maxLevelBurstDamage: Number(maxLevelBurstDamage.toFixed(1)),
      fullUpgradeCost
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
  let pickupHealTotal = 0;
  for (const pk of bp.pickups) {
    pickupBudgetTotal += pk.value;
    pickupHealTotal += pk.heal ?? 0;
  }

  const totalAvailableBudget = bp.resources.startingBudget + pickupBudgetTotal + totalReward;
  const totalUpgradeCostAllSkills = skillEfficiency.reduce((acc, s) => acc + s.fullUpgradeCost, 0);
  const warnings = [];
  if (bp.enemies.length === 0) {
    warnings.push("Stage defines zero enemy spawns.");
  }
  if (bossCount === 0) {
    warnings.push("Stage defines no boss spawn; victory requires only reaching goal.");
  }
  const minLv2Cost = Math.min(...bp.skills.map((s) => Math.max(1, Math.round(s.upgradeBaseCost))));
  if (totalAvailableBudget < minLv2Cost) {
    warnings.push(`Total stage budget (${totalAvailableBudget}) is below cheapest skill upgrade (${minLv2Cost}).`);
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
      pickupHealTotal,
      startingBudget: bp.resources.startingBudget,
      totalAvailableBudget,
      totalUpgradeCostAllSkills
    },
    warnings
  };
}

/** Computes balance metrics for either a grid-flow WorldBlueprint or a side-scroll-2d ActionWorldBlueprint. */
export function analyzeWaveBalance(bp) {
  const validation = validateWorldBlueprint(bp);
  if (!validation.valid) {
    return { valid: false, issues: validation.issues, nodeEfficiency: [], skillEfficiency: [], waves: [], warnings: [] };
  }

  if (bp.mode === "side-scroll-2d") {
    return analyzeActionBalance(bp, validation);
  }

  const threatMap = new Map(bp.threatTypes.map((t) => [t.id, t]));
  const nodeEfficiency = bp.nodeTypes.map((n) => {
    const baseDps = (n.damage * 1000) / n.fireIntervalMs;
    const dpsPerCost = baseDps / n.cost;
    return {
      id: n.id,
      name: n.name,
      cost: n.cost,
      baseDps: Number(baseDps.toFixed(2)),
      dpsPer100Budget: Number((dpsPerCost * 100).toFixed(2))
    };
  });

  const bestStarterDpsPerBudget = Math.max(...nodeEfficiency.map((n) => n.dpsPer100Budget)) / 100;
  let cumulativeBudget = bp.resources.startingBudget;
  let prevTotalHp = 0;
  const warnings = [];

  const waves = bp.waves.map((wave) => {
    let totalHp = 0;
    let totalThreatCount = 0;
    let totalReward = 0;
    let maxBreachDamage = 0;
    let weightedExposureSec = 0;

    for (const group of wave.groups) {
      const t = threatMap.get(group.threatTypeId);
      const rLen = validation.metrics.routeLengths[group.routeIndex ?? 0] ?? validation.metrics.routeLengths[0];
      const travelSec = (rLen - 1) / t.speed;
      totalHp += t.maxHp * group.count;
      totalThreatCount += group.count;
      totalReward += t.reward * group.count;
      maxBreachDamage += t.integrityLoss * group.count;
      weightedExposureSec += travelSec * group.count;
    }

    const avgExposureSec = totalThreatCount > 0 ? weightedExposureSec / totalThreatCount : 0;
    const estFieldDps = cumulativeBudget * bestStarterDpsPerBudget * 0.72;
    const estClearCapacity = estFieldDps * avgExposureSec;
    const pressureRatio = estClearCapacity > 0 ? totalHp / estClearCapacity : Infinity;

    if (pressureRatio > 2.2) {
      warnings.push(`Wave ${wave.waveNumber} (${wave.title}) may spike too hard (pressureRatio=${pressureRatio.toFixed(2)}).`);
    }
    if (prevTotalHp > 0 && totalHp < prevTotalHp * 0.85) {
      warnings.push(`Wave ${wave.waveNumber} has noticeably lower total HP (${totalHp}) than wave ${wave.waveNumber - 1} (${prevTotalHp}).`);
    }
    if (maxBreachDamage < bp.resources.maxIntegrity && wave.waveNumber === bp.waves.length) {
      warnings.push(`Final wave total breach damage (${maxBreachDamage}) cannot defeat maxIntegrity (${bp.resources.maxIntegrity}) even unopposed.`);
    }

    const row = {
      waveNumber: wave.waveNumber,
      title: wave.title,
      threatCount: totalThreatCount,
      totalHp,
      maxBreachDamage,
      killReward: totalReward,
      clearBonus: wave.clearBonus,
      budgetEnteringWave: cumulativeBudget,
      pressureRatio: Number(pressureRatio.toFixed(2))
    };

    cumulativeBudget += totalReward + wave.clearBonus;
    prevTotalHp = totalHp;
    return row;
  });

  return {
    valid: true,
    mode: "grid-flow",
    issues: [],
    metrics: validation.metrics,
    nodeEfficiency,
    waves,
    warnings
  };
}

function runCli() {
  const args = process.argv.slice(2);
  if (args.length === 0) {
    console.error("Usage: node power/scripts/validate-blueprint.mjs <blueprint.json> [...]");
    process.exit(2);
  }

  let hasError = false;
  for (const target of args) {
    const abs = path.resolve(process.cwd(), target);
    let parsed;
    try {
      parsed = JSON.parse(fs.readFileSync(abs, "utf-8"));
    } catch (err) {
      console.error(`[FAIL] ${target}: Unable to read/parse JSON (${err.message})`);
      hasError = true;
      continue;
    }

    const report = analyzeWaveBalance(parsed);
    if (!report.valid) {
      console.error(`[FAIL] ${target}:`);
      for (const issue of report.issues) {
        console.error(`  - ${issue.code} (${issue.path}): ${issue.message}`);
      }
      hasError = true;
      continue;
    }

    if (report.mode === "side-scroll-2d") {
      const m = report.metrics;
      const s = report.stageSummary;
      console.log(
        `[PASS] ${target} | mode=side-scroll-2d | domain=${parsed.domain} | world=${m.worldWidth}x${m.worldHeight} | platforms=${m.platformCount} | skills=${m.skillCount} | enemies=${s.enemyCount} (bosses=${s.bossCount}) | pickups=${s.pickupCount}`
      );
      for (const sk of report.skillEfficiency) {
        const volleyNote = sk.maxVolleyCount > 1 ? ` (${sk.baseVolleyCount}->${sk.maxVolleyCount}x volley, burst=${sk.maxLevelBurstDamage})` : "";
        console.log(
          `       Skill [${sk.id}] (${sk.kind}, ${sk.damageTag}): baseDps=${sk.baseDps}, maxDmg=${sk.maxLevelDamage} (Lv.${sk.maxLevel})${volleyNote}, fullUpgradeCost=${sk.fullUpgradeCost}`
        );
      }
      console.log(
        `       Stage budget: start=${s.startingBudget}, pickups=${s.pickupBudgetTotal}, kills=${s.totalReward}, totalAvailable=${s.totalAvailableBudget}, totalHp=${s.totalEnemyHp} (bossHp=${s.totalBossHp})`
      );
    } else {
      console.log(
        `[PASS] ${target} | domain=${parsed.domain} | grid=${parsed.map.width}x${parsed.map.height} | buildable=${report.metrics.buildableCells} | waves=${report.waves.length}`
      );
      for (const w of report.waves) {
        console.log(
          `       W${w.waveNumber} "${w.title}": mobs=${w.threatCount}, totalHp=${w.totalHp}, maxBreach=${w.maxBreachDamage}, budgetIn=${w.budgetEnteringWave}, pressure=${w.pressureRatio}`
        );
      }
    }

    if (report.warnings.length > 0) {
      for (const warn of report.warnings) {
        console.log(`       [WARN] ${warn}`);
      }
    }
  }

  if (hasError) process.exit(1);
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  runCli();
}
