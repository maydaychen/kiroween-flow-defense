import type { ActionPlayerState } from "@kiroween/flow-defense-core";

/** Longest frame the camera integrates in one step (matches the game loop cap). */
const CAMERA_MAX_DT_MS = 250;

export interface CameraState {
  x: number;
  y: number;
  viewWidth: number;
  viewHeight: number;
  scale: number;
}

/** Native device pixel ratio for the main canvas (fractional ratios kept); anything not finite and > 0 becomes 1. */
export function effectiveDpr(v: number): number {
  return typeof v === "number" && Number.isFinite(v) && v > 0 ? v : 1;
}

/** Highest resolution an offscreen cache is rasterized at; the main canvas keeps the native ratio. */
export const CACHE_DPR_MAX = 2;

/**
 * Offscreen cache resolution: `effectiveDpr(v)` capped at `CACHE_DPR_MAX`. The current Bastion offscreen surfaces
 * (1x3 scanline tile, fixed-edge flash sprites) are DPR-independent; any future DPR-scaled cache must use this.
 */
export function cacheDpr(v: number): number {
  return Math.min(effectiveDpr(v), CACHE_DPR_MAX);
}

export function backingSize(cssPx: number, dpr: number): number {
  const size = Math.round(cssPx * effectiveDpr(dpr));
  return Number.isFinite(size) ? size : Math.round(cssPx);
}

/** Computes responsive viewport scale and visible world dimensions for the 640px-tall platformer world. */
export function computeViewportLayout(
  canvasWidth: number,
  canvasHeight: number,
  worldHeight: number
): { scale: number; viewWidth: number; viewHeight: number } {
  if (!(canvasWidth > 0) || !(canvasHeight > 0) || !(worldHeight > 0)) {
    return { scale: 1, viewWidth: 960, viewHeight: 640 };
  }
  const scale = canvasHeight / worldHeight;
  const viewWidth = canvasWidth / scale;
  return { scale, viewWidth, viewHeight: worldHeight };
}

export const CAMERA_DEADZONE_LEFT = 0.32;
export const CAMERA_DEADZONE_RIGHT = 0.5;
export const CAMERA_INITIAL_ANCHOR = 0.4;
export const CAMERA_FOLLOW_RATE = 5.5;
export const CAMERA_SETTLE_EPSILON = 0.1;
/** Facing look-ahead as a fraction of the view width, eased in slowly so quick turnarounds never whip the view. */
export const CAMERA_LOOKAHEAD_RATIO = 0.06;
export const CAMERA_LOOKAHEAD_RATE = 2.5;
/** Faster horizontal follow while the Edge CDN dash is active. */
export const CAMERA_DASH_FOLLOW_RATE = 10.5;
/** Pull toward the player/boss midpoint while an engaged boss is within ~1.1 view widths. */
export const CAMERA_BOSS_WEIGHT = 0.35;
export const CAMERA_BOSS_RANGE = 1.1;
export const CAMERA_BOSS_FADE = 0.5;

/** Frame-rate-independent exponential smoothing factor for horizontal camera follow. */
export function cameraAlpha(dtMs: number, rate = CAMERA_FOLLOW_RATE): number {
  if (!Number.isFinite(dtMs) || dtMs <= 0 || !Number.isFinite(rate) || rate <= 0) return 0;
  return 1 - Math.exp(-(Math.min(dtMs, CAMERA_MAX_DT_MS) / 1000) * rate);
}

/**
 * Tracks the player horizontally with a focus deadzone and clamps the viewport inside world bounds.
 * `focusOffsetX` shifts the tracked point (facing look-ahead, boss framing) without moving the player.
 */
export function computeCamera(
  player: Pick<ActionPlayerState, "x" | "y" | "width" | "height" | "facing">,
  worldWidth: number,
  worldHeight: number,
  viewWidth: number,
  viewHeight: number,
  prevX?: number,
  smoothing = 1,
  focusOffsetX = 0
): CameraState {
  const vw = Math.max(1, Math.min(worldWidth, viewWidth));
  const vh = Math.max(1, Math.min(worldHeight, viewHeight));
  const maxX = Math.max(0, worldWidth - vw);
  const centerX = player.x + player.width / 2 + (Number.isFinite(focusOffsetX) ? focusOffsetX : 0);
  let nextX: number;
  if (prevX === undefined || !Number.isFinite(prevX)) {
    nextX = Math.max(0, Math.min(maxX, centerX - vw * CAMERA_INITIAL_ANCHOR));
  } else {
    const clampedPrevX = Math.max(0, Math.min(maxX, prevX));
    const deadLeft = clampedPrevX + vw * CAMERA_DEADZONE_LEFT;
    const deadRight = clampedPrevX + vw * CAMERA_DEADZONE_RIGHT;
    const targetX =
      centerX > deadRight
        ? centerX - vw * CAMERA_DEADZONE_RIGHT
        : centerX < deadLeft
          ? centerX - vw * CAMERA_DEADZONE_LEFT
          : clampedPrevX;
    const clampedTargetX = Math.max(0, Math.min(maxX, targetX));
    const diff = clampedTargetX - clampedPrevX;
    const alpha = Number.isFinite(smoothing) ? Math.min(1, Math.max(0, smoothing)) : 1;
    nextX =
      Math.abs(diff) <= CAMERA_SETTLE_EPSILON
        ? clampedTargetX
        : Math.max(0, Math.min(maxX, clampedPrevX + diff * alpha));
  }
  const targetY = player.y + player.height / 2 - vh * 0.55;
  const maxY = Math.max(0, worldHeight - vh);
  const nextY = Math.max(0, Math.min(maxY, targetY));
  return { x: nextX, y: nextY, viewWidth: vw, viewHeight: vh, scale: 1 };
}

/** Persistent camera smoothing state owned by the renderer. */
export interface CameraRig {
  x: number | undefined;
  lookAhead: number;
}

export interface CameraFrameInput {
  player: Pick<ActionPlayerState, "x" | "y" | "width" | "height" | "facing" | "dashRemainingMs">;
  worldWidth: number;
  worldHeight: number;
  viewWidth: number;
  viewHeight: number;
  dtMs: number;
  reducedMotion: boolean;
  /** Live boss hitbox when the boss fight is engaged, else null. */
  boss: { x: number; width: number } | null;
}

export function createCameraRig(): CameraRig {
  return { x: undefined, lookAhead: 0 };
}

/** Boss framing weight: full inside ~0.6 view widths, fading to 0 at `CAMERA_BOSS_RANGE` view widths. */
export function bossFramingWeight(distance: number, viewWidth: number): number {
  if (!(viewWidth > 0) || !Number.isFinite(distance)) return 0;
  const fade = Math.min(1, Math.max(0, (CAMERA_BOSS_RANGE * viewWidth - Math.abs(distance)) / (CAMERA_BOSS_FADE * viewWidth)));
  return CAMERA_BOSS_WEIGHT * fade;
}

/**
 * Advances the rig one frame: slow facing look-ahead, faster follow while dashing,
 * and gentle player/boss midpoint framing. Reduced motion snaps to the plain deadzone camera.
 */
export function stepCameraRig(rig: CameraRig, f: CameraFrameInput): CameraState {
  const vw = Math.max(1, Math.min(f.worldWidth, f.viewWidth));
  let offset = 0;
  let smoothing = 1;
  if (f.reducedMotion) {
    rig.lookAhead = 0;
  } else {
    const lookTarget = f.player.facing * CAMERA_LOOKAHEAD_RATIO * vw;
    rig.lookAhead = rig.x === undefined ? lookTarget : rig.lookAhead + (lookTarget - rig.lookAhead) * cameraAlpha(f.dtMs, CAMERA_LOOKAHEAD_RATE);
    offset = rig.lookAhead;
    if (f.boss) {
      const playerCx = f.player.x + f.player.width / 2;
      const bossCx = f.boss.x + f.boss.width / 2;
      offset += ((bossCx - playerCx) / 2) * bossFramingWeight(bossCx - playerCx, vw);
    }
    smoothing = cameraAlpha(f.dtMs, f.player.dashRemainingMs > 0 ? CAMERA_DASH_FOLLOW_RATE : CAMERA_FOLLOW_RATE);
  }
  const cam = computeCamera(f.player, f.worldWidth, f.worldHeight, f.viewWidth, f.viewHeight, rig.x, smoothing, offset);
  rig.x = cam.x;
  return cam;
}
