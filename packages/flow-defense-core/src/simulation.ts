import { resolveNodeAttack, selectPrimaryTarget } from "./combat.js";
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

function spawnDueThreats(
  next: SimulationState,
  threatBpMap: ReadonlyMap<string, ThreatBlueprint>,
  events: SimulationEvent[]
): void {
  const remainingSpawns: PendingSpawn[] = [];
  for (const spawn of next.pendingSpawns) {
    if (spawn.spawnAtMs <= next.waveElapsedMs) {
      const threatBp = threatBpMap.get(spawn.threatTypeId);
      const route = next.expandedRoutes[spawn.routeIndex];
      if (threatBp && route) {
        const pos = sampleRoutePosition(route, 0);
        const threatId = `threat-${next.nextEntitySeq}`;
        next.nextEntitySeq += 1;
        const spawned: ActiveThreat = {
          id: threatId,
          blueprintId: threatBp.id,
          routeIndex: spawn.routeIndex,
          progressCells: 0,
          x: pos.x,
          y: pos.y,
          hp: threatBp.maxHp,
          maxHp: threatBp.maxHp,
          slowFactor: 1,
          slowRemainingMs: 0,
          reachedEnd: false
        };
        next.threats.push(spawned);
        events.push({
          type: "threat_spawned",
          threatId,
          blueprintId: threatBp.id,
          routeIndex: spawn.routeIndex
        });
      }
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

    node.cooldownMs = nodeBp.fireIntervalMs;
    const result = resolveNodeAttack(node, nodeBp, primary, next.threats, threatBpMap);
    next.budget += result.budgetGain;
    next.score += result.scoreGain;
    events.push(...result.events);
    next.threats = next.threats.filter((t) => t.hp > 0);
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
