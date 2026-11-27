import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { createSimulation, type WorldBlueprint } from "@kiroween/flow-defense-core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { canvasDocument, fakeImage, recordingCtx, type FakeCanvas } from "./fake-canvas";
import { APPS, loadBlueprint } from "./apps";
import { flashBakeCount } from "../../apps/crypt-warden/src/flash-cache";
import { createGame } from "../../apps/crypt-warden/src/game";
import { createRenderer } from "../../apps/crypt-warden/src/renderer";
import { drawCemeteryGround, drawConsecratedPaths, staticLayerPaints } from "../../apps/crypt-warden/src/scenery";
import { GLOW_STAMP_PX, drawGlow, glowStamp, mapSignature, resetSceneryCaches, routeTopology, sceneryCacheStats } from "../../apps/crypt-warden/src/scenery-cache";
import { foundationPaints } from "../../apps/crypt-warden/src/scenery-props";
import { drawThreat } from "../../apps/crypt-warden/src/sprites";

const sprites = vi.hoisted(() => ({ path: null as HTMLImageElement | null, threat: null as HTMLImageElement | null }));

vi.mock("../../apps/crypt-warden/src/sprite-assets", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../apps/crypt-warden/src/sprite-assets")>()),
  getPathTile: () => sprites.path,
  getThreatSprite: () => sprites.threat
}));


const bp = loadBlueprint(APPS[0]!);
const layout = { cellSize: 80, offsetX: 20, offsetY: 10 };
type View = ReturnType<typeof createGame>["view"];

function viewFor(blueprint: WorldBlueprint): View {
  const game = createGame(blueprint);
  return game.view;
}

/** Same blueprint id, re-applied with the first route's last waypoint moved one row. */
function rerouted(): WorldBlueprint {
  const next = structuredClone(bp);
  const route = next.map.routes[0]!;
  const last = route[route.length - 1]!;
  const prev = route[route.length - 2]!;
  if (prev.x === last.x) route.push({ x: last.x + 1, y: last.y });
  else route.push({ x: last.x, y: last.y + 1 < next.map.height ? last.y + 1 : last.y - 1 });
  return next;
}

let doc: ReturnType<typeof canvasDocument>;
beforeEach(() => {
  doc = canvasDocument();
  vi.stubGlobal("document", doc);
  sprites.path = null;
  sprites.threat = null;
  // Module-level caches would otherwise carry keys and counters between tests, making the suite order-dependent.
  resetSceneryCaches();
});
afterEach(() => vi.unstubAllGlobals());

describe("crypt-warden static route topology (M5)", () => {
  it("scans each expandedRoutes array once and reuses it by reference", () => {
    const view = viewFor(bp);
    const before = sceneryCacheStats().topologyScans;
    const topo = routeTopology(view.sim.expandedRoutes);
    expect(routeTopology(view.sim.expandedRoutes)).toBe(topo);
    expect(sceneryCacheStats().topologyScans).toBe(before + 1);
    const flat = view.sim.expandedRoutes.flat();
    expect(topo.cells.length).toBe(new Set(flat.map((c) => `${c.x},${c.y}`)).size);
    expect(topo.edges.size).toBeGreaterThan(0);
    const mapsBefore = sceneryCacheStats().mapScans;
    const sig = mapSignature(view.sim.blueprint.map);
    expect(mapSignature(view.sim.blueprint.map)).toBe(sig);
    expect(sceneryCacheStats().mapScans).toBe(mapsBefore + 1);
  });

  it("gives a re-applied blueprint with the same id but new routes a new signature", () => {
    const a = routeTopology(viewFor(bp).sim.expandedRoutes);
    const b = routeTopology(createSimulation(rerouted()).expandedRoutes);
    expect(b.signature).not.toBe(a.signature);
    expect(routeTopology(createSimulation(structuredClone(bp)).expandedRoutes).signature).toBe(a.signature);
  });
});

describe("crypt-warden independent static layers (H1)", () => {
  it("repaints the path layer only when topology, layout, dpr, or tile readiness changes", () => {
    const { ctx } = recordingCtx({ dpr: 2 });
    const view = viewFor(bp);
    const start = staticLayerPaints();
    for (let t = 0; t < 5; t += 1) drawConsecratedPaths(ctx, layout, view, t * 16, 1280, 720);
    expect(staticLayerPaints().path).toBe(start.path + 1);
    const scans = sceneryCacheStats().topologyScans;
    for (let t = 0; t < 3; t += 1) drawConsecratedPaths(ctx, layout, view, t * 16, 1280, 720);
    expect(sceneryCacheStats().topologyScans).toBe(scans);

    // Same content in a fresh routes array (identical re-Apply): rescanned once, but no repaint.
    drawConsecratedPaths(ctx, layout, viewFor(structuredClone(bp)), 0, 1280, 720);
    expect(staticLayerPaints().path).toBe(start.path + 1);

    // Same blueprint id with changed routes invalidates the cached path layer.
    drawConsecratedPaths(ctx, layout, viewFor(rerouted()), 0, 1280, 720);
    expect(staticLayerPaints().path).toBe(start.path + 2);

    // The path texture finishing its decode must repaint, then stay cached.
    drawConsecratedPaths(ctx, layout, view, 0, 1280, 720);
    sprites.path = fakeImage();
    drawConsecratedPaths(ctx, layout, view, 0, 1280, 720);
    drawConsecratedPaths(ctx, layout, view, 16, 1280, 720);
    expect(staticLayerPaints().path).toBe(start.path + 4);
    const pathCanvas = doc.canvases.find((c) => c.rec.calls.some((k) => k.op === "drawImage" && k.args[0] === sprites.path));
    expect(pathCanvas).toBeDefined();
  });

  it("keeps ground and path in separate slots, and ignores blocked cells for the ground key", () => {
    const { ctx, calls } = recordingCtx({ dpr: 2 });
    const view = viewFor(bp);
    const map = view.sim.blueprint.map;
    const start = staticLayerPaints();
    for (let t = 0; t < 4; t += 1) {
      drawCemeteryGround(ctx, layout, map, 1280, 720, t);
      drawConsecratedPaths(ctx, layout, view, t, 1280, 720);
    }
    const after = staticLayerPaints();
    expect(after.ground - start.ground).toBeLessThanOrEqual(1);
    expect(after.path - start.path).toBeLessThanOrEqual(1);
    drawCemeteryGround(ctx, layout, { ...map, blockedCells: [] }, 1280, 720, 0);
    expect(staticLayerPaints().ground).toBe(after.ground);
    // Each frame blits both cached layers from distinct canvases.
    const blits = calls.filter((c) => c.op === "drawImage" && c.args[1] === 0 && c.args[2] === 0 && c.args[3] === 1280);
    expect(new Set(blits.map((c) => c.args[0])).size).toBe(2);
  });
});

describe("crypt-warden renderer lantern light, plinths, and hit flash (H1 + M2)", () => {
  function placedGame(): ReturnType<typeof createGame> {
    const game = createGame(bp);
    const road = new Set(game.view.sim.expandedRoutes.flat().map((c) => `${c.x},${c.y}`));
    const blocked = new Set((bp.map.blockedCells ?? []).map((c) => `${c.x},${c.y}`));
    let placed = 0;
    for (let y = 0; y < bp.map.height && placed < 2; y += 1) {
      for (let x = 0; x < bp.map.width && placed < 2; x += 1) {
        if (road.has(`${x},${y}`) || blocked.has(`${x},${y}`)) continue;
        if (game.dispatch({ type: "PLACE_NODE", blueprintId: bp.nodeTypes[0]!.id, x, y })) placed += 1;
      }
    }
    expect(game.view.sim.nodes).toHaveLength(2);
    return game;
  }

  it("blits one cached glow sprite per lamp under `screen` and one cached plinth sprite per tower", () => {
    vi.stubGlobal("window", { devicePixelRatio: 2 });
    const rec = recordingCtx({ dpr: 2 });
    const canvas = { width: 0, height: 0, getContext: () => rec.ctx } as unknown as HTMLCanvasElement;
    const renderer = createRenderer(canvas, { clientWidth: 1280, clientHeight: 720 } as unknown as HTMLElement);
    const game = placedGame();
    renderer.render(game.view, 0);
    const plinths = foundationPaints();
    const stamp = glowStamp("#000000", 0.5);
    expect(glowStamp("#000000", 0.5)).toBe(stamp);
    rec.calls.length = 0;
    renderer.render(game.view, 16);
    renderer.render(game.view, 32);
    expect(foundationPaints()).toBe(plinths);
    const lit = rec.calls.filter((c) => c.op === "drawImage" && c.composite === "screen" && doc.canvases.some((k) => k === c.args[0]));
    expect(lit).toHaveLength(4); // 2 lamps x 2 frames, each its own screen blit.
    expect(new Set(lit.map((c) => c.args[0])).size).toBe(1); // Same tower type and level share one sprite.
    const lampSprite = lit[0]!.args[0] as FakeCanvas;
    expect(lampSprite.rec.count("createRadialGradient")).toBe(1);
    const plinthBlits = rec.calls.filter((c) => c.op === "drawImage" && c.composite !== "screen" && c.args[0] !== lampSprite && doc.canvases.some((k) => k === c.args[0]) && c.args[3] !== 1280);
    expect(plinthBlits).toHaveLength(4); // 2 towers x 2 frames from one cached plinth sprite.
    expect(new Set(plinthBlits.map((c) => c.args[0])).size).toBe(1);
  });

  it("scales one fixed-size glow stamp per color to 49+ lamp radii without rebuilding it", () => {
    const rec = recordingCtx({ dpr: 3 });
    const radii = Array.from({ length: 60 }, (_, i) => 12 + i * 7.25);
    const canvasesBefore = doc.canvases.length;
    for (let pass = 0; pass < 3; pass += 1) {
      for (const r of radii) drawGlow(rec.ctx, "#13e384", 0.3, 100, 50, r);
    }
    expect(doc.canvases.length).toBe(canvasesBefore + 1); // One stamp for all 60 radii x 3 frames.
    const stamp = doc.canvases.at(-1)!;
    expect([stamp.width, stamp.height]).toEqual([GLOW_STAMP_PX, GLOW_STAMP_PX]);
    expect(stamp.rec.count("createRadialGradient")).toBe(1);
    const blits = rec.calls.filter((c) => c.op === "drawImage");
    expect(blits).toHaveLength(radii.length * 3);
    expect(new Set(blits.map((c) => c.args[0]))).toEqual(new Set([stamp]));
    blits.slice(0, radii.length).forEach((c, i) => {
      const r = radii[i]!;
      expect(c.args.slice(1)).toEqual([100 - r, 50 - r, r * 2, r * 2]);
    });
    expect(rec.count("createRadialGradient")).toBe(0);
    // A different color gets its own stamp; a different dpr or radius never does.
    expect(glowStamp("#13e384", 0.3)).toBe(stamp);
    expect(glowStamp("#ffbf47", 0.3)).not.toBe(stamp);
  });

  it("rasterizes offscreen caches at most at 2x while the main canvas keeps a native 3x ratio", () => {
    const { ctx } = recordingCtx({ dpr: 3 });
    const view = viewFor(bp);
    drawCemeteryGround(ctx, layout, view.sim.blueprint.map, 1280, 720, 0);
    const ground = doc.canvases.at(-1)!;
    expect([ground.width, ground.height]).toEqual([2560, 1440]);
  });

  it("draws a baked white sprite instead of ctx.filter, baking once per (img, key)", () => {
    sprites.threat = fakeImage(512, 512);
    const rec = recordingCtx();
    const bakes = flashBakeCount();
    expect(drawThreat(rec.ctx, "crypt_crawler", 10, 10, 80, 0, 1, true)).toBe(true);
    expect(drawThreat(rec.ctx, "crypt_crawler", 30, 10, 80, 16, 2, true)).toBe(true);
    expect(drawThreat(rec.ctx, "crypt_crawler", 30, 10, 80, 32, 2, false)).toBe(false);
    expect(flashBakeCount()).toBe(bakes + 1);
    expect(rec.filters).toEqual([]);
    const baked = doc.canvases.at(-1)!;
    expect([baked.width, baked.height]).toEqual([256, 256]);
    const wash = baked.rec.calls.find((c) => c.op === "fillRect");
    expect(wash?.composite).toBe("source-atop");
    const images = rec.calls.filter((c) => c.op === "drawImage").map((c) => c.args[0]);
    expect(images).toEqual([baked, baked, sprites.threat]);
  });

  it("falls back without ctx.filter when no offscreen 2D context exists or the sprite is not decoded", () => {
    vi.stubGlobal("document", canvasDocument(false));
    sprites.threat = fakeImage(64, 64);
    const rec = recordingCtx();
    expect(drawThreat(rec.ctx, "crypt_crawler", 10, 10, 80, 0, 1, true)).toBe(false);
    sprites.threat = null;
    expect(drawThreat(rec.ctx, "crypt_crawler", 10, 10, 80, 0, 1, true)).toBe(false);
    expect(rec.filters).toEqual([]);
  });

  it("keeps ctx.filter out of the threat path while the exit core keeps its crimson damage filter", () => {
    const read = (f: string): string => readFileSync(fileURLToPath(new URL(`../../apps/crypt-warden/src/${f}`, import.meta.url)), "utf8");
    expect(read("renderer.ts")).not.toMatch(/\.filter\s*=/);
    expect(read("sprites.ts")).toMatch(/\.filter\s*=/);
  });
});
