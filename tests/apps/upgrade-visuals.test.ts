/// <reference types="vite/client" />
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import type { ActionEvent, GridPoint, SimulationCommand, SimulationEvent } from "@kiroween/flow-defense-core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as cryptAssets from "../../apps/crypt-warden/src/sprite-assets";
import { createGame as createCryptGame, isFreeCell as cryptFree } from "../../apps/crypt-warden/src/game";
import { createRenderer as createCryptRenderer } from "../../apps/crypt-warden/src/renderer";
import * as cryptFx from "../../apps/crypt-warden/src/upgrade-fx";
import * as bastionAssets from "../../apps/ddos-bastion/src/sprite-assets";
import { createGame as createBastionGame } from "../../apps/ddos-bastion/src/game";
import { createRenderer as createBastionRenderer } from "../../apps/ddos-bastion/src/renderer";
import * as bastionFx from "../../apps/ddos-bastion/src/upgrade-fx";
import { ACTION_APPS, APPS, loadActionBlueprint, loadBlueprint } from "./apps";

vi.mock("../../apps/crypt-warden/src/sprite-assets", async (orig) => ({
  ...(await orig<typeof import("../../apps/crypt-warden/src/sprite-assets")>()),
  getNodeSprite: () => ({ stub: true })
}));
vi.mock("../../apps/ddos-bastion/src/sprite-assets", async (orig) => ({
  ...(await orig<typeof import("../../apps/ddos-bastion/src/sprite-assets")>()),
  getNodeSprite: () => ({ stub: true })
}));

const PNG_MAGIC = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const DWEBP = ["dwebp", "/opt/homebrew/bin/dwebp", "/usr/local/bin/dwebp"].find((p) => spawnSync(p, ["-version"]).status === 0);

function repoPath(relative: string): string {
  return fileURLToPath(new URL(`../../${relative}`, import.meta.url));
}

function sprites(dir: string, ids: readonly string[]): string[] {
  return ids.flatMap((id) => [2, 3].map((lv) => `${dir}/${id}-lv${lv}.webp`));
}

/** Parses a simple-format lossless WebP: RIFF/WEBP container with a single VP8L chunk. */
function readVp8l(bytes: Buffer): { width: number; height: number; alphaUsed: boolean; version: number } {
  expect(bytes.subarray(0, 4).toString("ascii")).toBe("RIFF");
  expect(bytes.readUInt32LE(4)).toBe(bytes.length - 8);
  expect(bytes.subarray(8, 12).toString("ascii")).toBe("WEBP");
  expect(bytes.subarray(12, 16).toString("ascii")).toBe("VP8L");
  expect(bytes[20]).toBe(0x2f);
  const bits = bytes.readUInt32LE(21);
  return {
    width: (bits & 0x3fff) + 1,
    height: ((bits >>> 14) & 0x3fff) + 1,
    alphaUsed: ((bits >>> 28) & 1) === 1,
    version: bits >>> 29
  };
}

/** Fully decodes a WebP with dwebp into RGBA PAM pixels. */
function decodeWithDwebp(file: string): { width: number; height: number; tupltype: string; px: Buffer } {
  const dir = mkdtempSync(join(tmpdir(), "kiroween-webp-"));
  try {
    const out = join(dir, "decoded.pam");
    execFileSync(DWEBP!, ["-quiet", "-pam", file, "-o", out]);
    const raw = readFileSync(out);
    const end = raw.indexOf("ENDHDR\n") + 7;
    const head = raw.subarray(0, end).toString("ascii");
    const num = (k: string): number => Number(head.match(new RegExp(`${k} (\\d+)`))?.[1]);
    return { width: num("WIDTH"), height: num("HEIGHT"), tupltype: head.match(/TUPLTYPE (\S+)/)?.[1] ?? "", px: raw.subarray(end) };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

interface Recording {
  texts: string[];
  textCalls: Array<{ text: string; x: number; y: number }>;
  imageYs: number[];
  rectWidths: number[];
  strokeWidths: number[];
}

function fakeCtx(): { ctx: CanvasRenderingContext2D; rec: Recording } {
  const rec: Recording = { texts: [], textCalls: [], imageYs: [], rectWidths: [], strokeWidths: [] };
  const props: Record<string | symbol, unknown> = {};
  let m = { a: 1, d: 1, e: 0, f: 0 };
  const stack: Array<typeof m> = [];
  const gradient = { addColorStop: (): void => undefined };
  const calls: Record<string, (...args: number[]) => unknown> = {
    save: () => stack.push({ ...m }),
    restore: () => {
      m = stack.pop() ?? m;
    },
    translate: (x = 0, y = 0) => {
      m = { ...m, e: m.e + m.a * x, f: m.f + m.d * y };
    },
    scale: (x = 1, y = 1) => {
      m = { ...m, a: m.a * x, d: m.d * y };
    },
    setTransform: (a = 1, _b = 0, _c = 0, d = 1, e = 0, f = 0) => {
      m = { a, d, e, f };
    },
    fillRect: (_x = 0, _y = 0, w = 0) => rec.rectWidths.push(w),
    stroke: () => rec.strokeWidths.push(props.lineWidth as number)
  };
  const ctx = new Proxy(props, {
    get(target, key) {
      if (key in target) return target[key];
      if (typeof key === "string" && key in calls) return calls[key];
      if (key === "fillText") {
        return (text: string, x: number, y: number): number => {
          rec.textCalls.push({ text, x: m.e + m.a * x, y: m.f + m.d * y });
          return rec.texts.push(text);
        };
      }
      if (key === "drawImage") return (_img: unknown, _x: number, y: number): number => rec.imageYs.push(m.f + m.d * y);
      if (key === "measureText") return (text: string) => ({ width: text.length * 6 });
      if (key === "getTransform") return () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 });
      if (key === "createRadialGradient" || key === "createLinearGradient") return () => gradient;
      return (): void => undefined;
    },
    set(target, key, value) {
      target[key] = value;
      return true;
    }
  }) as unknown as CanvasRenderingContext2D;
  return { ctx, rec };
}

interface FxModule {
  UPGRADE_FX_MS: number;
  nodeTierScale(level: number): number;
  upgradePopTransform(progress: number, reducedMotion: boolean): { scaleX: number; scaleY: number; glow: number };
  drawTierPrestigeBase(
    ctx: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    size: number,
    level: number,
    color: string,
    tMs: number,
    reducedMotion: boolean
  ): void;
  drawUpgradeBurst(
    ctx: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    size: number,
    level: number,
    color: string,
    progress: number,
    reducedMotion: boolean,
    maxLevel?: number,
    canvasWidth?: number,
    canvasHeight?: number
  ): void;
}

interface AssetsModule {
  getNodeSpriteUrl(id: string, level?: number): string | null;
}

interface Scene {
  upgradeFirstUnit(id: string, upgrades: number): number;
  observe(nowMs: number): void;
  render(nowMs: number): void;
  reset(): void;
  rec: Recording;
}

function scanFree(w: number, h: number, free: (x: number, y: number) => boolean): GridPoint {
  for (let y = 0; y < h; y += 1) for (let x = 0; x < w; x += 1) if (free(x, y)) return { x, y };
  throw new Error("No free cell");
}

function cryptScene(maxLevel?: number): Scene {
  const base = loadBlueprint(APPS[0]!);
  const bp = maxLevel === undefined ? base : { ...base, nodeTypes: base.nodeTypes.map((n) => ({ ...n, maxLevel })) };
  const { ctx, rec } = fakeCtx();
  const canvas = { getContext: () => ctx, width: 0, height: 0 } as unknown as HTMLCanvasElement;
  const container = { clientWidth: 1260, clientHeight: 810 } as unknown as HTMLElement;
  const game = createCryptGame(bp);
  const renderer = createCryptRenderer(canvas, container);
  return {
    upgradeFirstUnit(blueprintId, upgrades) {
      const cell = scanFree(bp.map.width, bp.map.height, (x, y) => cryptFree(game.view.sim, { x, y }));
      game.view.sim = { ...game.view.sim, budget: 10_000 };
      expect(game.dispatch({ type: "PLACE_NODE", blueprintId, x: cell.x, y: cell.y } as SimulationCommand)).toBe(true);
      const id = game.view.sim.nodes[0]?.id ?? "";
      let done = 0;
      for (let i = 0; i < upgrades; i += 1) if (game.dispatch({ type: "UPGRADE_NODE", nodeId: id })) done += 1;
      return done;
    },
    observe: (nowMs) => renderer.observe(game.drainEvents() as SimulationEvent[], game.view, nowMs),
    render: (nowMs) => renderer.render(game.view, nowMs),
    reset: () => renderer.reset(),
    rec
  };
}

function bastionScene(maxLevel?: number): Scene {
  const base = loadActionBlueprint(ACTION_APPS[0]!);
  const bp = maxLevel === undefined ? base : { ...base, skills: base.skills.map((s) => ({ ...s, maxLevel })) };
  const { ctx, rec } = fakeCtx();
  const canvas = { getContext: () => ctx, width: 0, height: 0 } as unknown as HTMLCanvasElement;
  const container = { clientWidth: 1260, clientHeight: 810 } as unknown as HTMLElement;
  const game = createBastionGame(bp);
  const renderer = createBastionRenderer(canvas, container);
  return {
    upgradeFirstUnit(skillId, upgrades) {
      game.view.sim = { ...game.view.sim, budget: 10_000 };
      let done = 0;
      for (let i = 0; i < upgrades; i += 1) if (game.upgradeSkill(skillId)) done += 1;
      return done;
    },
    observe: (nowMs) => renderer.observe(game.drainEvents() as ActionEvent[], game.view, nowMs),
    render: (nowMs) => renderer.render(game.view, nowMs),
    reset: () => renderer.reset(),
    rec
  };
}

const WORLDS: Array<{
  slug: string;
  dir: string;
  ids: string[];
  unitIds: string[];
  assets: AssetsModule;
  fx: FxModule;
  scene: (maxLevel?: number) => Scene;
  firstId: string;
  label2: string;
  label3: string;
  mid3: string;
  max4: string;
}> = [
  {
    slug: "crypt-warden",
    dir: "apps/crypt-warden/src/assets/sprites",
    ids: ["tower-lantern", "tower-frost-obelisk", "tower-silver-ballista", "tower-alchemical-mortar"],
    unitIds: loadBlueprint(APPS[0]!).nodeTypes.map((n) => n.id),
    assets: cryptAssets,
    fx: cryptFx,
    scene: cryptScene,
    firstId: "lantern",
    label2: "LV.2 \u2191",
    label3: "LV.3 MAX!",
    mid3: "LV.3 \u2191",
    max4: "LV.4 MAX!"
  },
  {
    slug: "ddos-bastion",
    dir: "apps/ddos-bastion/src/assets/sprites",
    ids: ["node-edge-cdn", "node-rate-limiter", "node-waf-engine", "node-elastic-pool"],
    unitIds: loadActionBlueprint(ACTION_APPS[0]!).skills.map((s) => s.id),
    assets: bastionAssets,
    fx: bastionFx,
    scene: bastionScene,
    firstId: "edge_cdn",
    label2: "TIER 2 \u2191",
    label3: "TIER 3 MAX",
    mid3: "TIER 3 \u2191",
    max4: "TIER 4 MAX"
  }
];

describe("evolved Lv.2 / Lv.3 sprite files", () => {
  const files = WORLDS.flatMap((w) => sprites(w.dir, w.ids));

  it("covers all 16 new sprites", () => {
    expect(files).toHaveLength(16);
  });

  it.each(files)("%s is a 256x256 lossless VP8L WebP with an alpha channel", (file) => {
    const bytes = readFileSync(repoPath(file));
    const head = readVp8l(bytes);
    expect(head).toEqual({ width: 256, height: 256, alphaUsed: true, version: 0 });
    expect(existsSync(repoPath(file.replace(/\.webp$/, ".png")))).toBe(false);
  });

  it.skipIf(!DWEBP).each(files)("%s decodes intact with real transparency (dwebp)", (file) => {
    const img = decodeWithDwebp(repoPath(file));
    expect([img.width, img.height, img.tupltype]).toEqual([256, 256, "RGB_ALPHA"]);
    expect(img.px.length).toBe(256 * 256 * 4);
    let clear = 0;
    let opaque = 0;
    for (let i = 3; i < img.px.length; i += 4) {
      if (img.px[i] === 0) clear += 1;
      else if (img.px[i] === 255) opaque += 1;
    }
    expect(clear).toBeGreaterThan(0);
    expect(opaque).toBeGreaterThan(0);
  });

  it.each(["apps/crypt-warden/src/assets/sprites/brand-spirit.png", "apps/ddos-bastion/src/assets/sprites/brand-noc-spirit.png"])(
    "%s stays a 256x256 PNG for favicons and the portal",
    (file) => {
      const bytes = readFileSync(repoPath(file));
      expect([...bytes.subarray(0, 8)]).toEqual(PNG_MAGIC);
      expect(bytes.subarray(12, 16).toString("ascii")).toBe("IHDR");
      expect(bytes.readUInt32BE(16)).toBe(256);
      expect(bytes.readUInt32BE(20)).toBe(256);
    }
  );
});

describe.each(WORLDS)("tiered sprite urls: $slug", ({ unitIds, assets }) => {
  it("resolves distinct Lv.1/2/3 urls for every unit/skill", () => {
    expect(unitIds).toHaveLength(4);
    for (const id of unitIds) {
      const [l1, l2, l3] = [1, 2, 3].map((lv) => assets.getNodeSpriteUrl(id, lv));
      expect(l1).toBeTruthy();
      expect(l2).toBeTruthy();
      expect(l3).toBeTruthy();
      expect(new Set([l1, l2, l3]).size).toBe(3);
      expect(assets.getNodeSpriteUrl(id)).toBe(l1);
      expect(assets.getNodeSpriteUrl(id, 0)).toBe(l1);
      expect(assets.getNodeSpriteUrl(id, -4)).toBe(l1);
      expect(assets.getNodeSpriteUrl(id, 99)).toBe(l3);
    }
  });

  it("returns null for unknown ids at every level", () => {
    for (const lv of [undefined, 0, 1, 2, 3, 99]) {
      expect(assets.getNodeSpriteUrl("no_such_unit", lv)).toBeNull();
      expect(assets.getNodeSpriteUrl("__proto__", lv)).toBeNull();
    }
  });
});

describe.each(WORLDS)("upgrade motion math: $slug", ({ fx }) => {
  it("nodeTierScale strictly increases from Lv.1 to Lv.3", () => {
    expect(fx.nodeTierScale(0)).toBe(1);
    expect(fx.nodeTierScale(1)).toBe(1);
    expect(fx.nodeTierScale(2)).toBeGreaterThan(fx.nodeTierScale(1));
    expect(fx.nodeTierScale(3)).toBeGreaterThan(fx.nodeTierScale(2));
    expect(fx.nodeTierScale(9)).toBe(fx.nodeTierScale(3));
  });

  it("upgradePopTransform is finite, continuous, and overshoots past 1.0", () => {
    let maxX = 0;
    let maxY = 0;
    let prev = fx.upgradePopTransform(0, false);
    for (let i = 0; i <= 1000; i += 1) {
      const t = fx.upgradePopTransform(i / 1000, false);
      for (const v of [t.scaleX, t.scaleY, t.glow]) expect(Number.isFinite(v)).toBe(true);
      expect(Math.abs(t.scaleX - prev.scaleX)).toBeLessThan(0.05);
      expect(Math.abs(t.scaleY - prev.scaleY)).toBeLessThan(0.05);
      maxX = Math.max(maxX, t.scaleX);
      maxY = Math.max(maxY, t.scaleY);
      prev = t;
    }
    expect(maxX).toBeGreaterThan(1);
    expect(maxY).toBeGreaterThan(1.2);
    const end = fx.upgradePopTransform(1, false);
    expect(end.scaleX).toBeCloseTo(1, 6);
    expect(end.scaleY).toBeCloseTo(1, 6);
    expect(end.glow).toBeCloseTo(0, 6);
  });

  it("clamps out-of-range and non-finite progress", () => {
    expect(fx.upgradePopTransform(-5, false)).toEqual(fx.upgradePopTransform(0, false));
    expect(fx.upgradePopTransform(7, false)).toEqual(fx.upgradePopTransform(1, false));
    expect(fx.upgradePopTransform(Number.NaN, false)).toEqual(fx.upgradePopTransform(0, false));
  });

  it("keeps scale at 1 under reduced motion and only fades the glow", () => {
    for (const p of [0, 0.1, 0.3, 0.6, 1]) {
      expect(fx.upgradePopTransform(p, true)).toEqual({ scaleX: 1, scaleY: 1, glow: 1 - p });
    }
  });

  it("drawTierPrestigeBase is a no-op at Lv.1 and draws at Lv.2+", () => {
    const calls: string[] = [];
    const ctx = new Proxy({}, { get: (_t, k) => (): number => calls.push(String(k)), set: () => true }) as CanvasRenderingContext2D;
    fx.drawTierPrestigeBase(ctx, 0, 0, 64, 1, "#ffffff", 100, false);
    fx.drawTierPrestigeBase(ctx, 0, 0, 64, 0, "#ffffff", 100, false);
    expect(calls).toHaveLength(0);
    fx.drawTierPrestigeBase(ctx, 0, 0, 64, 2, "#ffffff", 100, true);
    expect(calls.length).toBeGreaterThan(0);
  });
});

describe.each(WORLDS)("renderer upgrade bursts: $slug", ({ scene, fx, firstId, label2, label3, mid3, max4 }) => {
  beforeEach(() => {
    vi.stubGlobal("window", { devicePixelRatio: 1, matchMedia: () => ({ matches: false }) });
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("observe() turns upgrade event into a label that expires after UPGRADE_FX_MS", () => {
    const s = scene();
    expect(s.upgradeFirstUnit(firstId, 1)).toBe(1);
    s.observe(1000);
    s.render(1000 + fx.UPGRADE_FX_MS * 0.5);
    expect(s.rec.texts).toContain(label2);
    s.rec.texts.length = 0;
    s.observe(1000 + fx.UPGRADE_FX_MS);
    s.render(1000 + fx.UPGRADE_FX_MS + 16);
    expect(s.rec.texts).not.toContain(label2);
  });

  it("shows the MAX label after a second upgrade and replaces the older burst", () => {
    const s = scene();
    expect(s.upgradeFirstUnit(firstId, 2)).toBe(2);
    s.observe(2000);
    s.render(2200);
    expect(s.rec.texts).toContain(label3);
    expect(s.rec.texts).not.toContain(label2);
  });

  it("reset() clears pending bursts", () => {
    const s = scene();
    s.upgradeFirstUnit(firstId, 1);
    s.observe(3000);
    s.reset();
    s.render(3100);
    expect(s.rec.texts).not.toContain(label2);
    expect(() => s.reset()).not.toThrow();
  });

  it("honours a custom maxLevel: Lv.3 is not MAX when the blueprint allows Lv.4", () => {
    const s = scene(4);
    expect(s.upgradeFirstUnit(firstId, 2)).toBe(2);
    s.observe(4000);
    s.render(4200);
    expect(s.rec.texts).toContain(mid3);
    expect(s.rec.texts).not.toContain(label3);
  });

  it("shows the MAX label at the custom maxLevel", () => {
    const s = scene(4);
    expect(s.upgradeFirstUnit(firstId, 3)).toBe(3);
    s.observe(5000);
    s.render(5200);
    expect(s.rec.texts).toContain(max4);
    expect(s.rec.texts).not.toContain(mid3);
  });

  it("keeps the Lv.3 sprite inside the canvas without clipping", () => {
    const s = scene();
    expect(s.upgradeFirstUnit(firstId, 2)).toBe(2);
    if (firstId === "edge_cdn") {
      s.observe(7000);
      s.render(7200);
    } else {
      s.render(7000);
    }
    expect(s.rec.imageYs.length).toBeGreaterThan(0);
    for (const y of s.rec.imageYs) expect(y).toBeGreaterThanOrEqual(firstId === "edge_cdn" ? 0 : 2 - 1e-9);
  });
});

describe.each(WORLDS)("drawUpgradeBurst geometry: $slug", ({ fx }) => {
  it("keeps beam and shockwave line widths constant under reduced motion", () => {
    const sample = (p: number, reduced: boolean) => {
      const { ctx, rec } = fakeCtx();
      fx.drawUpgradeBurst(ctx, 400, 400, 90, 2, "#88ccff", p, reduced);
      return { beam: rec.rectWidths[0], lines: rec.strokeWidths.slice(0, 2) };
    };
    for (const p of [0.05, 0.3, 0.6, 0.9]) {
      const s = sample(p, true);
      expect(s.beam).toBeCloseTo(90 * 0.38, 9);
      expect(s.lines).toEqual([3, 2.5]);
    }
    expect(sample(0.1, false).beam).not.toBeCloseTo(sample(0.9, false).beam!, 3);
  });

  it("clamps the label horizontally and below the bottom edge", () => {
    const left = fakeCtx();
    fx.drawUpgradeBurst(left.ctx, 5, 300, 90, 2, "#88ccff", 0.4, false, 3, 1000, 800);
    const l = left.rec.textCalls.find((c) => c.text.includes("2"));
    expect(l!.x - (l!.text.length * 6) / 2).toBeGreaterThanOrEqual(0);
    const right = fakeCtx();
    fx.drawUpgradeBurst(right.ctx, 995, 300, 90, 2, "#88ccff", 0.4, false, 3, 1000, 800);
    const r = right.rec.textCalls.find((c) => c.text.includes("2"));
    expect(r!.x + (r!.text.length * 6) / 2).toBeLessThanOrEqual(1000);
    const bottom = fakeCtx();
    fx.drawUpgradeBurst(bottom.ctx, 400, 20, 90, 2, "#88ccff", 0.4, false, 3, 1000, 60);
    const b = bottom.rec.textCalls.find((c) => c.text.includes("2"));
    expect(b!.y).toBeLessThanOrEqual(60);
  });
});
