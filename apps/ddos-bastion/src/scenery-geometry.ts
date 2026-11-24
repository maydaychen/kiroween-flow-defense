import { cellKey, type GridMap, type GridPoint } from "@kiroween/flow-defense-core";
import { COLORS, rgba } from "./theme";

type Ctx = CanvasRenderingContext2D;
export type Routes = readonly (readonly GridPoint[])[];

/** Off-path scenery sprite kinds. Declared here (not in sprite-assets) so the planner stays free of asset imports. */
export type SceneryPropKind = "rack" | "cooling" | "cable" | "console";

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
  /** Horizontal mirror. Never set for the console or cable bay, whose lit edges are directional. */
  flip: boolean;
}

/** Deterministic hash noise in [0, 1) for a cell. */
export function cellHash(x: number, y: number): number {
  const s = Math.sin(x * 127.1 + y * 311.7 + 224.1) * 43758.5453;
  return s - Math.floor(s);
}

/** Independent hash stream `salt` for a cell. */
function stream(x: number, y: number, salt: number): number {
  return cellHash(x + salt * 37, y + salt * 53);
}

/** Low-profile equipment only: tall racks must never hide the fiber lane next to them. */
const ROADSIDE_KINDS: readonly SceneryPropKind[] = ["cable", "console", "cooling"];
const FRAME_KINDS: readonly SceneryPropKind[] = ["rack", "cooling"];
const ALL_KINDS: readonly SceneryPropKind[] = ["rack", "cooling", "cable", "console"];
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
      if (stream(x, y, 1) >= (roadside ? ROADSIDE_FILL : OPEN_FILL)) continue;
      const edgeX = x === 0 || x === w - 1;
      const edgeY = y === 0 || y === h - 1;
      const pool = roadside ? ROADSIDE_KINDS : (edgeX && edgeY) || ((edgeX || edgeY) && stream(x, y, 2) < 0.75) ? FRAME_KINDS : ALL_KINDS;
      const u = stream(x, y, 3);
      let kind = pick(pool, u, 0);
      // Neighbour-aware variety: step to the next kind when the left or upper cell already shows this one.
      if (kind === chosen.get(cellKey(x - 1, y)) || kind === chosen.get(cellKey(x, y - 1))) kind = pick(pool, u, 1);
      chosen.set(key, kind);
      if (occupiedKeys.has(key)) continue;
      plan.push({
        x,
        y,
        kind,
        scale: 0.76 + stream(x, y, 4) * 0.18,
        jx: (stream(x, y, 5) - 0.5) * 0.12,
        jy: (stream(x, y, 6) - 0.5) * 0.12,
        flip: kind !== "console" && kind !== "cable" && (x % 2 === 1) !== (stream(x, y, 7) > 0.5)
      });
    }
  }
  return plan;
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
