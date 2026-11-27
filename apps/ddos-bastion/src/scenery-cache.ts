import type { PlatformRect } from "@kiroween/flow-defense-core";
import { cacheDpr } from "./camera";
import { COLORS, rgba } from "./theme";

type Ctx = CanvasRenderingContext2D;

/** Edge length (device px) of every glow stamp; a smooth radial falloff upscales invisibly to any radius. */
export const GLOW_STAMP_PX = 128;
/** Width (device px) of the cached horizontal sweep strip. */
export const SWEEP_STRIP_PX = 140;
/** Backdrop opacity over the bgCanvas base: 0.55 * (1 - 0.45) = 0.3025. */
export const BACKDROP_ALPHA = 0.3025;
/** Rack-floor tile edge in world units. */
export const FLOOR_TILE = 48;

const stats = { glowBakes: 0, sweepBakes: 0, backdropBakes: 0, platformBakes: 0 };
const glowStamps = new Map<string, HTMLCanvasElement | null>();
const sweepStrips = new Map<string, HTMLCanvasElement | null>();
let backdrop: { img: HTMLImageElement; w: number; h: number; dpr: number; canvas: HTMLCanvasElement | null } | null = null;
let platforms = new WeakMap<PlatformRect, { key: string; canvas: HTMLCanvasElement | null }>();

/** Bake counters for deterministic tests and profiling. */
export function sceneryCacheStats(): Readonly<typeof stats> {
  return { ...stats };
}

/** Drops every cached glow stamp, sweep strip, backdrop, and platform bake, and zeroes the counters. */
export function resetSceneryCaches(): void {
  glowStamps.clear();
  sweepStrips.clear();
  backdrop = null;
  platforms = new WeakMap();
  stats.glowBakes = 0;
  stats.sweepBakes = 0;
  stats.backdropBakes = 0;
  stats.platformBakes = 0;
}

/** A fresh offscreen canvas of `w x h` device px with its 2D context, or null without DOM canvas support. */
function offscreen(w: number, h: number): { canvas: HTMLCanvasElement; off: Ctx } | null {
  if (typeof document === "undefined" || typeof document.createElement !== "function") return null;
  try {
    const canvas = document.createElement("canvas");
    const off = canvas.getContext("2d");
    if (!off) return null;
    canvas.width = w;
    canvas.height = h;
    return { canvas, off };
  } catch {
    return null;
  }
}

function smooth(off: Ctx): void {
  off.imageSmoothingEnabled = true;
  off.imageSmoothingQuality = "high";
}

function bakeGlow(color: string): HTMLCanvasElement | null {
  const slot = offscreen(GLOW_STAMP_PX, GLOW_STAMP_PX);
  if (!slot) return null;
  stats.glowBakes += 1;
  const { canvas, off } = slot;
  const half = GLOW_STAMP_PX / 2;
  const g = off.createRadialGradient(half, half, 0, half, half, half);
  g.addColorStop(0, rgba(color, 1));
  g.addColorStop(1, rgba(color, 0));
  off.fillStyle = g;
  off.fillRect(0, 0, GLOW_STAMP_PX, GLOW_STAMP_PX);
  return canvas;
}

/**
 * Radial light of radius `r` centered on (x, y), fading from `alpha` to 0. One unit-alpha stamp per color is scaled
 * and faded at draw time; without an offscreen canvas a live gradient is drawn instead.
 */
export function drawCachedGlow(ctx: Ctx, color: string, alpha: number, x: number, y: number, r: number): void {
  if (!(r > 0) || !(alpha > 0)) return;
  if (!glowStamps.has(color)) glowStamps.set(color, bakeGlow(color));
  const stamp = glowStamps.get(color) ?? null;
  if (stamp) {
    ctx.save();
    ctx.globalAlpha *= alpha;
    ctx.drawImage(stamp, x - r, y - r, r * 2, r * 2);
    ctx.restore();
    return;
  }
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, rgba(color, alpha));
  g.addColorStop(1, rgba(color, 0));
  ctx.fillStyle = g;
  ctx.fillRect(x - r, y - r, r * 2, r * 2);
}

/** `140x1` horizontal strip (transparent -> 0.04 -> transparent) per color, or null without an offscreen canvas. */
export function getCachedSweep(color: string): HTMLCanvasElement | null {
  if (!sweepStrips.has(color)) {
    const slot = offscreen(SWEEP_STRIP_PX, 1);
    if (slot) {
      stats.sweepBakes += 1;
      const g = slot.off.createLinearGradient(0, 0, SWEEP_STRIP_PX, 0);
      g.addColorStop(0, rgba(color, 0));
      g.addColorStop(0.5, rgba(color, 0.04));
      g.addColorStop(1, rgba(color, 0));
      slot.off.fillStyle = g;
      slot.off.fillRect(0, 0, SWEEP_STRIP_PX, 1);
    }
    sweepStrips.set(color, slot?.canvas ?? null);
  }
  return sweepStrips.get(color) ?? null;
}

/**
 * Opaque backdrop tile: bgCanvas base + `img` at `BACKDROP_ALPHA`, baked once per (img, rounded tile size, cache DPR).
 * Returns null without an offscreen canvas.
 */
export function getBakedBackdrop(img: HTMLImageElement, tileW: number, tileH: number, dpr: number): HTMLCanvasElement | null {
  const cdpr = cacheDpr(dpr);
  const w = Math.round(tileW);
  const h = Math.round(tileH);
  if (backdrop && backdrop.img === img && backdrop.w === w && backdrop.h === h && backdrop.dpr === cdpr) return backdrop.canvas;
  const slot = offscreen(Math.max(1, Math.round(tileW * cdpr)), Math.max(1, Math.round(tileH * cdpr)));
  if (slot) {
    stats.backdropBakes += 1;
    const { off } = slot;
    off.setTransform(cdpr, 0, 0, cdpr, 0, 0);
    smooth(off);
    off.fillStyle = COLORS.bgCanvas;
    off.fillRect(0, 0, tileW, tileH);
    off.globalAlpha = BACKDROP_ALPHA;
    off.drawImage(img, 0, 0, tileW, tileH);
    off.globalAlpha = 1;
  }
  backdrop = { img, w, h, dpr: cdpr, canvas: slot?.canvas ?? null };
  return backdrop.canvas;
}

/** Paints one platform at the origin: base, optional 48-unit tiled floor + scrim, border, and neon top rail. */
export function paintPlatform(ctx: Ctx, w: number, h: number, tile: HTMLImageElement | null): void {
  ctx.fillStyle = COLORS.bgSurface;
  ctx.fillRect(0, 0, w, h);
  if (tile) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, w, h);
    ctx.clip();
    for (let ty = 0; ty < h; ty += FLOOR_TILE) {
      for (let tx = 0; tx < w; tx += FLOOR_TILE) ctx.drawImage(tile, tx, ty, FLOOR_TILE, FLOOR_TILE);
    }
    ctx.restore();
    ctx.fillStyle = rgba(COLORS.bgCanvas, 0.34);
    ctx.fillRect(0, 0, w, h);
  }
  ctx.strokeStyle = COLORS.borderTelemetry;
  ctx.lineWidth = 1.5;
  ctx.strokeRect(0.5, 0.5, w - 1, h - 1);
  ctx.fillStyle = rgba(COLORS.accentHealthy, 0.85);
  ctx.fillRect(0, 0, w, 3);
  ctx.fillStyle = rgba(COLORS.accentHealthy, 0.22);
  ctx.fillRect(0, 3, w, 4);
}

/** Platform baked once per (size, cache DPR, tile readiness), or null without an offscreen canvas. */
export function getBakedPlatform(plat: PlatformRect, tile: HTMLImageElement | null, dpr: number): HTMLCanvasElement | null {
  const cdpr = cacheDpr(dpr);
  const key = `${plat.width}x${plat.height}@${cdpr}:t${tile ? 1 : 0}`;
  const hit = platforms.get(plat);
  if (hit && hit.key === key) return hit.canvas;
  const slot = offscreen(Math.max(1, Math.round(plat.width * cdpr)), Math.max(1, Math.round(plat.height * cdpr)));
  if (slot) {
    stats.platformBakes += 1;
    slot.off.setTransform(cdpr, 0, 0, cdpr, 0, 0);
    smooth(slot.off);
    paintPlatform(slot.off, plat.width, plat.height, tile);
  }
  platforms.set(plat, { key, canvas: slot?.canvas ?? null });
  return slot?.canvas ?? null;
}
