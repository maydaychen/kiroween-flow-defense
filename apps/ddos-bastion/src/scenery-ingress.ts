import { cellKey, type GridPoint } from "@kiroween/flow-defense-core";
import { cellCenter, type GameView, type Layout } from "./game";
import { halo, poly, type Routes } from "./scenery-geometry";
import { getIngressSprite } from "./sprite-assets";
import { COLORS, FONTS, rgba } from "./theme";

type Ctx = CanvasRenderingContext2D;

/** Pill badge: a round-capped stroke gives the cyan border, a thinner dark stroke the fill. */
export function drawBadge(ctx: Ctx, l: Layout, cell: GridPoint, label: string): void {
  const px = Math.max(9, l.cellSize * 0.2);
  ctx.font = `700 ${px}px ${FONTS.telemetry}`;
  const bh = px * 1.4;
  const bw = ctx.measureText(label).width + px;
  const x = l.offsetX + cell.x * l.cellSize + 2;
  const y = l.offsetY + cell.y * l.cellSize + 2 + bh / 2;
  ctx.save();
  ctx.lineCap = "round";
  poly(ctx, [[x + bh / 2, y], [x + bw - bh / 2, y]]);
  ctx.lineWidth = bh + 2;
  ctx.strokeStyle = rgba(COLORS.accentHealthy, 0.9);
  ctx.stroke();
  ctx.lineWidth = bh;
  ctx.strokeStyle = rgba(COLORS.bgCanvas, 0.86);
  ctx.stroke();
  ctx.restore();
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillStyle = COLORS.textPhosphor;
  ctx.fillText(label, x + px / 2, y + 0.5);
}

type Ingress = { cell: GridPoint; ids: number[] };

/** One entry per unique route start, with every route index that begins there. */
export function ingressStarts(routes: Routes): Ingress[] {
  const starts = new Map<string, Ingress>();
  routes.forEach((route, i) => {
    const first = route[0];
    if (!first) return;
    const entry = starts.get(cellKey(first.x, first.y)) ?? { cell: first, ids: [] };
    entry.ids.push(i);
    starts.set(cellKey(first.x, first.y), entry);
  });
  return [...starts.values()];
}

/** Live while a wave runs and any of this ingress's routes carries a threat or a queued spawn. */
function ingressActive(view: GameView, ids: readonly number[]): boolean {
  const sim = view.sim;
  return sim.phase === "running" && (sim.threats.some((th) => ids.includes(th.routeIndex)) || sim.pendingSpawns.some((sp) => ids.includes(sp.routeIndex)));
}

/** Intake halo and port sprite. Pulses with the animation clock only while the route carries traffic. */
export function drawIngressPorts(ctx: Ctx, l: Layout, view: GameView): void {
  const cs = l.cellSize;
  const sprite = getIngressSprite();
  ingressStarts(view.sim.expandedRoutes).forEach(({ cell, ids }, n) => {
    const c = cellCenter(l, cell.x, cell.y);
    if (ingressActive(view, ids)) {
      const pulse = 0.5 + 0.5 * Math.sin(view.animClockMs / 450 + n);
      halo(ctx, c.x, c.y, cs * 0.95, 0.14 + 0.16 * pulse);
      halo(ctx, c.x, c.y, cs * 0.7, 0.08 + 0.14 * pulse, COLORS.dangerSla);
    } else {
      halo(ctx, c.x, c.y, cs * 0.95, 0.05);
      ctx.lineWidth = 1;
      ctx.strokeStyle = rgba(COLORS.accentHealthy, 0.22);
      ctx.beginPath();
      ctx.arc(c.x, c.y, cs * 0.5, 0, Math.PI * 2);
      ctx.stroke();
    }
    if (sprite) ctx.drawImage(sprite, c.x - cs * 0.46, c.y - cs * 0.46, cs * 0.92, cs * 0.92);
    else {
      ctx.fillStyle = rgba(COLORS.bgElevated, 0.9);
      ctx.strokeStyle = rgba(COLORS.accentHealthy, 0.8);
      ctx.lineWidth = 2;
      ctx.fillRect(c.x - cs * 0.36, c.y - cs * 0.36, cs * 0.72, cs * 0.72);
      ctx.strokeRect(c.x - cs * 0.36, c.y - cs * 0.36, cs * 0.72, cs * 0.72);
    }
  });
}
