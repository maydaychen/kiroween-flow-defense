/** Integer grid coordinate where (0, 0) is the top-left cell. */
export interface GridPoint {
  x: number;
  y: number;
}

/** Playfield dimensions, orthogonal threat routes, and optional static obstacles. */
export interface GridMap {
  width: number;
  height: number;
  routes: GridPoint[][];
  blockedCells?: GridPoint[];
}

/** Static blueprint specification for a defensive structure or cloud defense node. */
export interface NodeBlueprint {
  id: string;
  name: string;
  role: string;
  cost: number;
  range: number;
  fireIntervalMs: number;
  damage: number;
  damageTag: string;
  slowFactor?: number;
  slowDurationMs?: number;
  splashRadius?: number;
  maxLevel: number;
  upgradeCostScale: number;
  upgradeDamageScale: number;
}

/** Static blueprint specification for an incoming threat or traffic anomaly. */
export interface ThreatBlueprint {
  id: string;
  name: string;
  maxHp: number;
  speed: number;
  reward: number;
  integrityLoss: number;
  armor: number;
  weakTag?: string;
  resistTag?: string;
}

/** Scheduled spawn batch within a single wave. */
export interface WaveGroup {
  threatTypeId: string;
  count: number;
  intervalMs: number;
  delayMs?: number;
  routeIndex?: number;
}

/** Definition for one playable wave. */
export interface WaveBlueprint {
  waveNumber: number;
  title: string;
  groups: WaveGroup[];
  clearBonus: number;
}

/** Domain-agnostic blueprint consumed by @kiroween/flow-defense-core. */
export interface WorldBlueprint {
  id: string;
  title: string;
  domain: "gothic-td" | "cloud-sre" | string;
  resources: {
    budgetLabel: string;
    integrityLabel: string;
    startingBudget: number;
    maxIntegrity: number;
  };
  map: GridMap;
  nodeTypes: NodeBlueprint[];
  threatTypes: ThreatBlueprint[];
  waves: WaveBlueprint[];
}

export type TargetingMode = "first" | "strongest" | "closest";

export type SimulationPhase = "idle" | "running" | "wave_clear" | "victory" | "defeat";

export interface PlacedNode {
  id: string;
  blueprintId: string;
  x: number;
  y: number;
  level: number;
  totalInvested: number;
  cooldownMs: number;
  targetingMode: TargetingMode;
  kills: number;
  totalDamageDealt: number;
}

export interface ActiveThreat {
  id: string;
  blueprintId: string;
  routeIndex: number;
  progressCells: number;
  /** World X coordinate (cell centers lie at x + 0.5). */
  x: number;
  /** World Y coordinate (cell centers lie at y + 0.5). */
  y: number;
  hp: number;
  maxHp: number;
  slowFactor: number;
  slowRemainingMs: number;
  reachedEnd: boolean;
}

export interface PendingSpawn {
  threatTypeId: string;
  routeIndex: number;
  spawnAtMs: number;
}

export type SimulationCommand =
  | { type: "START_WAVE" }
  | { type: "PLACE_NODE"; blueprintId: string; x: number; y: number }
  | { type: "UPGRADE_NODE"; nodeId: string }
  | { type: "SELL_NODE"; nodeId: string }
  | { type: "SET_TARGETING"; nodeId: string; mode: TargetingMode };

export type SimulationEvent =
  | { type: "wave_started"; waveNumber: number; title: string }
  | { type: "node_placed"; nodeId: string; blueprintId: string; x: number; y: number; cost: number }
  | { type: "node_upgraded"; nodeId: string; level: number; cost: number }
  | { type: "node_sold"; nodeId: string; refund: number }
  | { type: "threat_spawned"; threatId: string; blueprintId: string; routeIndex: number }
  | {
      type: "node_fired";
      nodeId: string;
      targetId: string;
      targetX: number;
      targetY: number;
      damage: number;
      damageTag: string;
      splashRadius?: number;
    }
  | { type: "threat_eliminated"; threatId: string; blueprintId: string; reward: number; byNodeId: string }
  | { type: "threat_leaked"; threatId: string; blueprintId: string; integrityLoss: number }
  | { type: "wave_cleared"; waveNumber: number; bonus: number }
  | { type: "victory"; totalWaves: number }
  | { type: "defeat"; waveNumber: number };

export interface SimulationState {
  blueprint: WorldBlueprint;
  phase: SimulationPhase;
  currentWaveIndex: number;
  waveElapsedMs: number;
  totalElapsedMs: number;
  budget: number;
  integrity: number;
  score: number;
  nextEntitySeq: number;
  nodes: PlacedNode[];
  threats: ActiveThreat[];
  pendingSpawns: PendingSpawn[];
  expandedRoutes: GridPoint[][];
  occupiedCells: ReadonlySet<string>;
}

export interface ValidationIssue {
  code: string;
  path: string;
  message: string;
}
