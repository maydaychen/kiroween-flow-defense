import type { ActionEnemyBehavior, ActionWorldBlueprint, SkillKind } from "./action-blueprint-types.js";

export type * from "./action-blueprint-types.js";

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
  /** Remaining hurt-knockback time during which movement input is ignored. */
  knockbackRemainingMs: number;
  /** Respawn point (player top-left) recorded while grounded on a platform. */
  lastSafeX: number;
  lastSafeY: number;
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
  /** Remaining charge-up time before a pending ranged attack fires (0 = idle). */
  windupRemainingMs: number;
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
