import { INVULN_DURATION_MS, KNOCKBACK_LOCK_MS, rectsOverlap } from "./action-physics.js";
import type {
  ActionEnemyBlueprint,
  ActionEvent,
  ActionState,
  ActiveActionEnemy
} from "./action-types.js";
import { computeActualDamage } from "./combat.js";

export const STOMP_RAW_DAMAGE = 25;
/** How far (px) below an enemy's top the player's previous bottom may sit and still count as a stomp. */
export const STOMP_TOLERANCE = 16;
/** Non-boss enemies keep the forgiving legacy band of 58% of their height. */
const NON_BOSS_STOMP_BAND = 0.58;
const STOMP_BOUNCE_SCALE = 0.72;
const STOMP_GRACE_MS = 150;

export function getDamageEffectiveness(
  damageTag: string,
  target: ActionEnemyBlueprint
): "weak" | "resist" | "normal" {
  if (target.weakTag === damageTag) return "weak";
  if (target.resistTag === damageTag) return "resist";
  return "normal";
}

export function damageEnemy(
  next: ActionState,
  enemy: ActiveActionEnemy,
  rawDamage: number,
  damageTag: string,
  source: string,
  enemyBpMap: ReadonlyMap<string, ActionEnemyBlueprint>,
  events: ActionEvent[]
): number {
  if (enemy.hp <= 0) return 0;
  const enemyBp = enemyBpMap.get(enemy.blueprintId);
  if (!enemyBp) return 0;

  const dealt = computeActualDamage(rawDamage, damageTag, enemyBp);
  enemy.hp = Math.max(0, enemy.hp - dealt);
  enemy.hitFlashMs = 140;

  events.push({
    type: "enemy_hit",
    enemyId: enemy.id,
    blueprintId: enemy.blueprintId,
    damage: dealt,
    damageTag,
    effectiveness: getDamageEffectiveness(damageTag, enemyBp),
    x: enemy.x + enemy.width / 2,
    y: enemy.y + enemy.height / 2,
    source
  });

  if (enemy.hp === 0) {
    enemy.windupRemainingMs = 0;
    next.budget += enemyBp.reward;
    next.score += enemyBp.reward * 10;
    events.push({
      type: "enemy_defeated",
      enemyId: enemy.id,
      blueprintId: enemy.blueprintId,
      reward: enemyBp.reward,
      isBoss: enemy.behavior === "boss",
      x: enemy.x + enemy.width / 2,
      y: enemy.y + enemy.height / 2
    });
  }

  return dealt;
}

export function damagePlayer(
  next: ActionState,
  rawDamage: number,
  sourceX: number,
  source: string,
  events: ActionEvent[]
): void {
  if (next.phase !== "running" || rawDamage <= 0) return;
  if (next.player.shieldRemainingMs > 0 || next.player.invulnRemainingMs > 0) return;

  const dmg = Math.max(1, Math.round(rawDamage));
  next.integrity = Math.max(0, next.integrity - dmg);
  next.player.invulnRemainingMs = INVULN_DURATION_MS;
  next.player.knockbackRemainingMs = KNOCKBACK_LOCK_MS;

  const playerCenterX = next.player.x + next.player.width / 2;
  const dir = playerCenterX < sourceX ? -1 : 1;
  next.player.vx = dir * next.blueprint.physics.moveSpeed * 1.1;
  next.player.vy = Math.min(next.player.vy, next.blueprint.physics.jumpVelocity * 0.45);
  next.player.grounded = false;

  events.push({
    type: "player_damaged",
    damage: dmg,
    integrityRemaining: next.integrity,
    source
  });

  if (next.integrity === 0) {
    next.phase = "defeat";
    events.push({ type: "defeat", reason: "integrity_zero" });
  }
}

/** True when the player came down onto `enemy` from above during this substep. */
export function isStompContact(prevBottom: number, playerVy: number, enemy: ActiveActionEnemy): boolean {
  const tolerance = enemy.behavior === "boss" ? STOMP_TOLERANCE : Math.max(STOMP_TOLERANCE, enemy.height * NON_BOSS_STOMP_BAND);
  return playerVy > 0 && prevBottom <= enemy.y + tolerance;
}

/** Resolves player-enemy overlaps: stomps (bosses included) bounce safely, side contacts hurt the player. */
export function resolveEnemyContacts(
  next: ActionState,
  prevBottom: number,
  enemyBpMap: ReadonlyMap<string, ActionEnemyBlueprint>,
  events: ActionEvent[]
): void {
  const p = next.player;
  const { physics } = next.blueprint;
  for (const enemy of next.enemies) {
    if (enemy.hp <= 0 || next.phase !== "running") continue;
    if (!rectsOverlap(p.x, p.y, p.width, p.height, enemy.x, enemy.y, enemy.width, enemy.height)) continue;

    if (isStompContact(prevBottom, p.vy, enemy)) {
      damageEnemy(next, enemy, physics.stompDamage ?? STOMP_RAW_DAMAGE, "stomp", "stomp", enemyBpMap, events);
      // Lift the hitbox clear of the enemy top so the bounce never overlaps into a contact hit.
      p.y = Math.min(p.y, enemy.y - p.height);
      p.vy = physics.jumpVelocity * STOMP_BOUNCE_SCALE;
      p.grounded = false;
      p.jumpsUsed = 0;
      p.invulnRemainingMs = Math.max(p.invulnRemainingMs, STOMP_GRACE_MS);
      continue;
    }

    const enemyBp = enemyBpMap.get(enemy.blueprintId);
    if (enemyBp && enemyBp.contactDamage > 0) {
      damagePlayer(next, enemyBp.contactDamage, enemy.x + enemy.width / 2, enemy.id, events);
    }
  }
}
