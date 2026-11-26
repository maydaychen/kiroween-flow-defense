import { getSellRefund, getUpgradeCost } from "./combat.js";
import { cellKey, expandOrthogonalRoute } from "./pathing.js";
import type {
  PendingSpawn,
  PlacedNode,
  RejectionCode,
  SimulationCommand,
  SimulationEvent,
  SimulationState,
  WaveBlueprint,
  WorldBlueprint
} from "./types.js";
import { validateBlueprint } from "./validator.js";

/** Deep-clones mutable runtime collections in SimulationState. */
export function cloneState(state: SimulationState): SimulationState {
  return {
    ...state,
    nodes: state.nodes.map((n) => ({ ...n })),
    threats: state.threats.map((t) => ({ ...t })),
    pendingSpawns: state.pendingSpawns.map((p) => ({ ...p }))
  };
}

function buildPendingSpawns(wave: WaveBlueprint): PendingSpawn[] {
  const spawns: PendingSpawn[] = [];
  for (const group of wave.groups) {
    const baseDelay = group.delayMs ?? 0;
    const routeIndex = group.routeIndex ?? 0;
    for (let i = 0; i < group.count; i += 1) {
      spawns.push({
        threatTypeId: group.threatTypeId,
        routeIndex,
        spawnAtMs: baseDelay + i * group.intervalMs
      });
    }
  }
  return spawns.sort((a, b) => a.spawnAtMs - b.spawnAtMs);
}

/** Creates an initialized simulation state after validating `blueprint` once at entry. */
export function createSimulation(blueprint: WorldBlueprint): SimulationState {
  const validation = validateBlueprint(blueprint);
  if (!validation.valid) {
    const summary = validation.issues.map((i) => `${i.code}@${i.path}: ${i.message}`).join("; ");
    throw new Error(`Invalid WorldBlueprint: ${summary}`);
  }

  const expandedRoutes = blueprint.map.routes.map((route) => expandOrthogonalRoute(route));
  const occupiedCells = new Set<string>(validation.occupiedRouteCells);
  for (const cell of blueprint.map.blockedCells ?? []) {
    occupiedCells.add(cellKey(cell.x, cell.y));
  }

  return {
    blueprint,
    phase: "idle",
    currentWaveIndex: 0,
    waveElapsedMs: 0,
    totalElapsedMs: 0,
    budget: blueprint.resources.startingBudget,
    integrity: blueprint.resources.maxIntegrity,
    score: 0,
    nextEntitySeq: 1,
    nodes: [],
    threats: [],
    pendingSpawns: [],
    expandedRoutes,
    occupiedCells
  };
}

/** Result of `applyCommand`; rejected commands carry a human-readable `reason` and a structured `code`. */
export interface CommandResult {
  state: SimulationState;
  accepted: boolean;
  reason?: string;
  code?: RejectionCode;
  events: SimulationEvent[];
}

const TARGETING_MODES = new Set(["first", "strongest", "closest"]);

function reject(state: SimulationState, reason: string, code: RejectionCode): CommandResult {
  return { state, accepted: false, reason, code, events: [] };
}

/** Applies a player command immutably and returns the updated state plus emitted events. */
export function applyCommand(state: SimulationState, cmd: SimulationCommand): CommandResult {
  if (cmd.type === "START_WAVE") {
    if (state.phase !== "idle" && state.phase !== "wave_clear") {
      return reject(state, `Cannot start wave while phase is '${state.phase}'.`, "INVALID_PHASE");
    }
    const wave = state.blueprint.waves[state.currentWaveIndex];
    if (!wave) {
      return reject(state, "All waves have already been completed.", "INVALID_PHASE");
    }
    const next = cloneState(state);
    next.phase = "running";
    next.waveElapsedMs = 0;
    next.pendingSpawns = buildPendingSpawns(wave);
    return {
      state: next,
      accepted: true,
      events: [{ type: "wave_started", waveNumber: wave.waveNumber, title: wave.title }]
    };
  }

  if (state.phase === "victory" || state.phase === "defeat") {
    return reject(state, `Simulation has already ended in '${state.phase}'.`, "INVALID_PHASE");
  }

  if (cmd.type === "PLACE_NODE") {
    const bp = state.blueprint.nodeTypes.find((n) => n.id === cmd.blueprintId);
    if (!bp) return reject(state, `Unknown node blueprint '${cmd.blueprintId}'.`, "UNKNOWN_ENTITY");

    const { width, height } = state.blueprint.map;
    if (!Number.isInteger(cmd.x) || !Number.isInteger(cmd.y) || cmd.x < 0 || cmd.x >= width || cmd.y < 0 || cmd.y >= height) {
      return reject(state, `Coordinates (${cmd.x}, ${cmd.y}) are outside grid bounds.`, "INVALID_COMMAND");
    }
    if (state.occupiedCells.has(cellKey(cmd.x, cmd.y))) {
      return reject(state, `Cell (${cmd.x}, ${cmd.y}) is occupied by a route or obstacle.`, "CELL_OCCUPIED");
    }
    if (state.nodes.some((n) => n.x === cmd.x && n.y === cmd.y)) {
      return reject(state, `Cell (${cmd.x}, ${cmd.y}) already contains a placed node.`, "CELL_OCCUPIED");
    }
    if (state.budget < bp.cost) {
      return reject(state, `Insufficient budget: need ${bp.cost}, have ${state.budget}.`, "INSUFFICIENT_BUDGET");
    }

    const next = cloneState(state);
    const nodeId = `node-${next.nextEntitySeq}`;
    next.nextEntitySeq += 1;
    next.budget -= bp.cost;
    const placed: PlacedNode = {
      id: nodeId,
      blueprintId: bp.id,
      x: cmd.x,
      y: cmd.y,
      level: 1,
      totalInvested: bp.cost,
      cooldownMs: 0,
      targetingMode: "first",
      kills: 0,
      totalDamageDealt: 0
    };
    next.nodes.push(placed);
    return {
      state: next,
      accepted: true,
      events: [{ type: "node_placed", nodeId, blueprintId: bp.id, x: cmd.x, y: cmd.y, cost: bp.cost }]
    };
  }

  if (cmd.type === "UPGRADE_NODE") {
    const next = cloneState(state);
    const node = next.nodes.find((n) => n.id === cmd.nodeId);
    if (!node) return reject(state, `Unknown node '${cmd.nodeId}'.`, "UNKNOWN_ENTITY");
    const bp = state.blueprint.nodeTypes.find((n) => n.id === node.blueprintId);
    if (!bp) return reject(state, `Missing blueprint '${node.blueprintId}'.`, "UNKNOWN_ENTITY");
    if (node.level >= bp.maxLevel) return reject(state, `Node '${cmd.nodeId}' is already at max level.`, "MAX_LEVEL");

    const cost = getUpgradeCost(bp, node.level);
    if (next.budget < cost) return reject(state, `Insufficient budget for upgrade: need ${cost}.`, "INSUFFICIENT_BUDGET");

    next.budget -= cost;
    node.level += 1;
    node.totalInvested += cost;
    return {
      state: next,
      accepted: true,
      events: [{ type: "node_upgraded", nodeId: node.id, level: node.level, cost }]
    };
  }

  if (cmd.type === "SELL_NODE") {
    const idx = state.nodes.findIndex((n) => n.id === cmd.nodeId);
    if (idx === -1) return reject(state, `Unknown node '${cmd.nodeId}'.`, "UNKNOWN_ENTITY");
    const next = cloneState(state);
    const [removed] = next.nodes.splice(idx, 1);
    const refund = getSellRefund(removed!.totalInvested);
    next.budget += refund;
    return {
      state: next,
      accepted: true,
      events: [{ type: "node_sold", nodeId: removed!.id, refund }]
    };
  }

  if (cmd.type !== "SET_TARGETING") {
    return reject(state, `Unsupported command '${String((cmd as { type?: unknown }).type)}'.`, "INVALID_COMMAND");
  }
  if (!TARGETING_MODES.has(cmd.mode)) return reject(state, `Unknown targeting mode '${cmd.mode}'.`, "INVALID_COMMAND");
  const next = cloneState(state);
  const node = next.nodes.find((n) => n.id === cmd.nodeId);
  if (!node) return reject(state, `Unknown node '${cmd.nodeId}'.`, "UNKNOWN_ENTITY");
  node.targetingMode = cmd.mode;
  return { state: next, accepted: true, events: [] };
}
