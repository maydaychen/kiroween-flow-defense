import type { ActionEvent, ActionPhysicsBlueprint, ActionPlayerState, ActionState, PlatformRect } from "./action-types.js";

export const PLAYER_WIDTH = 34;
export const PLAYER_HEIGHT = 44;
/** Upper bound of one fixed physics substep; validators use it for the anti-tunneling fall-speed bound. */
export const MAX_ACTION_SUBSTEP_MS = 16;
export const INVULN_DURATION_MS = 900;
/** Movement input is ignored for this long after a hurt knockback. */
export const KNOCKBACK_LOCK_MS = 140;
export const DEFAULT_PIT_FALL_DAMAGE = 25;
export const DEFAULT_JUMP_CUT_GRAVITY_SCALE = 1.55;
export const DEFAULT_FALL_GRAVITY_SCALE = 1;
export const APEX_HANG_GRAVITY_SCALE = 0.6;
export const PIT_RESPAWN_INVULN_MS = 1200;
/** Horizontal inset kept between a recorded safe point and the platform edge. */
const SAFE_EDGE_INSET = 24;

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

/** Gravity multiplier for the current airborne state (jump cut, apex hang, or fall). */
export function getGravityScale(physics: ActionPhysicsBlueprint, p: ActionPlayerState, jumpHeld: boolean): number {
  if (!jumpHeld && p.vy < 0) return physics.jumpCutGravityScale ?? DEFAULT_JUMP_CUT_GRAVITY_SCALE;
  const apex = physics.apexHangThreshold ?? 0;
  if (!p.grounded && apex > 0 && Math.abs(p.vy) < apex) return APEX_HANG_GRAVITY_SCALE;
  if (p.vy > 0) return physics.fallGravityScale ?? DEFAULT_FALL_GRAVITY_SCALE;
  return 1;
}

/**
 * Records a respawn point on `plat`, inset from both edges (or centered when the platform is narrow).
 * The full hitbox must be clear of every platform; otherwise the current standing spot is tried, and
 * when neither is clean the previous safe point is kept so a respawn never lands inside a wall.
 */
function recordSafePoint(p: ActionPlayerState, plat: PlatformRect, platforms: PlatformRect[], worldWidth: number): void {
  const clampX = (x: number): number => Math.max(0, Math.min(worldWidth - p.width, x));
  const minX = plat.x + SAFE_EDGE_INSET;
  const maxX = plat.x + plat.width - p.width - SAFE_EDGE_INSET;
  const inset = maxX >= minX ? Math.max(minX, Math.min(maxX, p.x)) : plat.x + (plat.width - p.width) / 2;
  const y = plat.y - p.height;
  const isClear = (x: number): boolean =>
    !platforms.some((o) => rectsOverlap(x, y, p.width, p.height, o.x, o.y, o.width, o.height));
  for (const x of [clampX(inset), clampX(p.x)]) {
    if (isClear(x)) {
      p.lastSafeX = x;
      p.lastSafeY = y;
      return;
    }
  }
}

/** Applies pit damage, then either respawns at the last safe point or ends the run with `pit_fall`. */
function handlePitFall(next: ActionState, events: ActionEvent[]): void {
  const { physics } = next.blueprint;
  const p = next.player;
  const lost = Math.min(next.integrity, physics.pitFallDamage ?? DEFAULT_PIT_FALL_DAMAGE);
  next.integrity = Math.max(0, next.integrity - lost);
  events.push({ type: "player_damaged", damage: lost, integrityRemaining: next.integrity, source: "pit" });
  if (next.integrity <= 0) {
    next.phase = "defeat";
    events.push({ type: "defeat", reason: "pit_fall" });
    return;
  }
  p.x = p.lastSafeX;
  p.y = p.lastSafeY;
  p.vx = 0;
  p.vy = 0;
  p.grounded = false;
  p.coyoteRemainingMs = physics.coyoteMs;
  p.jumpsUsed = 0;
  p.jumpBufferRemainingMs = 0;
  p.dashRemainingMs = 0;
  p.knockbackRemainingMs = 0;
  p.invulnRemainingMs = Math.max(p.invulnRemainingMs, PIT_RESPAWN_INVULN_MS);
}

/** Advances player movement, jumping, and platform collisions; returns the hitbox bottom before vertical motion. */
export function stepPlayerPhysics(
  next: ActionState,
  subDt: number,
  events: ActionEvent[]
): number {
  const { physics, platforms } = next.blueprint;
  const p = next.player;
  const dtSec = subDt / 1000;

  p.invulnRemainingMs = Math.max(0, p.invulnRemainingMs - subDt);
  p.knockbackRemainingMs = Math.max(0, p.knockbackRemainingMs - subDt);
  p.shieldRemainingMs = Math.max(0, p.shieldRemainingMs - subDt);
  p.dashRemainingMs = Math.max(0, p.dashRemainingMs - subDt);
  p.novaRemainingMs = Math.max(0, p.novaRemainingMs - subDt);
  p.jumpBufferRemainingMs = Math.max(0, p.jumpBufferRemainingMs - subDt);
  p.coyoteRemainingMs = p.grounded ? physics.coyoteMs : Math.max(0, p.coyoteRemainingMs - subDt);

  if (p.dashRemainingMs > 0) {
    p.vx = p.facing * physics.moveSpeed * 2.2;
  } else if (p.knockbackRemainingMs <= 0) {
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

  const gravScale = getGravityScale(physics, p, next.input.jumpHeld);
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
      recordSafePoint(p, plat, platforms, physics.worldWidth);
      if (!wasGrounded) {
        events.push({ type: "player_landed", x: p.x, y: p.y });
      }
    }
  }

  if (p.y > physics.worldHeight + 32) {
    handlePitFall(next, events);
  }

  return prevBottom;
}
