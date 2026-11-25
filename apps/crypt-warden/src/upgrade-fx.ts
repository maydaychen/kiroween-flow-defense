import { COLORS, FONTS, rgba } from "./theme";

type Ctx = CanvasRenderingContext2D;

/** Lifetime of one upgrade burst, in ms. */
export const UPGRADE_FX_MS = 700;

const GOLD = "#f5c84c";
const GOLD_LIGHT = "#ffd166";
const GOLD_WHITE = "#fff4cc";
const PARTICLES = 12;
/** Vertical squash that turns circles into ground-plane ellipses. */
const GROUND = 0.42;

export interface UpgradeBurst {
  nodeId: string;
  x: number;
  y: number;
  blueprintId: string;
  level: number;
  /** Blueprint `maxLevel`; the burst shows MAX only at this level (default 3). */
  maxLevel?: number;
  bornMs: number;
}

function clamp01(v: number): number {
  return Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0;
}

function easeOut(t: number): number {
  return 1 - (1 - t) ** 3;
}

/** Sprite scale per evolution tier: Lv.1 = 1, Lv.2 = 1.07, Lv.3+ = 1.14. */
export function nodeTierScale(level: number): number {
  return level >= 3 ? 1.14 : level === 2 ? 1.07 : 1;
}

/**
 * Squash-and-pop envelope over `progress` in [0, 1]: crouch (0 to 0.16), overshoot pop (to 0.52),
 * damped settle back to 1. `glow` peaks at 1 near 0.2 and eases to 0. Continuous and finite everywhere.
 */
export function upgradePopTransform(
  progress: number,
  reducedMotion: boolean
): { scaleX: number; scaleY: number; glow: number } {
  const p = clamp01(progress);
  if (reducedMotion) return { scaleX: 1, scaleY: 1, glow: 1 - p };
  let scaleX: number;
  let scaleY: number;
  if (p < 0.16) {
    const k = Math.sin((p / 0.16) * (Math.PI / 2));
    scaleX = 1 + 0.08 * k;
    scaleY = 1 - 0.12 * k;
  } else if (p < 0.52) {
    const k = Math.sin(((p - 0.16) / 0.36) * (Math.PI / 2));
    scaleX = 1.08 + 0.12 * k;
    scaleY = 0.88 + 0.4 * k;
  } else {
    const u = (p - 0.52) / 0.48;
    const w = (1 - u) * (1 - u) * Math.cos(u * Math.PI * 1.5);
    scaleX = 1 + 0.2 * w;
    scaleY = 1 + 0.28 * w;
  }
  const glow = p < 0.2 ? Math.sin((p / 0.2) * (Math.PI / 2)) : (1 - (p - 0.2) / 0.8) ** 2;
  return { scaleX, scaleY, glow };
}

function segmentedRing(ctx: Ctx, r: number, count: number, fill: number, angle: number): void {
  const step = (Math.PI * 2) / count;
  ctx.beginPath();
  for (let i = 0; i < count; i += 1) {
    const a = angle + i * step;
    ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
    ctx.arc(0, 0, r, a, a + step * fill);
  }
  ctx.stroke();
}

function diamond(ctx: Ctx, x: number, y: number, r: number): void {
  ctx.beginPath();
  ctx.moveTo(x, y - r);
  ctx.lineTo(x + r * 0.7, y);
  ctx.lineTo(x, y + r);
  ctx.lineTo(x - r * 0.7, y);
  ctx.closePath();
  ctx.fill();
}

/** Arcane ring under an evolved tower: Lv.2 dashed amber sigil ring, Lv.3 gilded double halo with motes. */
export function drawTierPrestigeBase(
  ctx: Ctx,
  cx: number,
  cy: number,
  size: number,
  level: number,
  color: string,
  tMs: number,
  reducedMotion: boolean
): void {
  if (level <= 1) return;
  const spin = reducedMotion ? 0 : tMs / 2600;
  const r = size * 0.46;
  ctx.save();
  ctx.translate(cx, cy + 0.28 * size);
  ctx.save();
  ctx.scale(1, GROUND);
  ctx.lineCap = "round";
  if (level === 2) {
    ctx.lineWidth = Math.max(1.5, size * 0.035);
    ctx.strokeStyle = rgba(GOLD, 0.8);
    segmentedRing(ctx, r, 10, 0.55, spin);
    ctx.lineWidth = 1;
    ctx.strokeStyle = rgba(color, 0.45);
    segmentedRing(ctx, r * 0.82, 1, 1, 0);
  } else {
    ctx.beginPath();
    ctx.arc(0, 0, r * 1.1, 0, Math.PI * 2);
    ctx.fillStyle = rgba(GOLD, 0.14);
    ctx.fill();
    ctx.lineWidth = Math.max(2, size * 0.045);
    ctx.strokeStyle = rgba(GOLD_LIGHT, 0.9);
    segmentedRing(ctx, r * 1.08, 1, 1, 0);
    ctx.lineWidth = 1.2;
    ctx.strokeStyle = rgba(GOLD, 0.75);
    segmentedRing(ctx, r * 0.92, 1, 1, 0);
    ctx.lineWidth = Math.max(1.5, size * 0.03);
    ctx.strokeStyle = rgba(color, 0.8);
    segmentedRing(ctx, r * 0.78, 12, 0.4, -spin * 1.4);
    ctx.strokeStyle = rgba(GOLD_LIGHT, 0.7);
    segmentedRing(ctx, r * 0.64, 8, 0.5, spin * 1.1);
  }
  ctx.restore();
  if (level >= 3) {
    for (let i = 0; i < 4; i += 1) {
      const a = spin * 2.2 + (i * Math.PI) / 2;
      const x = Math.cos(a) * r * 1.08;
      const y = Math.sin(a) * r * 1.08 * GROUND;
      ctx.fillStyle = rgba(GOLD_LIGHT, 0.3);
      diamond(ctx, x, y, size * 0.085);
      ctx.fillStyle = GOLD_WHITE;
      diamond(ctx, x, y, size * 0.045);
    }
  }
  ctx.restore();
}

function ember(ctx: Ctx, x: number, y: number, r: number, fill: string): void {
  ctx.beginPath();
  for (let i = 0; i < 8; i += 1) {
    const a = -Math.PI / 2 + (i * Math.PI) / 4;
    const rr = i % 2 === 0 ? r : r * 0.35;
    if (i === 0) ctx.moveTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
    else ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
  }
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
}

/** Radiant pillar, double shockwave, rising arcane embers and a floating level label at (cx, cy). */
export function drawUpgradeBurst(
  ctx: Ctx,
  cx: number,
  cy: number,
  size: number,
  level: number,
  color: string,
  progress: number,
  reducedMotion: boolean,
  maxLevel = 3,
  canvasWidth?: number,
  canvasHeight?: number
): void {
  const p = clamp01(progress);
  if (p >= 1) return;
  const max = level >= maxLevel;
  const fade = (1 - p) ** 1.3 * Math.min(1, p / 0.06);
  ctx.save();
  ctx.translate(cx, cy);
  ctx.globalCompositeOperation = "lighter";
  const bottom = 0.4 * size;
  const top = bottom - 1.7 * size;
  const w = size * (reducedMotion ? 0.38 : 0.5 - 0.22 * p);
  const beam = ctx.createLinearGradient(0, bottom, 0, top);
  beam.addColorStop(0, rgba(color, 0.55 * fade));
  beam.addColorStop(0.55, rgba(GOLD, 0.28 * fade));
  beam.addColorStop(1, rgba(GOLD, 0));
  ctx.fillStyle = beam;
  ctx.fillRect(-w / 2, top, w, bottom - top);
  const core = ctx.createLinearGradient(0, bottom, 0, top);
  core.addColorStop(0, rgba(max ? GOLD_WHITE : GOLD_LIGHT, (max ? 0.9 : 0.6) * fade));
  core.addColorStop(1, rgba(GOLD_WHITE, 0));
  ctx.fillStyle = core;
  ctx.fillRect(-w * 0.17, top, w * 0.34, bottom - top);
  const e = reducedMotion ? 0.6 : easeOut(p);
  const q = Math.min(1, p * 1.5);
  const ei = reducedMotion ? 0.6 : easeOut(q);
  const ro = size * (0.3 + 0.9 * e);
  const ri = size * (0.2 + 0.6 * ei);
  ctx.lineWidth = reducedMotion ? 3 : 1 + 3.5 * (1 - p);
  ctx.strokeStyle = rgba(color, 0.9 * (1 - p));
  ctx.beginPath();
  ctx.ellipse(0, 0.3 * size, ro, ro * GROUND, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.lineWidth = reducedMotion ? 2.5 : 1 + 2.5 * (1 - q);
  ctx.strokeStyle = rgba(max ? GOLD_WHITE : GOLD_LIGHT, 0.95 * (1 - (reducedMotion ? p : q)));
  ctx.beginPath();
  ctx.ellipse(0, 0.3 * size, ri, ri * GROUND, 0, 0, Math.PI * 2);
  ctx.stroke();
  if (!reducedMotion) {
    for (let i = 0; i < PARTICLES; i += 1) {
      const t = clamp01((p - (i % 4) * 0.06) / 0.76);
      if (t <= 0) continue;
      const x = (((i * 5) % PARTICLES) / (PARTICLES - 1) - 0.5) * 0.9 * size + Math.sin(t * 6 + i) * 0.06 * size;
      const y = 0.35 * size - t * size * (0.9 + (i % 3) * 0.25);
      ctx.globalAlpha = 1 - t;
      ember(ctx, x, y, size * (max ? 0.075 : 0.06) * (1 - 0.4 * t), i % 2 === 0 ? GOLD_LIGHT : color);
    }
    ctx.globalAlpha = 1;
  }
  ctx.globalCompositeOperation = "source-over";
  const text = max ? `LV.${level} MAX!` : `LV.${level} \u2191`;
  const alpha = Math.min(1, p / 0.08) * (p > 0.75 ? 1 - (p - 0.75) / 0.25 : 1);
  const fontPx = Math.max(11, Math.round(size * 0.3));
  ctx.font = `700 ${fontPx}px ${FONTS.telemetry}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  // Float above the unit; flip below it when the label would leave the top of the canvas (row y = 0).
  const upY = -0.55 * size - (reducedMotion ? 0.3 : easeOut(p) * 0.5) * size;
  let ty = upY;
  if (canvasHeight !== undefined && cy + upY - fontPx * 0.7 < 6) {
    const downY = 0.62 * size + (reducedMotion ? 0.15 : easeOut(p) * 0.25) * size;
    ty = Math.min(downY, canvasHeight - fontPx * 0.7 - cy);
  }
  let tx = 0;
  if (canvasWidth !== undefined) {
    const half = ctx.measureText(text).width / 2 + 4;
    tx = Math.max(half + 2 - cx, Math.min(tx, canvasWidth - half - 2 - cx));
  }
  ctx.lineJoin = "round";
  ctx.lineWidth = 4;
  ctx.strokeStyle = rgba(COLORS.bgCanvas, 0.95 * alpha);
  ctx.strokeText(text, tx, ty);
  ctx.fillStyle = rgba(max ? GOLD_LIGHT : COLORS.textParchment, alpha);
  ctx.fillText(text, tx, ty);
  ctx.restore();
}

/** Level badge at the plinth corner: Lv.1 stone, upgraded levels gilded trim, max level gold border, gold numeral and a star crown. */
export function drawLevelBadge(ctx: Ctx, u: number, color: string, level: number, maxLevel = 3): void {
  if (level <= 0) return;
  const tier = level <= 1 ? 1 : level >= maxLevel ? 3 : 2;
  const x = 0.58 * u;
  const y = 0.58 * u;
  const r = 0.3 * u;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fillStyle = COLORS.bgSurface;
  ctx.strokeStyle = tier === 3 ? GOLD_LIGHT : tier === 2 ? GOLD : color;
  ctx.lineWidth = tier === 1 ? 1.5 : 2;
  ctx.fill();
  ctx.stroke();
  if (tier >= 2) {
    ctx.beginPath();
    ctx.arc(x, y, Math.max(1, r - 2.5), 0, Math.PI * 2);
    ctx.strokeStyle = rgba(tier === 3 ? GOLD : GOLD_LIGHT, 0.55);
    ctx.lineWidth = 1;
    ctx.stroke();
  }
  if (tier === 3) ember(ctx, x, y - r - 0.1 * u, 0.16 * u, GOLD_LIGHT);
  ctx.fillStyle = tier === 3 ? GOLD_LIGHT : COLORS.textParchment;
  ctx.font = `700 ${Math.max(9, 0.36 * u)}px ${FONTS.telemetry}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(String(level), x, y + 0.02 * u);
}
