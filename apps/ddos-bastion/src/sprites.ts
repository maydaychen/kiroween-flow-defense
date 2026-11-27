import { getFlashSprite } from "./flash-cache";
import type { ActionPlayerState } from "@kiroween/flow-defense-core";
import {
  getBlockedSprite,
  getBrandSprite,
  getCoreSprite,
  getNodeSprite,
  getThreatSprite
} from "./sprite-assets";
import { landSquash } from "./combat-fx";
import { COLORS, FONTS, beamColor, protocolCode, rgba, threatColor } from "./theme";
import { drawTierPrestigeBase, nodeTierScale, upgradePopTransform } from "./upgrade-fx";

type Ctx = CanvasRenderingContext2D;

const GOLD = "#f5c84c";
const GOLD_LIGHT = "#ffd166";

export const THREAT_PERIOD_MS: Readonly<Record<string, number>> = {
  bot_scraper: 700,
  cache_stampede: 500,
  sqli_payload: 1200,
  syn_tsunami: 1600
};
const DEFAULT_PERIOD_MS = 900;

function drawShadow(ctx: Ctx, y: number, rx: number, ry: number, alpha = 0.5): void {
  ctx.beginPath();
  ctx.ellipse(0, y, rx, ry, 0, 0, Math.PI * 2);
  ctx.fillStyle = rgba(COLORS.bgCanvas, alpha);
  ctx.fill();
}

function drawAura(ctx: Ctx, y: number, radius: number, color: string, alpha: number): void {
  const glow = ctx.createRadialGradient(0, y, 0, 0, y, radius);
  glow.addColorStop(0, rgba(color, alpha));
  glow.addColorStop(1, rgba(color, 0));
  ctx.fillStyle = glow;
  ctx.fillRect(-radius, y - radius, radius * 2, radius * 2);
}

function poly(ctx: Ctx, pts: readonly (readonly [number, number])[]): void {
  ctx.beginPath();
  pts.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
  ctx.closePath();
}

function fillStroke(ctx: Ctx, fill: string, stroke: string, width = 1.5): void {
  ctx.fillStyle = fill;
  ctx.strokeStyle = stroke;
  ctx.lineWidth = width;
  ctx.fill();
  ctx.stroke();
}

/**
 * Draws the Kiro NOC spirit hero with run bob, jump stretch, landing squash, facing flip,
 * shield bubble, and damage blink. `landAgeMs` is the time since the last `player_landed` event.
 */
export function drawHero(
  ctx: Ctx,
  player: ActionPlayerState,
  cx: number,
  cy: number,
  tMs: number,
  reducedMotion: boolean,
  landAgeMs = Number.POSITIVE_INFINITY
): void {
  const blink = player.invulnRemainingMs > 0 && Math.floor(player.invulnRemainingMs / 75) % 2 === 1;
  ctx.save();
  ctx.translate(cx, cy);
  if (blink) ctx.globalAlpha = 0.42;

  const moving = Math.abs(player.vx) > 20;
  const bob = !reducedMotion && player.grounded && moving ? Math.abs(Math.sin(tMs / 85)) * -4 : 0;
  const stretchY = reducedMotion || player.grounded ? 1 : player.vy < 0 ? 1.12 : 0.92;
  const stretchX = 2 - stretchY;

  if (player.grounded) drawShadow(ctx, player.height * 0.5, 16, 5, 0.5);
  drawAura(ctx, 0, 34, player.dashRemainingMs > 0 ? COLORS.accentHealthy : "#7dd3fc", 0.24);

  ctx.save();
  ctx.translate(0, bob);
  if (player.grounded) {
    // Squash around the feet so the landing compresses into the floor instead of floating.
    const sq = landSquash(landAgeMs, reducedMotion);
    const feet = player.height * 0.5;
    ctx.translate(0, feet);
    ctx.scale(sq.sx, sq.sy);
    ctx.translate(0, -feet);
  }
  ctx.scale(player.facing * stretchX, stretchY);
  const sprite = getBrandSprite();
  if (sprite) {
    const size = 50;
    ctx.drawImage(sprite, -size / 2, -size / 2 - 2, size, size);
  } else {
    // Crisp fallback cyber ghost silhouette.
    ctx.beginPath();
    ctx.arc(0, -6, 14, Math.PI, 0);
    ctx.lineTo(14, 14);
    ctx.lineTo(6, 10);
    ctx.lineTo(0, 16);
    ctx.lineTo(-6, 10);
    ctx.lineTo(-14, 14);
    ctx.closePath();
    fillStroke(ctx, rgba(COLORS.accentHealthy, 0.35), COLORS.accentHealthy, 2);
    ctx.fillStyle = COLORS.textPhosphor;
    ctx.fillRect(3, -10, 4, 5);
    ctx.fillRect(9, -10, 4, 5);
  }
  ctx.restore();

  if (player.shieldRemainingMs > 0) {
    const pts: [number, number][] = [];
    for (let i = 0; i < 6; i += 1) {
      const a = (Math.PI / 3) * i + (reducedMotion ? 0 : tMs / 700);
      pts.push([Math.cos(a) * 30, Math.sin(a) * 30]);
    }
    poly(ctx, pts);
    fillStroke(ctx, rgba(COLORS.accentHealthy, 0.14), rgba(COLORS.accentHealthy, 0.9), 2);
  }
  ctx.restore();
}

/** Draws a collectible Compute cache shard / SLA heal node. */
export function drawPickup(
  ctx: Ctx,
  cx: number,
  cy: number,
  value: number,
  heal: number,
  tMs: number,
  reducedMotion: boolean
): void {
  const floatY = reducedMotion ? 0 : Math.sin(tMs / 240 + cx * 0.03) * 4;
  const color = heal > 0 ? "#34d399" : COLORS.accentWaf;
  ctx.save();
  ctx.translate(cx, cy + floatY);
  drawAura(ctx, 0, 22, color, 0.28);
  poly(ctx, [[0, -11], [10, 0], [0, 11], [-10, 0]]);
  fillStroke(ctx, rgba(color, 0.35), color, 1.8);
  ctx.fillStyle = COLORS.textPhosphor;
  ctx.font = `700 9px ${FONTS.telemetry}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(heal > 0 ? "+" : String(value), 0, 0.5);
  ctx.restore();
}

function drawLevelBadge(ctx: Ctx, u: number, color: string, level: number, maxLevel = 3): void {
  if (level <= 0) return;
  const tier = level <= 1 ? 1 : level >= maxLevel ? 3 : 2;
  const r = Math.max(5, 0.28 * u);
  const x = 0.92 * u;
  const y = -0.92 * u + r * 0.4;
  ctx.beginPath();
  ctx.rect(x - r, y - r, r * 2, r * 2);
  fillStroke(ctx, COLORS.bgSurface, tier === 3 ? GOLD_LIGHT : tier === 2 ? GOLD : color, tier === 1 ? 1 : 2);
  ctx.fillStyle = tier === 3 ? GOLD_LIGHT : COLORS.textPhosphor;
  ctx.font = `700 ${Math.max(9, 0.36 * u)}px ${FONTS.telemetry}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(String(level), x, y + 1);
}

/** Draws an evolved skill/service sprite projection (used for HUD thumbnails, drone projections, and upgrade showcases). */
export function drawNode(
  ctx: Ctx,
  blueprintId: string,
  cx: number,
  cy: number,
  size: number,
  level: number,
  tMs: number,
  upgradeProgress?: number,
  reducedMotion = false,
  maxLevel = 3
): void {
  const u = size / 2;
  const color = beamColor(blueprintId);
  ctx.save();
  ctx.translate(cx, cy);
  const sprite = getNodeSprite(blueprintId, level);
  const pop = upgradeProgress === undefined ? null : upgradePopTransform(upgradeProgress, reducedMotion);
  ctx.save();
  if (pop) {
    ctx.translate(0, 0.36 * size);
    ctx.scale(pop.scaleX, pop.scaleY);
    ctx.translate(0, -0.36 * size);
  }
  if (level >= 2) drawTierPrestigeBase(ctx, 0, 0.08 * size, size, level, color, tMs, reducedMotion);
  if (pop) drawAura(ctx, -0.04 * size, 0.85 * size, GOLD_LIGHT, 0.55 * pop.glow);
  if (sprite) {
    drawShadow(ctx, 0.36 * size, 0.36 * size, 0.13 * size, 0.54);
    drawAura(ctx, -0.04 * size, 0.56 * size, color, 0.2);
    const drawSize = size * 1.04 * nodeTierScale(level);
    const topY = -drawSize / 2 - 0.04 * size;
    const lift = size >= 40 ? Math.max(0, 2 - (cy + topY)) : 0;
    ctx.drawImage(sprite, -drawSize / 2, topY + lift, drawSize, drawSize);
    ctx.restore();
    drawLevelBadge(ctx, u, color, level, maxLevel);
    ctx.restore();
    return;
  }
  ctx.beginPath();
  ctx.arc(0, 0, 0.72 * u, 0, Math.PI * 2);
  fillStroke(ctx, rgba(color, 0.2), color, 1.8);
  const code = protocolCode(blueprintId);
  if (code) {
    ctx.fillStyle = COLORS.textPhosphor;
    ctx.font = `700 ${Math.max(8, size * 0.22)}px ${FONTS.telemetry}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(code, 0, 0);
  }
  ctx.restore();
  drawLevelBadge(ctx, u, color, level, maxLevel);
  ctx.restore();
}

/** Draws one enemy/boss with distinct looping motion, facing flip, and aura. Returns true when `flash` used a baked white sprite. */
export function drawThreat(
  ctx: Ctx,
  blueprintId: string,
  cx: number,
  cy: number,
  size: number,
  tMs: number,
  seed: number,
  facing: 1 | -1 = -1,
  flash = false
): boolean {
  const u = size / 2;
  const period = Object.hasOwn(THREAT_PERIOD_MS, blueprintId)
    ? (THREAT_PERIOD_MS[blueprintId] ?? DEFAULT_PERIOD_MS)
    : DEFAULT_PERIOD_MS;
  const phase = ((tMs + seed * 137) % period) / period;
  const s = Math.sin(phase * Math.PI * 2);
  const c = threatColor(blueprintId);
  ctx.save();
  ctx.translate(cx, cy);
  const sprite = getThreatSprite(blueprintId);
  if (sprite) {
    const hop = Math.abs(s);
    const drawSize = blueprintId === "syn_tsunami" ? 1.14 * size : 0.96 * size;
    const offsetY = blueprintId === "syn_tsunami" ? (s * 0.05 - 0.04) * size : -hop * 0.06 * size;
    drawShadow(ctx, 0.42 * size, drawSize * 0.3, drawSize * 0.09, 0.5);
    if (blueprintId === "syn_tsunami") drawAura(ctx, offsetY, 0.68 * size, c, 0.3 + 0.08 * s);
    ctx.save();
    ctx.translate(0, offsetY);
    ctx.scale(-facing, 1);
    const lit = flash ? getFlashSprite(sprite, blueprintId) : null;
    ctx.drawImage(lit ?? sprite, -drawSize / 2, -drawSize / 2, drawSize, drawSize);
    ctx.restore();
    ctx.restore();
    return lit !== null;
  }
  ctx.beginPath();
  ctx.arc(0, 0, 0.45 * u * (1 + 0.06 * s), 0, Math.PI * 2);
  fillStroke(ctx, rgba(c, 0.4), c, 1.6);
  ctx.restore();
  return false;
}

export function drawBlocked(ctx: Ctx, cx: number, cy: number, size: number): void {
  const sprite = getBlockedSprite();
  if (sprite) ctx.drawImage(sprite, cx - size / 2, cy - size / 2, size, size);
}

export function drawCore(ctx: Ctx, cx: number, cy: number, size: number, _flash: boolean, _tMs: number): void {
  const sprite = getCoreSprite();
  if (sprite) ctx.drawImage(sprite, cx - size / 2, cy - size / 2, size, size);
}

export function drawShockRing(ctx: Ctx, cx: number, cy: number, size: number, pulse: number): void {
  const p = Math.min(1, Math.max(0, pulse));
  ctx.save();
  ctx.strokeStyle = rgba(COLORS.dangerSla, 0.85 * p);
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(cx, cy, size * (0.45 + 0.75 * (1 - p)), 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}
