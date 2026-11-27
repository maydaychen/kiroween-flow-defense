/// <reference types="vite/client" />
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/** Minimal Image stand-in: records every `src` assignment, which is when a browser starts the request. */
class FakeImage {
  static requested: string[] = [];
  static instances: FakeImage[] = [];
  decoding = "";
  complete = false;
  naturalWidth = 0;
  #src = "";
  constructor() {
    FakeImage.instances.push(this);
  }
  get src(): string {
    return this.#src;
  }
  set src(url: string) {
    this.#src = url;
    FakeImage.requested.push(url);
  }
}

interface SpriteModule {
  getNodeSpriteUrl(id: string, level?: number): string | null;
  getNodeSprite(id: string, level?: number): unknown;
  warmUpgradeAssets(): void;
  scheduleIdleUpgradeWarmup(batchSize?: number): void;
  getRequestedSpriteUrls(): string[];
}

const WORLDS: Array<{ slug: string; ids: string[]; load: () => Promise<SpriteModule> }> = [
  {
    slug: "crypt-warden",
    ids: ["lantern", "frost_obelisk", "silver_ballista", "alchemical_mortar"],
    load: () => import("../../apps/crypt-warden/src/sprite-assets")
  },
  {
    slug: "ddos-bastion",
    ids: ["edge_cdn", "rate_limiter", "waf_engine", "elastic_pool"],
    load: () => import("../../apps/ddos-bastion/src/sprite-assets")
  }
];

describe.each(WORLDS)("tiered sprite warmup: $slug", ({ ids, load }) => {
  let assets: SpriteModule;
  const tier = (lv: number): string[] => ids.map((id) => assets.getNodeSpriteUrl(id, lv) ?? "");

  beforeEach(async () => {
    FakeImage.requested = [];
    FakeImage.instances = [];
    vi.resetModules();
    vi.stubGlobal("Image", FakeImage);
    assets = await load();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("module load requests Lv.1 units but no Lv.2 / Lv.3 sprites", () => {
    for (const url of tier(1)) expect(FakeImage.requested).toContain(url);
    for (const url of [...tier(2), ...tier(3)]) expect(FakeImage.requested).not.toContain(url);
    expect(FakeImage.requested.every((u) => !/-lv[23]\./.test(u))).toBe(true);
    // 27 assets per world minus the 8 deferred tiers.
    expect(new Set(FakeImage.requested).size).toBe(19);
  });

  it("getNodeSprite(id, 2) starts the Lv.2 load on demand and returns null until something is ready", () => {
    const [id] = ids;
    expect(assets.getNodeSprite(id!, 2)).toBeNull();
    expect(FakeImage.requested).toContain(assets.getNodeSpriteUrl(id!, 2));
    expect(FakeImage.requested).not.toContain(assets.getNodeSpriteUrl(id!, 3));
  });

  it("getNodeSprite(id, 3) loads Lv.3 and Lv.2 on demand and returns the ready Lv.1 sprite meanwhile", () => {
    const [id] = ids;
    const lv1 = FakeImage.instances.find((img) => img.src === assets.getNodeSpriteUrl(id!, 1));
    expect(lv1).toBeDefined();
    lv1!.complete = true;
    lv1!.naturalWidth = 256;
    expect(assets.getNodeSprite(id!, 3)).toBe(lv1);
    expect(FakeImage.requested).toContain(assets.getNodeSpriteUrl(id!, 3));
    expect(FakeImage.requested).toContain(assets.getNodeSpriteUrl(id!, 2));
    const lv3 = FakeImage.instances.find((img) => img.src === assets.getNodeSpriteUrl(id!, 3));
    lv3!.complete = true;
    lv3!.naturalWidth = 256;
    expect(assets.getNodeSprite(id!, 3)).toBe(lv3);
  });

  it("warmUpgradeAssets() requests all 8 evolved sprites exactly once", () => {
    assets.warmUpgradeAssets();
    assets.warmUpgradeAssets();
    for (const url of [...tier(2), ...tier(3)]) expect(FakeImage.requested.filter((u) => u === url)).toHaveLength(1);
    expect(assets.getRequestedSpriteUrls()).toHaveLength(27);
  });

  it("scheduleIdleUpgradeWarmup() loads the evolved tiers in idle batches with a 1500ms timeout", () => {
    const idle: Array<{ cb: () => void; timeout?: number }> = [];
    vi.stubGlobal("window", {
      requestIdleCallback: (cb: () => void, opts?: { timeout?: number }) => idle.push({ cb, timeout: opts?.timeout }),
      setTimeout: () => {
        throw new Error("setTimeout must not be used when requestIdleCallback exists");
      }
    });
    assets.scheduleIdleUpgradeWarmup();
    assets.scheduleIdleUpgradeWarmup();
    expect(idle).toHaveLength(1);
    expect(idle[0]!.timeout).toBe(1500);
    const evolved = (): number => FakeImage.requested.filter((u) => /-lv[23]\./.test(u)).length;
    expect(evolved()).toBe(0);
    for (let batch = 1; batch <= 4; batch += 1) {
      idle[batch - 1]!.cb();
      expect(evolved()).toBe(batch * 2);
    }
    expect(idle).toHaveLength(4);
    for (const url of [...tier(2), ...tier(3)]) expect(FakeImage.requested).toContain(url);
  });

  it("falls back to setTimeout when requestIdleCallback is unavailable", () => {
    const timers: Array<() => void> = [];
    vi.stubGlobal("window", { setTimeout: (cb: () => void) => timers.push(cb) });
    assets.scheduleIdleUpgradeWarmup(8);
    expect(timers).toHaveLength(1);
    timers[0]!();
    expect(timers).toHaveLength(1);
    for (const url of [...tier(2), ...tier(3)]) expect(FakeImage.requested).toContain(url);
  });

  it("is a no-op outside a browser (no window)", () => {
    expect(() => assets.scheduleIdleUpgradeWarmup()).not.toThrow();
    expect(FakeImage.requested.some((u) => /-lv[23]\./.test(u))).toBe(false);
  });
});
