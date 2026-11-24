import { cellKey } from "@kiroween/flow-defense-core";
import { cellCenter, type GameView, type Layout } from "./game";
import { planOffPathProps, type PropPlacement, type SceneryPropKind } from "./scenery-geometry";
import { getSceneryProp } from "./sprite-assets";
import { COLORS, rgba } from "./theme";

type Ctx = CanvasRenderingContext2D;

/** Props sit back while idle, and drop further while a device is armed so free-cell highlights and the probe stay sharp. */
const IDLE_ALPHA = 0.78;
const BUILD_ALPHA = 0.42;
const EASE = 0.2;

let propAlpha = IDLE_ALPHA;
let plan: { key: string; props: PropPlacement[] } | null = null;
let layer: { key: string; canvas: HTMLCanvasElement } | null = null;
const KINDS: readonly SceneryPropKind[] = ["rack", "cooling", "cable", "console"];

/** Ease the shared prop opacity toward its idle or build-mode target. */
function easeAlpha(armed: boolean): number {
  const target = armed ? BUILD_ALPHA : IDLE_ALPHA;
  propAlpha += (target - propAlpha) * EASE;
  if (Math.abs(target - propAlpha) < 0.004) propAlpha = target;
  return propAlpha;
}

function drawShadow(ctx: Ctx, cx: number, cy: number, size: number): void {
  ctx.fillStyle = rgba(COLORS.bgCanvas, 0.48);
  ctx.beginPath();
  ctx.ellipse(cx, cy + size * 0.27, size * 0.36, size * 0.1, 0, 0, Math.PI * 2);
  ctx.fill();
}

/** Slate floor pad shown until the sprite has decoded. */
function drawFallback(ctx: Ctx, cx: number, cy: number, size: number): void {
  const [w, h] = [size * 0.6, size * 0.36];
  ctx.fillStyle = rgba(COLORS.borderTelemetry, 0.7);
  ctx.fillRect(cx - w / 2, cy + size * 0.1, w, h);
  ctx.strokeStyle = rgba(COLORS.textMuted, 0.35);
  ctx.lineWidth = 1;
  ctx.strokeRect(cx - w / 2 + 0.5, cy + size * 0.1 + 0.5, w - 1, h - 1);
}

function drawProp(ctx: Ctx, l: Layout, p: PropPlacement, alpha: number): void {
  const cs = l.cellSize;
  const c = cellCenter(l, p.x, p.y);
  const size = cs * p.scale;
  const cx = c.x + p.jx * cs;
  // Anchored slightly above the cell center so the equipment base and shadow stay inside the cell.
  const cy = c.y + p.jy * cs - p.scale * 0.08 * cs;
  ctx.globalAlpha = alpha;
  drawShadow(ctx, cx, cy, size);
  const img = getSceneryProp(p.kind);
  if (!img) return drawFallback(ctx, cx, cy, size);
  ctx.save();
  ctx.translate(cx, cy);
  if (p.flip) ctx.scale(-1, 1);
  ctx.drawImage(img, -size / 2, -size / 2, size, size);
  ctx.restore();
}

/** Clearable 2.5D scenery. Cells holding an appliance are skipped, so decommissioning one brings its prop back. Planning and the static layer are cached, so only the blit and alpha ease run per frame. */
export function drawOffPathScenery(ctx: Ctx, l: Layout, view: GameView, w: number, h: number): void {
  const { blueprint, expandedRoutes, nodes } = view.sim;
  const map = blueprint.map;
  const occupied = nodes.map((n) => cellKey(n.x, n.y)).sort();
  const sig = (cells: readonly { x: number; y: number }[]): string => cells.map((c) => `${c.x},${c.y}`).join(";");
  const planKey = `${map.width}x${map.height}:${expandedRoutes.map(sig).join("|")}:${sig(map.blockedCells ?? [])}:${occupied.join(";")}`;
  if (plan?.key !== planKey) plan = { key: planKey, props: planOffPathProps(map, expandedRoutes, new Set(occupied)) };
  const props = plan.props;
  const alpha = easeAlpha(view.buildId !== null);
  const canvas = typeof document === "undefined" ? null : (layer?.canvas ?? document.createElement("canvas"));
  const off = canvas?.getContext("2d") ?? null;
  if (!canvas || !off) {
    ctx.save();
    for (const p of props) drawProp(ctx, l, p, alpha);
    ctx.restore();
    return;
  }
  const dpr = ctx.getTransform().a || 1;
  const loaded = KINDS.reduce((mask, kind, i) => mask | (getSceneryProp(kind) ? 1 << i : 0), 0);
  const key = `${planKey}:${loaded}:${w}x${h}@${dpr}:${l.cellSize}:${l.offsetX}:${l.offsetY}`;
  if (layer?.key !== key) {
    canvas.width = Math.max(1, Math.round(w * dpr));
    canvas.height = Math.max(1, Math.round(h * dpr));
    off.setTransform(dpr, 0, 0, dpr, 0, 0);
    off.imageSmoothingEnabled = true;
    off.imageSmoothingQuality = "high";
    off.clearRect(0, 0, w, h);
    for (const p of props) drawProp(off, l, p, 1);
    layer = { key, canvas };
  }
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.drawImage(canvas, 0, 0, w, h);
  ctx.restore();
}

/** Recessed metal mounting plate under every deployed appliance, matching the 0.9 cell node width. */
export function drawNodeFoundations(ctx: Ctx, l: Layout, view: GameView): void {
  const cs = l.cellSize;
  const half = cs * 0.45;
  const tick = cs * 0.14;
  ctx.save();
  for (const node of view.sim.nodes) {
    const c = cellCenter(l, node.x, node.y);
    ctx.fillStyle = rgba(COLORS.bgCanvas, 0.5);
    ctx.beginPath();
    ctx.ellipse(c.x, c.y + half * 0.8, half * 0.95, cs * 0.11, 0, 0, Math.PI * 2);
    ctx.fill();
    const [x, y] = [c.x - half, c.y - half];
    ctx.fillStyle = COLORS.bgElevated;
    ctx.fillRect(x, y, half * 2, half * 2);
    ctx.lineWidth = 1;
    ctx.strokeStyle = rgba(COLORS.borderTelemetry, 0.9);
    ctx.strokeRect(x + 0.5, y + 0.5, half * 2 - 1, half * 2 - 1);
    // Bevel: lit top-left inner edge, shaded bottom-right inner edge.
    ctx.strokeStyle = rgba(COLORS.textMuted, 0.22);
    ctx.beginPath();
    ctx.moveTo(x + 2.5, y + half * 2 - 2.5);
    ctx.lineTo(x + 2.5, y + 2.5);
    ctx.lineTo(x + half * 2 - 2.5, y + 2.5);
    ctx.stroke();
    ctx.strokeStyle = rgba(COLORS.bgCanvas, 0.7);
    ctx.beginPath();
    ctx.moveTo(x + half * 2 - 2.5, y + 2.5);
    ctx.lineTo(x + half * 2 - 2.5, y + half * 2 - 2.5);
    ctx.lineTo(x + 2.5, y + half * 2 - 2.5);
    ctx.stroke();
    // Corner ticks.
    ctx.lineWidth = 2;
    ctx.strokeStyle = rgba(COLORS.accentHealthy, 0.32);
    for (const [px, py, sx, sy] of [[x, y, 1, 1], [x + half * 2, y, -1, 1], [x, y + half * 2, 1, -1], [x + half * 2, y + half * 2, -1, -1]] as const) {
      ctx.beginPath();
      ctx.moveTo(px + sx * tick, py);
      ctx.lineTo(px, py);
      ctx.lineTo(px, py + sy * tick);
      ctx.stroke();
    }
  }
  ctx.restore();
}
