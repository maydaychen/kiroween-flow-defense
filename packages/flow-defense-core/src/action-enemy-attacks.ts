import type {
  ActionEnemyBlueprint,
  ActionState,
  ActiveActionEnemy,
  ActiveProjectile
} from "./action-types.js";

export const TURRET_WINDUP_MS = 350;
export const TURRET_COOLDOWN_MS = 1900;
const TURRET_RANGE_X = 420;
const TURRET_RANGE_Y = 200;
export const BOSS_COOLDOWN_MS = 1500;
/** Boss enters phase 2 at or below this share of max HP. */
export const BOSS_PHASE_TWO_HP_RATIO = 0.5;
export const BOSS_PHASE_TWO_SPEED_SCALE = 1.28;
/** Angular offsets (radians, about +/-14 degrees) of the phase-2 three-bolt fan. */
const BOSS_FAN_ANGLES = [-0.25, 0, 0.25];

export function spawnActionProjectile(
  next: ActionState,
  proj: Omit<ActiveProjectile, "id">
): void {
  const id = `proj-${next.nextEntitySeq}`;
  next.nextEntitySeq += 1;
  next.projectiles.push({ id, ...proj });
}

function spawnEnemyBolt(
  next: ActionState,
  enemy: ActiveActionEnemy,
  bp: ActionEnemyBlueprint,
  dx: number,
  dy: number
): void {
  const dist = Math.hypot(dx, dy) || 1;
  const boltSpeed = enemy.behavior === "boss" ? 340 : 280;
  spawnActionProjectile(next, {
    owner: "enemy",
    kind: "enemy_bolt",
    x: enemy.x + enemy.width / 2 - 7,
    y: enemy.y + enemy.height * 0.4,
    vx: (dx / dist) * boltSpeed,
    vy: (dy / dist) * boltSpeed,
    width: 14,
    height: 14,
    damage: Math.max(1, Math.round(bp.contactDamage * 0.85)),
    damageTag: "hazard",
    remainingMs: 2200,
    piercing: false,
    hitEnemyIds: []
  });
}

/** True once a boss has dropped to half HP or below. */
export function isBossPhaseTwo(enemy: ActiveActionEnemy): boolean {
  return enemy.behavior === "boss" && enemy.hp <= enemy.maxHp * BOSS_PHASE_TWO_HP_RATIO;
}

/**
 * Stationary ranged enemy: once the player is in range and the cooldown is clear it charges for
 * `TURRET_WINDUP_MS`, then fires and starts `TURRET_COOLDOWN_MS`. Leaving range cancels the charge.
 */
export function stepTurretAttack(
  next: ActionState,
  enemy: ActiveActionEnemy,
  bp: ActionEnemyBlueprint,
  dx: number,
  dy: number,
  subDt: number
): void {
  enemy.vx = 0;
  enemy.facing = dx >= 0 ? 1 : -1;
  if (Math.abs(dx) > TURRET_RANGE_X || Math.abs(dy) > TURRET_RANGE_Y) {
    enemy.windupRemainingMs = 0;
    return;
  }
  if (enemy.windupRemainingMs > 0) {
    enemy.windupRemainingMs = Math.max(0, enemy.windupRemainingMs - subDt);
    if (enemy.windupRemainingMs === 0) {
      enemy.attackCooldownMs = TURRET_COOLDOWN_MS;
      spawnEnemyBolt(next, enemy, bp, dx, dy);
    }
  } else if (enemy.attackCooldownMs <= 0) {
    enemy.windupRemainingMs = TURRET_WINDUP_MS;
  }
}

/** Boss pursuit and ranged attack; phase 2 moves ~1.28x faster and fires a dodgeable three-bolt fan. */
export function stepBossAttack(
  next: ActionState,
  enemy: ActiveActionEnemy,
  bp: ActionEnemyBlueprint,
  dx: number,
  dy: number,
  speed: number
): void {
  const phaseTwo = isBossPhaseTwo(enemy);
  enemy.facing = dx >= 0 ? 1 : -1;
  const moveSpeed = phaseTwo ? speed * BOSS_PHASE_TWO_SPEED_SCALE : speed;
  enemy.vx = enemy.engaged && Math.abs(dx) > 48 ? enemy.facing * moveSpeed : 0;
  if (!enemy.engaged || enemy.attackCooldownMs > 0) return;
  enemy.attackCooldownMs = BOSS_COOLDOWN_MS;
  if (!phaseTwo) {
    spawnEnemyBolt(next, enemy, bp, dx, dy);
    return;
  }
  const base = Math.atan2(dy, dx);
  for (const offset of BOSS_FAN_ANGLES) {
    spawnEnemyBolt(next, enemy, bp, Math.cos(base + offset), Math.sin(base + offset));
  }
}
