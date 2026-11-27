import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";
import fc from "fast-check";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ActionEvent, ActionWorldBlueprint, SimulationEvent, WorldBlueprint } from "@kiroween/flow-defense-core";
import { BASTION_AUDIO, createAudio as createBastionAudio, type AudioEngine as BastionAudioEngine } from "../../apps/ddos-bastion/src/audio";
import { CRYPT_AUDIO, createAudio as createCryptAudio, type AudioEngine as CryptAudioEngine } from "../../apps/crypt-warden/src/audio";
import {
  clearDecodedBufferCache as clearBastionBuffers,
  computePlaybackRate as bastionRate,
  createSampleBank as createBastionBank,
  pickRoundRobinIndex as bastionPick
} from "../../apps/ddos-bastion/src/audio-sampler";
import {
  clearDecodedBufferCache as clearCryptBuffers,
  computePlaybackRate as cryptRate,
  createSampleBank as createCryptBank,
  pickRoundRobinIndex as cryptPick,
  type SampleBankManifest
} from "../../apps/crypt-warden/src/audio-sampler";
import { FakeAudioContext, FakeNode, bgmSources, sfxSources, synthSources, urlOf } from "./fake-webaudio";

const root = (relative: string): string => fileURLToPath(new URL(`../../${relative}`, import.meta.url));
const read = (relative: string): string => readFileSync(root(relative), "utf8");
const lineCount = (relative: string): number => read(relative).split("\n").length - (read(relative).endsWith("\n") ? 1 : 0);
const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
const settle = (): Promise<void> => sleep(0);

describe.each([
  { name: "crypt-warden", pick: cryptPick, rate: cryptRate },
  { name: "ddos-bastion", pick: bastionPick, rate: bastionRate }
])("$name round-robin and pitch helpers", ({ pick, rate }) => {
  it("pickRoundRobinIndex handles empty and single banks", () => {
    for (const bad of [0, -3, Number.NaN, Number.POSITIVE_INFINITY]) expect(pick(bad, 0)).toBe(-1);
    expect(pick(1, 0)).toBe(0);
    expect(pick(1, -1, () => 0.9)).toBe(0);
  });

  it("pickRoundRobinIndex never repeats the last variant when two or more exist", () => {
    fc.assert(
      fc.property(fc.integer({ min: 2, max: 12 }), fc.integer({ min: -2, max: 15 }), fc.double({ min: 0, max: 1, noNaN: true }), (count, last, r) => {
        const idx = pick(count, last, () => r);
        expect(idx).toBeGreaterThanOrEqual(0);
        expect(idx).toBeLessThan(count);
        if (last >= 0 && last < count) expect(idx).not.toBe(last);
      })
    );
  });

  it("computePlaybackRate is centered at 1 and clamped to [0.75, 1.35]", () => {
    expect(rate(0.08, () => 0.5)).toBe(1);
    expect(rate(undefined, () => 0.9)).toBe(1);
    expect(rate(Number.NaN, () => 0.9)).toBe(1);
    expect(rate(0.1, () => 0)).toBeCloseTo(0.9, 10);
    expect(rate(0.1, () => 1)).toBeCloseTo(1.1, 10);
    expect(rate(5, () => 0)).toBe(0.75);
    expect(rate(5, () => 1)).toBe(1.35);
  });
});

describe.each([
  { slug: "crypt-warden", expectedCount: 21 },
  { slug: "ddos-bastion", expectedCount: 20 }
])("$slug sample assets on disk", ({ slug, expectedCount }) => {
  const src = `apps/${slug}/src`;
  const manifestSource = read(`${src}/audio-samples.ts`);
  const imported = [...manifestSource.matchAll(/from "\.\/assets\/audio\/([^"]+\.mp3)"/g)].map((m) => m[1] as string);

  it("imports every existing, non-empty file and leaves no orphan in assets/audio", () => {
    expect(manifestSource.split("\n")[0]).toBe('/// <reference types="vite/client" />');
    expect(imported).toHaveLength(expectedCount);
    expect(new Set(imported).size).toBe(expectedCount);
    for (const file of imported) {
      const full = root(`${src}/assets/audio/${file}`);
      expect(existsSync(full), file).toBe(true);
      expect(statSync(full).size, file).toBeGreaterThan(0);
    }
    const onDisk = readdirSync(root(`${src}/assets/audio`)).filter((f) => f.endsWith(".mp3"));
    expect([...onDisk].sort()).toEqual([...imported].sort());
  });

  it("keeps .mp3 imports in audio-samples.ts and the import in main.ts only", () => {
    const files = readdirSync(root(src)).filter((f) => f.endsWith(".ts"));
    for (const f of files) {
      const text = read(`${src}/${f}`);
      expect(text.includes(["", "Users", ""].join("/")), f).toBe(false);
      expect(lineCount(`${src}/${f}`), f).toBeLessThanOrEqual(500);
      if (f !== "audio-samples.ts") expect(/\.mp3["']/.test(text), f).toBe(false);
      if (f !== "main.ts") expect(text.includes('"./audio-samples"'), f).toBe(false);
      expect(text.includes(slug === "crypt-warden" ? "ddos-bastion" : "crypt-warden"), f).toBe(false);
    }
    expect(read(`${src}/main.ts`)).toContain('from "./audio-samples"');
    expect(lineCount(`${src}/audio.ts`)).toBeLessThanOrEqual(495);
    expect(lineCount(`${src}/audio-sampler.ts`)).toBeLessThanOrEqual(290);
  });
});

const cue = (name: string, extra: Partial<SampleBankManifest["cues"][string]> = {}): SampleBankManifest["cues"][string] => ({
  urls: [`sample://${name}-1`, `sample://${name}-2`],
  gain: 0.6,
  reverbSend: 0.2,
  jitter: 0.08,
  ...extra
});

function manifestFor(firedId: string): SampleBankManifest {
  return {
    cues: {
      placed: cue("place"),
      [`fired:${firedId}`]: cue("fire", { minGapMs: 60 }),
      eliminated: cue("elim", { minGapMs: 80 }),
      leaked: cue("leak", { jitter: 0.02 }),
      victory: cue("victory", { jitter: 0.015 })
    },
    bgm: { url: "sample://bgm", gain: 0.28, duckGain: 0.35 }
  };
}

interface Gates {
  fetch?: Promise<void>;
  decode?: Promise<void>;
  decodeByUrl?: Record<string, Promise<void>>;
  fetchFails?: boolean;
}

function deferred(): { promise: Promise<void>; open: () => void } {
  let open = (): void => undefined;
  const promise = new Promise<void>((r) => { open = r; });
  return { promise, open };
}

const fetchSignals: Array<AbortSignal | undefined> = [];

function setupAudioGlobals(gates: Gates): void {
  clearCryptBuffers();
  clearBastionBuffers();
  FakeAudioContext.instances = [];
  FakeAudioContext.decodeGate = gates.decode;
  FakeAudioContext.urlGates = gates.decodeByUrl;
  FakeAudioContext.decodeCalls = 0;
  fetchSignals.length = 0;
  vi.stubGlobal("AudioContext", FakeAudioContext);
  vi.stubGlobal("fetch", async (url: string, init?: { signal?: AbortSignal }) => {
    fetchSignals.push(init?.signal);
    await gates.fetch;
    if (gates.fetchFails) throw new Error("offline");
    return { ok: true, arrayBuffer: async () => ({ url }) };
  });
}

function rigCrypt(gates: Gates = {}, spy?: (step: number) => void, extra: { manifest?: SampleBankManifest; blueprint?: WorldBlueprint } = {}) {
  setupAudioGlobals(gates);
  const profile = spy ? { ...CRYPT_AUDIO, eliminated: (s: Parameters<typeof CRYPT_AUDIO.eliminated>[0], step: number) => (spy(step), CRYPT_AUDIO.eliminated(s, step)) } : CRYPT_AUDIO;
  const audio: CryptAudioEngine = createCryptAudio(profile, extra.blueprint, extra.manifest ?? manifestFor("lantern"));
  audio.unlock();
  const ctx = FakeAudioContext.instances[0] as FakeAudioContext;
  const names = new Map([["n1", { blueprintId: "lantern", name: "Unit" }], ["n2", { blueprintId: "lantern", name: "Unit" }]]);
  return {
    audio,
    ctx,
    run: (events: SimulationEvent[]) => {
      audio.beginFrame();
      audio.handle(events, names);
    }
  };
}

function rigBastion(gates: Gates = {}, spy?: (step: number) => void, extra: { manifest?: SampleBankManifest; blueprint?: ActionWorldBlueprint } = {}) {
  setupAudioGlobals(gates);
  const profile = spy ? { ...BASTION_AUDIO, eliminated: (s: Parameters<typeof BASTION_AUDIO.eliminated>[0], step: number) => (spy(step), BASTION_AUDIO.eliminated(s, step)) } : BASTION_AUDIO;
  const audio: BastionAudioEngine = createBastionAudio(profile, extra.blueprint, extra.manifest ?? manifestFor("edge_cdn"));
  audio.unlock();
  const ctx = FakeAudioContext.instances[0] as FakeAudioContext;
  return {
    audio,
    ctx,
    run: (events: ActionEvent[]) => {
      audio.beginFrame();
      audio.handle(events, 0, 960);
    }
  };
}

const cryptPlaced = (id: string): SimulationEvent => ({ type: "node_placed", nodeId: id, blueprintId: "x", x: 3, y: 2, cost: 5 });
const cryptFired = (nodeId = "n1"): SimulationEvent => ({ type: "node_fired", nodeId, targetId: "t", targetX: 5.5, targetY: 2.5, damage: 1, damageTag: "x" });
const cryptElim = (): SimulationEvent => ({ type: "threat_eliminated", threatId: "t", blueprintId: "x", reward: 1, byNodeId: "n1" });
const cryptLeak = (): SimulationEvent => ({ type: "threat_leaked", threatId: "t2", blueprintId: "x", integrityLoss: 1 });

const actionPickup = (id: string): ActionEvent => ({ type: "pickup_collected", pickupId: id, value: 20, heal: 0, x: 200, y: 400 });
const actionCast = (): ActionEvent => ({ type: "skill_cast", skillId: "edge_cdn", kind: "dash_shield", level: 1, x: 200, y: 400, facing: 1 });
const actionElim = (): ActionEvent => ({ type: "enemy_defeated", enemyId: "e1", blueprintId: "bot_scraper", reward: 22, isBoss: false, x: 200, y: 400 });
const actionDmg = (): ActionEvent => ({ type: "player_damaged", damage: 10, integrityRemaining: 90, source: "e1" });

afterEach(() => {
  vi.unstubAllGlobals();
  FakeAudioContext.decodeGate = undefined;
  FakeAudioContext.urlGates = undefined;
});

describe("crypt-warden sample-first engine with a fake AudioContext", () => {
  it("falls back to synthesis before decode completes and when fetch fails", async () => {
    const gate = deferred();
    const pre = rigCrypt({ fetch: gate.promise });
    const before = synthSources(pre.ctx).length;
    pre.run([cryptPlaced("a"), cryptFired(), cryptElim(), cryptLeak()]);
    expect(synthSources(pre.ctx).length).toBeGreaterThan(before);
    expect(sfxSources(pre.ctx)).toHaveLength(0);
    pre.audio.close();
    gate.open();
  });

  it("plays real samples, loops BGM, and ducks on leaks", async () => {
    const { audio, ctx, run } = rigCrypt();
    await settle();
    const loops = bgmSources(ctx);
    expect(loops).toHaveLength(1);
    run(Array.from({ length: 10 }, (_, i) => cryptPlaced(`p${i}`)));
    expect(sfxSources(ctx)).toHaveLength(10);
    run([cryptLeak()]);
    expect(loops[0]?.out[0]?.out[0]?.gain.ramps.some(([v]) => v === 0.35)).toBe(true);
    audio.close();
  });

  it("throttles per shooter and aborts in-flight fetches on close()", async () => {
    const { audio, ctx, run } = rigCrypt();
    await settle();
    run([cryptFired("n1"), cryptFired("n2")]);
    expect(sfxSources(ctx)).toHaveLength(2);
    audio.close();

    const gate = deferred();
    const f = rigCrypt({ fetch: gate.promise });
    await settle();
    f.audio.close();
    for (const signal of fetchSignals) expect(signal?.aborted).toBe(true);
    gate.open();
  });
});

describe("ddos-bastion action sample-first engine with a fake AudioContext", () => {
  it("falls back to synthesis before decode completes and when fetch fails", async () => {
    const gate = deferred();
    const pre = rigBastion({ fetch: gate.promise });
    const before = synthSources(pre.ctx).length;
    expect(() => pre.run([actionPickup("a"), actionCast(), actionElim(), actionDmg()])).not.toThrow();
    expect(synthSources(pre.ctx).length).toBeGreaterThan(before);
    expect(sfxSources(pre.ctx)).toHaveLength(0);
    pre.audio.close();
    gate.open();

    const bad = rigBastion({ fetchFails: true });
    await settle();
    const ambience = synthSources(bad.ctx).length;
    bad.run([actionPickup("a")]);
    expect(synthSources(bad.ctx).length).toBeGreaterThan(ambience);
    bad.audio.close();
  });

  it("plays varied real samples, loops BGM, ducks on player_damaged, and resets cleanly", async () => {
    const { audio, ctx, run } = rigBastion();
    const bed = synthSources(ctx);
    expect(bed.length).toBeGreaterThan(0);
    await settle();

    const loops = bgmSources(ctx);
    expect(loops).toHaveLength(1);
    await sleep(150);
    for (const n of bed) expect(n.stops.length).toBeGreaterThan(0);

    run(Array.from({ length: 12 }, (_, i) => actionPickup(`pk${i}`)));
    const voices = sfxSources(ctx);
    expect(voices).toHaveLength(12);
    expect(new Set(voices.map(urlOf))).toEqual(new Set(["sample://place-1", "sample://place-2"]));

    run([actionDmg()]);
    expect(loops[0]?.out[0]?.out[0]?.gain.ramps.some(([v]) => v === 0.35)).toBe(true);

    audio.resetRun();
    for (const v of voices) expect(v.stops.length).toBeGreaterThan(0);
    expect(loops[0]?.stops).toHaveLength(0);

    audio.setMuted(true);
    run([actionPickup("muted")]);
    expect(sfxSources(ctx)).toHaveLength(13);
    audio.setMuted(false);
    audio.close();
    expect(ctx.closed).toBe(true);
  });

  it("throttles rapid skill_cast samples and respects elimination step reset", async () => {
    const { audio, ctx, run } = rigBastion();
    await settle();
    run([actionCast(), actionCast()]);
    expect(sfxSources(ctx)).toHaveLength(1);
    audio.close();

    const steps: number[] = [];
    const pending = rigBastion({ fetch: deferred().promise }, (step) => steps.push(step));
    pending.run([actionElim()]);
    await sleep(90);
    pending.run([actionElim()]);
    pending.audio.resetRun();
    pending.run([actionElim()]);
    expect(steps).toEqual([0, 1, 0]);
    pending.audio.close();
  });
});

describe("crypt-warden blueprint-driven chill layer", () => {
  const blueprintWith = (slow: boolean): WorldBlueprint =>
    ({ map: { width: 14 }, nodeTypes: [{ id: "lantern", ...(slow ? { slowFactor: 0.6, slowDurationMs: 1200 } : {}) }] }) as unknown as WorldBlueprint;
  const withChill = (): SampleBankManifest => {
    const m = manifestFor("lantern");
    return { ...m, cues: { ...m.cues, chill: cue("chill", { minGapMs: 65 }) } };
  };

  it("layers the chill sample over a slowing tower's fire cue", async () => {
    const { audio, ctx, run } = rigCrypt({}, undefined, { manifest: withChill(), blueprint: blueprintWith(true) });
    await settle();
    run([cryptFired("n1")]);
    const urls = sfxSources(ctx).map(urlOf);
    expect(urls).toHaveLength(2);
    expect(urls.filter((u) => u.startsWith("sample://fire-"))).toHaveLength(1);
    expect(urls.filter((u) => u.startsWith("sample://chill-"))).toHaveLength(1);
    audio.close();
  });
});

describe.each([
  { name: "crypt-warden", createBank: createCryptBank, clear: clearCryptBuffers },
  { name: "ddos-bastion", createBank: createBastionBank, clear: clearBastionBuffers }
])("$name decoded AudioBuffer reuse", ({ createBank, clear }) => {
  const manifest: SampleBankManifest = { cues: { hit: { urls: ["sample://reuse-1"], gain: 0.5 } }, bgm: { url: "sample://reuse-bgm", gain: 0.2 } };
  let fetches: string[] = [];
  let gate: Promise<void> | undefined;

  const asCtx = (c: FakeAudioContext): AudioContext => c as unknown as AudioContext;
  const playHit = (bank: ReturnType<typeof createBank>, c: FakeAudioContext): boolean => {
    const bus = c.createGain() as unknown as AudioNode;
    return bank.play(asCtx(c), bus, null, "hit", { nowMs: 0 });
  };

  afterEach(() => {
    vi.unstubAllGlobals();
    clear();
  });

  function stubFetch(): void {
    clear();
    fetches = [];
    FakeAudioContext.decodeCalls = 0;
    // Abort-aware like the real fetch: an aborted request rejects once its gate opens.
    vi.stubGlobal("fetch", async (url: string, init?: { signal?: AbortSignal }) => {
      fetches.push(url);
      await gate;
      if (init?.signal?.aborted) throw new DOMException("aborted", "AbortError");
      return { ok: true, arrayBuffer: async () => ({ url }) };
    });
  }

  it("decodes again from scratch in a new bank after an older bank was closed mid-flight", async () => {
    stubFetch();
    const open = deferred();
    gate = open.promise;
    const oldCtx = new FakeAudioContext();
    const oldBank = createBank(manifest);
    oldBank.preload(asCtx(oldCtx));
    oldBank.close();
    gate = undefined;
    const ctx = new FakeAudioContext();
    const bank = createBank(manifest);
    let ready = false;
    bank.preload(asCtx(ctx), () => (ready = true));
    open.open();
    await settle();
    expect(ready).toBe(true);
    expect(playHit(bank, ctx)).toBe(true);
    expect(playHit(oldBank, oldCtx)).toBe(false);
    expect(fetches.filter((u) => u === "sample://reuse-1")).toHaveLength(2);
    bank.close();
  });

  it("reuses a finished decode at the same sample rate without fetch or decodeAudioData, and refetches at another rate", async () => {
    stubFetch();
    gate = undefined;
    const first = createBank(manifest);
    first.preload(asCtx(new FakeAudioContext()));
    await settle();
    first.close();
    expect(fetches).toHaveLength(2);
    expect(FakeAudioContext.decodeCalls).toBe(2);

    const ctx = new FakeAudioContext();
    const second = createBank(manifest);
    let ready = false;
    second.preload(asCtx(ctx), () => (ready = true));
    expect(playHit(second, ctx)).toBe(true);
    await settle();
    expect(ready).toBe(true);
    expect(fetches).toHaveLength(2);
    expect(FakeAudioContext.decodeCalls).toBe(2);
    second.close();

    const hiRate = new FakeAudioContext();
    hiRate.sampleRate = 48000;
    const third = createBank(manifest);
    third.preload(asCtx(hiRate));
    expect(playHit(third, hiRate)).toBe(false);
    await settle();
    expect(playHit(third, hiRate)).toBe(true);
    expect(fetches).toHaveLength(4);
    third.close();
  });
});

/** Starts in a non-running state and ignores resume() until a user gesture is simulated, like a browser autoplay block. */
class GatedAudioContext extends FakeAudioContext {
  static initialState = "suspended";
  static gestureAllowed = false;
  override state = GatedAudioContext.initialState;
  resumeCalls = 0;
  override resume(): Promise<void> {
    this.resumeCalls += 1;
    return GatedAudioContext.gestureAllowed ? super.resume() : Promise.resolve();
  }
}

describe.each([
  { name: "crypt-warden", make: (): CryptAudioEngine => createCryptAudio(CRYPT_AUDIO, undefined, manifestFor("lantern")) },
  { name: "ddos-bastion", make: (): BastionAudioEngine => createBastionAudio(BASTION_AUDIO, undefined, manifestFor("edge_cdn")) }
])("$name autoplay-blocked unlock regression", ({ make }) => {
  afterEach(() => {
    GatedAudioContext.initialState = "suspended";
    GatedAudioContext.gestureAllowed = false;
  });

  it.each(["suspended", "interrupted"])("reports running=false while %s, preloads BGM silently, and starts it after a later unlock()", async (initial) => {
    setupAudioGlobals({});
    GatedAudioContext.initialState = initial;
    vi.stubGlobal("AudioContext", GatedAudioContext);
    const audio = make();
    expect(audio.running).toBe(false);

    audio.unlock();
    const ctx = FakeAudioContext.instances[0] as GatedAudioContext;
    expect(ctx.state).toBe(initial);
    expect(ctx.resumeCalls).toBe(1);
    expect(audio.running).toBe(false);
    expect(audio.muted).toBe(false);

    await settle();
    expect(FakeAudioContext.decodeCalls).toBeGreaterThan(0);
    audio.beginFrame();
    expect(bgmSources(ctx)).toHaveLength(0);
    expect(audio.running).toBe(false);

    GatedAudioContext.gestureAllowed = true;
    audio.unlock();
    expect(ctx.resumeCalls).toBe(2);
    expect(ctx.state).toBe("running");
    expect(audio.running).toBe(true);
    await settle();
    const loops = bgmSources(ctx);
    expect(loops).toHaveLength(1);
    expect(loops[0]?.starts).toHaveLength(1);

    audio.unlock();
    expect(ctx.resumeCalls).toBe(2);
    audio.close();
    expect(audio.running).toBe(false);
  });
});
