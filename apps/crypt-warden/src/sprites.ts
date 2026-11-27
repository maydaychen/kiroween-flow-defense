import { getFlashSprite } from "./flash-cache";
import { getBlockedSprite, getCoreSprite, getNodeSprite, getThreatSprite } from "./sprite-assets";
import { COLORS, FIELD, rgba, threatColor, towerColor } from "./theme";
import { drawLevelBadge, drawTierPrestigeBase, nodeTierScale, upgradePopTransform } from "./upgrade-fx";

type Ctx = CanvasRenderingContext2D;

/** Looping pose period per undead type, in ms (each within 200 to 2000). */
export const THREAT_PERIOD_MS: Readonly<Record<string, number>> = {
  crypt_crawler: 500,
  mist_wraith: 1400,
  bone_juggernaut: 1100,
  necromancer_lich: 1600
};
const DEFAULT_PERIOD_MS = 900;

function drawShadow(ctx: Ctx, y: number, rx: number, ry: number, alpha = 0.48): void {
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

function plinth(ctx: Ctx, u: number): void {
  poly(ctx, [[-0.78 * u, 0.82 * u], [-0.62 * u, 0.58 * u], [0.62 * u, 0.58 * u], [0.78 * u, 0.82 * u]]);
  fillStroke(ctx, FIELD.stone, COLORS.borderStone, 1);
}

/** Draws one tower with its level badge. Four pairwise-distinct silhouettes plus a generic fallback. */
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
  const color = towerColor(blueprintId);
  ctx.save();
  ctx.translate(cx, cy);
  const sprite = getNodeSprite(blueprintId, level);
  const pop = upgradeProgress === undefined ? null : upgradePopTransform(upgradeProgress, reducedMotion);
  ctx.save();
  if (pop) {
    // Squash and pop around the plinth so the base stays planted.
    ctx.translate(0, 0.36 * size);
    ctx.scale(pop.scaleX, pop.scaleY);
    ctx.translate(0, -0.36 * size);
  }
  if (level >= 2) drawTierPrestigeBase(ctx, 0, 0.08 * size, size, level, color, tMs, reducedMotion);
  if (pop) drawAura(ctx, -0.04 * size, 0.85 * size, "#ffd166", 0.55 * pop.glow);
  if (sprite) {
    drawShadow(ctx, 0.36 * size, 0.34 * size, 0.13 * size, 0.52);
    const glowAlpha =
      blueprintId === "lantern"
        ? 0.24 + 0.08 * Math.sin(tMs / 130)
        : blueprintId === "frost_obelisk"
          ? 0.18 + 0.06 * Math.sin(tMs / 320)
          : blueprintId === "alchemical_mortar"
            ? 0.2 + 0.06 * Math.sin(tMs / 240)
            : 0.16;
    drawAura(ctx, -0.04 * size, 0.54 * size, color, glowAlpha);
    const dy = blueprintId === "alchemical_mortar" ? Math.sin(tMs / 240) * 0.02 * size : 0;
    const drawSize = size * 0.98 * nodeTierScale(level);
    // Keep an enlarged evolved sprite on the top row inside the canvas (battlefield tiles only, not HUD thumbnails).
    const topY = -drawSize / 2 - 0.04 * size + dy;
    const lift = size >= 40 ? Math.max(0, 2 - (cy + topY)) : 0;
    ctx.drawImage(sprite, -drawSize / 2, topY + lift, drawSize, drawSize);
  } else {
    plinth(ctx, u);
    switch (blueprintId) {
    case "lantern": {
      ctx.fillStyle = FIELD.stone;
      ctx.fillRect(-0.07 * u, -0.05 * u, 0.14 * u, 0.65 * u);
      poly(ctx, [[-0.5 * u, -0.45 * u], [0, -0.92 * u], [0.5 * u, -0.45 * u]]);
      fillStroke(ctx, COLORS.bgElevated, color, 1.5);
      ctx.beginPath();
      ctx.roundRect(-0.38 * u, -0.45 * u, 0.76 * u, 0.55 * u, 3);
      fillStroke(ctx, rgba(color, 0.3), color, 1.5);
      const flick = 0.75 + 0.25 * Math.sin(tMs / 130);
      ctx.beginPath();
      ctx.ellipse(0, -0.17 * u, 0.13 * u * flick, 0.22 * u * flick, 0, 0, Math.PI * 2);
      ctx.fillStyle = color;
      ctx.fill();
      break;
    }
    case "frost_obelisk": {
      poly(ctx, [[0, -0.98 * u], [0.34 * u, -0.4 * u], [0.3 * u, 0.58 * u], [-0.3 * u, 0.58 * u], [-0.34 * u, -0.4 * u]]);
      fillStroke(ctx, rgba(color, 0.35), color, 1.5);
      ctx.beginPath();
      ctx.moveTo(0, -0.98 * u);
      ctx.lineTo(0, 0.58 * u);
      ctx.moveTo(-0.34 * u, -0.4 * u);
      ctx.lineTo(0.34 * u, -0.4 * u);
      ctx.strokeStyle = rgba(color, 0.6);
      ctx.lineWidth = 1;
      ctx.stroke();
      poly(ctx, [[0.5 * u, 0.58 * u], [0.62 * u, 0.1 * u], [0.74 * u, 0.58 * u]]);
      fillStroke(ctx, rgba(color, 0.25), color, 1);
      poly(ctx, [[-0.5 * u, 0.58 * u], [-0.62 * u, 0.2 * u], [-0.74 * u, 0.58 * u]]);
      fillStroke(ctx, rgba(color, 0.25), color, 1);
      break;
    }
    case "silver_ballista": {
      ctx.beginPath();
      ctx.moveTo(-0.88 * u, -0.1 * u);
      ctx.quadraticCurveTo(0, -0.95 * u, 0.88 * u, -0.1 * u);
      ctx.strokeStyle = color;
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-0.88 * u, -0.1 * u);
      ctx.lineTo(0.88 * u, -0.1 * u);
      ctx.strokeStyle = rgba(COLORS.textParchment, 0.7);
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.fillStyle = FIELD.stone;
      ctx.fillRect(-0.09 * u, -0.7 * u, 0.18 * u, 1.3 * u);
      poly(ctx, [[0, -0.95 * u], [0.16 * u, -0.62 * u], [-0.16 * u, -0.62 * u]]);
      fillStroke(ctx, color, color, 1);
      break;
    }
    case "alchemical_mortar": {
      poly(ctx, [[-0.62 * u, 0.58 * u], [-0.46 * u, -0.1 * u], [0.46 * u, -0.1 * u], [0.62 * u, 0.58 * u]]);
      fillStroke(ctx, COLORS.bgElevated, color, 1.5);
      ctx.beginPath();
      ctx.ellipse(0, -0.12 * u, 0.58 * u, 0.2 * u, 0, 0, Math.PI * 2);
      fillStroke(ctx, "#2a1608", color, 1.5);
      const bob = Math.sin(tMs / 220) * 0.06 * u;
      ctx.beginPath();
      ctx.arc(-0.14 * u, -0.5 * u + bob, 0.1 * u, 0, Math.PI * 2);
      ctx.arc(0.16 * u, -0.38 * u - bob, 0.07 * u, 0, Math.PI * 2);
      ctx.fillStyle = color;
      ctx.fill();
      ctx.beginPath();
      ctx.arc(-0.42 * u, 0.62 * u, 0.12 * u, 0, Math.PI * 2);
      ctx.arc(0.42 * u, 0.62 * u, 0.12 * u, 0, Math.PI * 2);
      fillStroke(ctx, FIELD.stone, color, 1);
      break;
    }
    default: {
      ctx.beginPath();
      ctx.arc(0, 0, 0.55 * u, 0, Math.PI * 2);
      fillStroke(ctx, rgba(color, 0.25), color, 1.5);
      ctx.beginPath();
      ctx.moveTo(-0.3 * u, 0);
      ctx.lineTo(0.3 * u, 0);
      ctx.moveTo(0, -0.3 * u);
      ctx.lineTo(0, 0.3 * u);
      ctx.strokeStyle = color;
      ctx.stroke();
    }
    }
  }
  ctx.restore();
  drawLevelBadge(ctx, u, color, level, maxLevel);
  ctx.restore();
}

/** Draws one undead with a looping pose; `seed` offsets the phase so groups do not move in lockstep. */
export function drawThreat(
  ctx: Ctx,
  blueprintId: string,
  cx: number,
  cy: number,
  size: number,
  tMs: number,
  seed: number,
  flash = false
): boolean {
  const u = size / 2;
  const period = THREAT_PERIOD_MS[blueprintId] ?? DEFAULT_PERIOD_MS;
  const phase = ((tMs + seed * 137) % period) / period;
  const s = Math.sin(phase * Math.PI * 2);
  const c = threatColor(blueprintId);
  ctx.save();
  ctx.translate(cx, cy);
  const sprite = getThreatSprite(blueprintId);
  if (sprite) {
    const hop = Math.abs(s);
    const cosine = Math.cos(phase * Math.PI * 2);
    const drawSize =
      blueprintId === "necromancer_lich"
        ? 1.12 * size
        : blueprintId === "bone_juggernaut"
          ? 1.0 * size
          : blueprintId === "mist_wraith"
            ? 0.94 * size
            : 0.88 * size;
    const offsetY =
      blueprintId === "mist_wraith"
        ? (s * 0.07 - 0.05) * size
        : blueprintId === "necromancer_lich"
          ? (s * 0.06 - 0.08) * size
          : blueprintId === "bone_juggernaut"
            ? -hop * 0.04 * size
            : -hop * 0.06 * size;
    const angle =
      blueprintId === "mist_wraith"
        ? cosine * 0.06
        : blueprintId === "necromancer_lich"
          ? cosine * 0.04
          : blueprintId === "bone_juggernaut"
            ? s * 0.04
            : s * 0.09;
    const scaleX = blueprintId === "bone_juggernaut" ? 1 + 0.04 * hop : 1;
    const scaleY = blueprintId === "bone_juggernaut" ? 1 - 0.04 * hop : 1;
    drawShadow(ctx, 0.34 * size, drawSize * 0.28, drawSize * 0.1, 0.44);
    if (blueprintId === "necromancer_lich") {
      drawAura(ctx, offsetY, 0.62 * size, c, 0.26 + 0.08 * s);
    }
    ctx.save();
    ctx.translate(0, offsetY);
    ctx.rotate(angle);
    ctx.scale(scaleX, scaleY);
    const lit = flash ? getFlashSprite(sprite, blueprintId) : null;
    ctx.drawImage(lit ?? sprite, -drawSize / 2, -drawSize / 2, drawSize, drawSize);
    ctx.restore();
    ctx.restore();
    return lit !== null;
  }
  ctx.lineWidth = 1.5;
  switch (blueprintId) {
    case "crypt_crawler": {
      ctx.strokeStyle = c;
      ctx.beginPath();
      for (const k of [-0.4, -0.15, 0.12, 0.38]) {
        const swing = (k > 0 ? s : -s) * 0.18 * u;
        ctx.moveTo(k * u, 0.12 * u);
        ctx.lineTo(k * u + swing, 0.5 * u);
      }
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(0, 0.05 * u, 0.5 * u, 0.26 * u, 0, 0, Math.PI * 2);
      fillStroke(ctx, "#2c3a2a", c, 1.5);
      ctx.beginPath();
      ctx.arc(0.5 * u, -0.05 * u, 0.22 * u, 0, Math.PI * 2);
      fillStroke(ctx, FIELD.bone, c, 1);
      ctx.fillStyle = COLORS.bgCanvas;
      ctx.fillRect(0.46 * u, -0.12 * u, 0.07 * u, 0.07 * u);
      break;
    }
    case "mist_wraith": {
      const bob = s * 0.08 * u;
      ctx.beginPath();
      ctx.moveTo(-0.45 * u, 0.55 * u + bob);
      ctx.quadraticCurveTo(-0.5 * u, -0.7 * u + bob, 0, -0.75 * u + bob);
      ctx.quadraticCurveTo(0.5 * u, -0.7 * u + bob, 0.45 * u, 0.55 * u + bob);
      for (let i = 3; i >= 0; i -= 1) {
        const x = -0.45 * u + (i / 3) * 0.9 * u;
        ctx.lineTo(x, (i % 2 === 0 ? 0.55 : 0.8) * u + bob + s * 0.1 * u * (i % 2 === 0 ? 1 : -1));
      }
      ctx.closePath();
      fillStroke(ctx, rgba(c, 0.55), c, 1.5);
      ctx.fillStyle = COLORS.bgCanvas;
      ctx.beginPath();
      ctx.ellipse(-0.16 * u, -0.3 * u + bob, 0.07 * u, 0.12 * u, 0, 0, Math.PI * 2);
      ctx.ellipse(0.16 * u, -0.3 * u + bob, 0.07 * u, 0.12 * u, 0, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case "bone_juggernaut": {
      const stomp = Math.abs(s) * 0.07 * u;
      ctx.strokeStyle = c;
      ctx.beginPath();
      ctx.moveTo(-0.5 * u, -0.1 * u - stomp);
      ctx.lineTo(-0.7 * u, 0.3 * u + s * 0.2 * u);
      ctx.moveTo(0.5 * u, -0.1 * u - stomp);
      ctx.lineTo(0.7 * u, 0.3 * u - s * 0.2 * u);
      ctx.stroke();
      ctx.beginPath();
      ctx.roundRect(-0.5 * u, -0.35 * u - stomp, u, 0.85 * u, 4);
      fillStroke(ctx, "#4a4636", c, 1.5);
      ctx.beginPath();
      for (const y of [-0.15, 0.05, 0.25]) {
        ctx.moveTo(-0.34 * u, y * u - stomp);
        ctx.lineTo(0.34 * u, y * u - stomp);
      }
      ctx.strokeStyle = rgba(c, 0.8);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(-0.5 * u, -0.35 * u - stomp, 0.2 * u, 0, Math.PI * 2);
      ctx.arc(0.5 * u, -0.35 * u - stomp, 0.2 * u, 0, Math.PI * 2);
      ctx.arc(0, -0.55 * u - stomp, 0.22 * u, 0, Math.PI * 2);
      fillStroke(ctx, c, COLORS.bgCanvas, 1);
      break;
    }
    case "necromancer_lich": {
      ctx.beginPath();
      ctx.moveTo(0, -0.6 * u);
      ctx.lineTo(0.55 * u, 0.7 * u);
      ctx.lineTo(-0.55 * u, 0.7 * u);
      ctx.closePath();
      fillStroke(ctx, "#241d44", c, 1.5);
      ctx.beginPath();
      ctx.arc(0, -0.5 * u, 0.2 * u, 0, Math.PI * 2);
      fillStroke(ctx, FIELD.bone, c, 1);
      poly(ctx, [[-0.22 * u, -0.62 * u], [-0.14 * u, -0.95 * u], [-0.04 * u, -0.66 * u], [0.04 * u, -0.98 * u], [0.14 * u, -0.66 * u], [0.22 * u, -0.94 * u], [0.22 * u, -0.62 * u]]);
      fillStroke(ctx, c, c, 1);
      ctx.beginPath();
      ctx.moveTo(0.62 * u, -0.7 * u);
      ctx.lineTo(0.62 * u, 0.7 * u);
      ctx.strokeStyle = FIELD.bone;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0.62 * u, -0.78 * u, (0.12 + 0.05 * s) * u, 0, Math.PI * 2);
      ctx.fillStyle = c;
      ctx.fill();
      break;
    }
    default: {
      ctx.beginPath();
      ctx.arc(0, 0, 0.4 * u * (1 + 0.08 * s), 0, Math.PI * 2);
      fillStroke(ctx, rgba(c, 0.4), c, 1.5);
    }
  }
  ctx.restore();
  return false;
}

/** Gravestone on a blocked cell. */
export function drawBlocked(ctx: Ctx, cx: number, cy: number, size: number): void {
  const u = size / 2;
  ctx.save();
  ctx.translate(cx, cy);
  const sprite = getBlockedSprite();
  if (sprite) {
    drawShadow(ctx, 0.36 * size, 0.32 * size, 0.11 * size, 0.46);
    const drawSize = size * 0.96;
    ctx.drawImage(sprite, -drawSize / 2, -drawSize / 2 - 0.03 * size, drawSize, drawSize);
    ctx.restore();
    return;
  }
  ctx.beginPath();
  ctx.moveTo(-0.5 * u, 0.7 * u);
  ctx.lineTo(-0.5 * u, -0.25 * u);
  ctx.arc(0, -0.25 * u, 0.5 * u, Math.PI, 0);
  ctx.lineTo(0.5 * u, 0.7 * u);
  ctx.closePath();
  fillStroke(ctx, FIELD.stone, COLORS.borderStone, 1.5);
  ctx.beginPath();
  ctx.moveTo(0, -0.55 * u);
  ctx.lineTo(0, 0.1 * u);
  ctx.moveTo(-0.2 * u, -0.28 * u);
  ctx.lineTo(0.2 * u, -0.28 * u);
  ctx.strokeStyle = rgba(COLORS.textAsh, 0.55);
  ctx.stroke();
  ctx.beginPath();
  ctx.ellipse(0, 0.72 * u, 0.7 * u, 0.12 * u, 0, 0, Math.PI * 2);
  ctx.fillStyle = FIELD.moss;
  ctx.fill();
  ctx.restore();
}

/** Ward sigil on a route end; turns blood red while `flash` is true. */
export function drawCore(ctx: Ctx, cx: number, cy: number, size: number, flash: boolean, tMs: number): void {
  const u = size / 2;
  const color = flash ? COLORS.dangerBlood : COLORS.accentLantern;
  ctx.save();
  ctx.translate(cx, cy);
  const glow = ctx.createRadialGradient(0, 0, 0, 0, 0, 1.3 * u);
  glow.addColorStop(0, rgba(color, flash ? 0.45 : 0.22));
  glow.addColorStop(1, rgba(color, 0));
  ctx.fillStyle = glow;
  ctx.fillRect(-1.3 * u, -1.3 * u, 2.6 * u, 2.6 * u);
  const sprite = getCoreSprite();
  if (sprite) {
    ctx.save();
    ctx.rotate(tMs / 6000);
    ctx.strokeStyle = rgba(color, flash ? 0.75 : 0.35);
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(0, 0, 0.88 * u, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
    const pulse = 1 + 0.03 * Math.sin(tMs / 450);
    const drawSize = size * 1.0 * pulse;
    if (flash) {
      ctx.save();
      ctx.filter = "sepia(1) saturate(6) hue-rotate(-50deg) brightness(0.95)";
      ctx.drawImage(sprite, -drawSize / 2, -drawSize / 2 - 0.02 * size, drawSize, drawSize);
      ctx.restore();
      ctx.strokeStyle = rgba(COLORS.dangerBlood, 0.85);
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, 0.5 * size, 0, Math.PI * 2);
      ctx.stroke();
    } else {
      ctx.drawImage(sprite, -drawSize / 2, -drawSize / 2 - 0.02 * size, drawSize, drawSize);
    }
    ctx.restore();
    return;
  }
  ctx.rotate(tMs / 6000);
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(0, 0, 0.82 * u, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  for (let i = 0; i < 5; i += 1) {
    const a = -Math.PI / 2 + ((i * 2) / 5) * Math.PI * 2;
    const x = Math.cos(a) * 0.82 * u;
    const y = Math.sin(a) * 0.82 * u;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(0, 0, 0.2 * u, 0, Math.PI * 2);
  ctx.fillStyle = color;
  ctx.fill();
  ctx.restore();
}

/** Small consecrated rune stamped on every route cell. */
export function drawRune(ctx: Ctx, cx: number, cy: number, size: number, variant: number, color: string): void {
  const u = size / 2;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  switch (((variant % 4) + 4) % 4) {
    case 0:
      ctx.moveTo(0, -0.3 * u);
      ctx.lineTo(0, 0.3 * u);
      ctx.moveTo(0, -0.1 * u);
      ctx.lineTo(0.22 * u, -0.3 * u);
      break;
    case 1:
      ctx.moveTo(-0.22 * u, -0.28 * u);
      ctx.lineTo(0.22 * u, 0.28 * u);
      ctx.moveTo(0.22 * u, -0.28 * u);
      ctx.lineTo(-0.22 * u, 0.28 * u);
      break;
    case 2:
      ctx.moveTo(0, -0.3 * u);
      ctx.lineTo(0.24 * u, 0);
      ctx.lineTo(0, 0.3 * u);
      ctx.lineTo(-0.24 * u, 0);
      ctx.closePath();
      break;
    default:
      ctx.arc(0, 0, 0.22 * u, 0, Math.PI * 2);
      ctx.moveTo(0, -0.3 * u);
      ctx.lineTo(0, 0.3 * u);
  }
  ctx.stroke();
  ctx.restore();
}

/** Breach recoil for the exit cores only. The interactive layout never moves. */
export interface Recoil {
  dx: number;
  dy: number;
  /** 1 at the leak, 0 when the recoil ends. */
  pulse: number;
}

/** Expanding sigil shockwave ring around a breached exit core. */
export function drawShockRing(ctx: Ctx, cx: number, cy: number, size: number, pulse: number): void {
  const p = Math.min(1, Math.max(0, pulse));
  ctx.save();
  ctx.strokeStyle = rgba(COLORS.dangerBlood, 0.85 * p);
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(cx, cy, size * (0.45 + 0.75 * (1 - p)), 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}
