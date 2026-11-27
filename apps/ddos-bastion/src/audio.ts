import type { ActionEvent, ActionWorldBlueprint } from "@kiroween/flow-defense-core";
import { buildBus } from "./audio-bus";
import { createSampleBank, type SampleBankManifest } from "./audio-sampler";
import {
  BASTION_AUDIO,
  buildAmbience,
  cellToPan,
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

export { BASTION_AUDIO, cellToPan };
export type { AudioProfile, Synth };

export interface AudioEngine {
  unlock(): void;
  beginFrame(): void;
  handle(events: readonly ActionEvent[], cameraX?: number, viewWidth?: number): void;
  /** Short low pulse for a skill tapped during cooldown (replaces the old red Syslog/Toast). */
  cooldownDenied(): void;
  setMuted(muted: boolean): void;
  resetRun(): void;
  close(): void;
  readonly muted: boolean;
  readonly running: boolean;
}

const MASTER_LEVEL = 0.58;
const MAX_FIRED_PER_FRAME = 8;
const MAX_ELIMINATED_PER_FRAME = 2;
const ELIMINATED_MIN_GAP_MS = 70;
const DENIED_MIN_GAP_MS = 90;
const PAN_LIMIT = 0.65;
const DEFAULT_WORLD_WIDTH = 3600;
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
  jitter?: number;
}

export function createAudio(profile: AudioProfile, blueprint?: ActionWorldBlueprint, samples?: SampleBankManifest): AudioEngine {
  const sampler = samples ? createSampleBank(samples) : null;
  const worldWidth = blueprint?.physics.worldWidth ?? DEFAULT_WORLD_WIDTH;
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
  let lastDeniedMs = -Infinity;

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
        ({ dry: dryBus, wet: wetBus } = buildBus(c, master, profile.reverb));
        whiteBuf = makeWhite(c);
        pinkBuf = makePink(c);
        c.onstatechange = () => syncAmbience();
        sampler?.preload(c, () => syncAmbience());
      }
      if (ctx && ctx.state !== "running" && ctx.state !== "closed") void ctx.resume().then(syncAmbience, () => undefined);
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

  function ready(): boolean {
    return !muted && ctx !== null && master !== null && dryBus !== null && ctx.state === "running";
  }

  function playSample(key: string, o: { pan?: number; delayMs?: number; throttleKey?: string } = {}): boolean {
    if (!sampler || !ctx || !dryBus || !ready()) return false;
    const onStart = (): void => { active += 1; };
    const onEnd = (): void => { active = Math.max(0, active - 1); };
    return sampler.play(ctx, dryBus, wetBus, key, { ...o, nowMs: nowMs(), activeVoices, onStart, onEnd });
  }

  const duck = (holdMs: number): void => {
    if (ctx) sampler?.duckBgm(ctx, holdMs);
  };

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
        try { n.disconnect(); } catch { /* Already disconnected. */ }
      }
    };
    const cancel = (): void => {
      if (finished) return;
      for (const s of started) {
        try { s.stop(); } catch { /* Already stopped. */ }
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
    try { play(synth); } catch { /* Voice errors must never break the frame loop. */ }
    sealed = true;
    settle();
  }

  function startAmbience(): void {
    if (!ctx || !dryBus || !pinkBuf) return;
    ambience = buildAmbience(ctx, dryBus, pinkBuf, profile.ambience, FADE_IN_S);
  }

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

  function syncAmbience(): void {
    const want = !closed && !muted && ctx !== null && ctx.state === "running";
    const bgmOwned = Boolean(ctx && master && sampler?.syncBgm(ctx, master, want));
    if (want && !bgmOwned && !ambience) startAmbience();
    else if ((!want || bgmOwned) && ambience) stopAmbience(false);
  }

  function resetRun(): void {
    for (const cancel of [...activeVoices]) cancel();
    activeVoices.clear();
    active = 0;
    firedThisFrame = 0;
    eliminatedThisFrame = 0;
    eliminatedStep = 0;
    lastEliminatedMs = -Infinity;
  }

  function panForX(x: number, cameraX?: number, viewWidth?: number): number {
    if (cameraX !== undefined && viewWidth !== undefined && viewWidth > 1) {
      return cellToPan(x - cameraX, viewWidth);
    }
    return cellToPan(x, worldWidth);
  }

  function handle(events: readonly ActionEvent[], cameraX?: number, viewWidth?: number): void {
    if (!ready()) return;
    for (const e of events) {
      switch (e.type) {
        case "run_started":
          if (!playSample("waveStarted")) request(profile.waveStarted);
          break;
        case "player_jumped":
          request(profile.jumped, { pan: panForX(e.x, cameraX, viewWidth), jitter: 0.05 });
          break;
        case "player_landed":
          if (!playSample("sold", { pan: panForX(e.x, cameraX, viewWidth), throttleKey: "land" })) {
            request(profile.sold, { pan: panForX(e.x, cameraX, viewWidth), jitter: 0.04 });
          }
          break;
        case "pickup_collected": {
          const pan = panForX(e.x, cameraX, viewWidth);
          if (!playSample("placed", { pan })) request(profile.placed, { pan, jitter: 0.04 });
          break;
        }
        case "skill_upgraded":
          if (!playSample("upgraded")) request(profile.upgraded);
          break;
        case "skill_cast": {
          if (firedThisFrame >= MAX_FIRED_PER_FRAME || active >= profile.voiceCap) break;
          firedThisFrame += 1;
          const pan = panForX(e.x, cameraX, viewWidth);
          const voice = Object.hasOwn(profile.fired, e.skillId) ? profile.fired[e.skillId] : undefined;
          if (!playSample(`fired:${e.skillId}`, { pan, throttleKey: `fired:${e.skillId}` }) && voice) {
            request(voice, { pan, jitter: 0.045 });
          }
          break;
        }
        case "enemy_hit":
          if (e.source === "stomp") {
            // The stomp spring is a deliberate player beat, so it bypasses the per-frame hit budget.
            if (active < profile.voiceCap) request(profile.stomp, { pan: panForX(e.x, cameraX, viewWidth), jitter: 0.03 });
          } else if (firedThisFrame < MAX_FIRED_PER_FRAME && active < profile.voiceCap) {
            firedThisFrame += 1;
            request(profile.hit, { pan: panForX(e.x, cameraX, viewWidth), jitter: 0.07 });
          }
          break;
        case "enemy_defeated": {
          const t = nowMs();
          if (eliminatedThisFrame >= MAX_ELIMINATED_PER_FRAME || active >= profile.voiceCap || t - lastEliminatedMs < ELIMINATED_MIN_GAP_MS) break;
          eliminatedThisFrame += 1;
          lastEliminatedMs = t;
          const step = eliminatedStep++;
          const pan = panForX(e.x, cameraX, viewWidth);
          if (!playSample("eliminated", { pan })) request((s) => profile.eliminated(s, step), { pan });
          break;
        }
        case "player_damaged":
          duck(750);
          if (!playSample("leaked", { pan: 0 })) request(profile.leaked, { pan: 0 });
          break;
        case "boss_engaged":
          if (!playSample("cleared")) request(profile.cleared);
          break;
        case "victory":
          duck(1400);
          if (!playSample("victory")) request(profile.victory);
          break;
        case "defeat":
          duck(1300);
          if (!playSample("defeat")) request(profile.defeat);
          break;
        default:
          break;
      }
    }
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
    sampler?.close();
    if (ctx && master) {
      try {
        master.gain.cancelScheduledValues(ctx.currentTime);
        master.gain.setValueAtTime(0, ctx.currentTime);
      } catch { /* Closing. */ }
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
  }

  return {
    unlock,
    beginFrame(): void {
      firedThisFrame = 0;
      eliminatedThisFrame = 0;
      syncAmbience();
    },
    handle,
    cooldownDenied(): void {
      if (!ready()) return;
      const t = nowMs();
      if (t - lastDeniedMs < DENIED_MIN_GAP_MS) return;
      lastDeniedMs = t;
      request(profile.denied);
    },
    setMuted,
    resetRun,
    close,
    get muted(): boolean { return muted; },
    get running(): boolean { return ctx !== null && ctx.state === "running"; }
  };
}
