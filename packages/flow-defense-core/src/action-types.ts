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
  physics: {
    worldWidth: number;
    worldHeight: number;
    gravity: number;
    moveSpeed: number;
    jumpVelocity: number;
    maxFallSpeed: number;
    coyoteMs: number;
    jumpBufferMs: number;
    maxJumps: number;
  };
  spawn: { x: number; y: number };
  goal: PlatformRect;
  platforms: PlatformRect[];
  skills: SkillBlueprint[];
  enemyTypes: ActionEnemyBlueprint[];
  enemies: EnemySpawnSpec[];
  pickups: PickupSpec[];
}

export interface ActionInput {
  left: boolean;
  right: boolean;
  jumpPressed: boolean;
  jumpHeld: boolean;
}

export type ActionCommand =
  | { type: "START_RUN" }
  | { type: "SET_INPUT"; input: ActionInput }
  | { type: "CAST_SKILL"; skillId: string }
  | { type: "UPGRADE_SKILL"; skillId: string }
  | { type: "JUMP_TO_BOSS" };

export type ActionEvent =
  | { type: "run_started" }
  | { type: "player_jumped"; jumpNumber: number; x: number; y: number }
  | { type: "player_landed"; x: number; y: number }
  | { type: "skill_cast"; skillId: string; kind: SkillKind; level: number; x: number; y: number; facing: 1 | -1 }
  | { type: "skill_upgraded"; skillId: string; level: number; cost: number }
  | { type: "enemy_hit"; enemyId: string; blueprintId: string; damage: number; damageTag: string; effectiveness: "weak" | "resist" | "normal"; x: number; y: number; source: string }
  | { type: "enemy_defeated"; enemyId: string; blueprintId: string; reward: number; isBoss: boolean; x: number; y: number }
  | { type: "player_damaged"; damage: number; integrityRemaining: number; source: string }
  | { type: "pickup_collected"; pickupId: string; value: number; heal: number; x: number; y: number }
  | { type: "boss_engaged"; enemyId: string; blueprintId: string }
  | { type: "victory"; elapsedMs: number; score: number }
  | { type: "defeat"; reason: "integrity_zero" | "pit_fall" };

export type ActionPhase = "idle" | "running" | "victory" | "defeat";

export interface ActionPlayerState {
  x: number;
  y: number;
  vx: number;
  vy: number;
  width: number;
  height: number;
  facing: 1 | -1;
  grounded: boolean;
  coyoteRemainingMs: number;
  jumpBufferRemainingMs: number;
  jumpsUsed: number;
  invulnRemainingMs: number;
  shieldRemainingMs: number;
  dashRemainingMs: number;
  dashSkillId?: string;
  dashHitEnemyIds: string[];
  novaRemainingMs: number;
  novaRadius: number;
}

export interface ActiveActionEnemy {
  id: string;
  blueprintId: string;
  behavior: ActionEnemyBehavior;
  x: number;
  y: number;
  vx: number;
  vy: number;
  width: number;
  height: number;
  hp: number;
  maxHp: number;
  facing: 1 | -1;
  patrolMinX: number;
  patrolMaxX: number;
  slowFactor: number;
  slowRemainingMs: number;
  attackCooldownMs: number;
  hitFlashMs: number;
  engaged: boolean;
}

export interface ActivePickup {
  id: string;
  x: number;
  y: number;
  value: number;
  heal: number;
  collected: boolean;
}

export interface SkillSlotState {
  id: string;
  kind: SkillKind;
  level: number;
  cooldownRemainingMs: number;
  activeRemainingMs: number;
  totalCasts: number;
  totalDamageDealt: number;
}

export interface ActiveProjectile {
  id: string;
  owner: "player" | "enemy";
  kind: "beam" | "homing" | "enemy_bolt";
  skillId?: string;
  /** Skill level at cast time, so in-flight projectiles keep their tier after a mid-flight upgrade. */
  level?: number;
  targetEnemyId?: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  width: number;
  height: number;
  damage: number;
  damageTag: string;
  remainingMs: number;
  piercing: boolean;
  hitEnemyIds: string[];
}

export interface ActionState {
  blueprint: ActionWorldBlueprint;
  phase: ActionPhase;
  elapsedMs: number;
  budget: number;
  integrity: number;
  score: number;
  nextEntitySeq: number;
  input: ActionInput;
  player: ActionPlayerState;
  skills: SkillSlotState[];
  enemies: ActiveActionEnemy[];
  pickups: ActivePickup[];
  projectiles: ActiveProjectile[];
  bossEngaged: boolean;
}
