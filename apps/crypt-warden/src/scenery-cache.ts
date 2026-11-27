import { cellKey, type GridMap, type GridPoint } from "@kiroween/flow-defense-core";
import { edgeKey, routeStarts, type Routes } from "./scenery-helpers";
import { cacheDpr } from "./game";
import { rgba } from "./theme";

type Ctx = CanvasRenderingContext2D;

/** Static route topology, derived once per `sim.expandedRoutes` array (stable across simulation steps). */
export interface RouteTopology {
  /** Unique route cells in first-visit order. */
  readonly cells: readonly GridPoint[];
  readonly cellKeys: ReadonlySet<string>;
  /** Undirected edges between consecutive route cells (see `edgeKey`). */
  readonly edges: ReadonlySet<string>;
  readonly starts: ReadonlyMap<string, GridPoint>;
  /** Cell-exact signature of every route, safe to embed in cache keys. */
  readonly signature: string;
}

let topologies = new WeakMap<Routes, RouteTopology>();
let mapSignatures = new WeakMap<GridMap, string>();
const stats = { topologyScans: 0, mapScans: 0 };
/** Reset hooks of caches created by `createLayerCache`, `createSpriteSlot`, or registered by other scenery modules. */
const resetters = new Set<() => void>();

/** Registers module-level cache state that `resetSceneryCaches` must clear. */
export function onSceneryReset(reset: () => void): void {
  resetters.add(reset);
}

/** Offscreen cache resolution for a context whose transform is the main-canvas DPR (capped by `cacheDpr`). */
export function contextCacheDpr(ctx: Ctx): number {
  return cacheDpr(typeof ctx.getTransform === "function" ? ctx.getTransform().a : 1);
}

/** Counters for tests: how many times a topology or map signature was actually rebuilt. */
export function sceneryCacheStats(): Readonly<typeof stats> {
  return { ...stats };
}

export function routeTopology(routes: Routes): RouteTopology {
  const hit = topologies.get(routes);
  if (hit) return hit;
  stats.topologyScans += 1;
  const cellKeys = new Set<string>();
  const cells: GridPoint[] = [];
  const edges = new Set<string>();
  const parts: string[] = [];
  for (const route of routes) {
    const sig: string[] = [];
    route.forEach((cell, i) => {
      const key = cellKey(cell.x, cell.y);
      sig.push(`${cell.x},${cell.y}`);
      if (!cellKeys.has(key)) {
        cellKeys.add(key);
        cells.push(cell);
      }
      const next = route[i + 1];
      if (next) edges.add(edgeKey(cell, next));
    });
    parts.push(sig.join(";"));
  }
  const topo: RouteTopology = { cells, cellKeys, edges, starts: routeStarts(routes), signature: parts.join("|") };
  topologies.set(routes, topo);
  return topo;
}

/** `WxH:blocked cells` signature of a blueprint map, cached per map object. */
export function mapSignature(map: GridMap): string {
  const hit = mapSignatures.get(map);
  if (hit !== undefined) return hit;
  stats.mapScans += 1;
  const sig = `${map.width}x${map.height}:${(map.blockedCells ?? []).map((c) => `${c.x},${c.y}`).join(";")}`;
  mapSignatures.set(map, sig);
  return sig;
}

/** One independent offscreen slot per static layer, so layers never evict each other. */
export interface LayerCache {
  key: string | null;
  canvas: HTMLCanvasElement | null;
  /** Number of repaints, for tests and profiling. */
  paints: number;
}

export function createLayerCache(): LayerCache {
  const layer: LayerCache = { key: null, canvas: null, paints: 0 };
  onSceneryReset(() => Object.assign(layer, { key: null, canvas: null, paints: 0 }));
  return layer;
}

function offscreen(existing: HTMLCanvasElement | null): { canvas: HTMLCanvasElement; off: Ctx } | null {
  if (typeof document === "undefined") return null;
  const canvas = existing ?? document.createElement("canvas");
  const off = canvas.getContext("2d");
  return off ? { canvas, off } : null;
}

function prepare(canvas: HTMLCanvasElement, off: Ctx, w: number, h: number, dpr: number): void {
  canvas.width = Math.max(1, Math.round(w * dpr));
  canvas.height = Math.max(1, Math.round(h * dpr));
  off.setTransform(dpr, 0, 0, dpr, 0, 0);
  off.imageSmoothingEnabled = true;
  off.imageSmoothingQuality = "high";
  off.clearRect(0, 0, w, h);
}

/** Blit a full-viewport static layer from its own slot, repainting only when `key` changes. Paints directly without a DOM. */
export function drawCachedLayer(ctx: Ctx, layer: LayerCache, key: string, w: number, h: number, dpr: number, paint: (c: Ctx) => void): void {
  const slot = offscreen(layer.canvas);
  if (!slot) return paint(ctx);
  layer.canvas = slot.canvas;
  if (layer.key !== key) {
    prepare(slot.canvas, slot.off, w, h, dpr);
    paint(slot.off);
    layer.key = key;
    layer.paints += 1;
  }
  ctx.drawImage(slot.canvas, 0, 0, w, h);
}

/** Square sprite of `size` CSS px centered on its own origin, rendered at `dpr`. */
export interface CachedSprite {
  canvas: HTMLCanvasElement;
  /** CSS-pixel edge length matching the backing store exactly. */
  size: number;
}

function renderSprite(minSize: number, dpr: number, paint: (c: Ctx, half: number) => void): CachedSprite | null {
  const slot = offscreen(null);
  if (!slot || !(minSize > 0)) return null;
  const px = Math.max(1, Math.ceil(minSize * dpr));
  const size = px / dpr;
  prepare(slot.canvas, slot.off, size, size, dpr);
  paint(slot.off, size / 2);
  return { canvas: slot.canvas, size };
}

/** Single-entry sprite slot keyed by a caller string (e.g. `cellSize@dpr`). */
export function createSpriteSlot(): { get(key: string, minSize: number, dpr: number, paint: (c: Ctx, half: number) => void): CachedSprite | null; readonly paints: number } {
  let cur: { key: string; sprite: CachedSprite | null } | null = null;
  let paints = 0;
  onSceneryReset(() => {
    cur = null;
    paints = 0;
  });
  return {
    get(key, minSize, dpr, paint) {
      if (cur?.key !== key) {
        cur = { key, sprite: renderSprite(minSize, dpr, paint) };
        paints += 1;
      }
      return cur.sprite;
    },
    get paints() {
      return paints;
    }
  };
}

/** Edge length (device px) of every glow stamp; a smooth radial falloff upscales invisibly to any lamp range. */
export const GLOW_STAMP_PX = 256;
const glowStamps = new Map<string, HTMLCanvasElement | null>();

function renderGlowStamp(color: string, alpha: number): HTMLCanvasElement | null {
  const slot = offscreen(null);
  if (!slot) return null;
  const { canvas, off } = slot;
  canvas.width = GLOW_STAMP_PX;
  canvas.height = GLOW_STAMP_PX;
  off.setTransform(1, 0, 0, 1, 0, 0);
  off.clearRect(0, 0, GLOW_STAMP_PX, GLOW_STAMP_PX);
  const half = GLOW_STAMP_PX / 2;
  const g = off.createRadialGradient(half, half, 0, half, half, half);
  g.addColorStop(0, rgba(color, alpha));
  g.addColorStop(1, rgba(color, 0));
  off.fillStyle = g;
  off.fillRect(0, 0, GLOW_STAMP_PX, GLOW_STAMP_PX);
  return canvas;
}

/**
 * Normalized radial light (`alpha` at the center fading to 0 at the stamp edge), one fixed-size stamp per (color, alpha).
 * Radius and DPR are not part of the key: callers scale the stamp at draw time, so any number of lamp ranges share it.
 */
export function glowStamp(color: string, alpha: number): HTMLCanvasElement | null {
  const key = `${color}:${alpha}`;
  if (!glowStamps.has(key)) glowStamps.set(key, renderGlowStamp(color, alpha));
  return glowStamps.get(key) ?? null;
}

/** One radial light of radius `r` centered on (x, y): a scaled stamp blit, or a live gradient without an offscreen canvas. */
export function drawGlow(ctx: Ctx, color: string, alpha: number, x: number, y: number, r: number): void {
  if (!(r > 0)) return;
  const stamp = glowStamp(color, alpha);
  if (stamp) {
    ctx.drawImage(stamp, x - r, y - r, r * 2, r * 2);
    return;
  }
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, rgba(color, alpha));
  g.addColorStop(1, rgba(color, 0));
  ctx.fillStyle = g;
  ctx.fillRect(x - r, y - r, r * 2, r * 2);
}

/** Drops every module-level scenery cache (layers, sprite slots, glow stamps, topology/map signatures) and counters. */
export function resetSceneryCaches(): void {
  topologies = new WeakMap();
  mapSignatures = new WeakMap();
  stats.topologyScans = 0;
  stats.mapScans = 0;
  glowStamps.clear();
  for (const reset of resetters) reset();
}
