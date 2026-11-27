import { cellKey, sampleRoutePosition, type GridMap } from "@kiroween/flow-defense-core";
import { cellCenter, type GameView, type Layout } from "./game";
import { getBackdropImage, getGroundTile, getPathTile, getSpawnGateSprite } from "./sprite-assets";
import { drawRune } from "./sprites";
import { COLORS, FIELD, rgba } from "./theme";
import { curb, dot, drawTile, edgeKey, glow, unit, type Routes } from "./scenery-helpers";
import { createLayerCache, drawCachedLayer, routeTopology, type RouteTopology } from "./scenery-cache";

type Ctx = CanvasRenderingContext2D;

const MIST_PER_ROUTE = 6;
const MIST_CYCLE_MS = 14000;
const FIREFLY_COUNT = 14;
/** Light nocturnal veil: the painted churchyard shows through while towers, beams, and highlights stay sharper. */
const GROUND_VEIL = 0.24;
const PATH_VEIL = 0.2;
const DIRS = [[0, -1], [0, 1], [-1, 0], [1, 0]] as const;

const groundLayer = createLayerCache();
const pathLayer = createLayerCache();

/** Repaint counters of the independent ground and path layers, for tests. */
export function staticLayerPaints(): { ground: number; path: number } {
  return { ground: groundLayer.paints, path: pathLayer.paints };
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

function sconce(ctx: Ctx, x: number, y: number, cs: number, t: number, i: number): void {
  const flicker = 0.5 + 0.5 * Math.sin(t / 120 + i * 1.9) * Math.sin(t / 310 + i * 0.7);
  ctx.save();
  ctx.globalCompositeOperation = "screen";
  glow(ctx, x, y, cs * 0.34, COLORS.accentLantern, 0.16 + 0.1 * flicker);
  ctx.restore();
  dot(ctx, x, y, Math.max(3, cs * 0.075), rgba(COLORS.borderStone, 0.95));
  dot(ctx, x, y, Math.max(1.5, cs * 0.035), rgba(COLORS.accentLantern, 0.55 + 0.35 * flicker));
}

function paintGround(ctx: Ctx, l: Layout, map: GridMap, w: number, h: number, tile: HTMLImageElement | null, backdrop: HTMLImageElement | null): void {
  ctx.fillStyle = COLORS.bgCanvas;
  ctx.fillRect(0, 0, w, h);
  const cs = l.cellSize;
  const gw = map.width * cs;
  const gh = map.height * cs;
  ctx.fillStyle = FIELD.ground;
  if (backdrop) drawBackdropCover(ctx, backdrop, l.offsetX, l.offsetY, gw, gh);
  else {
    // Tiled fallback until the painted backdrop has decoded.
    for (let y = 0; y < map.height; y += 1) {
      for (let x = 0; x < map.width; x += 1) {
        const px = l.offsetX + x * cs;
        const py = l.offsetY + y * cs;
        if (tile) drawTile(ctx, tile, px, py, cs, (x * 7 + y * 13) % 4);
        else ctx.fillRect(px, py, cs, cs);
      }
    }
  }
  ctx.fillStyle = rgba(COLORS.bgCanvas, GROUND_VEIL);
  ctx.fillRect(l.offsetX, l.offsetY, gw, gh);
  ctx.strokeStyle = rgba(COLORS.borderStone, 0.12);
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let x = 0; x <= map.width; x += 1) {
    ctx.moveTo(l.offsetX + x * cs, l.offsetY);
    ctx.lineTo(l.offsetX + x * cs, l.offsetY + gh);
  }
  for (let y = 0; y <= map.height; y += 1) {
    ctx.moveTo(l.offsetX, l.offsetY + y * cs);
    ctx.lineTo(l.offsetX + gw, l.offsetY + y * cs);
  }
  ctx.stroke();
  // Cold moonlight from the upper left, then an edge vignette.
  ctx.save();
  ctx.beginPath();
  ctx.rect(l.offsetX, l.offsetY, gw, gh);
  ctx.clip();
  glow(ctx, l.offsetX + gw * 0.12, l.offsetY + gh * 0.05, Math.max(gw, gh) * 0.8, COLORS.accentFrost, 0.09);
  ctx.restore();
  const [cx, cy] = [l.offsetX + gw / 2, l.offsetY + gh / 2];
  const vig = ctx.createRadialGradient(cx, cy, Math.min(gw, gh) * 0.4, cx, cy, Math.max(gw, gh) * 0.72);
  vig.addColorStop(0, rgba(COLORS.bgCanvas, 0));
  vig.addColorStop(1, rgba(COLORS.bgCanvas, 0.5));
  ctx.fillStyle = vig;
  ctx.fillRect(l.offsetX, l.offsetY, gw, gh);
  // Wrought-iron rail hugging the outside of the field, with a thin inner highlight.
  for (const [lw, style, o] of [[3, rgba(COLORS.borderStone, 0.72), 2], [1, rgba(FIELD.stone, 0.5), 0.5]] as const) {
    ctx.lineWidth = lw;
    ctx.strokeStyle = style;
    ctx.strokeRect(l.offsetX - o, l.offsetY - o, gw + 2 * o, gh + 2 * o);
  }
}

export function drawCemeteryGround(ctx: Ctx, l: Layout, map: GridMap, w: number, h: number, t: number): void {
  const tile = getGroundTile();
  const backdrop = getBackdropImage();
  const dpr = typeof ctx.getTransform === "function" ? ctx.getTransform().a : 1;
  // Pure backdrop: graves are drawn elsewhere, so blocked cells are not part of this key.
  const key = `${w}x${h}@${dpr}:${map.width}x${map.height}:${tile ? 1 : 0}:${backdrop ? 1 : 0}:${l.cellSize}:${l.offsetX}:${l.offsetY}`;
  drawCachedLayer(ctx, groundLayer, key, w, h, dpr, (c) => paintGround(c, l, map, w, h, tile, backdrop));
  // Flickering sconces stay live above the cached layer.
  const [gw, gh] = [map.width * l.cellSize, map.height * l.cellSize];
  [[-2, -2], [gw + 2, -2], [-2, gh + 2], [gw + 2, gh + 2]].forEach(([ox, oy], i) => {
    sconce(ctx, l.offsetX + (ox ?? 0), l.offsetY + (oy ?? 0), l.cellSize, t, i);
  });
}

function drawFallbackGate(ctx: Ctx, cx: number, cy: number, cs: number): void {
  const half = cs * 0.34;
  ctx.fillStyle = rgba(COLORS.bgCanvas, 0.9);
  ctx.strokeStyle = rgba(FIELD.stone, 0.95);
  ctx.lineWidth = Math.max(2, cs * 0.08);
  ctx.beginPath();
  ctx.arc(cx, cy - half * 0.2, half, Math.PI, 0);
  ctx.lineTo(cx + half, cy + half);
  ctx.lineTo(cx - half, cy + half);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
}

/** Haunted gate with a pulsing spectral portal glow on every unique route start. */
function drawSpawnGates(ctx: Ctx, l: Layout, topo: RouteTopology, t: number): void {
  const cs = l.cellSize;
  const sprite = getSpawnGateSprite();
  [...topo.starts.values()].forEach((cell, i) => {
    const c = cellCenter(l, cell.x, cell.y);
    glow(ctx, c.x, c.y, cs * 0.95, COLORS.accentSpectral, 0.08 + 0.1 * (0.5 + 0.5 * Math.sin(t / 520 + i * 1.3)));
    // Slightly smaller and nudged up so the path rune stays visible at the front threshold.
    if (sprite) ctx.drawImage(sprite, c.x - cs * 0.42, c.y - cs * 0.42 - cs * 0.08, cs * 0.84, cs * 0.84);
    else drawFallbackGate(ctx, c.x, c.y - cs * 0.08, cs * 0.84);
  });
}

function drawMist(ctx: Ctx, l: Layout, routes: Routes, t: number): void {
  for (const route of routes) {
    const last = route.length - 1;
    if (last < 1) continue;
    for (let i = 0; i < MIST_PER_ROUTE; i += 1) {
      const p = ((t / MIST_CYCLE_MS + i / MIST_PER_ROUTE) % 1) * last;
      const pos = sampleRoutePosition(route, p);
      const wobble = Math.sin(t / 900 + i * 2.1) * 0.12;
      glow(ctx, l.offsetX + (pos.x + wobble) * l.cellSize, l.offsetY + (pos.y - wobble) * l.cellSize, l.cellSize * 0.55, COLORS.accentSpectral, 0.16 * Math.sin((p / last) * Math.PI));
    }
  }
}

/** Static path layer: earth tiles, veil, and stone curbs on every side not joined by a route step. */
function paintPaths(ctx: Ctx, l: Layout, topo: RouteTopology, tile: HTMLImageElement | null): void {
  const cs = l.cellSize;
  const curbW = Math.max(2, cs * 0.07);
  for (const cell of topo.cells) {
    const x = l.offsetX + cell.x * cs;
    const y = l.offsetY + cell.y * cs;
    ctx.fillStyle = COLORS.routeEarth;
    if (tile) drawTile(ctx, tile, x, y, cs, (cell.x * 5 + cell.y * 3) % 4);
    else ctx.fillRect(x, y, cs, cs);
    ctx.fillStyle = rgba(COLORS.bgCanvas, PATH_VEIL);
    ctx.fillRect(x, y, cs, cs);
    // Stone curb plus a faint mossy bevel, so parallel unconnected lanes stay walled.
    for (const dir of DIRS) {
      if (topo.edges.has(edgeKey(cell, { x: cell.x + dir[0], y: cell.y + dir[1] }))) continue;
      curb(ctx, x, y, cs, dir, curbW * 0.5, curbW, rgba(FIELD.stone, 0.9));
      curb(ctx, x, y, cs, dir, curbW * 1.5, 1, rgba(FIELD.moss, 0.4));
    }
  }
}

export function drawConsecratedPaths(ctx: Ctx, l: Layout, view: GameView, t: number, w: number, h: number): void {
  const cs = l.cellSize;
  const routes = view.sim.expandedRoutes;
  const topo = routeTopology(routes);
  const tile = getPathTile();
  const dpr = typeof ctx.getTransform === "function" ? ctx.getTransform().a : 1;
  // The tile flag flips once the path texture decodes, which must repaint the cached layer.
  const key = `${w}x${h}@${dpr}:${cs}:${l.offsetX}:${l.offsetY}:${tile ? 1 : 0}:${topo.signature}`;
  drawCachedLayer(ctx, pathLayer, key, w, h, dpr, (c) => paintPaths(c, l, topo, tile));
  const flashing = view.effectsClockMs < view.effects.leakFlashUntilMs;
  const runeColor = flashing ? rgba(COLORS.dangerBlood, 0.55 + 0.35 * Math.sin(t / 70)) : rgba(COLORS.textAsh, 0.3);
  drawMist(ctx, l, routes, t);
  drawSpawnGates(ctx, l, topo, t);
  // Runes go on top of the gates; spawn cells get a smaller rune on the gate's front threshold.
  for (const cell of topo.cells) {
    const c = cellCenter(l, cell.x, cell.y);
    const spawn = topo.starts.has(cellKey(cell.x, cell.y));
    drawRune(ctx, c.x, spawn ? c.y + cs * 0.28 : c.y, spawn ? cs * 0.52 : cs, cell.x * 3 + cell.y * 5, runeColor);
  }
}

export function drawNightAtmosphere(ctx: Ctx, l: Layout, map: GridMap, t: number, reducedMotion: boolean): void {
  const clock = reducedMotion ? 0 : t;
  ctx.save();
  ctx.globalCompositeOperation = "screen";
  for (let i = 0; i < FIREFLY_COUNT; i += 1) {
    const gx = Math.min(map.width, Math.max(0, unit(i, 1) * map.width + Math.sin(clock / (2600 + i * 190) + i * 1.7) * 0.45));
    const gy = Math.min(map.height, Math.max(0, unit(i, 2) * map.height + Math.cos(clock / (3100 + i * 230) + i * 2.3) * 0.3));
    const blink = reducedMotion ? 0.7 : 0.55 + 0.45 * Math.sin(clock / 700 + i * 2.9);
    glow(ctx, l.offsetX + gx * l.cellSize, l.offsetY + gy * l.cellSize, l.cellSize * 0.14, i % 2 === 0 ? COLORS.accentLantern : COLORS.accentSpectral, 0.4 * blink);
  }
  ctx.restore();
}
