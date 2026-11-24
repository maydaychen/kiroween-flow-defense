import { cellKey, type GridMap, type GridPoint } from "@kiroween/flow-defense-core";
import { cellCenter, type GameView, type Layout } from "./game";
import { findJunctions, halo, poly, type Routes } from "./scenery-geometry";
import { drawBadge, drawIngressPorts, ingressStarts } from "./scenery-ingress";
import { getBackdropImage, getFloorTile, getJunctionSprite } from "./sprite-assets";
import { COLORS, FONTS, rgba } from "./theme";

type Ctx = CanvasRenderingContext2D;

/** Packet dash speed in cells per second at 1x. The 2x clock runs twice as fast. */
const PACKET_CELLS_PER_S = 1.6;
/** Rack grid and scanline overlays stay at or below 0.10 opacity. */
const GRID_ALPHA = 0.06;
/** Light phosphor scrim: the painted floorscape shows through while nodes, beams, and highlights stay on top. */
const FLOOR_SCRIM = 0.26;
const SWEEP_PERIOD_MS = 9000;

/** Excel-style bijective label: A..Z, AA..AZ, BA.. so every row gets a unique tag. */
function rowLabel(index: number): string {
  let n = index;
  let label = "";
  while (n >= 0) {
    label = String.fromCharCode(65 + (n % 26)) + label;
    n = Math.floor(n / 26) - 1;
  }
  return label;
}

/** Row letters and column numbers, drawn only in the outer margin so they never crowd tiles. */
function drawMarginLabels(ctx: Ctx, l: Layout, map: GridMap): void {
  ctx.fillStyle = rgba(COLORS.textMuted, 0.55);
  if (l.offsetY >= 16) {
    ctx.font = `600 ${Math.min(10, Math.floor(l.offsetY * 0.5))}px ${FONTS.telemetry}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "alphabetic";
    for (let x = 0; x < map.width; x += 1) ctx.fillText(String(x + 1).padStart(2, "0"), l.offsetX + (x + 0.5) * l.cellSize, l.offsetY - 7);
  }
  if (l.offsetX >= 20) {
    ctx.font = `600 ${Math.min(10, Math.floor(l.offsetX * 0.4))}px ${FONTS.telemetry}`;
    ctx.textAlign = "right";
    ctx.textBaseline = "middle";
    for (let y = 0; y < map.height; y += 1) ctx.fillText(rowLabel(y), l.offsetX - 8, l.offsetY + (y + 0.5) * l.cellSize);
  }
}

let floorCache: { key: string; canvas: HTMLCanvasElement } | null = null;

/** Blit a static layer from an offscreen canvas, repainting only when `key` changes. Falls back to direct painting without a DOM. */
function drawCached(ctx: Ctx, key: string, w: number, h: number, dpr: number, paint: (c: Ctx) => void): void {
  const canvas = typeof document === "undefined" ? null : (floorCache?.canvas ?? document.createElement("canvas"));
  const off = canvas?.getContext("2d") ?? null;
  if (!canvas || !off) return paint(ctx);
  if (floorCache?.key !== key) {
    canvas.width = Math.max(1, Math.round(w * dpr));
    canvas.height = Math.max(1, Math.round(h * dpr));
    off.setTransform(dpr, 0, 0, dpr, 0, 0);
    off.imageSmoothingEnabled = true;
    off.imageSmoothingQuality = "high";
    paint(off);
    floorCache = { key, canvas };
  }
  ctx.drawImage(canvas, 0, 0, w, h);
}

/** Cover-crop `img` into (x, y, w, h): uniform scale, centered, clipped, aspect ratio preserved. */
function drawBackdropCover(ctx: Ctx, img: HTMLImageElement, x: number, y: number, w: number, h: number): void {
  const s = Math.max(w / img.naturalWidth, h / img.naturalHeight);
  const [dw, dh] = [img.naturalWidth * s, img.naturalHeight * s];
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  ctx.drawImage(img, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
  ctx.restore();
}

/** Corner rack brackets sit 3px inside the grid edge so no stroke pixel leaves the perimeter. */
const BRACKET_INSET = 3;
const LED_INSET = 5;

function cornerPoints(l: Layout, map: GridMap, inset: number): [number, number, number, number][] {
  const [x0, y0] = [l.offsetX + inset, l.offsetY + inset];
  const [x1, y1] = [l.offsetX + map.width * l.cellSize - inset, l.offsetY + map.height * l.cellSize - inset];
  return [[x0, y0, 1, 1], [x1, y0, -1, 1], [x0, y1, 1, -1], [x1, y1, -1, -1]];
}

function paintFloor(ctx: Ctx, l: Layout, map: GridMap, w: number, h: number, tile: HTMLImageElement | null, backdrop: HTMLImageElement | null): void {
  ctx.fillStyle = COLORS.bgCanvas;
  ctx.fillRect(0, 0, w, h);
  const cs = l.cellSize;
  const gw = map.width * cs;
  const gh = map.height * cs;
  ctx.fillStyle = COLORS.bgSurface;
  if (backdrop) drawBackdropCover(ctx, backdrop, l.offsetX, l.offsetY, gw, gh);
  else {
    // Tiled fallback until the painted backdrop has decoded. Uniform orientation keeps panel seams aligned.
    for (let y = 0; y < map.height; y += 1) {
      for (let x = 0; x < map.width; x += 1) {
        if (tile) ctx.drawImage(tile, l.offsetX + x * cs, l.offsetY + y * cs, cs, cs);
        else ctx.fillRect(l.offsetX + x * cs, l.offsetY + y * cs, cs, cs);
      }
    }
  }
  ctx.fillStyle = rgba(COLORS.bgCanvas, FLOOR_SCRIM);
  ctx.fillRect(l.offsetX, l.offsetY, gw, gh);
  ctx.lineWidth = 1;
  ctx.strokeStyle = rgba(COLORS.textPhosphor, GRID_ALPHA);
  ctx.beginPath();
  for (let x = 0; x <= map.width; x += 1) {
    const px = Math.round(l.offsetX + x * cs) + 0.5;
    ctx.moveTo(px, l.offsetY);
    ctx.lineTo(px, l.offsetY + gh);
  }
  for (let y = 0; y <= map.height; y += 1) {
    const py = Math.round(l.offsetY + y * cs) + 0.5;
    ctx.moveTo(l.offsetX, py);
    ctx.lineTo(l.offsetX + gw, py);
  }
  ctx.stroke();
  // Cyan corner brackets, inset inside the rack perimeter.
  const len = Math.max(10, cs * 0.5);
  ctx.lineWidth = 2;
  ctx.strokeStyle = rgba(COLORS.accentHealthy, 0.6);
  for (const [x, y, sx, sy] of cornerPoints(l, map, BRACKET_INSET)) {
    poly(ctx, [[x + sx * len, y], [x, y], [x, y + sy * len]]);
    ctx.stroke();
  }
  drawMarginLabels(ctx, l, map);
}

export function drawNocFloor(ctx: Ctx, l: Layout, map: GridMap, w: number, h: number, t: number): void {
  const tile = getFloorTile();
  const backdrop = getBackdropImage();
  const dpr = typeof ctx.getTransform === "function" ? ctx.getTransform().a : 1;
  const blocked = (map.blockedCells ?? []).map((c) => cellKey(c.x, c.y)).join(",");
  const key = `${w}x${h}@${dpr}:${map.width}x${map.height}:${blocked}:${tile ? 1 : 0}:${backdrop ? 1 : 0}:${l.cellSize}:${l.offsetX}:${l.offsetY}`;
  drawCached(ctx, key, w, h, dpr, (c) => paintFloor(c, l, map, w, h, tile, backdrop));
  // Rack status LEDs blink live above the cached layer, inside the grid perimeter.
  cornerPoints(l, map, LED_INSET).forEach(([x, y], i) => {
    ctx.fillStyle = rgba(COLORS.accentHealthy, 0.55 + 0.45 * Math.sin(t / 700 + i * 1.6));
    ctx.beginPath();
    ctx.arc(x, y, 1.8, 0, Math.PI * 2);
    ctx.fill();
  });
}

function strokeRoutes(ctx: Ctx, l: Layout, routes: Routes, width: number, style: string): void {
  ctx.lineWidth = width;
  ctx.strokeStyle = style;
  for (const route of routes) {
    poly(ctx, route.map((cell) => [l.offsetX + (cell.x + 0.5) * l.cellSize, l.offsetY + (cell.y + 0.5) * l.cellSize]));
    ctx.stroke();
  }
}

function drawJunctions(ctx: Ctx, l: Layout, junctions: readonly GridPoint[]): void {
  const cs = l.cellSize;
  const sprite = getJunctionSprite();
  for (const cell of junctions) {
    const c = cellCenter(l, cell.x, cell.y);
    halo(ctx, c.x, c.y, cs * 0.8, 0.14);
    if (sprite) {
      ctx.drawImage(sprite, c.x - cs * 0.47, c.y - cs * 0.47, cs * 0.94, cs * 0.94);
      continue;
    }
    poly(ctx, Array.from({ length: 8 }, (_, k) => [c.x + Math.cos((Math.PI / 4) * k + Math.PI / 8) * cs * 0.3, c.y + Math.sin((Math.PI / 4) * k + Math.PI / 8) * cs * 0.3]), true);
    ctx.fillStyle = rgba(COLORS.bgCanvas, 0.85);
    ctx.fill();
    ctx.strokeStyle = rgba(COLORS.accentHealthy, 0.85);
    ctx.lineWidth = 2;
    ctx.stroke();
  }
}

/** Layered fiber bus. Z-order: sleeves, junctions and ingress ports, trace fill plus packet dashes, `IN-n` badges. */
export function drawFiberTopology(ctx: Ctx, l: Layout, view: GameView, _t: number): void {
  const cs = l.cellSize;
  const routes = view.sim.expandedRoutes;
  ctx.save();
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  ctx.setLineDash([]);
  strokeRoutes(ctx, l, routes, cs * 0.54 + 2, rgba(COLORS.accentHealthy, 0.16));
  strokeRoutes(ctx, l, routes, cs * 0.54, "#0b1826");
  ctx.restore();
  drawJunctions(ctx, l, findJunctions(routes));
  drawIngressPorts(ctx, l, view);
  ctx.save();
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  // Translucent channel fill keeps the junction pads and ingress ports readable underneath.
  strokeRoutes(ctx, l, routes, cs * 0.42, rgba(COLORS.linkTrace, 0.6));
  ctx.lineCap = "butt";
  ctx.setLineDash([cs * 0.2, cs * 0.6]);
  // A negative offset moves the dash pattern forward along the path.
  ctx.lineDashOffset = -((view.animClockMs / 1000) * PACKET_CELLS_PER_S * cs);
  strokeRoutes(ctx, l, routes, Math.max(2, cs * 0.07), rgba(COLORS.accentHealthy, 0.85));
  ctx.restore();
}

/** Ingress badges are drawn after the off-path props so multi-route labels stay legible above neighbouring equipment. */
export function drawIngressLabels(ctx: Ctx, l: Layout, view: GameView): void {
  for (const { cell, ids } of ingressStarts(view.sim.expandedRoutes)) drawBadge(ctx, l, cell, `IN-${ids.join("/")}`);
}

export function drawNocAmbience(ctx: Ctx, l: Layout, map: GridMap, t: number, reducedMotion: boolean): void {
  if (reducedMotion) return;
  const gw = map.width * l.cellSize;
  const gh = map.height * l.cellSize;
  const band = gw * 0.16;
  const x = l.offsetX - band + ((t / SWEEP_PERIOD_MS) % 1) * (gw + band);
  ctx.save();
  ctx.beginPath();
  ctx.rect(l.offsetX, l.offsetY, gw, gh);
  ctx.clip();
  const g = ctx.createLinearGradient(x, 0, x + band, 0);
  g.addColorStop(0, rgba(COLORS.accentHealthy, 0));
  g.addColorStop(0.7, rgba(COLORS.accentHealthy, 0.03));
  g.addColorStop(1, rgba(COLORS.accentHealthy, 0));
  ctx.fillStyle = g;
  ctx.fillRect(x, l.offsetY, band, gh);
  ctx.restore();
}
