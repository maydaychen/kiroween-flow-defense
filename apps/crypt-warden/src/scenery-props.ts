import { cellKey } from "@kiroween/flow-defense-core";
import { cellCenter, type GameView, type Layout } from "./game";
import { dot, planOffPathProps, type PropPlacement, type SceneryPropKind } from "./scenery-helpers";
import { contextCacheDpr, createSpriteSlot, mapSignature, onSceneryReset, routeTopology } from "./scenery-cache";
import { getSceneryProp } from "./sprite-assets";
import { COLORS, FIELD, rgba } from "./theme";

type Ctx = CanvasRenderingContext2D;

/** Props sit back while idle, and drop further while a tower is armed so free-cell highlights and previews stay sharp. */
const IDLE_ALPHA = 0.86;
const BUILD_ALPHA = 0.42;
const EASE = 0.2;
/** Pumpkin glow is the warmest hue on the field, so it is held down to keep towers the brightest thing. */
const KIND_ALPHA: Readonly<Partial<Record<SceneryPropKind, number>>> = { pumpkin: 0.85 };

let propAlpha = IDLE_ALPHA;
let plan: { key: string; props: PropPlacement[] } | null = null;
let layer: { key: string; canvas: HTMLCanvasElement } | null = null;
onSceneryReset(() => {
  propAlpha = IDLE_ALPHA;
  plan = null;
  layer = null;
});
const KINDS: readonly SceneryPropKind[] = ["tree", "pumpkin", "ruin", "boulders"];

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
  ctx.ellipse(cx, cy + size * 0.32, size * 0.34, size * 0.1, 0, 0, Math.PI * 2);
  ctx.fill();
}

/** Painted moss clump shown until the sprite has decoded. */
function drawFallback(ctx: Ctx, cx: number, cy: number, size: number): void {
  ctx.fillStyle = rgba(FIELD.moss, 0.55);
  ctx.beginPath();
  ctx.ellipse(cx, cy + size * 0.2, size * 0.3, size * 0.15, 0, 0, Math.PI * 2);
  ctx.fill();
  dot(ctx, cx - size * 0.1, cy + size * 0.14, size * 0.08, rgba(FIELD.moss, 0.85));
  dot(ctx, cx + size * 0.12, cy + size * 0.18, size * 0.06, rgba(FIELD.stone, 0.8));
}

function drawProp(ctx: Ctx, l: Layout, p: PropPlacement, alpha: number): void {
  const cs = l.cellSize;
  const c = cellCenter(l, p.x, p.y);
  const size = cs * p.scale;
  const cx = c.x + p.jx * cs;
  // Anchored slightly above the cell center so the trunk base and shadow stay inside the cell.
  const cy = c.y + p.jy * cs - p.scale * 0.08 * cs;
  ctx.globalAlpha = alpha * (KIND_ALPHA[p.kind] ?? 1);
  drawShadow(ctx, cx, cy, size);
  const img = getSceneryProp(p.kind);
  if (!img) return drawFallback(ctx, cx, cy, size);
  ctx.save();
  ctx.translate(cx, cy);
  if (p.flip) ctx.scale(-1, 1);
  ctx.drawImage(img, -size / 2, -size / 2, size, size);
  ctx.restore();
}

/** Clearable 2.5D scenery. Cells holding a tower are skipped, so selling a tower brings its prop back. Planning and the static layer are cached, so only the blit and alpha ease run per frame. */
export function drawOffPathScenery(ctx: Ctx, l: Layout, view: GameView, w: number, h: number): void {
  const { blueprint, expandedRoutes, nodes } = view.sim;
  const map = blueprint.map;
  const occupied = nodes.map((n) => cellKey(n.x, n.y)).sort();
  // Route and map signatures are cached per object; only the occupied set (build/sell) is rebuilt per frame.
  const planKey = `${mapSignature(map)}:${routeTopology(expandedRoutes).signature}:${occupied.join(";")}`;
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
  const dpr = contextCacheDpr(ctx);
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

function octagon(ctx: Ctx, cx: number, cy: number, r: number): void {
  ctx.beginPath();
  for (let k = 0; k < 8; k += 1) {
    const a = (Math.PI / 4) * k + Math.PI / 8;
    const [px, py] = [cx + Math.cos(a) * r, cy + Math.sin(a) * r];
    if (k === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
}

/** Carved stone plinth centered on (cx, cy), the tower cell center. */
function paintFoundation(ctx: Ctx, cx: number, cy: number, cs: number): void {
  ctx.fillStyle = rgba(COLORS.bgCanvas, 0.5);
  ctx.beginPath();
  ctx.ellipse(cx, cy + cs * 0.3, cs * 0.4, cs * 0.12, 0, 0, Math.PI * 2);
  ctx.fill();
  octagon(ctx, cx, cy + cs * 0.04, cs * 0.42);
  ctx.fillStyle = FIELD.stone;
  ctx.fill();
  ctx.lineWidth = Math.max(1.5, cs * 0.04);
  ctx.strokeStyle = COLORS.borderStone;
  ctx.stroke();
  // Bevel: a darker inset face with a thin lit upper edge.
  octagon(ctx, cx, cy + cs * 0.04, cs * 0.33);
  ctx.fillStyle = rgba(COLORS.bgCanvas, 0.38);
  ctx.fill();
  ctx.lineWidth = 1;
  ctx.strokeStyle = rgba(COLORS.textAsh, 0.22);
  ctx.stroke();
  // Rim rivets at the four diagonal corners.
  [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([sx = 0, sy = 0], i) => {
    dot(ctx, cx + sx * cs * 0.3, cy + cs * 0.04 + sy * cs * 0.3, Math.max(1.2, cs * 0.028), rgba(i % 2 === 0 ? COLORS.accentSpectral : COLORS.accentLantern, 0.6));
  });
}

const foundationSlot = createSpriteSlot();

/** Repaint count of the cached plinth sprite, for tests. */
export function foundationPaints(): number {
  return foundationSlot.paints;
}

/** Plinth under every placed tower, blitted from one sprite cached per (cellSize, cache dpr <= 2). */
export function drawNodeFoundations(ctx: Ctx, l: Layout, view: GameView): void {
  const cs = l.cellSize;
  if (view.sim.nodes.length === 0 || !(cs > 0)) return;
  const dpr = contextCacheDpr(ctx);
  // The plinth spans about +/-0.45 cells around the center; pad for the stroke.
  const sprite = foundationSlot.get(`${cs}@${dpr}`, cs + 6, dpr, (c, half) => paintFoundation(c, half, half, cs));
  ctx.save();
  for (const node of view.sim.nodes) {
    const c = cellCenter(l, node.x, node.y);
    if (sprite) ctx.drawImage(sprite.canvas, c.x - sprite.size / 2, c.y - sprite.size / 2, sprite.size, sprite.size);
    else paintFoundation(ctx, c.x, c.y, cs);
  }
  ctx.restore();
}
