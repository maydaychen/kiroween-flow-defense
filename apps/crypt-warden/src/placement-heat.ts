import { cellKey, getNodeRange, type GridPoint, type SimulationState } from "@kiroween/flow-defense-core";
import { cellCenter, coverageCount, isFreeCell, type GameView, type Layout } from "./game";
import { drawNode } from "./sprites";
import { COLORS, FONTS, rgba } from "./theme";

/** Path-coverage heat for every free plot while a tower is armed. */
export interface PlacementHeat {
  /** Covered path tiles keyed by `cellKey(x, y)`, free plots only. */
  counts: Map<string, number>;
  max: number;
}

/**
 * Static per-plot coverage, keyed by the route topology (`sim.expandedRoutes` is shared by every state
 * cloned from one createSimulation call) and then by `nodeTypeId|level|range`. Routes and obstacles never
 * change during a run, so towers placed or sold only filter plots out instead of rescanning every route tile.
 */
const coverageTables = new WeakMap<readonly GridPoint[][], Map<string, ReadonlyMap<string, number>>>();

/** Route tiles a tower of `buildId` at `level` covers from every plot that is not a route or obstacle. */
export function staticCoverageTable(sim: SimulationState, buildId: string, level = 1): ReadonlyMap<string, number> | null {
  const bp = sim.blueprint.nodeTypes.find((n) => n.id === buildId);
  if (!bp) return null;
  const range = getNodeRange(bp, level);
  let byTower = coverageTables.get(sim.expandedRoutes);
  if (!byTower) {
    byTower = new Map();
    coverageTables.set(sim.expandedRoutes, byTower);
  }
  const key = `${sim.blueprint.id}|${buildId}|${level}|${range}`;
  const hit = byTower.get(key);
  if (hit) return hit;
  const table = new Map<string, number>();
  const { width, height } = sim.blueprint.map;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const k = cellKey(x, y);
      if (!sim.occupiedCells.has(k)) table.set(k, coverageCount(sim.expandedRoutes, { x, y }, range));
    }
  }
  byTower.set(key, table);
  return table;
}

/** Counts the route tiles a Lv.1 tower of `buildId` would cover from each free plot. */
export function computePlacementHeat(sim: SimulationState, buildId: string): PlacementHeat {
  const counts = new Map<string, number>();
  const table = staticCoverageTable(sim, buildId);
  if (!table) return { counts, max: 0 };
  const blocked = new Set(sim.nodes.map((n) => cellKey(n.x, n.y)));
  let max = 0;
  for (const [k, n] of table) {
    if (blocked.has(k)) continue;
    counts.set(k, n);
    if (n > max) max = n;
  }
  return { counts, max };
}

/** Name of the first upcoming-wave threat weak to the armed tower's damage tag, or null. */
export function weakAgainstNextWave(sim: SimulationState, buildId: string): string | null {
  if (sim.phase === "victory" || sim.phase === "defeat") return null;
  const bp = sim.blueprint.nodeTypes.find((n) => n.id === buildId);
  const waves = sim.blueprint.waves;
  const wave = waves[Math.min(Math.max(0, sim.currentWaveIndex), waves.length - 1)];
  if (!bp || !wave) return null;
  for (const g of wave.groups) {
    const t = sim.blueprint.threatTypes.find((tt) => tt.id === g.threatTypeId);
    if (t?.weakTag === bp.damageTag) return t.name;
  }
  return null;
}

/** Tooltip lines shown beside a hovered free plot: `Covers N tiles` and optionally `WEAK vs <Threat>`. */
export function placementHint(sim: SimulationState, buildId: string, cell: GridPoint): string[] | null {
  const n = isFreeCell(sim, cell) ? staticCoverageTable(sim, buildId)?.get(cellKey(cell.x, cell.y)) : undefined;
  if (n === undefined) return null;
  const lines = [`Covers ${n} ${n === 1 ? "tile" : "tiles"}`];
  const weak = weakAgainstNextWave(sim, buildId);
  if (weak) lines.push(`WEAK vs ${weak}`);
  return lines;
}

/** Memoizes heat by armed tower and occupied plots so the scan runs only when the board changes. */
export function createHeatCache(): (sim: SimulationState, buildId: string) => PlacementHeat {
  let key = "";
  let cached: PlacementHeat = { counts: new Map(), max: 0 };
  return (sim, buildId) => {
    const next = `${buildId}|${sim.blueprint.id}|${sim.nodes.map((n) => cellKey(n.x, n.y)).join(";")}`;
    if (next !== key) {
      key = next;
      cached = computePlacementHeat(sim, buildId);
    }
    return cached;
  };
}

type Ctx = CanvasRenderingContext2D;

/** Soft amber/spectral heat: plots covering more path tiles glow brighter. */
export function drawBuildHeat(ctx: Ctx, l: Layout, view: GameView, heat: PlacementHeat): void {
  if (!view.buildId) return;
  for (const [key, n] of heat.counts) {
    const [xs, ys] = key.split(",");
    const x = Number(xs);
    const y = Number(ys);
    const px = l.offsetX + x * l.cellSize;
    const py = l.offsetY + y * l.cellSize;
    const k = heat.max > 0 ? n / heat.max : 0;
    ctx.fillStyle = rgba(COLORS.accentSpectral, 0.06);
    ctx.fillRect(px + 1, py + 1, l.cellSize - 2, l.cellSize - 2);
    if (k > 0) {
      const c = cellCenter(l, x, y);
      const g = ctx.createRadialGradient(c.x, c.y, 0, c.x, c.y, l.cellSize * 0.7);
      g.addColorStop(0, rgba(COLORS.accentLantern, 0.08 + 0.34 * k * k));
      g.addColorStop(1, rgba(COLORS.accentLantern, 0.02));
      ctx.fillStyle = g;
      ctx.fillRect(px + 1, py + 1, l.cellSize - 2, l.cellSize - 2);
    }
    ctx.strokeStyle = rgba(k >= 0.85 ? COLORS.accentLantern : COLORS.accentSpectral, 0.25 + 0.35 * k);
    ctx.lineWidth = 1;
    ctx.strokeRect(px + 1.5, py + 1.5, l.cellSize - 3, l.cellSize - 3);
  }
}

function dashedCircle(ctx: Ctx, x: number, y: number, r: number, color: string): void {
  ctx.save();
  ctx.setLineDash([6, 5]);
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = color;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

function drawHint(ctx: Ctx, l: Layout, cell: GridPoint, lines: readonly string[], w: number): void {
  const fs = Math.max(11, Math.round(l.cellSize * 0.22));
  ctx.save();
  ctx.font = `700 ${fs}px ${FONTS.telemetry}`;
  ctx.textBaseline = "middle";
  ctx.textAlign = "left";
  const pad = 6;
  const lh = fs + 4;
  const bw = Math.max(...lines.map((s) => ctx.measureText(s).width)) + pad * 2;
  const bh = lines.length * lh + pad;
  let bx = l.offsetX + (cell.x + 1) * l.cellSize + 4;
  if (bx + bw > w - 4) bx = l.offsetX + cell.x * l.cellSize - bw - 4;
  const by = l.offsetY + cell.y * l.cellSize;
  ctx.fillStyle = rgba(COLORS.bgSurface, 0.94);
  ctx.fillRect(bx, by, bw, bh);
  ctx.strokeStyle = COLORS.borderStone;
  ctx.lineWidth = 1;
  ctx.strokeRect(bx + 0.5, by + 0.5, bw - 1, bh - 1);
  lines.forEach((s, i) => {
    ctx.fillStyle = s.startsWith("WEAK") ? COLORS.accentLantern : COLORS.textParchment;
    ctx.fillText(s, bx + pad, by + pad / 2 + lh * (i + 0.5));
  });
  ctx.restore();
}

/** Hover ghost: translucent tower, validity tint, dashed range ring, and the coverage tooltip. */
export function drawPlacementPreview(ctx: Ctx, l: Layout, view: GameView, t: number, w: number): void {
  const cell = view.hover;
  if (!cell) return;
  const c = cellCenter(l, cell.x, cell.y);
  const x = l.offsetX + cell.x * l.cellSize;
  const y = l.offsetY + cell.y * l.cellSize;
  if (!view.buildId) {
    ctx.strokeStyle = rgba(COLORS.textParchment, 0.35);
    ctx.lineWidth = 1;
    ctx.strokeRect(x + 0.5, y + 0.5, l.cellSize - 1, l.cellSize - 1);
    return;
  }
  const bp = view.sim.blueprint.nodeTypes.find((n) => n.id === view.buildId);
  if (!bp) return;
  const ok = isFreeCell(view.sim, cell);
  const tint = ok ? COLORS.accentSpectral : COLORS.dangerBlood;
  ctx.fillStyle = rgba(tint, 0.25);
  ctx.fillRect(x, y, l.cellSize, l.cellSize);
  ctx.save();
  ctx.globalAlpha = 0.55;
  drawNode(ctx, bp.id, c.x, c.y, l.cellSize, 0, t);
  ctx.restore();
  dashedCircle(ctx, c.x, c.y, getNodeRange(bp, 1) * l.cellSize, rgba(tint, 0.9));
  const lines = ok ? placementHint(view.sim, bp.id, cell) : null;
  if (lines) drawHint(ctx, l, cell, lines, w);
}
