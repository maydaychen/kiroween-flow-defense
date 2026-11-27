import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { canvasDocument, fakeImage, recordingCtx } from "./fake-canvas";
import { ACTION_APPS, loadActionBlueprint } from "./apps";
import type { CameraState } from "../../apps/ddos-bastion/src/game";
import { flashBakeCount } from "../../apps/ddos-bastion/src/flash-cache";
import { BACKDROP_ALPHA, drawParallaxBackdrop, drawPlatformsAndProps } from "../../apps/ddos-bastion/src/side-scroll-scenery";
import { drawThreat } from "../../apps/ddos-bastion/src/sprites";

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

beforeEach(() => {
  sprites.floor = null;
  sprites.backdrop = null;
  sprites.threat = null;
});
afterEach(() => vi.unstubAllGlobals());

describe("ddos-bastion platform floor CanvasPattern (H2)", () => {
  it("fills each visible platform once from one cached pattern anchored at the fractional camera offset", () => {
    expect(visible.length).toBeGreaterThan(1);
    const tile = fakeImage(96, 64);
    sprites.floor = tile;
    const rec = recordingCtx({ pattern: "full" });
    drawPlatformsAndProps(rec.ctx, bp, [], cam);
    drawPlatformsAndProps(rec.ctx, bp, [], cam);
    expect(rec.count("createPattern")).toBe(1);
    const pattern = rec.patterns[0]!;
    expect(pattern.transforms).toHaveLength(visible.length * 2);
    visible.forEach((plat, i) => {
      expect(pattern.transforms[i]).toEqual({ a: 48 / 96, b: 0, c: 0, d: 48 / 64, e: plat.x - cam.x, f: plat.y - cam.y });
    });
    const patternFills = rec.calls.filter((c) => c.op === "fillRect" && c.fillStyle === pattern);
    expect(patternFills).toHaveLength(visible.length * 2);
    expect(patternFills[0]?.args).toEqual([visible[0]!.x - cam.x, visible[0]!.y - cam.y, visible[0]!.width, visible[0]!.height]);
    expect(rec.calls.filter((c) => c.op === "drawImage" && c.args[0] === tile)).toHaveLength(0);
    expect(rec.count("clip")).toBe(0);
    // Base color, 0.34 scrim, border, and neon rail are kept.
    expect(rec.count("strokeRect")).toBe(visible.length * 2);
  });

  it.each(["no-transform", "null"] as const)("falls back to the clipped tile loop when the pattern is %s", (mode) => {
    const tile = fakeImage(48, 48);
    sprites.floor = tile;
    const rec = recordingCtx({ pattern: mode });
    drawPlatformsAndProps(rec.ctx, bp, [], cam);
    expect(rec.count("clip")).toBe(visible.length);
    expect(rec.calls.filter((c) => c.op === "drawImage" && c.args[0] === tile).length).toBeGreaterThanOrEqual(visible.length);
  });

  it("never asks for a pattern while the tile is undecoded", () => {
    sprites.floor = fakeImage(0, 0);
    const rec = recordingCtx({ pattern: "full" });
    drawPlatformsAndProps(rec.ctx, bp, [], cam);
    expect(rec.count("createPattern")).toBe(0);
    expect(rec.count("clip")).toBe(visible.length);
  });
});

describe("ddos-bastion parallax backdrop scrim fold (Minor-3)", () => {
  const fullScreen = (rec: ReturnType<typeof recordingCtx>): number =>
    rec.calls.filter((c) => c.op === "fillRect" && c.args[0] === 0 && c.args[1] === 0 && c.args[2] === 1137.75 && c.args[3] === 640).length;

  it("draws the backdrop at 0.55 * (1 - 0.45) over bgCanvas with a single full-screen fill", () => {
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
