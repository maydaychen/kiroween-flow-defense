import { cellKey, type GridMap, type GridPoint } from "@kiroween/flow-defense-core";
import { rgba } from "./theme";

type Ctx = CanvasRenderingContext2D;
export type Routes = readonly (readonly GridPoint[])[];

/** Off-path scenery sprite kinds. Declared here (not in sprite-assets) so the planner stays free of asset imports. */
export type SceneryPropKind = "tree" | "pumpkin" | "ruin" | "boulders";

export interface PropPlacement {
  /** Grid cell the prop belongs to. */
  x: number;
  y: number;
  kind: SceneryPropKind;
  /** Sprite size as a fraction of the cell, 0.76..0.94. */
  scale: number;
  /** Sub-cell jitter in cell units, within +/-0.06. */
  jx: number;
  jy: number;
  flip: boolean;
}

/** Low-profile props only: tall trees and ruins must never hide the lane next to them. */
const ROADSIDE_KINDS: readonly SceneryPropKind[] = ["pumpkin", "boulders"];
const FRAME_KINDS: readonly SceneryPropKind[] = ["tree", "ruin"];
const ALL_KINDS: readonly SceneryPropKind[] = ["tree", "pumpkin", "ruin", "boulders"];
const ROADSIDE_FILL = 0.52;
const OPEN_FILL = 0.78;
const MAX_CELLS = 1_000_000;

function pick(pool: readonly SceneryPropKind[], u: number, shift: number): SceneryPropKind {
  return pool[(Math.min(pool.length - 1, Math.floor(u * pool.length)) + shift) % pool.length] as SceneryPropKind;
}

/**
 * Deterministic off-path scenery plan, sorted by y then x (painter's order).
 * Skips route cells, blocked cells, and `occupiedKeys`. Occupied cells are filtered after
 * every choice is made, so occupying a cell never changes any other cell's prop.
 */
export function planOffPathProps(map: GridMap, routes: Routes, occupiedKeys: ReadonlySet<string>): PropPlacement[] {
  const w = Math.floor(map.width);
  const h = Math.floor(map.height);
  if (!(w > 0 && h > 0 && w * h <= MAX_CELLS)) return [];
  const road = new Set<string>();
  for (const route of routes) for (const c of route) road.add(cellKey(c.x, c.y));
  const blocked = new Set((map.blockedCells ?? []).map((c) => cellKey(c.x, c.y)));
  const chosen = new Map<string, SceneryPropKind>();
  const plan: PropPlacement[] = [];
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const key = cellKey(x, y);
      if (road.has(key) || blocked.has(key)) continue;
      // Chebyshev distance 1 means one of the 8 neighbours is a route cell; every other cell is >= 2.
      let roadside = false;
      for (let dy = -1; dy <= 1; dy += 1) for (let dx = -1; dx <= 1; dx += 1) roadside ||= road.has(cellKey(x + dx, y + dy));
      const n = x * 97 + y * 1013;
      if (unit(n, 1) >= (roadside ? ROADSIDE_FILL : OPEN_FILL)) continue;
      const edgeX = x === 0 || x === w - 1;
      const edgeY = y === 0 || y === h - 1;
      const pool = roadside ? ROADSIDE_KINDS : (edgeX && edgeY) || ((edgeX || edgeY) && unit(n, 2) < 0.75) ? FRAME_KINDS : ALL_KINDS;
      const u = unit(n, 3);
      let kind = pick(pool, u, 0);
      // Neighbour-aware variety: step to the next kind when the left or upper cell already shows this one.
      if (kind === chosen.get(cellKey(x - 1, y)) || kind === chosen.get(cellKey(x, y - 1))) kind = pick(pool, u, 1);
      chosen.set(key, kind);
      if (occupiedKeys.has(key)) continue;
      plan.push({
        x,
        y,
        kind,
        scale: 0.76 + unit(n, 4) * 0.18,
        jx: (unit(n, 5) - 0.5) * 0.12,
        jy: (unit(n, 6) - 0.5) * 0.12,
        flip: (x % 2 === 1) !== (unit(n, 7) > 0.5)
      });
    }
  }
  return plan;
}

export function unit(i: number, salt: number): number {
  const s = Math.sin(i * 127.1 + salt * 311.7) * 43758.5453;
  return s - Math.floor(s);
}

/** Soft radial glow fading to transparent at radius `r`. */
export function glow(ctx: Ctx, x: number, y: number, r: number, color: string, alpha: number): void {
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, rgba(color, alpha));
  g.addColorStop(1, rgba(color, 0));
  ctx.fillStyle = g;
  ctx.fillRect(x - r, y - r, r * 2, r * 2);
}

/** Draw a square tile rotated by `quarter` * 90 degrees, always inside its own cell. */
export function drawTile(ctx: Ctx, img: HTMLImageElement, x: number, y: number, size: number, quarter: number): void {
  ctx.save();
  ctx.translate(x + size / 2, y + size / 2);
  ctx.rotate((((quarter % 4) + 4) % 4) * (Math.PI / 2));
  ctx.drawImage(img, -size / 2, -size / 2, size, size);
  ctx.restore();
}

/** Stroke the cell edge facing `dx,dy`, inset toward the cell interior by `inset` px. */
export function curb(ctx: Ctx, x: number, y: number, cs: number, [dx, dy]: readonly [number, number], inset: number, lw: number, style: string): void {
  ctx.lineWidth = lw;
  ctx.strokeStyle = style;
  ctx.beginPath();
  if (dx !== 0) {
    const ex = x + (dx > 0 ? cs - inset : inset);
    ctx.moveTo(ex, y);
    ctx.lineTo(ex, y + cs);
  } else {
    const ey = y + (dy > 0 ? cs - inset : inset);
    ctx.moveTo(x, ey);
    ctx.lineTo(x + cs, ey);
  }
  ctx.stroke();
}

export function dot(ctx: Ctx, x: number, y: number, r: number, style: string): void {
  ctx.fillStyle = style;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
}

/** First cell of every route, de-duplicated by cell. */
export function routeStarts(routes: Routes): Map<string, GridPoint> {
  const starts = new Map<string, GridPoint>();
  for (const route of routes) {
    const first = route[0];
    if (first) starts.set(cellKey(first.x, first.y), first);
  }
  return starts;
}

/** Undirected key for the edge between two cells, identical in both directions. */
export function edgeKey(a: GridPoint, b: GridPoint): string {
  const [ka, kb] = [cellKey(a.x, a.y), cellKey(b.x, b.y)];
  return ka < kb ? `${ka}|${kb}` : `${kb}|${ka}`;
}
