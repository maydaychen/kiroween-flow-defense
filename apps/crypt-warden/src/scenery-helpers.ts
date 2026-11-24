import { cellKey, type GridPoint } from "@kiroween/flow-defense-core";
import { rgba } from "./theme";

type Ctx = CanvasRenderingContext2D;
type Routes = readonly (readonly GridPoint[])[];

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
