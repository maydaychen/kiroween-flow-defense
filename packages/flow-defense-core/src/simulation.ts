import { getNodeIntervalMs, resolveNodeAttack, selectPrimaryTarget } from "./combat.js";
import { cloneState } from "./commands.js";
import { sampleRoutePosition } from "./pathing.js";
import type {
  ActiveThreat,
  NodeBlueprint,
  PendingSpawn,
  SimulationEvent,
  SimulationState,
  ThreatBlueprint
} from "./types.js";

const MAX_SUBSTEP_MS = 100;
/** Progress gap (cells) between death-spawned threats so they never overlap exactly. */
const DEATH_SPAWN_STAGGER_CELLS = 0.15;
/** Below this backward gap (death right at the entrance) children fan out forward instead. */
const MIN_DEATH_SPAWN_STAGGER_CELLS = 0.03;

/**
 * Distinct starting progress for each death-spawned child. Children trail the parent by up to
 * `DEATH_SPAWN_STAGGER_CELLS`, compressed to the progress actually behind it; when the parent dies
 * at (or right next to) the entrance they fan forward within the first cell so none overlap exactly.
 */
function deathSpawnProgress(progress: number, count: number, i: number): number {
  const base = Math.max(0, progress);
  const back = Math.min(DEATH_SPAWN_STAGGER_CELLS, base / count);
  if (back >= MIN_DEATH_SPAWN_STAGGER_CELLS) return base - i * back;
  return base + i * (DEATH_SPAWN_STAGGER_CELLS / count);
}

function pushThreat(
  next: SimulationState,
  threatBp: ThreatBlueprint,
  routeIndex: number,
  progressCells: number,
  events: SimulationEvent[]
): void {
  const route = next.expandedRoutes[routeIndex];
  if (!route) return;
  const pos = sampleRoutePosition(route, progressCells);
  const threatId = `threat-${next.nextEntitySeq}`;
  next.nextEntitySeq += 1;
  next.threats.push({
    id: threatId,
    blueprintId: threatBp.id,
    routeIndex,
    progressCells,
    x: pos.x,
    y: pos.y,
    hp: threatBp.maxHp,
    maxHp: threatBp.maxHp,
    slowFactor: 1,
    slowRemainingMs: 0,
    reachedEnd: false
  });
  events.push({ type: "threat_spawned", threatId, blueprintId: threatBp.id, routeIndex });
}

/** Spawns `spawnOnDeath` children at each eliminated threat's route progress (same wave, same route). */
function spawnDeathChildren(
  next: SimulationState,
  eliminated: readonly ActiveThreat[],
  threatBpMap: ReadonlyMap<string, ThreatBlueprint>,
  events: SimulationEvent[]
): void {
  for (const dead of eliminated) {
    const spec = threatBpMap.get(dead.blueprintId)?.spawnOnDeath;
    const childBp = spec ? threatBpMap.get(spec.threatTypeId) : undefined;
    if (!spec || !childBp) continue;
    for (let i = 0; i < spec.count; i += 1) {
      pushThreat(next, childBp, dead.routeIndex, deathSpawnProgress(dead.progressCells, spec.count, i), events);
    }
  }
}

function spawnDueThreats(
  next: SimulationState,
  threatBpMap: ReadonlyMap<string, ThreatBlueprint>,
  events: SimulationEvent[]
): void {
  const remainingSpawns: PendingSpawn[] = [];
  for (const spawn of next.pendingSpawns) {
    if (spawn.spawnAtMs <= next.waveElapsedMs) {
      const threatBp = threatBpMap.get(spawn.threatTypeId);
      if (threatBp) pushThreat(next, threatBp, spawn.routeIndex, 0, events);
    } else {
      remainingSpawns.push(spawn);
    }
  }
  next.pendingSpawns = remainingSpawns;
}

function advanceThreats(
  next: SimulationState,
  subDt: number,
  threatBpMap: ReadonlyMap<string, ThreatBlueprint>,
  events: SimulationEvent[]
): void {
  const survivingThreats: ActiveThreat[] = [];
  for (const threat of next.threats) {
    const threatBp = threatBpMap.get(threat.blueprintId);
    const route = next.expandedRoutes[threat.routeIndex];
    if (!threatBp || !route) continue;

    const effectiveSpeed = threatBp.speed * (threat.slowRemainingMs > 0 ? threat.slowFactor : 1);
    threat.slowRemainingMs = Math.max(0, threat.slowRemainingMs - subDt);
    if (threat.slowRemainingMs === 0) {
      threat.slowFactor = 1;
    }

    threat.progressCells += effectiveSpeed * (subDt / 1000);
    const pos = sampleRoutePosition(route, threat.progressCells);
    threat.x = pos.x;
    threat.y = pos.y;
    threat.reachedEnd = pos.reachedEnd;

    if (pos.reachedEnd) {
      next.integrity = Math.max(0, next.integrity - threatBp.integrityLoss);
      events.push({
        type: "threat_leaked",
        threatId: threat.id,
        blueprintId: threat.blueprintId,
        integrityLoss: threatBp.integrityLoss
      });
      if (next.integrity === 0) {
        const waveNumber = next.blueprint.waves[next.currentWaveIndex]?.waveNumber ?? next.currentWaveIndex + 1;
        next.phase = "defeat";
        events.push({ type: "defeat", waveNumber });
        next.threats = [];
        return;
      }
    } else {
      survivingThreats.push(threat);
    }
  }
  next.threats = survivingThreats;
}

function advanceSubstep(
  next: SimulationState,
  subDt: number,
  nodeBpMap: ReadonlyMap<string, NodeBlueprint>,
  threatBpMap: ReadonlyMap<string, ThreatBlueprint>,
  events: SimulationEvent[]
): void {
  next.waveElapsedMs += subDt;
  next.totalElapsedMs += subDt;

  spawnDueThreats(next, threatBpMap, events);
  advanceThreats(next, subDt, threatBpMap, events);
  if (next.phase !== "running") return;

  for (const node of next.nodes) {
    node.cooldownMs = Math.max(0, node.cooldownMs - subDt);
    if (node.cooldownMs > 0 || next.threats.length === 0) continue;
    const nodeBp = nodeBpMap.get(node.blueprintId);
    if (!nodeBp) continue;

    const primary = selectPrimaryTarget(node, nodeBp, next.threats);
    if (!primary) continue;

    node.cooldownMs = getNodeIntervalMs(nodeBp, node.level);
    const result = resolveNodeAttack(node, nodeBp, primary, next.threats, threatBpMap);
    next.budget += result.budgetGain;
    next.score += result.scoreGain;
    events.push(...result.events);
    const eliminated = next.threats.filter((t) => t.hp <= 0);
    next.threats = next.threats.filter((t) => t.hp > 0);
    spawnDeathChildren(next, eliminated, threatBpMap, events);
  }

  if (next.pendingSpawns.length === 0 && next.threats.length === 0) {
    const completedWave = next.blueprint.waves[next.currentWaveIndex];
    if (!completedWave) return;
    next.budget += completedWave.clearBonus;
    next.score += completedWave.clearBonus * 5 + next.integrity * 10;
    next.currentWaveIndex += 1;
    events.push({ type: "wave_cleared", waveNumber: completedWave.waveNumber, bonus: completedWave.clearBonus });

    if (next.currentWaveIndex >= next.blueprint.waves.length) {
      next.phase = "victory";
      events.push({ type: "victory", totalWaves: next.blueprint.waves.length });
    } else {
      next.phase = "wave_clear";
    }
  }
}

/**
 * Advances the simulation by `dtMs` milliseconds using fixed <= 100ms substeps.
 * Ignores non-positive or non-finite deltas and no-ops outside `"running"`.
 */
export function stepSimulation(
  state: SimulationState,
  dtMs: number
): { state: SimulationState; events: SimulationEvent[] } {
  if (state.phase !== "running" || !Number.isFinite(dtMs) || dtMs <= 0) {
    return { state, events: [] };
  }

  const next = cloneState(state);
  const events: SimulationEvent[] = [];
  const nodeBpMap = new Map(next.blueprint.nodeTypes.map((bp) => [bp.id, bp]));
  const threatBpMap = new Map(next.blueprint.threatTypes.map((bp) => [bp.id, bp]));

  let remaining = dtMs;
  while (remaining > 0 && next.phase === "running") {
    const subDt = Math.min(remaining, MAX_SUBSTEP_MS);
    remaining -= subDt;
    advanceSubstep(next, subDt, nodeBpMap, threatBpMap, events);
  }

  return { state: next, events };
}
