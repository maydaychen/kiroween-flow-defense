import { TURRET_WINDUP_MS, type ActionEvent, type ActiveActionEnemy } from "@kiroween/flow-defense-core";
import type { CameraState } from "./camera";
import { COLORS, rgba, threatColor } from "./theme";

/* ------------------------------------------------------------------ */
/* Hit-stop (consumed by game.ts before the next simulation step)      */
/* ------------------------------------------------------------------ */

export const HIT_STOP_MS = 55;
/** Minimum gap between boss-hit freezes so a homing volley never stutters the whole fight. */
export const HIT_STOP_BOSS_GAP_MS = 200;

export type HitStopCause = "stomp" | "boss" | null;

/** Returns why a batch of step events should freeze the next frame: a head stomp wins over a boss hit. */
export function hitStopCause(events: readonly ActionEvent[], bossTypeIds: ReadonlySet<string>): HitStopCause {
  let cause: HitStopCause = null;
  for (const e of events) {
    if (e.type === "enemy_hit" && e.source === "stomp") return "stomp";
    if ((e.type === "enemy_hit" && bossTypeIds.has(e.blueprintId)) || (e.type === "enemy_defeated" && e.isBoss)) cause = "boss";
  }
  return cause;
}

/* ------------------------------------------------------------------ */
/* Damage numbers                                                      */
/* ------------------------------------------------------------------ */

export interface HitPopupSpec {
  text: string;
  color: "good" | "warn" | "bad";
  size: "sm" | "md";
}

/** Every hit shows its damage; stomp / weak / resist keep a highlighted label at the normal size. */
export function hitPopup(e: Extract<ActionEvent, { type: "enemy_hit" }>): HitPopupSpec {
  const dmg = Math.round(e.damage);
  if (e.source === "stomp") return { text: `STOMP! -${dmg}`, color: "good", size: "md" };
  if (e.effectiveness === "weak") return { text: `WEAK! -${dmg}`, color: "good", size: "md" };
  if (e.effectiveness === "resist") return { text: `RESIST -${dmg}`, color: "warn", size: "md" };
  return { text: `-${dmg}`, color: "warn", size: "sm" };
}

/* ------------------------------------------------------------------ */
/* Presentation-only shake, debris, and landing squash                 */
/* ------------------------------------------------------------------ */

export const SHAKE_MS = 120;
export const SHAKE_HURT_PX = 6;
export const SHAKE_HIT_PX = 4;
export const DEBRIS_MS = 650;
export const DEBRIS_COUNT = 12;
export const LAND_SQUASH_MS = 100;

interface Debris {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  bornMs: number;
}

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i += 1) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

/** Small deterministic PRNG so debris looks the same on every replay of the same defeat. */
function prng(seed: number): () => number {
  let s = seed || 1;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return ((s >>> 0) % 10000) / 10000;
  };
}

/** Squash/stretch scale for the first `LAND_SQUASH_MS` after touchdown (wide-and-short, easing back to 1). */
export function landSquash(ageMs: number, reducedMotion: boolean): { sx: number; sy: number } {
  if (reducedMotion || !Number.isFinite(ageMs) || ageMs < 0 || ageMs >= LAND_SQUASH_MS) return { sx: 1, sy: 1 };
  const k = Math.sin((1 - ageMs / LAND_SQUASH_MS) * (Math.PI / 2));
  return { sx: 1 + 0.14 * k, sy: 1 - 0.16 * k };
}

export interface CombatFx {
  observe(events: readonly ActionEvent[], nowMs: number, reducedMotion: boolean): void;
  /** Canvas-only offset in world units; never feeds back into the camera. */
  shakeOffset(nowMs: number, reducedMotion: boolean): { x: number; y: number };
  /** Milliseconds since the last `player_landed`, or Infinity. */
  landAgeMs(nowMs: number): number;
  drawDebris(ctx: CanvasRenderingContext2D, cam: CameraState, nowMs: number): void;
  reset(): void;
}

export function createCombatFx(bossTypeIds: ReadonlySet<string>): CombatFx {
  const debris: Debris[] = [];
  let shakeAmp = 0;
  let shakeBornMs = -Infinity;
  let landedAtMs = -Infinity;

  const kick = (amp: number, nowMs: number): void => {
    const live = nowMs - shakeBornMs < SHAKE_MS ? shakeAmp * (1 - (nowMs - shakeBornMs) / SHAKE_MS) : 0;
    shakeAmp = Math.max(amp, live);
    shakeBornMs = nowMs;
  };

  return {
    observe(events, nowMs, reducedMotion) {
      for (const e of events) {
        if (e.type === "player_landed") landedAtMs = nowMs;
        else if (e.type === "player_damaged") kick(SHAKE_HURT_PX, nowMs);
        else if (e.type === "enemy_hit" && (e.source === "stomp" || bossTypeIds.has(e.blueprintId))) kick(SHAKE_HIT_PX, nowMs);
        else if (e.type === "enemy_defeated") {
          if (e.isBoss) kick(SHAKE_HURT_PX, nowMs);
          if (reducedMotion) continue;
          const rand = prng(hash(e.enemyId));
          const color = threatColor(e.blueprintId);
          const count = e.isBoss ? DEBRIS_COUNT * 2 : DEBRIS_COUNT;
          for (let i = 0; i < count; i += 1) {
            const a = (i / count) * Math.PI * 2 + rand() * 0.6;
            const speed = 90 + rand() * 170;
            debris.push({
              x: e.x,
              y: e.y,
              vx: Math.cos(a) * speed,
              vy: Math.sin(a) * speed - 160,
              size: 3 + Math.round(rand() * 3),
              color: i % 3 === 0 ? COLORS.textPhosphor : color,
              bornMs: nowMs
            });
          }
        }
      }
      for (let i = debris.length - 1; i >= 0; i -= 1) {
        const d = debris[i];
        if (d && nowMs - d.bornMs >= DEBRIS_MS) debris.splice(i, 1);
      }
    },
    shakeOffset(nowMs, reducedMotion) {
      const age = nowMs - shakeBornMs;
      if (reducedMotion || !(age >= 0) || age >= SHAKE_MS || shakeAmp <= 0) return { x: 0, y: 0 };
      const amp = shakeAmp * (1 - age / SHAKE_MS);
      return { x: Math.sin(age * 0.21) * amp, y: Math.cos(age * 0.17) * amp * 0.6 };
    },
    landAgeMs(nowMs) {
      return nowMs - landedAtMs;
    },
    drawDebris(ctx, cam, nowMs) {
      if (debris.length === 0) return;
      ctx.save();
      for (const d of debris) {
        const t = (nowMs - d.bornMs) / 1000;
        const life = t / (DEBRIS_MS / 1000);
        if (life < 0 || life >= 1) continue;
        const x = d.x + d.vx * t - cam.x;
        const y = d.y + d.vy * t + 0.5 * 900 * t * t - cam.y;
        ctx.globalAlpha = 1 - life;
        ctx.fillStyle = d.color;
        ctx.fillRect(Math.round(x), Math.round(y), d.size, d.size);
      }
      ctx.restore();
    },
    reset() {
      debris.length = 0;
      shakeAmp = 0;
      shakeBornMs = -Infinity;
      landedAtMs = -Infinity;
    }
  };
}

/* ------------------------------------------------------------------ */
/* SQLi Payload turret windup telegraph                                */
/* ------------------------------------------------------------------ */

/** Charge progress in [0, 1) while a turret is winding up, else null. */
export function windupProgress(enemy: Pick<ActiveActionEnemy, "behavior" | "windupRemainingMs">): number | null {
  if (enemy.behavior !== "turret" || !(enemy.windupRemainingMs > 0)) return null;
  return Math.min(1, Math.max(0, 1 - enemy.windupRemainingMs / TURRET_WINDUP_MS));
}

/** Draws a shrinking, brightening charge ring plus crosshair at the turret muzzle during its 350ms windup. */
export function drawTurretWindup(ctx: CanvasRenderingContext2D, enemy: ActiveActionEnemy, cam: CameraState): void {
  const p = windupProgress(enemy);
  if (p === null) return;
  const mx = enemy.x + enemy.width / 2 + enemy.facing * enemy.width * 0.3 - cam.x;
  const my = enemy.y + enemy.height * 0.4 + 7 - cam.y;
  const r = 30 - 20 * p;
  ctx.save();
  ctx.strokeStyle = rgba(COLORS.dangerSla, 0.35 + 0.6 * p);
  ctx.lineWidth = 1.5 + 1.5 * p;
  ctx.beginPath();
  ctx.arc(mx, my, r, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = rgba("#fbcfe8", 0.15 + 0.55 * p);
  ctx.beginPath();
  ctx.arc(mx, my, 3 + 4 * p, 0, Math.PI * 2);
  ctx.fill();
  const arm = r + 6;
  ctx.beginPath();
  ctx.moveTo(mx - arm, my);
  ctx.lineTo(mx - r + 4, my);
  ctx.moveTo(mx + r - 4, my);
  ctx.lineTo(mx + arm, my);
  ctx.moveTo(mx, my - arm);
  ctx.lineTo(mx, my - r + 4);
  ctx.moveTo(mx, my + r - 4);
  ctx.lineTo(mx, my + arm);
  ctx.stroke();
  ctx.restore();
}
