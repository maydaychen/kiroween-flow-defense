/** Sample-first Foley and looping BGM playback. It never imports audio files: manifests supply URLs. */

export interface SampleCueConfig {
  urls: readonly string[]; // Variants played round-robin. Variants that failed to decode are skipped.
  gain: number;
  reverbSend?: number; // 0..1. Recorded samples already carry room character, so keep it low.
  jitter?: number; // Fractional random pitch variance, e.g. 0.07 for plus or minus 7%.
  minGapMs?: number; // Plays closer together than this are dropped silently.
}

export interface SampleBgmConfig {
  url: string;
  gain: number;
  duckGain?: number; // Level the loop dips to while ducked, as a fraction of its normal volume (0.05..1). Defaults to 0.35.
}

export interface SampleBankManifest {
  cues: Readonly<Record<string, SampleCueConfig>>;
  bgm?: SampleBgmConfig;
}

export interface SamplePlayOptions {
  pan?: number;
  delayMs?: number;
  nowMs?: number;
  /** Rate-limit bucket. Defaults to the cue key. Pass a per-shooter key so towers of one type do not mute each other. */
  throttleKey?: string;
  activeVoices?: Set<() => void>; // Receives a cancel callback while the voice is alive.
  onStart?: () => void; // Once, when a buffer source actually starts. Never for throttled plays.
  onEnd?: () => void; // Once, when that source ends or is cancelled.
}

export interface SampleBank {
  /** Fetches and decodes the BGM, then every cue variant. Safe to call repeatedly. */
  preload(ctx: AudioContext, onReady?: () => void): void;
  /** False means no decoded variant exists yet, so the caller should synthesize. True also covers a throttled play. */
  play(ctx: AudioContext, dryBus: AudioNode, wetBus: AudioNode | null, key: string, opts?: SamplePlayOptions): boolean;
  /** Starts or fades out the BGM loop. Returns whether a decoded BGM owns the ambience slot. */
  syncBgm(ctx: AudioContext, outBus: AudioNode, wantPlaying: boolean): boolean;
  duckBgm(ctx: AudioContext, holdMs?: number): void;
  close(): void;
}

const PAN_LIMIT = 0.65;
const BGM_FADE_IN_S = 1.2;
const BGM_FADE_OUT_S = 0.12;

/** Picks a variant index in [0, count). With two or more variants it never repeats `lastIndex`. Returns -1 when empty. */
export function pickRoundRobinIndex(count: number, lastIndex: number, rand: () => number = Math.random): number {
  if (!Number.isFinite(count) || count < 1) return -1;
  const n = Math.floor(count);
  if (n === 1) return 0;
  const raw = rand();
  const r = Number.isFinite(raw) ? Math.min(0.999999, Math.max(0, raw)) : 0;
  const repeatable = Number.isInteger(lastIndex) && lastIndex >= 0 && lastIndex < n;
  const i = Math.floor(r * (repeatable ? n - 1 : n));
  return repeatable && i >= lastIndex ? i + 1 : i;
}

/** Playback rate centered at 1 with a symmetric spread of `jitter`, clamped to [0.75, 1.35]. */
export function computePlaybackRate(jitter = 0, rand: () => number = Math.random): number {
  const spread = Number.isFinite(jitter) ? Math.max(0, jitter) : 0;
  const raw = rand();
  const rate = 1 + (Number.isFinite(raw) ? raw * 2 - 1 : 0) * spread;
  return Math.min(1.35, Math.max(0.75, rate));
}

/** Records a node in `list` so a failed or finished voice can disconnect everything it created. */
function track<T extends AudioNode>(list: AudioNode[], node: T): T {
  list.push(node);
  return node;
}

/** Successfully decoded buffers only, keyed `${url}@${sampleRate}`. In-flight work is never shared across banks. */
const decodedBuffers = new Map<string, AudioBuffer>();

/** Test hook: forget every cached decoded buffer. */
export function clearDecodedBufferCache(): void {
  decodedBuffers.clear();
}

function disconnectAll(nodes: readonly AudioNode[]): void {
  for (const n of nodes) try { n.disconnect(); } catch { /* Already disconnected. */ }
}

export function createSampleBank(manifest: SampleBankManifest): SampleBank {
  const buffers = new Map<string, AudioBuffer>();
  const pending = new Map<string, Promise<boolean>>();
  const lastAtByThrottle = new Map<string, number>(); // Rate limiting, keyed by `throttleKey ?? cue key`.
  const lastUrlByCue = new Map<string, string>(); // Last variant by URL, so decode order never confuses round-robin.
  const voices = new Set<() => void>(); // Cancel callbacks of sampled voices that have not ended yet.
  let generation = 0; // Bumped by close(). Async work from an older generation is discarded.
  let preloading = false;
  let controller: AbortController | null = null; // Aborts in-flight fetches on close().
  let bgm: { src: AudioBufferSourceNode; gain: GainNode; duck: GainNode } | null = null;

  function load(ctx: AudioContext, url: string, gen: number, signal?: AbortSignal): Promise<boolean> {
    const known = pending.get(url);
    if (known) return known;
    const cacheKey = `${url}@${ctx.sampleRate}`;
    const job = (async (): Promise<boolean> => {
      try {
        const hit = decodedBuffers.get(cacheKey); // Runs synchronously inside load(), before any await.
        if (hit) {
          buffers.set(url, hit);
          return true;
        }
        if (typeof fetch !== "function" || typeof ctx.decodeAudioData !== "function") return false;
        const res = await fetch(url, signal ? { signal } : undefined);
        if (gen !== generation || !res.ok) return false;
        const data = await res.arrayBuffer();
        if (gen !== generation) return false;
        const decoded = await ctx.decodeAudioData(data);
        decodedBuffers.set(cacheKey, decoded); // A finished decode is valid for any context at this rate.
        if (gen !== generation) return false;
        buffers.set(url, decoded);
        return true;
      } catch {
        return false;
      }
    })();
    pending.set(url, job);
    return job;
  }

  function preload(ctx: AudioContext, onReady?: () => void): void {
    if (preloading) return;
    preloading = true;
    const gen = generation;
    controller = typeof AbortController === "function" ? new AbortController() : null;
    const signal = controller?.signal;
    if (manifest.bgm) void load(ctx, manifest.bgm.url, gen, signal).then((ok) => { if (ok && gen === generation) onReady?.(); });
    // load() dedupes by URL, so variants shared between cues are fetched once.
    for (const cue of Object.values(manifest.cues)) for (const u of cue.urls) void load(ctx, u, gen, signal);
  }

  function play(ctx: AudioContext, dryBus: AudioNode, wetBus: AudioNode | null, key: string, opts: SamplePlayOptions = {}): boolean {
    const cfg = Object.hasOwn(manifest.cues, key) ? manifest.cues[key] : undefined;
    if (!cfg) return false;
    const readyUrls = cfg.urls.filter((u) => buffers.has(u));
    if (readyUrls.length === 0) return false;
    const now = opts.nowMs ?? (typeof performance !== "undefined" ? performance.now() : Date.now());
    const throttleKey = opts.throttleKey ?? key;
    const lastAt = lastAtByThrottle.get(throttleKey);
    // A throttled sample is a successful play, so the caller must not layer a synth beep over it.
    if (lastAt !== undefined && now - lastAt < (cfg.minGapMs ?? 0)) return true;
    const prevUrl = lastUrlByCue.get(key);
    const chosenUrl = readyUrls[pickRoundRobinIndex(readyUrls.length, prevUrl ? readyUrls.indexOf(prevUrl) : -1)];
    const buf = chosenUrl === undefined ? undefined : buffers.get(chosenUrl);
    if (chosenUrl === undefined || !buf) return false;
    const nodes: AudioNode[] = [];
    try {
      const src = track(nodes, ctx.createBufferSource());
      src.buffer = buf;
      src.playbackRate.value = computePlaybackRate(cfg.jitter);
      const gain = track(nodes, ctx.createGain());
      gain.gain.value = cfg.gain;
      src.connect(gain);
      let tail: AudioNode = gain;
      if (opts.pan !== undefined && typeof ctx.createStereoPanner === "function") {
        const panner = track(nodes, ctx.createStereoPanner());
        panner.pan.value = Number.isFinite(opts.pan) ? Math.max(-PAN_LIMIT, Math.min(PAN_LIMIT, opts.pan)) : 0;
        tail.connect(panner);
        tail = panner;
      }
      tail.connect(dryBus);
      if (wetBus && (cfg.reverbSend ?? 0) > 0) {
        const send = track(nodes, ctx.createGain());
        send.gain.value = Math.min(1, cfg.reverbSend ?? 0);
        tail.connect(send);
        send.connect(wetBus);
      }
      let finished = false;
      const finish = (): void => {
        if (finished) return;
        finished = true;
        voices.delete(cancel);
        opts.activeVoices?.delete(cancel);
        disconnectAll(nodes);
        opts.onEnd?.();
      };
      const cancel = (): void => {
        try { src.stop(); } catch { /* Never started or already stopped. */ }
        finish();
      };
      src.onended = finish;
      src.start(ctx.currentTime + Math.max(0, opts.delayMs ?? 0) / 1000);
      voices.add(cancel);
      opts.activeVoices?.add(cancel);
      opts.onStart?.();
    } catch {
      disconnectAll(nodes);
      return false;
    }
    lastAtByThrottle.set(throttleKey, now);
    lastUrlByCue.set(key, chosenUrl);
    return true;
  }

  /** Fades the loop out, or cuts it when `ctx` is null. The teardown captures its own session. */
  function stopBgm(ctx: AudioContext | null): void {
    const cur = bgm;
    bgm = null;
    if (!cur) return;
    const end = (): void => {
      try { cur.src.stop(); } catch { /* Already stopped. */ }
      disconnectAll([cur.src, cur.gain, cur.duck]);
    };
    if (!ctx) return end();
    try {
      const t = ctx.currentTime;
      cur.gain.gain.cancelScheduledValues(t);
      cur.gain.gain.setValueAtTime(cur.gain.gain.value, t);
      cur.gain.gain.linearRampToValueAtTime(0, t + BGM_FADE_OUT_S);
      cur.src.stop(t + BGM_FADE_OUT_S + 0.02);
      cur.src.onended = end;
    } catch {
      return end();
    }
    setTimeout(end, BGM_FADE_OUT_S * 1000 + 80);
  }

  function syncBgm(ctx: AudioContext, outBus: AudioNode, wantPlaying: boolean): boolean {
    const cfg = manifest.bgm;
    const buf = cfg ? buffers.get(cfg.url) : undefined;
    if (!cfg || !buf) return false;
    if (!wantPlaying) {
      stopBgm(ctx);
      return true;
    }
    if (bgm) return true;
    const nodes: AudioNode[] = [];
    try {
      const src = track(nodes, ctx.createBufferSource());
      const gain = track(nodes, ctx.createGain());
      const duck = track(nodes, ctx.createGain()); // Ducking lives here so it never fights the fade-in on `gain`.
      src.buffer = buf;
      src.loop = true;
      const t = ctx.currentTime;
      gain.gain.setValueAtTime(0, t);
      gain.gain.linearRampToValueAtTime(cfg.gain, t + BGM_FADE_IN_S);
      src.connect(gain);
      gain.connect(duck);
      duck.connect(outBus);
      src.start(t);
      bgm = { src, gain, duck };
    } catch {
      disconnectAll(nodes);
      return false;
    }
    return true;
  }

  function duckBgm(ctx: AudioContext, holdMs = 550): void {
    const cfg = manifest.bgm;
    if (!cfg || !bgm) return;
    try {
      const t = ctx.currentTime;
      const level = Math.min(1, Math.max(0.05, cfg.duckGain ?? 0.35));
      const holdEnd = t + 0.05 + Math.max(0, holdMs) / 1000;
      const param = bgm.duck.gain;
      param.cancelScheduledValues(t);
      param.setValueAtTime(Math.min(1, param.value), t);
      param.linearRampToValueAtTime(level, t + 0.05);
      param.setValueAtTime(level, holdEnd); // Plateau: without it the ramp back would start right after the dip.
      param.linearRampToValueAtTime(1, holdEnd + 0.25);
    } catch { /* Non-standard contexts may lack automation. Ducking is cosmetic. */ }
  }

  function close(): void {
    generation += 1;
    preloading = false;
    buffers.clear();
    pending.clear();
    lastAtByThrottle.clear();
    lastUrlByCue.clear();
    controller?.abort();
    controller = null;
    for (const cancel of [...voices]) cancel(); // Each cancel removes itself from `voices`.
    stopBgm(null);
  }

  return { preload, play, syncBgm, duckBgm, close };
}
