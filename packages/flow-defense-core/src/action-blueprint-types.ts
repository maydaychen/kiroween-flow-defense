/** Axis-aligned rectangle for platforms, triggers, and goal zones. */
export interface PlatformRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export type SkillKind = "dash_shield" | "slow_nova" | "pierce_beam" | "homing_volley";

/** Active, upgradable player skill definition. */
export interface SkillBlueprint {
  id: string;
  name: string;
  kind: SkillKind;
  cooldownMs: number;
  damage: number;
  damageTag: string;
  range: number;
  durationMs: number;
  slowFactor?: number;
  slowDurationMs?: number;
  upgradeBaseCost: number;
  upgradeCostScale: number;
  upgradeDamageScale: number;
  maxLevel: number;
}

export type ActionEnemyBehavior = "patrol" | "charger" | "turret" | "boss";

/** Static enemy archetype for 2D side-scrolling action worlds. */
export interface ActionEnemyBlueprint {
  id: string;
  name: string;
  behavior: ActionEnemyBehavior;
  maxHp: number;
  speed: number;
  contactDamage: number;
  reward: number;
  armor: number;
  weakTag?: string;
  resistTag?: string;
  width: number;
  height: number;
}

/** Placement specification for an enemy instance in the level. */
export interface EnemySpawnSpec {
  id?: string;
  enemyTypeId: string;
  x: number;
  y: number;
  patrolMinX?: number;
  patrolMaxX?: number;
}

/** Collectible pickup placement specification. */
export interface PickupSpec {
  id?: string;
  x: number;
  y: number;
  value: number;
  heal?: number;
}

/** World size, movement, and jump tuning; optional fields default to the values noted. */
export interface ActionPhysicsBlueprint {
  worldWidth: number;
  worldHeight: number;
  gravity: number;
  moveSpeed: number;
  jumpVelocity: number;
  maxFallSpeed: number;
  coyoteMs: number;
  jumpBufferMs: number;
  maxJumps: number;
  /** Integrity lost per pit fall before respawning at the last safe point (default 25, `>= 0`). */
  pitFallDamage?: number;
  /** Raw head-stomp damage (default 25, `> 0`). */
  stompDamage?: number;
  /** Gravity multiplier while rising with the jump key released (default 1.55, `[1, 5]`). */
  jumpCutGravityScale?: number;
  /** Gravity multiplier while falling (default 1, `(0, 5]`). */
  fallGravityScale?: number;
  /** Airborne `|vy|` below which gravity is scaled by 0.6 for apex hang (default 0 = off, `>= 0`). */
  apexHangThreshold?: number;
}

/** Domain-agnostic blueprint for 2D side-scrolling action simulations. */
export interface ActionWorldBlueprint {
  id: string;
  title: string;
  domain: string;
  mode: "side-scroll-2d";
  resources: {
    budgetLabel: string;
    integrityLabel: string;
    startingBudget: number;
    maxIntegrity: number;
  };
  physics: ActionPhysicsBlueprint;
  spawn: { x: number; y: number };
  goal: PlatformRect;
  platforms: PlatformRect[];
  skills: SkillBlueprint[];
  enemyTypes: ActionEnemyBlueprint[];
  enemies: EnemySpawnSpec[];
  pickups: PickupSpec[];
}
