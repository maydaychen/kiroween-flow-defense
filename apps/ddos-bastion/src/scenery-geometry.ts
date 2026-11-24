import { cellKey, type GridPoint } from "@kiroween/flow-defense-core";
import { COLORS, rgba } from "./theme";

type Ctx = CanvasRenderingContext2D;
export type Routes = readonly (readonly GridPoint[])[];

/** Deterministic hash noise in [0, 1) for a cell. */
export function cellHash(x: number, y: number): number {
  const s = Math.sin(x * 127.1 + y * 311.7 + 224.1) * 43758.5453;
  return s - Math.floor(s);
}

/** Begin a path through `pts` (optionally closed); the caller strokes or fills it. */
export function poly(ctx: Ctx, pts: readonly (readonly number[])[], close = false): void {
  ctx.beginPath();
  pts.forEach(([x = 0, y = 0], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
  if (close) ctx.closePath();
}

export function halo(ctx: Ctx, x: number, y: number, r: number, alpha: number, color: string = COLORS.accentHealthy): void {
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, rgba(color, alpha));
  g.addColorStop(1, rgba(color, 0));
  ctx.fillStyle = g;
  ctx.fillRect(x - r, y - r, r * 2, r * 2);
}

/** Cells shared by 2+ routes where 3+ distinct route-connected neighbours meet. */
export function findJunctions(routes: Routes): GridPoint[] {
  const info = new Map<string, { cell: GridPoint; hits: number; links: Set<string> }>();
  for (const route of routes) {
    const seen = new Set<string>();
    route.forEach((cell, i) => {
      const key = cellKey(cell.x, cell.y);
      const e = info.get(key) ?? { cell, hits: 0, links: new Set<string>() };
      if (!seen.has(key)) e.hits += 1;
      seen.add(key);
      for (const n of [route[i - 1], route[i + 1]]) if (n && cellKey(n.x, n.y) !== key) e.links.add(cellKey(n.x, n.y));
      info.set(key, e);
    });
  }
  return [...info.values()].filter((e) => e.hits >= 2 && e.links.size >= 3).map((e) => e.cell);
}
