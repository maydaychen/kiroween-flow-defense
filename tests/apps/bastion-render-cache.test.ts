import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { canvasDocument, fakeImage, recordingCtx, type FakeCanvas } from "./fake-canvas";
import { ACTION_APPS, loadActionBlueprint } from "./apps";
import type { CameraState } from "../../apps/ddos-bastion/src/game";
import { flashBakeCount } from "../../apps/ddos-bastion/src/flash-cache";
import {
  GLOW_STAMP_PX,
  drawCachedGlow,
  getCachedSweep,
  resetSceneryCaches,
  sceneryCacheStats
} from "../../apps/ddos-bastion/src/scenery-cache";
import { BACKDROP_ALPHA, drawParallaxBackdrop, drawPlatformsAndProps } from "../../apps/ddos-bastion/src/side-scroll-scenery";
import { drawThreat } from "../../apps/ddos-bastion/src/sprites";
import { COLORS } from "../../apps/ddos-bastion/src/theme";

const sprites = vi.hoisted(() => ({
  floor: null as HTMLImageElement | null,
  backdrop: null as HTMLImageElement | null,
  threat: null as HTMLImageElement | null
}));

vi.mock("../../apps/ddos-bastion/src/sprite-assets", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../apps/ddos-bastion/src/sprite-assets")>()),
  getFloorTile: () => sprites.floor,
  getBackdropImage: () => sprites.backdrop,
  getThreatSprite: () => sprites.threat
}));

const bp = loadActionBlueprint(ACTION_APPS[0]!);
const cam: CameraState = { x: 100.25, y: 3.5, viewWidth: 1137.75, viewHeight: 640, scale: 1.125 };
const visible = bp.platforms.filter((p) => !(p.x + p.width < cam.x - 80 || p.x > cam.x + cam.viewWidth + 80));
/** Main-canvas context whose world transform is `dpr * cam.scale`, as set by the renderer. */
const worldCtx = (dpr: number): ReturnType<typeof recordingCtx> => recordingCtx({ dpr: dpr * cam.scale, pattern: "full" });

beforeEach(() => {
  resetSceneryCaches();
  sprites.floor = null;
  sprites.backdrop = null;
  sprites.threat = null;
});
afterEach(() => vi.unstubAllGlobals());

describe("ddos-bastion baked platforms", () => {
  it("bakes each visible platform once and blits it with one drawImage per frame, without CanvasPattern", () => {
    expect(visible.length).toBeGreaterThan(1);
    const doc = canvasDocument();
    vi.stubGlobal("document", doc);
    const tile = fakeImage(96, 64);
    sprites.floor = tile;
    const rec = worldCtx(1);
    drawPlatformsAndProps(rec.ctx, bp, [], cam);
    drawPlatformsAndProps(rec.ctx, bp, [], cam);
    expect(rec.count("createPattern")).toBe(0);
    expect(rec.patterns).toHaveLength(0);
    expect(sceneryCacheStats().platformBakes).toBe(visible.length);
    expect(doc.canvases).toHaveLength(visible.length);
    const blits = rec.calls.filter((c) => c.op === "drawImage" && doc.canvases.includes(c.args[0] as FakeCanvas));
    expect(blits).toHaveLength(visible.length * 2);
    visible.forEach((plat, i) => {
      const baked = doc.canvases[i]!;
      expect([baked.width, baked.height]).toEqual([Math.round(plat.width), Math.round(plat.height)]);
      expect(blits[i]?.args).toEqual([baked, plat.x - cam.x, plat.y - cam.y, plat.width, plat.height]);
      expect(baked.rec.count("clip")).toBe(1);
      const tiles = baked.rec.calls.filter((c) => c.op === "drawImage" && c.args[0] === tile);
      expect(tiles).toHaveLength(Math.ceil(plat.width / 48) * Math.ceil(plat.height / 48));
      expect(baked.rec.count("strokeRect")).toBe(1);
      expect(baked.rec.calls.some((c) => c.op === "fillRect" && c.fillStyle === COLORS.bgSurface)).toBe(true);
    });
    expect(rec.calls.filter((c) => c.op === "drawImage" && c.args[0] === tile)).toHaveLength(0);
    expect(rec.count("clip")).toBe(0);
    expect(rec.count("strokeRect")).toBe(0);
  });

  it("rebakes when the cache DPR or tile readiness changes", () => {
    const doc = canvasDocument();
    vi.stubGlobal("document", doc);
    sprites.floor = fakeImage(48, 48);
    drawPlatformsAndProps(worldCtx(1).ctx, bp, [], cam);
    expect(sceneryCacheStats().platformBakes).toBe(visible.length);
    drawPlatformsAndProps(worldCtx(2).ctx, bp, [], cam);
    expect(sceneryCacheStats().platformBakes).toBe(visible.length * 2);
    const hiDpr = doc.canvases.slice(visible.length);
    visible.forEach((plat, i) => expect(hiDpr[i]?.width).toBe(Math.round(plat.width * 2)));
    drawPlatformsAndProps(worldCtx(2).ctx, bp, [], cam);
    expect(sceneryCacheStats().platformBakes).toBe(visible.length * 2);
    sprites.floor = fakeImage(0, 0);
    drawPlatformsAndProps(worldCtx(2).ctx, bp, [], cam);
    expect(sceneryCacheStats().platformBakes).toBe(visible.length * 3);
    for (const c of doc.canvases.slice(visible.length * 2)) expect(c.rec.count("clip")).toBe(0);
  });

  it.each([
    ["no document", undefined],
    ["no 2D context", false]
  ] as const)("falls back to the clipped tile loop with %s", (_label, withContext) => {
    if (withContext === false) vi.stubGlobal("document", canvasDocument(false));
    const tile = fakeImage(48, 48);
    sprites.floor = tile;
    const rec = worldCtx(1);
    drawPlatformsAndProps(rec.ctx, bp, [], cam);
    expect(rec.count("createPattern")).toBe(0);
    expect(rec.count("clip")).toBe(visible.length);
    expect(rec.count("strokeRect")).toBe(visible.length);
    expect(rec.calls.filter((c) => c.op === "drawImage" && c.args[0] === tile).length).toBeGreaterThanOrEqual(visible.length);
  });
});

describe("ddos-bastion baked parallax backdrop", () => {
  const fullScreen = (rec: ReturnType<typeof recordingCtx>): number =>
    rec.calls.filter((c) => c.op === "fillRect" && c.args[0] === 0 && c.args[1] === 0 && c.args[2] === 1137.75 && c.args[3] === 640).length;

  it("bakes bgCanvas + backdrop at BACKDROP_ALPHA once and blits it at globalAlpha 1", () => {
    const doc = canvasDocument();
    vi.stubGlobal("document", doc);
    const bg = fakeImage(1920, 1080);
    sprites.backdrop = bg;
    const rec = worldCtx(1);
    for (let i = 0; i < 3; i += 1) drawParallaxBackdrop(rec.ctx, cam, cam.viewWidth, cam.viewHeight, 3600, i * 16, true);
    expect(sceneryCacheStats().backdropBakes).toBe(1);
    expect(doc.canvases).toHaveLength(1);
    const baked = doc.canvases[0]!;
    expect([baked.width, baked.height]).toEqual([1920, 1080]);
    expect(baked.rec.calls.find((c) => c.op === "fillRect")?.fillStyle).toBe(COLORS.bgCanvas);
    const bakedBg = baked.rec.calls.filter((c) => c.op === "drawImage" && c.args[0] === bg);
    expect(bakedBg).toHaveLength(1);
    expect(bakedBg[0]?.globalAlpha).toBe(BACKDROP_ALPHA);
    const blits = rec.calls.filter((c) => c.op === "drawImage" && c.args[0] === baked);
    expect(blits.length).toBeGreaterThanOrEqual(3);
    for (const b of blits) expect(b.globalAlpha).toBe(1);
    expect(rec.calls.filter((c) => c.op === "drawImage" && c.args[0] === bg)).toHaveLength(0);
    expect(fullScreen(rec)).toBe(0);
    drawParallaxBackdrop(worldCtx(2).ctx, cam, cam.viewWidth, cam.viewHeight, 3600, 0, true);
    expect(sceneryCacheStats().backdropBakes).toBe(2);
    expect([doc.canvases[1]?.width, doc.canvases[1]?.height]).toEqual([3840, 2160]);
  });

  it("draws the backdrop at 0.55 * (1 - 0.45) over bgCanvas directly without an offscreen canvas", () => {
    expect(BACKDROP_ALPHA).toBeCloseTo(0.55 * (1 - 0.45), 12);
    sprites.backdrop = fakeImage(1920, 1080);
    const rec = recordingCtx();
    drawParallaxBackdrop(rec.ctx, cam, cam.viewWidth, cam.viewHeight, 3600, 0, true);
    const blits = rec.calls.filter((c) => c.op === "drawImage" && c.args[0] === sprites.backdrop);
    expect(blits.length).toBeGreaterThan(0);
    for (const b of blits) expect(b.globalAlpha).toBe(0.3025);
    expect(fullScreen(rec)).toBe(1);
  });

  it("keeps the plain bgCanvas base while the backdrop is not decoded", () => {
    const rec = recordingCtx();
    drawParallaxBackdrop(rec.ctx, cam, cam.viewWidth, cam.viewHeight, 3600, 0, true);
    expect(fullScreen(rec)).toBe(1);
    expect(rec.count("drawImage")).toBe(0);
  });

  it("blits one cached sweep strip instead of a live linear gradient", () => {
    const doc = canvasDocument();
    vi.stubGlobal("document", doc);
    const rec = worldCtx(1);
    drawParallaxBackdrop(rec.ctx, cam, cam.viewWidth, cam.viewHeight, 3600, 1000, false);
    drawParallaxBackdrop(rec.ctx, cam, cam.viewWidth, cam.viewHeight, 3600, 2000, false);
    const strip = getCachedSweep(COLORS.accentHealthy) as unknown as FakeCanvas;
    expect([strip.width, strip.height]).toEqual([140, 1]);
    expect(sceneryCacheStats().sweepBakes).toBe(1);
    expect(rec.count("createLinearGradient")).toBe(0);
    expect(rec.calls.filter((c) => c.op === "drawImage" && c.args[0] === strip)).toHaveLength(2);
  });
});

describe("ddos-bastion cached glow stamps", () => {
  it("creates one unit-alpha radial stamp per color across radii and alphas", () => {
    const doc = canvasDocument();
    vi.stubGlobal("document", doc);
    const rec = recordingCtx();
    const draws: Array<[number, number]> = [
      [10, 0.2],
      [46, 0.5],
      [74, 0.36]
    ];
    for (const [r, a] of draws) drawCachedGlow(rec.ctx, COLORS.accentHealthy, a, 100, 50, r);
    expect(doc.canvases).toHaveLength(1);
    const stamp = doc.canvases[0]!;
    expect([stamp.width, stamp.height]).toEqual([GLOW_STAMP_PX, GLOW_STAMP_PX]);
    expect(stamp.rec.count("createRadialGradient")).toBe(1);
    const blits = rec.calls.filter((c) => c.op === "drawImage");
    expect(blits).toHaveLength(draws.length);
    blits.forEach((c, i) => {
      const [r, a] = draws[i]!;
      expect(c.args).toEqual([stamp, 100 - r, 50 - r, r * 2, r * 2]);
      expect(c.globalAlpha).toBeCloseTo(a, 12);
    });
    expect(rec.count("createRadialGradient")).toBe(0);
    expect(rec.ctx.globalAlpha).toBe(1);
    drawCachedGlow(rec.ctx, COLORS.dangerSla, 0.4, 0, 0, 20);
    drawCachedGlow(rec.ctx, COLORS.dangerSla, 0, 0, 0, 20);
    drawCachedGlow(rec.ctx, COLORS.dangerSla, 0.4, 0, 0, 0);
    expect(doc.canvases).toHaveLength(2);
    expect(sceneryCacheStats().glowBakes).toBe(2);
    expect(rec.count("drawImage")).toBe(draws.length + 1);
  });

  it("falls back to a live radial gradient without an offscreen canvas", () => {
    const rec = recordingCtx();
    drawCachedGlow(rec.ctx, COLORS.accentHealthy, 0.3, 10, 10, 20);
    expect(rec.count("createRadialGradient")).toBe(1);
    expect(rec.count("drawImage")).toBe(0);
    expect(rec.calls.find((c) => c.op === "fillRect")?.args).toEqual([-10, -10, 40, 40]);
  });
});

describe("ddos-bastion hit flash without ctx.filter (M2)", () => {
  it("bakes a source-atop white sprite once per (img, key) and keeps facing flips", () => {
    vi.stubGlobal("document", canvasDocument());
    sprites.threat = fakeImage(128, 128);
    const rec = recordingCtx();
    const bakes = flashBakeCount();
    expect(drawThreat(rec.ctx, "bot_scraper", 10, 10, 40, 0, 1, 1, true)).toBe(true);
    expect(drawThreat(rec.ctx, "bot_scraper", 10, 10, 40, 16, 1, -1, true)).toBe(true);
    expect(flashBakeCount()).toBe(bakes + 1);
    expect(rec.filters).toEqual([]);
    const scales = rec.calls.filter((c) => c.op === "scale").map((c) => c.args);
    expect(scales).toEqual([[-1, 1], [1, 1]]);
  });

  it("falls back to a non-filter halo path when no offscreen context or sprite exists", () => {
    vi.stubGlobal("document", canvasDocument(false));
    sprites.threat = fakeImage(64, 64);
    const rec = recordingCtx();
    expect(drawThreat(rec.ctx, "bot_scraper", 10, 10, 40, 0, 1, 1, true)).toBe(false);
    sprites.threat = null;
    expect(drawThreat(rec.ctx, "bot_scraper", 10, 10, 40, 0, 1, 1, true)).toBe(false);
    expect(rec.filters).toEqual([]);
    const renderer = readFileSync(fileURLToPath(new URL("../../apps/ddos-bastion/src/renderer.ts", import.meta.url)), "utf8");
    expect(renderer).not.toMatch(/\.filter\s*=/);
    expect(renderer).toContain("drawHitHalo");
  });
});
