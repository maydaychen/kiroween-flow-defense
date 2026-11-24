import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";
import fc from "fast-check";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { SimulationEvent, WorldBlueprint } from "@kiroween/flow-defense-core";
import { BASTION_AUDIO, createAudio as createBastionAudio } from "../../apps/ddos-bastion/src/audio";
import { CRYPT_AUDIO, createAudio as createCryptAudio, type AudioEngine } from "../../apps/crypt-warden/src/audio";
import { computePlaybackRate as bastionRate, pickRoundRobinIndex as bastionPick } from "../../apps/ddos-bastion/src/audio-sampler";
import { computePlaybackRate as cryptRate, pickRoundRobinIndex as cryptPick, type SampleBankManifest } from "../../apps/crypt-warden/src/audio-sampler";
import { FakeAudioContext, FakeNode, bgmSources, sfxSources, synthSources, urlOf } from "./fake-webaudio";

const root = (relative: string): string => fileURLToPath(new URL(`../../${relative}`, import.meta.url));
const read = (relative: string): string => readFileSync(root(relative), "utf8");
const lineCount = (relative: string): number => read(relative).split("\n").length - (read(relative).endsWith("\n") ? 1 : 0);
const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
const settle = (): Promise<void> => sleep(0);

interface AppCase {
  name: string;
  slug: string;
  /** Builds the engine with the app's own palette. `spy` observes every fallback elimination step. */
  create: (samples: SampleBankManifest, spy?: (step: number) => void, blueprint?: WorldBlueprint) => AudioEngine;
  voiceCap: number;
  firedId: string;
  pick: typeof cryptPick;
  rate: typeof cryptRate;
}

const APPS: AppCase[] = [
  {
    name: "crypt-warden",
    slug: "crypt-warden",
    create: (samples, spy, bp) =>
      createCryptAudio(spy ? { ...CRYPT_AUDIO, eliminated: (s, step) => (spy(step), CRYPT_AUDIO.eliminated(s, step)) } : CRYPT_AUDIO, bp, samples),
    voiceCap: CRYPT_AUDIO.voiceCap,
    firedId: "lantern",
    pick: cryptPick,
    rate: cryptRate
  },
  {
    name: "ddos-bastion",
    slug: "ddos-bastion",
    create: (samples, spy, bp) =>
      createBastionAudio(spy ? { ...BASTION_AUDIO, eliminated: (s, step) => (spy(step), BASTION_AUDIO.eliminated(s, step)) } : BASTION_AUDIO, bp, samples),
    voiceCap: BASTION_AUDIO.voiceCap,
    firedId: "edge_cdn",
    pick: bastionPick,
    rate: bastionRate
  }
];

describe.each(APPS)("$name round-robin and pitch helpers", ({ pick, rate }) => {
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
    expect(new Set([0, 0.34, 0.67, 0.999].map((r) => pick(3, 1, () => r)))).toEqual(new Set([0, 2]));
  });

  it("computePlaybackRate is centered at 1 and clamped to [0.75, 1.35]", () => {
    expect(rate(0.08, () => 0.5)).toBe(1);
    expect(rate(undefined, () => 0.9)).toBe(1);
    expect(rate(Number.NaN, () => 0.9)).toBe(1);
    expect(rate(0.1, () => 0)).toBeCloseTo(0.9, 10);
    expect(rate(0.1, () => 1)).toBeCloseTo(1.1, 10);
    expect(rate(5, () => 0)).toBe(0.75);
    expect(rate(5, () => 1)).toBe(1.35);
    fc.assert(
      fc.property(fc.double({ min: 0, max: 0.25, noNaN: true }), fc.double({ min: 0, max: 1, noNaN: true }), (jitter, r) => {
        const v = rate(jitter, () => r);
        expect(v).toBeGreaterThanOrEqual(Math.max(0.75, 1 - jitter) - 1e-12);
        expect(v).toBeLessThanOrEqual(Math.min(1.35, 1 + jitter) + 1e-12);
      })
    );
  });
});

describe.each(APPS)("$name sample assets on disk", ({ slug }) => {
  const expectedCount = slug === "crypt-warden" ? 21 : 20;
  const src = `apps/${slug}/src`;
  const manifestSource = read(`${src}/audio-samples.ts`);
  const imported = [...manifestSource.matchAll(/from "\.\/assets\/audio\/([^"]+\.mp3)"/g)].map((m) => m[1] as string);

  it("imports every existing, non-empty file (21 in crypt-warden, 20 in ddos-bastion) and leaves no orphan in assets/audio", () => {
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
    expect(lineCount(`${src}/audio-sampler.ts`)).toBeLessThanOrEqual(270);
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
  const promise = new Promise<void>((r) => {
    open = r;
  });
  return { promise, open };
}

const fetchSignals: Array<AbortSignal | undefined> = [];

function rig(app: AppCase, gates: Gates = {}, spy?: (step: number) => void, extra: { manifest?: SampleBankManifest; blueprint?: WorldBlueprint } = {}) {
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
  const audio = app.create(extra.manifest ?? manifestFor(app.firedId), spy, extra.blueprint);
  audio.unlock();
  const ctx = FakeAudioContext.instances[0] as FakeAudioContext;
  const names = new Map([
    ["n1", { blueprintId: app.firedId, name: "Unit" }],
    ["n2", { blueprintId: app.firedId, name: "Unit" }]
  ]);
  const run = (events: SimulationEvent[]): void => {
    audio.beginFrame();
    audio.handle(events, names);
  };
  return { audio, ctx, run };
}

const placed = (id: string): SimulationEvent => ({ type: "node_placed", nodeId: id, blueprintId: "x", x: 3, y: 2, cost: 5 });
const fired = (nodeId = "n1"): SimulationEvent => ({ type: "node_fired", nodeId, targetId: "t", targetX: 5.5, targetY: 2.5, damage: 1, damageTag: "x" });
const eliminated = (): SimulationEvent => ({ type: "threat_eliminated", threatId: "t", blueprintId: "x", reward: 1, byNodeId: "n1" });
const leaked = (): SimulationEvent => ({ type: "threat_leaked", threatId: "t2", blueprintId: "x", integrityLoss: 1 });

afterEach(() => {
  vi.unstubAllGlobals();
  FakeAudioContext.decodeGate = undefined;
  FakeAudioContext.urlGates = undefined;
});

describe.each(APPS)("$name sample-first engine with a fake AudioContext", (app) => {
  it("falls back to synthesis before decode completes and when the fetch fails", async () => {
    const gate = deferred();
    const pre = rig(app, { fetch: gate.promise });
    const before = synthSources(pre.ctx).length;
    expect(() => pre.run([placed("a"), fired(), eliminated(), leaked()])).not.toThrow();
    expect(synthSources(pre.ctx).length).toBeGreaterThan(before);
    expect(sfxSources(pre.ctx)).toHaveLength(0);
    expect(bgmSources(pre.ctx)).toHaveLength(0);
    pre.audio.close();
    gate.open();

    const bad = rig(app, { fetchFails: true });
    await settle();
    const ambience = synthSources(bad.ctx).length;
    bad.run([placed("a")]);
    expect(synthSources(bad.ctx).length).toBeGreaterThan(ambience);
    expect(sfxSources(bad.ctx)).toHaveLength(0);
    expect(bgmSources(bad.ctx)).toHaveLength(0);
    bad.audio.close();
  });

  it("plays varied real samples, loops the BGM, swaps the synth bed, and ducks on leaks", async () => {
    const { audio, ctx, run } = rig(app);
    const bed = synthSources(ctx);
    expect(bed.length).toBeGreaterThan(0);
    await settle();

    const loops = bgmSources(ctx);
    expect(loops).toHaveLength(1);
    expect(loops[0]?.starts).toHaveLength(1);
    expect(loops[0]?.out[0]?.gain.ramps[0]).toEqual([0.28, 1.2]);
    const master = ctx.nodes.find((n) => n.out.includes(ctx.destination));
    expect(loops[0]?.out[0]?.out[0]?.out).toContain(master); // src -> bgmGain -> duckGain -> master
    await sleep(150);
    for (const n of bed) expect(n.stops.length).toBeGreaterThan(0);

    const synthBefore = synthSources(ctx).length;
    run(Array.from({ length: 24 }, (_, i) => placed(`p${i}`)));
    const voices = sfxSources(ctx);
    expect(voices).toHaveLength(24);
    expect(synthSources(ctx)).toHaveLength(synthBefore);
    const rates = voices.map((v) => v.playbackRate.value);
    expect(new Set(rates).size).toBeGreaterThan(1);
    for (const r of rates) {
      expect(r).toBeGreaterThanOrEqual(0.92);
      expect(r).toBeLessThanOrEqual(1.08);
    }
    expect(new Set(voices.map(urlOf))).toEqual(new Set(["sample://place-1", "sample://place-2"]));
    for (let i = 1; i < voices.length; i += 1) expect(urlOf(voices[i] as FakeNode)).not.toBe(urlOf(voices[i - 1] as FakeNode));

    run([leaked()]);
    expect(loops[0]?.out[0]?.out[0]?.gain.ramps.some(([v]) => v === 0.35)).toBe(true);
    expect(sfxSources(ctx)).toHaveLength(25);
    expect(loops[0]?.stops).toHaveLength(0);
    audio.close();
  });

  it("drops throttled fire cues silently and keeps the active-voice count exact", async () => {
    const cap = app.voiceCap;
    const { audio, ctx, run } = rig(app);
    await settle();
    const synthBefore = synthSources(ctx).length;

    run(Array.from({ length: 8 }, fired));
    expect(sfxSources(ctx)).toHaveLength(1);
    expect(synthSources(ctx)).toHaveLength(synthBefore);
    for (const n of sfxSources(ctx)) n.onended?.();

    // Seven throttled plays must not count as active: cap - 1 placements leave room for one more fire cue.
    run(Array.from({ length: cap - 1 }, (_, i) => placed(`p${i}`)));
    await sleep(80);
    run([fired()]);
    expect(sfxSources(ctx)).toHaveLength(cap + 1);

    await sleep(100);
    run([eliminated()]);
    expect(sfxSources(ctx)).toHaveLength(cap + 1);
    expect(synthSources(ctx)).toHaveLength(synthBefore);

    for (const n of sfxSources(ctx)) n.onended?.();
    run([eliminated()]);
    expect(sfxSources(ctx)).toHaveLength(cap + 2);
    expect(synthSources(ctx)).toHaveLength(synthBefore);
    audio.close();
  });

  it("resetRun stops sampled SFX but not the BGM loop, and restarts the elimination scale", async () => {
    const { audio, ctx, run } = rig(app);
    await settle();
    run([placed("a"), placed("b")]);
    const voices = sfxSources(ctx);
    expect(voices).toHaveLength(2);
    audio.resetRun();
    for (const v of voices) {
      expect(v.stops.length).toBeGreaterThan(0);
      expect(v.disconnected).toBe(true);
    }
    const loop = bgmSources(ctx)[0] as FakeNode;
    expect(loop.stops).toHaveLength(0);
    expect(loop.disconnected).toBe(false);
    audio.close();

    const steps: number[] = [];
    const pending = rig(app, { fetch: deferred().promise }, (step) => steps.push(step));
    pending.run([eliminated()]);
    await sleep(90);
    pending.run([eliminated()]);
    pending.audio.resetRun();
    pending.run([eliminated()]);
    expect(steps).toEqual([0, 1, 0]);
    pending.audio.close();
  });

  it("mutes, resumes, and closes BGM and SFX cleanly", async () => {
    const { audio, ctx, run } = rig(app);
    await settle();
    run([placed("a")]);
    const voice = sfxSources(ctx)[0] as FakeNode;
    const first = bgmSources(ctx)[0] as FakeNode;

    audio.setMuted(true);
    expect(first.stops.length).toBeGreaterThan(0);
    run([placed("b")]);
    expect(sfxSources(ctx)).toHaveLength(1);

    audio.setMuted(false);
    expect(bgmSources(ctx)).toHaveLength(2);
    const second = bgmSources(ctx)[1] as FakeNode;
    expect(second.stops).toHaveLength(0);

    audio.close();
    expect(second.stops.length).toBeGreaterThan(0);
    expect(second.disconnected).toBe(true);
    expect(voice.stops.length).toBeGreaterThan(0);
    expect(ctx.closed).toBe(true);
    run([placed("c")]);
    expect(sfxSources(ctx)).toHaveLength(1);
  });

  it("discards a decode that resolves after close()", async () => {
    const gate = deferred();
    const { audio, ctx, run } = rig(app, { decode: gate.promise });
    await settle();
    audio.close();
    const nodesAtClose = ctx.nodes.length;
    gate.open();
    await settle();
    await sleep(20);
    expect(bgmSources(ctx)).toHaveLength(0);
    expect(sfxSources(ctx)).toHaveLength(0);
    expect(ctx.nodes).toHaveLength(nodesAtClose);
    run([placed("late")]);
    expect(sfxSources(ctx)).toHaveLength(0);
  });
});

describe.each(APPS)("$name audio-sampler regressions", (app) => {
  it("throttles per shooter, so two towers of one blueprint both play in the same frame", async () => {
    const { audio, ctx, run } = rig(app);
    await settle();
    run([fired("n1"), fired("n2")]);
    expect(sfxSources(ctx)).toHaveLength(2);
    expect(new Set(sfxSources(ctx).map(urlOf)).size).toBe(2); // Round-robin still alternates between the two variants.
    run([fired("n1"), fired("n2")]);
    expect(sfxSources(ctx)).toHaveLength(2); // Each shooter is still rate limited on its own.
    audio.close();
  });

  it("keeps the fade-in on bgmGain and ducks a separate duckGain with a hold plateau", async () => {
    const { audio, ctx, run } = rig(app);
    await settle();
    const bgmGain = bgmSources(ctx)[0]?.out[0] as FakeNode;
    const duckGain = bgmGain.out[0] as FakeNode;
    expect(bgmGain.gain.ramps).toEqual([[0.28, 1.2]]);
    run([leaked()]); // Leak ducks for 750 ms.
    expect(bgmGain.gain.ramps).toEqual([[0.28, 1.2]]); // The fade-in is never touched.
    expect(bgmGain.gain.sets).toEqual([[0, 0]]);
    expect(duckGain.gain.ramps).toHaveLength(2);
    const [dip, recover] = duckGain.gain.ramps as [[number, number], [number, number]];
    const plateau = duckGain.gain.sets.find(([v]) => v === 0.35) as [number, number];
    expect(dip[0]).toBe(0.35);
    expect(dip[1]).toBeCloseTo(0.05, 10);
    expect(plateau[1]).toBeCloseTo(0.05 + 0.75, 10);
    expect(recover[0]).toBe(1);
    expect(recover[1]).toBeCloseTo(plateau[1] + 0.25, 10);
    for (const [v] of [...duckGain.gain.ramps, ...duckGain.gain.sets]) expect(v).toBeLessThanOrEqual(1);
    audio.close();
    expect(duckGain.disconnected).toBe(true);
  });

  it("aborts in-flight fetches on close() and never decodes a response that resolves later", async () => {
    const gate = deferred();
    const { audio } = rig(app, { fetch: gate.promise });
    await settle();
    expect(fetchSignals.length).toBeGreaterThan(0);
    for (const signal of fetchSignals) expect(signal?.aborted).toBe(false);
    audio.close();
    for (const signal of fetchSignals) expect(signal?.aborted).toBe(true);
    gate.open();
    await settle();
    await sleep(20);
    expect(FakeAudioContext.decodeCalls).toBe(0);
  });

  it("remembers the last variant by URL when decodes finish out of order", async () => {
    const slow = deferred();
    const { audio, ctx, run } = rig(app, { decodeByUrl: { "sample://place-1": slow.promise } });
    await settle();
    run([placed("a")]); // Only place-2 is decoded.
    expect(sfxSources(ctx).map(urlOf)).toEqual(["sample://place-2"]);
    slow.open();
    await settle();
    run([placed("b")]);
    expect(sfxSources(ctx).map(urlOf)).toEqual(["sample://place-2", "sample://place-1"]);
    audio.close();
  });
});

describe("crypt-warden blueprint-driven chill layer", () => {
  const crypt = APPS[0] as AppCase;
  const blueprintWith = (slow: boolean): WorldBlueprint =>
    ({ map: { width: 14 }, nodeTypes: [{ id: "lantern", ...(slow ? { slowFactor: 0.6, slowDurationMs: 1200 } : {}) }] }) as unknown as WorldBlueprint;
  const withChill = (): SampleBankManifest => {
    const m = manifestFor("lantern");
    return { ...m, cues: { ...m.cues, chill: cue("chill", { minGapMs: 65 }) } };
  };

  it("layers the chill sample over a slowing tower's fire cue", async () => {
    const { audio, ctx, run } = rig(crypt, {}, undefined, { manifest: withChill(), blueprint: blueprintWith(true) });
    await settle();
    const synthBefore = synthSources(ctx).length;
    run([fired("n1")]);
    const urls = sfxSources(ctx).map(urlOf);
    expect(urls).toHaveLength(2);
    expect(urls.filter((u) => u.startsWith("sample://fire-"))).toHaveLength(1);
    expect(urls.filter((u) => u.startsWith("sample://chill-"))).toHaveLength(1);
    expect(synthSources(ctx)).toHaveLength(synthBefore);
    audio.close();
  });

  it("adds no chill for towers without slow, and synthesizes the shimmer when the chill sample is missing", async () => {
    const plain = rig(crypt, {}, undefined, { manifest: withChill(), blueprint: blueprintWith(false) });
    await settle();
    plain.run([fired("n1")]);
    expect(sfxSources(plain.ctx).map(urlOf)).toHaveLength(1);
    plain.audio.close();

    const noSample = rig(crypt, {}, undefined, { manifest: manifestFor("lantern"), blueprint: blueprintWith(true) });
    await settle();
    const synthBefore = synthSources(noSample.ctx).length;
    noSample.run([fired("n1")]);
    expect(sfxSources(noSample.ctx)).toHaveLength(1);
    expect(synthSources(noSample.ctx).length).toBeGreaterThan(synthBefore);
    noSample.audio.close();
  });
});
