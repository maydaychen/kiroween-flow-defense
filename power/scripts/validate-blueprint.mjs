import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { analyzeActionBalance, formatActionReport, validateActionBlueprint } from "./validate-action.mjs";
import { isFiniteNum, isIntInRange, isNonEmptyString, isRecord, validateResources } from "./validate-shared.mjs";

export { analyzeActionBalance, validateActionBlueprint } from "./validate-action.mjs";

const MIN_GRID = 4;
const MAX_GRID = 64;
const KNOWN_MODES = new Set(["grid-flow", "side-scroll-2d"]);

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
  if (bp.mode !== undefined && !KNOWN_MODES.has(bp.mode)) {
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
      for (const line of formatActionReport(target, parsed, report)) console.log(line);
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
