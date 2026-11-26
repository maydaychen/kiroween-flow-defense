import type {
  ActionEnemyBlueprint,
  ActionEvent,
  ActionState,
  ActiveActionEnemy
} from "./action-types.js";
import { computeActualDamage } from "./combat.js";

export const PLAYER_WIDTH = 34;
export const PLAYER_HEIGHT = 44;
/** Upper bound of one fixed physics substep; validators use it for the anti-tunneling fall-speed bound. */
export const MAX_ACTION_SUBSTEP_MS = 16;
const STOMP_RAW_DAMAGE = 25;
const INVULN_DURATION_MS = 900;

export function rectsOverlap(
  ax: number,
  ay: number,
  aw: number,
  ah: number,
  bx: number,
  by: number,
  bw: number,
  bh: number
): boolean {
  return ax < bx + bw && ax + aw > bx && ay < by + bh && ay + ah > by;
}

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

export function stepPlayerPhysics(
  next: ActionState,
  subDt: number,
  events: ActionEvent[]
): number {
  const { physics, platforms } = next.blueprint;
  const p = next.player;
  const dtSec = subDt / 1000;

  p.invulnRemainingMs = Math.max(0, p.invulnRemainingMs - subDt);
  p.shieldRemainingMs = Math.max(0, p.shieldRemainingMs - subDt);
  p.dashRemainingMs = Math.max(0, p.dashRemainingMs - subDt);
  p.novaRemainingMs = Math.max(0, p.novaRemainingMs - subDt);
  p.jumpBufferRemainingMs = Math.max(0, p.jumpBufferRemainingMs - subDt);
  p.coyoteRemainingMs = p.grounded ? physics.coyoteMs : Math.max(0, p.coyoteRemainingMs - subDt);

  if (p.dashRemainingMs > 0) {
    p.vx = p.facing * physics.moveSpeed * 2.2;
  } else if (p.invulnRemainingMs <= INVULN_DURATION_MS - 140) {
    const dir = (next.input.right ? 1 : 0) - (next.input.left ? 1 : 0);
    p.vx = dir * physics.moveSpeed;
    if (dir !== 0) {
      p.facing = dir > 0 ? 1 : -1;
    }
  }

  const wantsJump = next.input.jumpPressed || p.jumpBufferRemainingMs > 0;
  next.input.jumpPressed = false;
  if (wantsJump) {
    if (p.grounded || p.coyoteRemainingMs > 0) {
      p.vy = physics.jumpVelocity;
      p.grounded = false;
      p.coyoteRemainingMs = 0;
      p.jumpBufferRemainingMs = 0;
      p.jumpsUsed = 1;
      events.push({ type: "player_jumped", jumpNumber: 1, x: p.x, y: p.y });
    } else if (p.jumpsUsed < physics.maxJumps) {
      p.vy = physics.jumpVelocity * 0.92;
      p.jumpBufferRemainingMs = 0;
      p.jumpsUsed += 1;
      events.push({ type: "player_jumped", jumpNumber: p.jumpsUsed, x: p.x, y: p.y });
    }
  }

  const gravScale = !next.input.jumpHeld && p.vy < 0 ? 1.55 : 1;
  p.vy = Math.min(physics.maxFallSpeed, p.vy + physics.gravity * gravScale * dtSec);

  p.x = Math.max(0, Math.min(physics.worldWidth - p.width, p.x + p.vx * dtSec));
  for (const plat of platforms) {
    if (!rectsOverlap(p.x, p.y, p.width, p.height, plat.x, plat.y, plat.width, plat.height)) continue;
    if (p.vx > 0) {
      p.x = plat.x - p.width;
      p.vx = 0;
    } else if (p.vx < 0) {
      p.x = plat.x + plat.width;
      p.vx = 0;
    }
  }

  const wasGrounded = p.grounded;
  const prevBottom = p.y + p.height;
  p.y += p.vy * dtSec;
  p.grounded = false;

  for (const plat of platforms) {
    if (!rectsOverlap(p.x, p.y, p.width, p.height, plat.x, plat.y, plat.width, plat.height)) continue;
    if (p.vy < 0) {
      p.y = plat.y + plat.height;
      p.vy = 0;
    } else {
      p.y = plat.y - p.height;
      p.vy = 0;
      p.grounded = true;
      p.coyoteRemainingMs = physics.coyoteMs;
      p.jumpsUsed = 0;
      if (!wasGrounded) {
        events.push({ type: "player_landed", x: p.x, y: p.y });
      }
    }
  }

  if (p.y > physics.worldHeight + 32) {
    const lost = next.integrity;
    next.integrity = 0;
    next.phase = "defeat";
    events.push({ type: "player_damaged", damage: lost, integrityRemaining: 0, source: "pit" });
    events.push({ type: "defeat", reason: "pit_fall" });
  }

  return prevBottom;
}

export function resolveEnemyContacts(
  next: ActionState,
  prevBottom: number,
  enemyBpMap: ReadonlyMap<string, ActionEnemyBlueprint>,
  events: ActionEvent[]
): void {
  const p = next.player;
  for (const enemy of next.enemies) {
    if (enemy.hp <= 0 || next.phase !== "running") continue;
    if (!rectsOverlap(p.x, p.y, p.width, p.height, enemy.x, enemy.y, enemy.width, enemy.height)) continue;

    const isStomp =
      enemy.behavior !== "boss" &&
      p.vy > 0 &&
      prevBottom <= enemy.y + enemy.height * 0.58;

    if (isStomp) {
      damageEnemy(next, enemy, STOMP_RAW_DAMAGE, "stomp", "stomp", enemyBpMap, events);
      p.vy = next.blueprint.physics.jumpVelocity * 0.72;
      p.grounded = false;
      p.jumpsUsed = 0;
      p.invulnRemainingMs = Math.max(p.invulnRemainingMs, 150);
      continue;
    }

    const enemyBp = enemyBpMap.get(enemy.blueprintId);
    if (enemyBp && enemyBp.contactDamage > 0) {
      damagePlayer(next, enemyBp.contactDamage, enemy.x + enemy.width / 2, enemy.id, events);
    }
  }
}
