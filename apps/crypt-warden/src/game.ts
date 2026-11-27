import {
  applyCommand,
  cellKey,
  createSimulation,
  getNodeDamage,
  getSellRefund,
  getUpgradeCost,
  stepSimulation,
  type GridPoint,
  type NodeBlueprint,
  type PlacedNode,
  type RejectionCode,
  type SimulationCommand,
  type SimulationEvent,
  type SimulationState,
  type TargetingMode,
  type WorldBlueprint
} from "@kiroween/flow-defense-core";
import { defeatLine, emptyTally, rejectionText, upgradeTargetMaxLevel, waveClearedLine, type WaveTally } from "./chronicle";

export { rejectionText };

/* ------------------------------------------------------------------ */
/* Constants and vocabulary                                            */
/* ------------------------------------------------------------------ */

export const FEED_LIMIT = 50;
export const TOAST_MS = 3000;
export const MAX_FRAME_MS = 250;
export const BEAM_MS = 200;
export const RING_MS = 500;
export const POPUP_MS = 900;
export const LEAK_FLASH_MS = 600;
export const BOSS_BANNER_MS = 3200;
/** Threat type whose arrival is announced with the Sovereign banner and global health bar. */
export const BOSS_THREAT_ID = "necromancer_lich";
export const BOSS_BANNER_TEXT = "THE LICH SOVEREIGN RISES";
export const TARGET_CYCLE: readonly TargetingMode[] = ["first", "strongest", "closest"];

/** Crypt Warden vigil vocabulary. Resource names come from the Blueprint. */
export const VOCAB = {
  startWave: "Start Vigil Wave",
  dismantle: "Dismantle",
  upgrade: "Empower",
  maxLevel: "Max level",
  victory: "Victory",
  defeat: "Defeat",
  replay: "Keep Vigil Again",
  rejected: "The vigil refuses that command.",
  chronicle: "Battle Chronicle"
} as const;

export type Speed = "1x" | "2x" | "pause";
export const SPEED_FACTOR: Record<Speed, number> = { "1x": 1, "2x": 2, pause: 0 };

export interface Layout {
  cellSize: number;
  offsetX: number;
  offsetY: number;
}

/* ------------------------------------------------------------------ */
/* Pure helpers                                                        */
/* ------------------------------------------------------------------ */

/** Native device pixel ratio for the main canvas (fractional ratios kept); anything not finite and > 0 becomes 1. */
export function effectiveDpr(v: number): number {
  return typeof v === "number" && Number.isFinite(v) && v > 0 ? v : 1;
}

/** Highest resolution an offscreen cache is rasterized at; the main canvas keeps the native ratio. */
export const CACHE_DPR_MAX = 2;

/** Offscreen cache resolution: `effectiveDpr(v)` capped at `CACHE_DPR_MAX`, to bound cache memory on 3x screens. */
export function cacheDpr(v: number): number {
  return Math.min(effectiveDpr(v), CACHE_DPR_MAX);
}

export function backingSize(cssPx: number, dpr: number): number {
  const size = Math.round(cssPx * effectiveDpr(dpr));
  return Number.isFinite(size) ? size : Math.round(cssPx);
}

export function computeLayout(w: number, h: number, cols: number, rows: number): Layout {
  if (!(w > 0) || !(h > 0) || !(cols > 0) || !(rows > 0)) {
    return { cellSize: 0, offsetX: 0, offsetY: 0 };
  }
  const cellSize = Math.min(w / cols, h / rows);
  return { cellSize, offsetX: (w - cols * cellSize) / 2, offsetY: (h - rows * cellSize) / 2 };
}

export function cellCenter(l: Layout, x: number, y: number): { x: number; y: number } {
  return { x: l.offsetX + (x + 0.5) * l.cellSize, y: l.offsetY + (y + 0.5) * l.cellSize };
}

export function pointerToCell(
  l: Layout,
  px: number,
  py: number,
  cols: number,
  rows: number
): GridPoint | null {
  if (!(l.cellSize > 0) || !Number.isFinite(px) || !Number.isFinite(py)) return null;
  const x = Math.floor((px - l.offsetX) / l.cellSize);
  const y = Math.floor((py - l.offsetY) / l.cellSize);
  return x >= 0 && x < cols && y >= 0 && y < rows ? { x, y } : null;
}

/** Capped frame delta times the speed factor; 0 while paused. */
export function frameDt(deltaMs: number, speed: Speed): number {
  const d = Number.isFinite(deltaMs) ? Math.min(Math.max(deltaMs, 0), MAX_FRAME_MS) : 0;
  return d * SPEED_FACTOR[speed];
}

/** Unique last cells of the routes, by coordinates, in first-seen order. */
export function routeEnds(routes: readonly GridPoint[][]): GridPoint[] {
  const seen = new Set<string>();
  const ends: GridPoint[] = [];
  for (const route of routes) {
    const last = route[route.length - 1];
    if (!last) continue;
    const key = cellKey(last.x, last.y);
    if (seen.has(key)) continue;
    seen.add(key);
    ends.push({ x: last.x, y: last.y });
  }
  return ends;
}

/** Distinct route cells whose center lies within `range` cells of the cell center. */
export function coverageCount(routes: readonly GridPoint[][], cell: GridPoint, range: number): number {
  const seen = new Set<string>();
  for (const route of routes) {
    for (const r of route) {
      if (Math.hypot(r.x - cell.x, r.y - cell.y) <= range) seen.add(cellKey(r.x, r.y));
    }
  }
  return seen.size;
}

/** True when the cell is inside the map, off every route and obstacle, and holds no node. */
export function isFreeCell(sim: SimulationState, cell: GridPoint): boolean {
  const { width, height } = sim.blueprint.map;
  if (cell.x < 0 || cell.y < 0 || cell.x >= width || cell.y >= height) return false;
  if (sim.occupiedCells.has(cellKey(cell.x, cell.y))) return false;
  return !sim.nodes.some((n) => n.x === cell.x && n.y === cell.y);
}

/* ------------------------------------------------------------------ */
/* View model                                                          */
/* ------------------------------------------------------------------ */

export interface FeedLine {
  seq: number;
  text: string;
  kind: "info" | "good" | "bad";
}

export interface Effects {
  beams: { x0: number; y0: number; x1: number; y1: number; blueprintId: string; bornMs: number }[];
  rings: { x: number; y: number; radiusCells: number; blueprintId: string; bornMs: number }[];
  popups: { x: number; y: number; reward: number; bornMs: number }[];
  leakFlashUntilMs: number;
}

export interface GameView {
  sim: SimulationState;
  speed: Speed;
  buildId: string | null;
  selectedNodeId: string | null;
  hover: GridPoint | null;
  feed: FeedLine[];
  effects: Effects;
  nodeNames: Map<string, { blueprintId: string; name: string }>;
  lastSeen: Map<string, { x: number; y: number }>;
  wavesCleared: number;
  eliminated: number;
  toast: { text: string; untilMs: number } | null;
  maxSlowMs: number;
  effectsClockMs: number;
  animClockMs: number;
  /** Kills and rewards of the wave in progress, summarized into one Chronicle line. */
  tally: WaveTally;
  /** True once any tower has been placed this run; hides the opening guidance. */
  hasBuilt: boolean;
  bossBanner: { text: string; untilMs: number } | null;
  /** Rejection code of the most recent refused command, for UI branching. */
  lastRejection: RejectionCode | null;
}

export interface Inspector {
  node: PlacedNode;
  blueprint: NodeBlueprint;
  name: string;
  damage: number;
  /** Kernel upgrade cost, or null at max level. */
  upgradeCost: number | null;
  /** Kernel sell refund. */
  refund: number;
}

export interface Game {
  readonly view: GameView;
  tick(deltaMs: number): void;
  dispatch(cmd: SimulationCommand): boolean;
  ingest(events: SimulationEvent[]): void;
  armBuild(index: number): void;
  clearSelection(): void;
  hover(cell: GridPoint | null): void;
  pointerDown(cell: GridPoint | null): void;
  pointerUp(cell: GridPoint | null): void;
  pointerCancel(): void;
  startWave(): void;
  setSpeed(s: Speed): void;
  upgradeSelected(): void;
  sellSelected(): void;
  setTargeting(mode: TargetingMode): void;
  /** Cycles the selected tower through first -> strongest -> closest. */
  cycleTargeting(): void;
  inspect(): Inspector | null;
  retry(): void;
  drainEvents(): SimulationEvent[];
}

function freshEffects(): Effects {
  return { beams: [], rings: [], popups: [], leakFlashUntilMs: 0 };
}

function freshView(blueprint: WorldBlueprint): GameView {
  return {
    sim: createSimulation(blueprint),
    speed: "1x",
    buildId: null,
    selectedNodeId: null,
    hover: null,
    feed: [],
    effects: freshEffects(),
    nodeNames: new Map(),
    lastSeen: new Map(),
    wavesCleared: 0,
    eliminated: 0,
    toast: null,
    maxSlowMs: Math.max(0, ...blueprint.nodeTypes.map((n) => n.slowDurationMs ?? 0)),
    effectsClockMs: 0,
    animClockMs: 0,
    tally: emptyTally(),
    hasBuilt: false,
    bossBanner: null,
    lastRejection: null
  };
}

/* ------------------------------------------------------------------ */
/* Game                                                                */
/* ------------------------------------------------------------------ */

export function createGame(blueprint: WorldBlueprint): Game {
  const view = freshView(blueprint);
  let seq = 0;
  let pendingCell: GridPoint | null = null;
  let queue: SimulationEvent[] = [];
  let bossAnnouncedWave = -1;
  const { budgetLabel, integrityLabel } = blueprint.resources;

  const nodeName = (id: string): string => view.nodeNames.get(id)?.name ?? id;
  const threatName = (id: string): string => blueprint.threatTypes.find((t) => t.id === id)?.name ?? id;

  function pushFeed(text: string, kind: FeedLine["kind"]): void {
    seq += 1;
    view.feed.push({ seq, text, kind });
    if (view.feed.length > FEED_LIMIT) view.feed.splice(0, view.feed.length - FEED_LIMIT);
  }

  function recordLastSeen(): void {
    for (const t of view.sim.threats) view.lastSeen.set(t.id, { x: t.x, y: t.y });
  }

  function ingestOne(e: SimulationEvent): void {
    const now = view.effectsClockMs;
    switch (e.type) {
      case "wave_started":
        view.tally = emptyTally();
        pushFeed(`Vigil wave ${e.waveNumber} begins: ${e.title}`, "info");
        break;
      case "node_placed": {
        const bp = blueprint.nodeTypes.find((n) => n.id === e.blueprintId);
        view.nodeNames.set(e.nodeId, { blueprintId: e.blueprintId, name: bp?.name ?? e.blueprintId });
        view.hasBuilt = true;
        pushFeed(`${nodeName(e.nodeId)} consecrated at (${e.x}, ${e.y}) for ${e.cost} ${budgetLabel}`, "info");
        break;
      }
      case "node_upgraded":
        pushFeed(`${nodeName(e.nodeId)} empowered to level ${e.level}`, "good");
        break;
      case "node_sold":
        pushFeed(`${nodeName(e.nodeId)} dismantled, +${e.refund} ${budgetLabel}`, "info");
        break;
      case "node_fired": {
        const node = view.sim.nodes.find((n) => n.id === e.nodeId);
        if (!node) break;
        const bpId = view.nodeNames.get(e.nodeId)?.blueprintId ?? node.blueprintId;
        view.effects.beams.push({
          x0: node.x + 0.5,
          y0: node.y + 0.5,
          x1: e.targetX,
          y1: e.targetY,
          blueprintId: bpId,
          bornMs: now
        });
        if (e.splashRadius !== undefined && e.splashRadius > 0) {
          view.effects.rings.push({ x: e.targetX, y: e.targetY, radiusCells: e.splashRadius, blueprintId: bpId, bornMs: now });
        }
        break;
      }
      case "threat_eliminated": {
        view.eliminated += 1;
        view.tally.kills += 1;
        view.tally.reward += e.reward;
        const pos = view.lastSeen.get(e.threatId);
        if (pos) view.effects.popups.push({ x: pos.x, y: pos.y, reward: Math.round(e.reward), bornMs: now });
        break;
      }
      case "threat_leaked":
        view.effects.leakFlashUntilMs = now + LEAK_FLASH_MS;
        pushFeed(`${threatName(e.blueprintId)} breached the ward, -${e.integrityLoss} ${integrityLabel}`, "bad");
        break;
      case "wave_cleared":
        view.wavesCleared += 1;
        pushFeed(waveClearedLine(e.waveNumber, e.bonus, view.tally, budgetLabel), "good");
        view.tally = emptyTally();
        break;
      case "victory":
        pushFeed(`Victory: the crypt endures all ${e.totalWaves} waves`, "good");
        break;
      case "defeat":
        pushFeed(defeatLine(e.waveNumber, view.tally, budgetLabel), "bad");
        view.tally = emptyTally();
        break;
      case "threat_spawned":
        if (e.blueprintId === BOSS_THREAT_ID && bossAnnouncedWave !== view.sim.currentWaveIndex) {
          bossAnnouncedWave = view.sim.currentWaveIndex;
          view.bossBanner = { text: BOSS_BANNER_TEXT, untilMs: now + BOSS_BANNER_MS };
        }
        break;
      default:
        break;
    }
  }

  function ingest(events: SimulationEvent[]): void {
    for (const e of events) {
      ingestOne(e);
      queue.push(e);
    }
  }

  function dispatch(cmd: SimulationCommand): boolean {
    const r = applyCommand(view.sim, cmd);
    if (!r.accepted) {
      view.lastRejection = r.code ?? null;
      const text = rejectionText(cmd, r.code, view.sim, budgetLabel, upgradeTargetMaxLevel(cmd, view.sim));
      pushFeed(text, "bad");
      view.toast = { text, untilMs: view.effectsClockMs + TOAST_MS };
      return false;
    }
    view.sim = r.state;
    ingest(r.events);
    recordLastSeen();
    return true;
  }

  function nodeAt(cell: GridPoint): PlacedNode | undefined {
    return view.sim.nodes.find((n) => n.x === cell.x && n.y === cell.y);
  }

  function activate(cell: GridPoint): void {
    const node = nodeAt(cell);
    if (node) {
      view.selectedNodeId = node.id;
      return;
    }
    if (view.buildId) {
      dispatch({ type: "PLACE_NODE", blueprintId: view.buildId, x: cell.x, y: cell.y });
    } else {
      view.selectedNodeId = null;
    }
  }

  function tick(deltaMs: number): void {
    const capped = Number.isFinite(deltaMs) ? Math.min(Math.max(deltaMs, 0), MAX_FRAME_MS) : 0;
    view.effectsClockMs += capped;
    view.animClockMs += capped * SPEED_FACTOR[view.speed];
    const now = view.effectsClockMs;
    const fx = view.effects;
    fx.beams = fx.beams.filter((b) => now - b.bornMs < BEAM_MS);
    fx.rings = fx.rings.filter((r) => now - r.bornMs < RING_MS);
    fx.popups = fx.popups.filter((p) => now - p.bornMs < POPUP_MS);
    if (view.toast && now >= view.toast.untilMs) view.toast = null;
    if (view.bossBanner && now >= view.bossBanner.untilMs) view.bossBanner = null;

    if (view.sim.phase === "running" && view.speed !== "pause") {
      const r = stepSimulation(view.sim, frameDt(deltaMs, view.speed));
      view.sim = r.state;
      ingest(r.events);
    }
    recordLastSeen();
  }

  function selectedNode(): PlacedNode | undefined {
    return view.sim.nodes.find((n) => n.id === view.selectedNodeId);
  }

  return {
    view,
    tick,
    dispatch,
    ingest,
    armBuild(index: number): void {
      const bp = Number.isInteger(index) ? blueprint.nodeTypes[index - 1] : undefined;
      if (bp) view.buildId = bp.id;
    },
    clearSelection(): void {
      view.selectedNodeId = null;
      view.buildId = null;
    },
    hover(cell): void {
      view.hover = cell ? { x: cell.x, y: cell.y } : null;
    },
    pointerDown(cell): void {
      pendingCell = cell ? { x: cell.x, y: cell.y } : null;
    },
    pointerUp(cell): void {
      const down = pendingCell;
      pendingCell = null;
      if (cell && down && down.x === cell.x && down.y === cell.y) activate(cell);
    },
    pointerCancel(): void {
      view.hover = null;
      pendingCell = null;
    },
    startWave(): void {
      if (view.sim.phase === "idle" || view.sim.phase === "wave_clear") dispatch({ type: "START_WAVE" });
    },
    setSpeed(s: Speed): void {
      view.speed = s;
    },
    upgradeSelected(): void {
      const node = selectedNode();
      if (node) dispatch({ type: "UPGRADE_NODE", nodeId: node.id });
    },
    sellSelected(): void {
      const node = selectedNode();
      if (node && dispatch({ type: "SELL_NODE", nodeId: node.id })) view.selectedNodeId = null;
    },
    setTargeting(mode: TargetingMode): void {
      const node = selectedNode();
      if (node) dispatch({ type: "SET_TARGETING", nodeId: node.id, mode });
    },
    cycleTargeting(): void {
      const node = selectedNode();
      if (!node) return;
      const next = TARGET_CYCLE[(TARGET_CYCLE.indexOf(node.targetingMode) + 1) % TARGET_CYCLE.length] ?? "first";
      dispatch({ type: "SET_TARGETING", nodeId: node.id, mode: next });
    },
    inspect(): Inspector | null {
      const node = selectedNode();
      const bp = node ? blueprint.nodeTypes.find((n) => n.id === node.blueprintId) : undefined;
      if (!node || !bp) return null;
      return {
        node,
        blueprint: bp,
        name: bp.name,
        damage: getNodeDamage(bp, node.level),
        upgradeCost: node.level >= bp.maxLevel ? null : getUpgradeCost(bp, node.level),
        refund: getSellRefund(node.totalInvested)
      };
    },
    retry(): void {
      Object.assign(view, freshView(blueprint));
      seq = 0;
      pendingCell = null;
      queue = [];
      bossAnnouncedWave = -1;
    },
    drainEvents(): SimulationEvent[] {
      const out = queue;
      queue = [];
      return out;
    }
  };
}
