import type { SimulationEvent, WorldBlueprint } from "@kiroween/flow-defense-core";
import {
  CRYPT_AUDIO,
  buildAmbience,
  cellToPan,
  makeImpulse,
  makePink,
  makeWhite,
  teardownAmbience,
  type AmbienceSession,
  type AudioProfile,
  type FmOptions,
  type NoiseOptions,
  type Synth,
  type ToneOptions,
  type Voice
} from "./audio-voices";

export { CRYPT_AUDIO, cellToPan };
export type { AudioProfile, Synth };

export interface AudioEngine {
  unlock(): void;
  beginFrame(): void;
  handle(
    events: readonly SimulationEvent[],
    names: ReadonlyMap<string, { blueprintId: string; name: string }>,
    nodes?: readonly { id: string; x: number }[]
  ): void;
  setMuted(muted: boolean): void;
  /** Cancels pending and playing SFX and per-run counters. Keeps the mute state and the ambience bed. */
  resetRun(): void;
  /** Mutes and releases the AudioContext. The engine stays silent afterwards. */
  close(): void;
  readonly muted: boolean;
}

const MASTER_LEVEL = 0.58;
const MAX_FIRED_PER_FRAME = 8;
const MAX_ELIMINATED_PER_FRAME = 2;
const ELIMINATED_MIN_GAP_MS = 70;
const STAGGER_MS = 18;
/** Placement cues must start within 100 ms of emission: frame wait (capped) plus stagger stays under this budget. */
const PLACE_BUDGET_MS = 72;
const MAX_FRAME_WAIT_MS = 80;
const UPGRADE_AFTER_PLACE_MS = 12;
const PAN_LIMIT = 0.65;
const LEAK_PAN = 0.55;
const DEFAULT_MAP_WIDTH = 14;
const FADE_IN_S = 1.5;
const FADE_OUT_S = 0.025;

type AudioCtor = typeof AudioContext;

function audioCtor(): AudioCtor | undefined {
  const g = globalThis as { AudioContext?: AudioCtor; webkitAudioContext?: AudioCtor };
  return g.AudioContext ?? g.webkitAudioContext;
}

interface RequestOpts {
  pan?: number;
  delayMs?: number;
  /** Fractional random pitch variance, e.g. 0.04 for plus or minus 4%. */
  jitter?: number;
}

export function createAudio(profile: AudioProfile, blueprint?: WorldBlueprint): AudioEngine {
  const mapWidth = blueprint?.map.width ?? DEFAULT_MAP_WIDTH;
  const nodeXById = new Map<string, number>();
  /** Cancel callbacks of every voice request that has not settled yet. */
  const activeVoices = new Set<() => void>();
  let ctx: AudioContext | null = null;
  let master: GainNode | null = null;
  let dryBus: GainNode | null = null;
  let wetBus: GainNode | null = null;
  let whiteBuf: AudioBuffer | null = null;
  let pinkBuf: AudioBuffer | null = null;
  let ambience: AmbienceSession | null = null;
  let failed = false;
  let muted = false;
  let closed = false;
  let active = 0;
  let firedThisFrame = 0;
  let eliminatedThisFrame = 0;
  let eliminatedStep = 0;
  let lastEliminatedMs = -Infinity;
  let lastCycleMs = 0;

  function nowMs(): number {
    return typeof performance !== "undefined" ? performance.now() : (ctx?.currentTime ?? 0) * 1000;
  }

  function unlock(): void {
    if (closed) return;
    try {
      if (!ctx && !failed) {
        const Ctor = audioCtor();
        if (!Ctor) {
          failed = true;
          return;
        }
        const c = new Ctor();
        ctx = c;
        master = c.createGain();
        master.gain.value = muted ? 0 : MASTER_LEVEL;
        master.connect(c.destination);
        buildBus(c, master);
        whiteBuf = makeWhite(c);
        pinkBuf = makePink(c);
        c.onstatechange = () => syncAmbience();
      }
      if (ctx && ctx.state === "suspended") void ctx.resume().then(syncAmbience, () => undefined);
      syncAmbience();
    } catch {
      failed = true;
      teardownAmbience(ambience);
      ambience = null;
      ctx = null;
      master = null;
      dryBus = null;
      wetBus = null;
    }
  }

  /** dry -> lowShelf -> highShelf -> compressor -> master, with an optional convolver send into the highShelf. */
  function buildBus(c: AudioContext, out: GainNode): void {
    const dry = c.createGain();
    const low = c.createBiquadFilter();
    low.type = "lowshelf";
    low.frequency.value = 120;
    low.gain.value = 2;
    const high = c.createBiquadFilter();
    high.type = "highshelf";
    high.frequency.value = 6500;
    high.gain.value = -3;
    dry.connect(low).connect(high);
    if (typeof c.createDynamicsCompressor === "function") {
      const comp = c.createDynamicsCompressor();
      comp.threshold.value = -14;
      comp.knee.value = 18;
      comp.ratio.value = 4;
      comp.attack.value = 0.004;
      comp.release.value = 0.14;
      high.connect(comp).connect(out);
    } else {
      high.connect(out);
    }
    dryBus = dry;
    try {
      const wet = c.createGain();
      const conv = c.createConvolver();
      conv.buffer = makeImpulse(c, profile.reverb.seconds, profile.reverb.preDelayMs);
      const back = c.createGain();
      back.gain.value = profile.reverb.level;
      wet.connect(conv).connect(back).connect(high);
      wetBus = wet;
    } catch {
      wetBus = null;
    }
  }

  function ready(): boolean {
    return !muted && ctx !== null && master !== null && dryBus !== null && ctx.state === "running";
  }

  /** Starts one voice request. It counts as active until its last source ends. */
  function request(play: Voice, opts: RequestOpts = {}): void {
    const c = ctx;
    const dry = dryBus;
    if (!c || !dry) return;
    const wet = wetBus;
    const canPan = typeof c.createStereoPanner === "function";
    const pan = Math.max(-PAN_LIMIT, Math.min(PAN_LIMIT, opts.pan ?? 0));
    const pitch = 1 + (Math.random() * 2 - 1) * (opts.jitter ?? 0);
    const created: AudioNode[] = [];
    let pending = 0;
    let sealed = false;
    let finished = false;
    const started: AudioScheduledSourceNode[] = [];
    active += 1;
    const release = (): void => {
      finished = true;
      activeVoices.delete(cancel);
      active = Math.max(0, active - 1);
      for (const n of created) {
        try {
          n.disconnect();
        } catch {
          // Already disconnected.
        }
      }
    };
    /** Stops every source this request started or scheduled, then frees its nodes. */
    const cancel = (): void => {
      if (finished) return;
      for (const s of started) {
        try {
          s.stop();
        } catch {
          // Never started or already stopped.
        }
      }
      release();
    };
    activeVoices.add(cancel);
    const settle = (): void => {
      if (finished || pending > 0 || !sealed) return;
      release();
    };
    const done = (): void => {
      pending -= 1;
      settle();
    };
    const mk = <T extends AudioNode>(n: T): T => {
      created.push(n);
      return n;
    };
    const timing = (durMs: number, attackMs: number | undefined, gain: number, delayMs: number | undefined) => {
      const t0 = Math.max(c.currentTime, c.currentTime + (Math.max(0, opts.delayMs ?? 0) + Math.max(0, delayMs ?? 0)) / 1000);
      const dur = Math.max(0.012, durMs / 1000);
      const attack = Math.min(dur * 0.4, Math.max(0.002, (attackMs ?? 5) / 1000));
      return { t0, dur, attack, peak: Math.min(1, Math.max(0.0005, gain)) };
    };
    const sweep = (p: AudioParam, a: number, b: number | undefined, t0: number, dur: number): void => {
      p.setValueAtTime(Math.max(20, a), t0);
      if (b !== undefined) p.exponentialRampToValueAtTime(Math.max(20, b), t0 + dur);
    };
    /** Routes a voice output through its own panner, then to the dry bus and the reverb send. */
    const route = (tail: AudioNode, send: number): void => {
      let out: AudioNode = tail;
      if (canPan) {
        const p = mk(c.createStereoPanner());
        p.pan.value = pan;
        tail.connect(p);
        out = p;
      }
      out.connect(dry);
      if (wet && send > 0) {
        const sg = mk(c.createGain());
        sg.gain.value = Math.min(1, send);
        out.connect(sg).connect(wet);
      }
    };
    const begin = (srcs: AudioScheduledSourceNode[], env: GainNode, t: ReturnType<typeof timing>, offset?: number): void => {
      env.gain.setValueAtTime(0.0001, t.t0);
      env.gain.linearRampToValueAtTime(t.peak, t.t0 + t.attack);
      env.gain.exponentialRampToValueAtTime(0.0001, t.t0 + t.dur);
      for (const s of srcs) {
        pending += 1;
        started.push(s);
        s.onended = done;
        if (offset === undefined) s.start(t.t0);
        else (s as AudioBufferSourceNode).start(t.t0, offset);
        s.stop(t.t0 + t.dur + 0.025);
      }
    };
    const synth: Synth = {
      tone(o: ToneOptions) {
        const t = timing(o.durMs, o.attackMs, o.gain, o.delayMs);
        const osc = mk(c.createOscillator());
        osc.type = o.type;
        sweep(osc.frequency, o.f0 * pitch, o.f1 === undefined ? undefined : o.f1 * pitch, t.t0, t.dur);
        if (o.detuneCents) osc.detune.value = o.detuneCents;
        let tail: AudioNode = osc;
        if (o.filter) {
          const f = mk(c.createBiquadFilter());
          f.type = o.filter.type;
          f.Q.value = o.filter.q ?? 0.707;
          sweep(f.frequency, o.filter.f0, o.filter.f1, t.t0, t.dur);
          osc.connect(f);
          tail = f;
        }
        const env = mk(c.createGain());
        tail.connect(env);
        route(env, o.reverbSend ?? 0);
        begin([osc], env, t);
      },
      fm(o: FmOptions) {
        const t = timing(o.durMs, o.attackMs, o.gain, o.delayMs);
        const cf0 = o.carrierF0 * pitch;
        const cf1 = (o.carrierF1 ?? o.carrierF0) * pitch;
        const car = mk(c.createOscillator());
        car.type = o.carrierType ?? "sine";
        sweep(car.frequency, cf0, cf1, t.t0, t.dur);
        const mod = mk(c.createOscillator());
        sweep(mod.frequency, cf0 * o.modRatio, cf1 * o.modRatio, t.t0, t.dur);
        const depth = mk(c.createGain());
        depth.gain.setValueAtTime(Math.max(0.01, o.modIndex0 * cf0 * o.modRatio), t.t0);
        depth.gain.exponentialRampToValueAtTime(Math.max(0.01, (o.modIndex1 ?? o.modIndex0) * cf1 * o.modRatio), t.t0 + t.dur);
        mod.connect(depth).connect(car.frequency);
        let tail: AudioNode = car;
        if (o.filterHz) {
          const lp = mk(c.createBiquadFilter());
          lp.type = "lowpass";
          lp.frequency.value = Math.max(20, o.filterHz);
          car.connect(lp);
          tail = lp;
        }
        const env = mk(c.createGain());
        tail.connect(env);
        route(env, o.reverbSend ?? 0);
        begin([car, mod], env, t);
      },
      noise(o: NoiseOptions) {
        const buf = o.color === "pink" ? pinkBuf : whiteBuf;
        if (!buf) return;
        const t = timing(o.durMs, o.attackMs, o.gain, o.delayMs);
        const src = mk(c.createBufferSource());
        src.buffer = buf;
        src.loop = true;
        const f = mk(c.createBiquadFilter());
        f.type = o.type;
        f.Q.value = o.q ?? 1;
        sweep(f.frequency, o.f0, o.f1, t.t0, t.dur);
        const env = mk(c.createGain());
        src.connect(f).connect(env);
        route(env, o.reverbSend ?? 0);
        begin([src], env, t, Math.random() * Math.max(0, buf.duration - 0.5));
      }
    };
    try {
      play(synth);
    } catch {
      // A failing voice must never break the frame loop.
    }
    sealed = true;
    settle();
  }

  function startAmbience(): void {
    if (!ctx || !dryBus || !pinkBuf) return;
    ambience = buildAmbience(ctx, dryBus, pinkBuf, profile.ambience, FADE_IN_S);
  }

  /** Fades the current bed out. The delayed teardown captures its own session, so a newer bed is never touched. */
  function stopAmbience(immediate: boolean): void {
    const old = ambience;
    ambience = null;
    if (!old) return;
    if (immediate || !ctx) {
      teardownAmbience(old);
      return;
    }
    try {
      const now = ctx.currentTime;
      old.gain.gain.cancelScheduledValues(now);
      old.gain.gain.setValueAtTime(old.gain.gain.value, now);
      old.gain.gain.linearRampToValueAtTime(0, now + FADE_OUT_S);
    } catch {
      teardownAmbience(old);
      return;
    }
    setTimeout(() => teardownAmbience(old), FADE_OUT_S * 1000 + 40);
  }

  /** The bed plays only while the engine is open, unmuted, and the context is running. */
  function syncAmbience(): void {
    const want = !closed && !muted && ctx !== null && ctx.state === "running";
    if (want && !ambience) startAmbience();
    else if (!want && ambience) stopAmbience(false);
  }

  function resetRun(): void {
    for (const cancel of [...activeVoices]) cancel();
    activeVoices.clear();
    active = 0;
    firedThisFrame = 0;
    eliminatedThisFrame = 0;
    lastEliminatedMs = -Infinity;
    nodeXById.clear();
  }

  function handle(
    events: readonly SimulationEvent[],
    names: ReadonlyMap<string, { blueprintId: string; name: string }>,
    nodes?: readonly { id: string; x: number }[]
  ): void {
    const live = ready();
    // Events wait for this call since the previous one. Shrink the stagger so cue start stays under 100 ms.
    const waitedMs = lastCycleMs > 0 ? Math.max(0, Math.min(MAX_FRAME_WAIT_MS, nowMs() - lastCycleMs)) : 0;
    const budgetMs = Math.max(0, PLACE_BUDGET_MS - waitedMs);
    const stepMs = Math.min(STAGGER_MS, Math.floor(budgetMs / 3));
    const staggerMs = (idx: number): number => Math.min(budgetMs, idx * stepMs);
    const placedDelayByNode = new Map<string, number>();
    let placedIdx = 0;
    let upgradedIdx = 0;
    for (const e of events) {
      if (e.type === "node_placed") {
        nodeXById.set(e.nodeId, e.x);
        const placeDelay = staggerMs(placedIdx++);
        placedDelayByNode.set(e.nodeId, placeDelay);
        if (live) request(profile.placed, { pan: cellToPan(e.x, mapWidth), delayMs: placeDelay, jitter: 0.03 });
      } else if (e.type === "node_sold") {
        const x = nodeXById.get(e.nodeId);
        nodeXById.delete(e.nodeId);
        if (live) request(profile.sold, { pan: x === undefined ? 0 : cellToPan(x, mapWidth), jitter: 0.04 });
      } else if (e.type === "node_upgraded") {
        const x = nodeXById.get(e.nodeId) ?? nodes?.find((n) => n.id === e.nodeId)?.x;
        const base = placedDelayByNode.get(e.nodeId);
        const stagger = staggerMs(upgradedIdx++);
        const upgradeDelay = base === undefined ? stagger : Math.max(base + UPGRADE_AFTER_PLACE_MS, stagger);
        if (live) request(profile.upgraded, { pan: x === undefined ? 0 : cellToPan(x, mapWidth), delayMs: upgradeDelay });
      } else if (!live) {
        continue;
      } else if (e.type === "threat_leaked") {
        request(profile.leaked, { pan: LEAK_PAN });
      } else if (e.type === "wave_cleared") {
        request(profile.cleared);
      } else if (e.type === "wave_started") {
        request(profile.waveStarted);
      } else if (e.type === "victory") {
        request(profile.victory);
      } else if (e.type === "defeat") {
        request(profile.defeat);
      } else if (e.type === "threat_eliminated") {
        const t = nowMs();
        if (eliminatedThisFrame >= MAX_ELIMINATED_PER_FRAME || active >= profile.voiceCap || t - lastEliminatedMs < ELIMINATED_MIN_GAP_MS) continue;
        eliminatedThisFrame += 1;
        lastEliminatedMs = t;
        const step = eliminatedStep++;
        request((s) => profile.eliminated(s, step));
      } else if (e.type === "node_fired") {
        if (firedThisFrame >= MAX_FIRED_PER_FRAME || active >= profile.voiceCap) continue;
        firedThisFrame += 1;
        const bpId = names.get(e.nodeId)?.blueprintId ?? "";
        const bp = blueprint?.nodeTypes.find((n) => n.id === bpId);
        const chill = bp !== undefined && (bp.slowFactor ?? 1) < 1 && (bp.slowDurationMs ?? 0) > 0;
        // Event coordinates are cell-space centers, so shift by half a cell before the column mapping.
        request((s) => profile.fired(s, bpId, chill), { pan: cellToPan(e.targetX - 0.5, mapWidth), jitter: 0.045 });
      }
    }
    // Prune after the loop so node_sold and node_upgraded can still read the unit's real column.
    if (nodes && nodeXById.size > nodes.length) {
      const ids = new Set(nodes.map((n) => n.id));
      for (const id of [...nodeXById.keys()]) if (!ids.has(id)) nodeXById.delete(id);
    }
    lastCycleMs = nowMs();
  }

  function setMuted(next: boolean): void {
    muted = next;
    syncAmbience();
    if (!ctx || !master) return;
    const now = ctx.currentTime;
    master.gain.cancelScheduledValues(now);
    master.gain.setValueAtTime(master.gain.value, now);
    master.gain.linearRampToValueAtTime(muted ? 0 : MASTER_LEVEL, now + 0.025);
  }

  function close(): void {
    muted = true;
    closed = true;
    stopAmbience(true);
    if (ctx && master) {
      try {
        master.gain.cancelScheduledValues(ctx.currentTime);
        master.gain.setValueAtTime(0, ctx.currentTime);
      } catch {
        // The context may already be closing.
      }
    }
    if (ctx) ctx.onstatechange = null;
    void ctx?.close().catch(() => undefined);
    ctx = null;
    master = null;
    dryBus = null;
    wetBus = null;
    whiteBuf = null;
    pinkBuf = null;
    active = 0;
    activeVoices.clear();
    nodeXById.clear();
  }

  return {
    unlock,
    beginFrame(): void {
      firedThisFrame = 0;
      eliminatedThisFrame = 0;
      syncAmbience();
    },
    handle,
    setMuted,
    resetRun,
    close,
    get muted(): boolean {
      return muted;
    }
  };
}
