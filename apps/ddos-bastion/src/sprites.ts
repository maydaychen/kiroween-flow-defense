import { getBlockedSprite, getCoreSprite, getNodeSprite, getThreatSprite } from "./sprite-assets";
import { COLORS, FONTS, beamColor, protocolCode, rgba, threatColor } from "./theme";
import { drawTierPrestigeBase, nodeTierScale, upgradePopTransform } from "./upgrade-fx";

type Ctx = CanvasRenderingContext2D;

const GOLD = "#f5c84c";
const GOLD_LIGHT = "#ffd166";

/** Looping pose period per anomaly type, in ms (each within 200 to 2000). */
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

function drawProtocolBadge(ctx: Ctx, code: string, u: number, color: string): void {
  const px = Math.max(8, Math.round(u * 0.34));
  ctx.font = `700 ${px}px ${FONTS.telemetry}`;
  const w = Math.ceil(ctx.measureText(code).width + 8);
  const h = px + 4;
  const y = 0.78 * u;
  ctx.beginPath();
  ctx.roundRect(-w / 2, y - h / 2, w, h, 2);
  fillStroke(ctx, rgba(COLORS.bgCanvas, 0.88), color, 1);
  ctx.fillStyle = COLORS.textPhosphor;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(code, 0, y + 0.5);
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

function label(ctx: Ctx, text: string, x: number, y: number, px: number, color: string): void {
  ctx.font = `700 ${px}px ${FONTS.telemetry}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.lineJoin = "round";
  ctx.lineWidth = 3;
  ctx.strokeStyle = COLORS.bgCanvas;
  ctx.strokeText(text, x, y);
  ctx.fillStyle = color;
  ctx.fillText(text, x, y);
}

/** Level badge: Lv.1 telemetry, upgraded levels gilded trim, max level gold border, gold numeral and a diamond crest. */
function drawLevelBadge(ctx: Ctx, u: number, color: string, level: number, maxLevel = 3): void {
  if (level <= 0) return;
  const tier = level <= 1 ? 1 : level >= maxLevel ? 3 : 2;
  const r = Math.max(5, 0.28 * u);
  const x = 0.92 * u;
  const y = -0.92 * u + r * 0.4;
  ctx.beginPath();
  ctx.rect(x - r, y - r, r * 2, r * 2);
  fillStroke(ctx, COLORS.bgSurface, tier === 3 ? GOLD_LIGHT : tier === 2 ? GOLD : color, tier === 1 ? 1 : 2);
  if (tier >= 2) {
    ctx.strokeStyle = rgba(tier === 3 ? GOLD : GOLD_LIGHT, 0.55);
    ctx.lineWidth = 1;
    ctx.strokeRect(x - r + 2.5, y - r + 2.5, r * 2 - 5, r * 2 - 5);
  }
  if (tier === 3) {
    const cy = y - r - 0.14 * u;
    poly(ctx, [[x, cy - 0.14 * u], [x + 0.1 * u, cy], [x, cy + 0.14 * u], [x - 0.1 * u, cy]]);
    fillStroke(ctx, GOLD_LIGHT, GOLD, 1);
  }
  ctx.fillStyle = tier === 3 ? GOLD_LIGHT : COLORS.textPhosphor;
  ctx.font = `700 ${Math.max(9, 0.36 * u)}px ${FONTS.telemetry}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(String(level), x, y + 1);
}

/**
 * Draws one device module. Four silhouettes differ in outline:
 * hexagon (CDN), funnel (LIM), shield (WAF), stepped rack stack (POOL).
 * Unknown ids get a generic round module. The protocol code is drawn on the module.
 */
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
  const body = rgba(color, 0.16);
  ctx.save();
  ctx.translate(cx, cy);
  const led = 0.5 + 0.5 * Math.sin(tMs / 260);
  const sprite = getNodeSprite(blueprintId, level);
  const pop = upgradeProgress === undefined ? null : upgradePopTransform(upgradeProgress, reducedMotion);
  ctx.save();
  if (pop) {
    // Squash and pop around the base so the appliance stays planted on its mount.
    ctx.translate(0, 0.36 * size);
    ctx.scale(pop.scaleX, pop.scaleY);
    ctx.translate(0, -0.36 * size);
  }
  if (level >= 2) drawTierPrestigeBase(ctx, 0, 0.08 * size, size, level, color, tMs, reducedMotion);
  if (pop) drawAura(ctx, -0.04 * size, 0.85 * size, GOLD_LIGHT, 0.55 * pop.glow);
  if (sprite) {
    drawShadow(ctx, 0.36 * size, 0.36 * size, 0.13 * size, 0.54);
    drawAura(ctx, -0.04 * size, 0.56 * size, color, 0.16 + 0.06 * led);
    const drawSize = size * 1.04 * nodeTierScale(level);
    // Keep an enlarged evolved sprite on the top row inside the canvas (battlefield tiles only, not HUD thumbnails).
    const topY = -drawSize / 2 - 0.04 * size;
    const lift = size >= 40 ? Math.max(0, 2 - (cy + topY)) : 0;
    ctx.drawImage(sprite, -drawSize / 2, topY + lift, drawSize, drawSize);
    const code = protocolCode(blueprintId);
    if (code) drawProtocolBadge(ctx, code, u, color);
    ctx.restore();
    drawLevelBadge(ctx, u, color, level, maxLevel);
    ctx.restore();
    return;
  }
  switch (blueprintId) {
    case "edge_cdn": {
      const pts: [number, number][] = [];
      for (let i = 0; i < 6; i += 1) {
        const a = (Math.PI / 3) * i;
        pts.push([Math.cos(a) * 0.9 * u, Math.sin(a) * 0.9 * u]);
      }
      poly(ctx, pts);
      fillStroke(ctx, body, color, 1.5);
      ctx.beginPath();
      ctx.arc(0, -0.5 * u, 0.07 * u, 0, Math.PI * 2);
      ctx.fillStyle = rgba(color, 0.4 + 0.6 * led);
      ctx.fill();
      break;
    }
    case "rate_limiter": {
      poly(ctx, [[-0.9 * u, -0.8 * u], [0.9 * u, -0.8 * u], [0.5 * u, 0.82 * u], [-0.5 * u, 0.82 * u]]);
      fillStroke(ctx, body, color, 1.5);
      const drip = (tMs / 500) % 1;
      ctx.beginPath();
      ctx.arc(0, (0.5 + drip * 0.4) * u, 0.07 * u, 0, Math.PI * 2);
      ctx.fillStyle = rgba(color, 1 - drip);
      ctx.fill();
      break;
    }
    case "waf_engine": {
      ctx.beginPath();
      ctx.moveTo(-0.82 * u, -0.78 * u);
      ctx.lineTo(0.82 * u, -0.78 * u);
      ctx.lineTo(0.82 * u, 0.1 * u);
      ctx.quadraticCurveTo(0.82 * u, 0.62 * u, 0, 0.94 * u);
      ctx.quadraticCurveTo(-0.82 * u, 0.62 * u, -0.82 * u, 0.1 * u);
      ctx.closePath();
      fillStroke(ctx, body, color, 1.5);
      ctx.beginPath();
      ctx.moveTo(-0.82 * u, -0.5 * u);
      ctx.lineTo(0.82 * u, -0.5 * u);
      ctx.strokeStyle = rgba(color, 0.35 + 0.4 * led);
      ctx.lineWidth = 1;
      ctx.stroke();
      break;
    }
    case "elastic_pool": {
      // Three racks that widen downward, like capacity scaling out.
      const bars: [number, number][] = [[0.38, -0.84], [0.62, -0.28], [0.9, 0.28]];
      for (const [half, top] of bars) {
        ctx.beginPath();
        ctx.roundRect(-half * u, top * u, half * 2 * u, 0.5 * u, 2);
        fillStroke(ctx, body, color, 1.5);
      }
      ctx.fillStyle = rgba(color, 0.4 + 0.6 * led);
      ctx.fillRect(-0.3 * u, -0.64 * u, 0.1 * u, 0.1 * u);
      break;
    }
    default: {
      ctx.beginPath();
      ctx.arc(0, 0, 0.7 * u, 0, Math.PI * 2);
      fillStroke(ctx, body, color, 1.5);
    }
  }
  const code = protocolCode(blueprintId);
  if (code) label(ctx, code, 0, blueprintId === "rate_limiter" ? -0.2 * u : 0, Math.max(8, size * 0.2), COLORS.textPhosphor);
  ctx.restore();
  drawLevelBadge(ctx, u, color, level, maxLevel);
  ctx.restore();
}

/** Draws one anomaly with a looping pose; `seed` offsets the phase so groups do not move in lockstep. */
export function drawThreat(
  ctx: Ctx,
  blueprintId: string,
  cx: number,
  cy: number,
  size: number,
  tMs: number,
  seed: number
): void {
  const u = size / 2;
  const period = Object.hasOwn(THREAT_PERIOD_MS, blueprintId) ? (THREAT_PERIOD_MS[blueprintId] ?? DEFAULT_PERIOD_MS) : DEFAULT_PERIOD_MS;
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
      blueprintId === "syn_tsunami"
        ? 1.12 * size
        : blueprintId === "sqli_payload"
          ? 0.98 * size
          : blueprintId === "cache_stampede"
            ? 0.94 * size
            : 0.88 * size;
    const offsetY =
      blueprintId === "syn_tsunami"
        ? (s * 0.06 - 0.06) * size
        : blueprintId === "cache_stampede"
          ? -hop * 0.08 * size
          : blueprintId === "sqli_payload"
            ? (s * 0.04 - 0.03) * size
            : -hop * 0.05 * size;
    const angle =
      blueprintId === "syn_tsunami"
        ? cosine * 0.05
        : blueprintId === "cache_stampede"
          ? 0.06 + s * 0.04
          : blueprintId === "sqli_payload"
            ? s * 0.06
            : s * 0.08;
    drawShadow(ctx, 0.34 * size, drawSize * 0.28, drawSize * 0.1, 0.48);
    if (blueprintId === "syn_tsunami") {
      drawAura(ctx, offsetY, 0.62 * size, c, 0.26 + 0.08 * s);
    }
    ctx.save();
    ctx.translate(0, offsetY);
    ctx.rotate(angle);
    ctx.drawImage(sprite, -drawSize / 2, -drawSize / 2, drawSize, drawSize);
    ctx.restore();
    ctx.restore();
    return;
  }
  ctx.lineWidth = 1.5;
  switch (blueprintId) {
    case "bot_scraper": {
      // Swarm of three small diamonds orbiting a point.
      for (let i = 0; i < 3; i += 1) {
        const a = phase * Math.PI * 2 + (i * Math.PI * 2) / 3;
        const x = Math.cos(a) * 0.4 * u;
        const y = Math.sin(a) * 0.4 * u;
        poly(ctx, [[x, y - 0.2 * u], [x + 0.17 * u, y], [x, y + 0.2 * u], [x - 0.17 * u, y]]);
        fillStroke(ctx, rgba(c, 0.5), c, 1.2);
      }
      break;
    }
    case "cache_stampede": {
      // Two stacked chevrons pointing along the direction of travel.
      const push = s * 0.08 * u;
      for (const dx of [-0.32, 0.18]) {
        const x = dx * u + push;
        poly(ctx, [[x - 0.3 * u, -0.5 * u], [x + 0.2 * u, 0], [x - 0.3 * u, 0.5 * u], [x - 0.1 * u, 0]]);
        fillStroke(ctx, rgba(c, 0.5), c, 1.3);
      }
      break;
    }
    case "sqli_payload": {
      // Injection needle: barrel, tip, and a plunger that slides.
      const plunge = (s * 0.5 + 0.5) * 0.18 * u;
      ctx.beginPath();
      ctx.rect(-0.16 * u, -0.45 * u, 0.32 * u, 0.9 * u);
      fillStroke(ctx, rgba(c, 0.35), c, 1.5);
      ctx.beginPath();
      ctx.moveTo(0, -0.45 * u);
      ctx.lineTo(0, -0.95 * u);
      ctx.moveTo(-0.34 * u, 0.62 * u + plunge);
      ctx.lineTo(0.34 * u, 0.62 * u + plunge);
      ctx.moveTo(0, 0.45 * u);
      ctx.lineTo(0, 0.62 * u + plunge);
      ctx.strokeStyle = c;
      ctx.stroke();
      break;
    }
    case "syn_tsunami": {
      // Breaking wave with a crest that rises and falls.
      const crest = s * 0.1 * u;
      ctx.beginPath();
      ctx.moveTo(-0.95 * u, 0.7 * u);
      ctx.bezierCurveTo(-0.7 * u, -0.1 * u, -0.2 * u, -0.9 * u + crest, 0.5 * u, -0.7 * u + crest);
      ctx.bezierCurveTo(0.2 * u, -0.5 * u, 0.4 * u, -0.1 * u, 0.95 * u, 0.1 * u);
      ctx.lineTo(0.95 * u, 0.7 * u);
      ctx.closePath();
      fillStroke(ctx, rgba(c, 0.45), c, 1.8);
      ctx.beginPath();
      ctx.arc(0.62 * u, -0.45 * u + crest, 0.07 * u, 0, Math.PI * 2);
      ctx.arc(0.8 * u, -0.25 * u + crest, 0.05 * u, 0, Math.PI * 2);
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
}

/** Reserved switch on a blocked cell: a patch panel with ports and a lock bar. */
export function drawBlocked(ctx: Ctx, cx: number, cy: number, size: number): void {
  const u = size / 2;
  ctx.save();
  ctx.translate(cx, cy);
  const sprite = getBlockedSprite();
  if (sprite) {
    drawShadow(ctx, 0.36 * size, 0.34 * size, 0.12 * size, 0.48);
    const drawSize = size * 0.94;
    ctx.drawImage(sprite, -drawSize / 2, -drawSize / 2 - 0.03 * size, drawSize, drawSize);
    ctx.restore();
    return;
  }
  ctx.beginPath();
  ctx.roundRect(-0.78 * u, -0.5 * u, 1.56 * u, 1.0 * u, 2);
  fillStroke(ctx, COLORS.bgElevated, COLORS.borderTelemetry, 1.5);
  ctx.fillStyle = rgba(COLORS.textMuted, 0.6);
  for (let i = 0; i < 4; i += 1) {
    ctx.fillRect((-0.6 + i * 0.32) * u, -0.3 * u, 0.2 * u, 0.2 * u);
    ctx.fillRect((-0.6 + i * 0.32) * u, 0.02 * u, 0.2 * u, 0.2 * u);
  }
  ctx.beginPath();
  ctx.moveTo(-0.6 * u, 0.36 * u);
  ctx.lineTo(0.6 * u, 0.36 * u);
  ctx.strokeStyle = rgba(COLORS.textMuted, 0.5);
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.restore();
}

/** Origin core cluster on a route end; turns SLA magenta while `flash` is true. */
export function drawCore(ctx: Ctx, cx: number, cy: number, size: number, flash: boolean, tMs: number): void {
  const u = size / 2;
  const color = flash ? COLORS.dangerSla : COLORS.accentHealthy;
  ctx.save();
  ctx.translate(cx, cy);
  const glow = ctx.createRadialGradient(0, 0, 0, 0, 0, 1.3 * u);
  glow.addColorStop(0, rgba(color, flash ? 0.4 : 0.2));
  glow.addColorStop(1, rgba(color, 0));
  ctx.fillStyle = glow;
  ctx.fillRect(-1.3 * u, -1.3 * u, 2.6 * u, 2.6 * u);
  const sprite = getCoreSprite();
  if (sprite) {
    ctx.strokeStyle = rgba(color, flash ? 0.85 : 0.4);
    ctx.lineWidth = flash ? 2 : 1.5;
    ctx.beginPath();
    ctx.arc(0, 0, 0.92 * u, 0, Math.PI * 2);
    ctx.stroke();
    const pulse = 1 + 0.025 * Math.sin(tMs / 420);
    const drawSize = size * 1.04 * pulse;
    ctx.drawImage(sprite, -drawSize / 2, -drawSize / 2 - 0.02 * size, drawSize, drawSize);
    if (flash) {
      ctx.strokeStyle = rgba(COLORS.dangerSla, 0.9);
      ctx.lineWidth = 2;
      ctx.strokeRect(-0.5 * size, -0.5 * size, size, size);
    }
    ctx.restore();
    return;
  }
  // Cluster of four rack nodes around a central core.
  const offsets: [number, number][] = [[-0.46, -0.46], [0.46, -0.46], [-0.46, 0.46], [0.46, 0.46]];
  offsets.forEach(([ox, oy], i) => {
    ctx.beginPath();
    ctx.roundRect((ox - 0.26) * u, (oy - 0.26) * u, 0.52 * u, 0.52 * u, 2);
    fillStroke(ctx, COLORS.bgSurface, color, 1.3);
    const on = Math.sin(tMs / 300 + i * 1.7) > 0;
    ctx.fillStyle = rgba(color, on ? 0.95 : 0.3);
    ctx.fillRect((ox - 0.12) * u, (oy - 0.04) * u, 0.24 * u, 0.08 * u);
  });
  ctx.beginPath();
  ctx.arc(0, 0, 0.2 * u, 0, Math.PI * 2);
  fillStroke(ctx, color, COLORS.bgCanvas, 1);
  ctx.restore();
}

/** Breach recoil for the exit cores only. The interactive layout never moves. */
export interface Recoil {
  dx: number;
  dy: number;
  /** 1 at the leak, 0 when the recoil ends. */
  pulse: number;
}

/** Expanding SLA shockwave ring around a breached exit core. */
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
