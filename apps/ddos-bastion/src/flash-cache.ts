/** Pre-baked hit-flash sprites: the traffic-anomaly silhouette washed toward white, replacing a per-frame `ctx.filter`. */
import { COLORS, rgba } from "./theme";

type FlashSurface = HTMLCanvasElement | OffscreenCanvas;
type FlashCtx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

/** Bright, slightly translucent wash so the sprite's shading still reads through the flash. */
const FLASH_FILL = rgba(COLORS.textPhosphor, 0.8);
/** Longest edge of a baked flash sprite; the source is drawn at <= ~1.14x its hitbox, so larger bakes only cost memory. */
const MAX_EDGE = 384;

const flashes = new WeakMap<HTMLImageElement, Map<string, FlashSurface | null>>();
let bakes = 0;

/** Number of flash sprites baked so far, for tests. */
export function flashBakeCount(): number {
  return bakes;
}

function surface(w: number, h: number): { canvas: FlashSurface; ctx: FlashCtx } | null {
  let canvas: FlashSurface | null = null;
  if (typeof document !== "undefined" && typeof document.createElement === "function") {
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    canvas = c;
  } else if (typeof OffscreenCanvas !== "undefined") {
    canvas = new OffscreenCanvas(w, h);
  }
  const ctx = (canvas?.getContext("2d") ?? null) as FlashCtx | null;
  return canvas && ctx ? { canvas, ctx } : null;
}

function bake(img: HTMLImageElement): FlashSurface | null {
  const s = Math.min(1, MAX_EDGE / Math.max(img.naturalWidth, img.naturalHeight));
  const w = Math.max(1, Math.round(img.naturalWidth * s));
  const h = Math.max(1, Math.round(img.naturalHeight * s));
  const out = surface(w, h);
  if (!out) return null;
  out.ctx.drawImage(img, 0, 0, w, h);
  // `source-atop` keeps the wash inside the sprite's own alpha, so transparent margins stay transparent.
  out.ctx.globalCompositeOperation = "source-atop";
  out.ctx.fillStyle = FLASH_FILL;
  out.ctx.fillRect(0, 0, w, h);
  out.ctx.globalCompositeOperation = "source-over";
  bakes += 1;
  return out.canvas;
}

/**
 * White hit-flash version of a decoded sprite, baked on first use and cached per (img, key).
 * Returns null when the image is not decoded or no offscreen 2D context exists; callers then draw a non-filter fallback.
 */
export function getFlashSprite(img: HTMLImageElement, key: string): CanvasImageSource | null {
  if (!(img.naturalWidth > 0 && img.naturalHeight > 0)) return null;
  let byKey = flashes.get(img);
  if (!byKey) {
    byKey = new Map();
    flashes.set(img, byKey);
  }
  if (!byKey.has(key)) byKey.set(key, bake(img));
  return byKey.get(key) ?? null;
}
