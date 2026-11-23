import {
  applyCommand,
  createSimulation,
  getUpgradeCost,
  stepSimulation
} from "@kiroween/flow-defense-core";
import type {
  GridPoint,
  SimulationCommand,
  SimulationEvent,
  SimulationState,
  WorldBlueprint
} from "@kiroween/flow-defense-core";

export const STEP_MS = 50;
export const TIME_LIMIT_MS = 600_000;
/** Maximum number of nodes the victory script keeps on the field. */
const NODE_CAP = 10;

export interface Sample {
  budget: number;
  integrity: number;
  score: number;
}

export interface PlayResult {
  state: SimulationState;
  events: SimulationEvent[];
  commands: SimulationCommand[];
  samples: Sample[];
}

/** Mutable recorder shared by the helpers below. */
interface Run {
  state: SimulationState;
  events: SimulationEvent[];
  commands: SimulationCommand[];
  samples: Sample[];
}

function sample(run: Run): void {
  const { budget, integrity, score } = run.state;
  run.samples.push({ budget, integrity, score });
}

/** Applies one command and throws `command #<index> <type> rejected: <reason>` on rejection. */
export function sendStrict(
  state: SimulationState,
  cmd: SimulationCommand,
  index: number
): { state: SimulationState; events: SimulationEvent[] } {
  const result = applyCommand(state, cmd);
  if (!result.accepted) {
    throw new Error(`command #${index} ${cmd.type} rejected: ${result.reason ?? "no reason"}`);
  }
  return { state: result.state, events: result.events };
}

function send(run: Run, cmd: SimulationCommand): void {
  const result = sendStrict(run.state, cmd, run.commands.length);
  run.commands.push(cmd);
  run.state = result.state;
  run.events.push(...result.events);
  sample(run);
}

function stepUntilIdle(run: Run): void {
  while (run.state.phase === "running" && run.state.totalElapsedMs < TIME_LIMIT_MS) {
    const result = stepSimulation(run.state, STEP_MS);
    run.state = result.state;
    run.events.push(...result.events);
    sample(run);
  }
}

function newRun(blueprint: WorldBlueprint): Run {
  const state = createSimulation(blueprint);
  return { state, events: [], commands: [], samples: [] };
}

/** Number of distinct route cells whose center lies within `range` of the cell center. */
export function coverage(routes: readonly GridPoint[][], cell: GridPoint, range: number): number {
  const seen = new Set<string>();
  for (const route of routes) {
    for (const r of route) {
      if (Math.hypot(r.x - cell.x, r.y - cell.y) <= range) seen.add(`${r.x},${r.y}`);
    }
  }
  return seen.size;
}

function bestFreeCell(state: SimulationState, range: number): GridPoint | null {
  const { width, height } = state.blueprint.map;
  let best: GridPoint | null = null;
  let bestScore = 0;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if (state.occupiedCells.has(`${x},${y}`)) continue;
      if (state.nodes.some((n) => n.x === x && n.y === y)) continue;
      const score = coverage(state.expandedRoutes, { x, y }, range);
      // Ties keep the earlier cell (lowest y, then lowest x) because of the strict comparison.
      if (score > bestScore) {
        best = { x, y };
        bestScore = score;
      }
    }
  }
  return best;
}

function spend(run: Run, priority: readonly string[]): void {
  const bp = run.state.blueprint;
  let typeIndex = run.state.nodes.length;
  while (run.state.nodes.length < NODE_CAP) {
    const id = priority[typeIndex % priority.length];
    const type = bp.nodeTypes.find((n) => n.id === id);
    if (!type || run.state.budget < type.cost) break;
    const cell = bestFreeCell(run.state, type.range);
    if (!cell) break;
    send(run, { type: "PLACE_NODE", blueprintId: type.id, x: cell.x, y: cell.y });
    typeIndex += 1;
  }
  for (;;) {
    const candidates = run.state.nodes
      .map((node) => {
        const type = bp.nodeTypes.find((n) => n.id === node.blueprintId);
        if (!type || node.level >= type.maxLevel) return null;
        return { node, cost: getUpgradeCost(type, node.level) };
      })
      .filter((c): c is NonNullable<typeof c> => c !== null && c.cost <= run.state.budget)
      .sort((a, b) => a.node.level - b.node.level || a.cost - b.cost);
    const next = candidates[0];
    if (!next) break;
    send(run, { type: "UPGRADE_NODE", nodeId: next.node.id });
  }
}

/** Greedy deterministic play: build, upgrade, start a wave, repeat for every wave. */
export function playVictory(blueprint: WorldBlueprint, priority: readonly string[]): PlayResult {
  const run = newRun(blueprint);
  for (let wave = 0; wave < blueprint.waves.length; wave += 1) {
    spend(run, priority);
    send(run, { type: "START_WAVE" });
    stepUntilIdle(run);
    if (run.state.phase === "defeat") break;
  }
  return run;
}

/** Places nothing, starts every wave the Kernel accepts, and steps until the run ends. */
export function playDefeat(blueprint: WorldBlueprint): PlayResult {
  const run = newRun(blueprint);
  while (run.state.totalElapsedMs < TIME_LIMIT_MS) {
    if (run.state.phase !== "idle" && run.state.phase !== "wave_clear") break;
    send(run, { type: "START_WAVE" });
    stepUntilIdle(run);
  }
  return run;
}
