import type { SimulationEvent } from "@kiroween/flow-defense-core";

/** Voice building blocks handed to the palette. All sounds are synthesized at runtime. */
export interface Synth {
  tone(f0: number, f1: number, type: OscillatorType, durMs: number, gain: number, delayMs?: number): void;
  noise(durMs: number, gain: number, filterHz: number, delayMs?: number): void;
}

type Voice = (s: Synth) => void;

export interface AudioProfile {
  /** Concurrent `node_fired` voice cap. */
  voiceCap: number;
  placed: Voice;
  /** One cue per device id. Ids without an entry stay silent. */
  fired: Readonly<Record<string, Voice>>;
  leaked: Voice;
  cleared: Voice;
}

export interface AudioEngine {
  unlock(): void;
  beginFrame(): void;
  handle(
    events: readonly SimulationEvent[],
    names: ReadonlyMap<string, { blueprintId: string; name: string }>
  ): void;
  setMuted(muted: boolean): void;
  /** Mutes and releases the AudioContext. The engine stays silent afterwards. */
  close(): void;
  readonly muted: boolean;
}

/**
 * Bastion palette. Durations sit inside the requirement ranges:
 * rack click 40 ms, CDN 150 ms, WAF burst 60 ms, throttle hum 250 ms, pool 250 ms,
 * SLA alarm 800 ms, wave-cleared confirmation 250 ms.
 */
export const BASTION_AUDIO: AudioProfile = {
  voiceCap: 16,
  placed(s) {
    s.noise(40, 0.4, 3200);
    s.tone(1800, 900, "square", 40, 0.08);
  },
  fired: {
    edge_cdn: (s) => s.tone(520, 480, "triangle", 150, 0.18),
    waf_engine: (s) => s.tone(1200, 1100, "square", 60, 0.09),
    rate_limiter: (s) => s.tone(180, 170, "sine", 250, 0.22),
    elastic_pool: (s) => s.tone(330, 300, "sawtooth", 250, 0.12)
  },
  leaked(s) {
    [880, 660, 880, 660].forEach((f, i) => s.tone(f, f, "square", 200, 0.14, i * 200));
  },
  cleared(s) {
    s.tone(660, 660, "sine", 110, 0.24);
    s.tone(990, 990, "sine", 110, 0.24, 140);
  }
};

const MASTER_LEVEL = 0.5;
const MAX_FIRED_PER_FRAME = 8;

type AudioCtor = typeof AudioContext;

function audioCtor(): AudioCtor | undefined {
  const g = globalThis as { AudioContext?: AudioCtor; webkitAudioContext?: AudioCtor };
  return g.AudioContext ?? g.webkitAudioContext;
}

export function createAudio(profile: AudioProfile): AudioEngine {
  let ctx: AudioContext | null = null;
  let master: GainNode | null = null;
  let noiseBuffer: AudioBuffer | null = null;
  let failed = false;
  let muted = false;
  let closed = false;
  let active = 0;
  let firedThisFrame = 0;

  function unlock(): void {
    if (closed) return;
    try {
      if (!ctx && !failed) {
        const Ctor = audioCtor();
        if (!Ctor) {
          failed = true;
          return;
        }
        ctx = new Ctor();
        master = ctx.createGain();
        master.gain.value = muted ? 0 : MASTER_LEVEL;
        master.connect(ctx.destination);
        const len = Math.floor(ctx.sampleRate);
        noiseBuffer = ctx.createBuffer(1, len, ctx.sampleRate);
        const data = noiseBuffer.getChannelData(0);
        for (let i = 0; i < len; i += 1) data[i] = Math.random() * 2 - 1;
      }
      if (ctx && ctx.state === "suspended") void ctx.resume().catch(() => undefined);
    } catch {
      failed = true;
      ctx = null;
      master = null;
    }
  }

  function ready(): boolean {
    return !muted && ctx !== null && master !== null && ctx.state === "running";
  }

  /** Starts one voice request. It counts as active until its last source ends. */
  function request(play: Voice): void {
    const c = ctx;
    const out = master;
    if (!c || !out) return;
    let pending = 0;
    let finished = false;
    active += 1;
    const done = (): void => {
      pending -= 1;
      if (pending <= 0 && !finished) {
        finished = true;
        active -= 1;
      }
    };
    const attach = (src: AudioScheduledSourceNode, g: GainNode, t0: number, dur: number, peak: number): void => {
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.linearRampToValueAtTime(peak, t0 + 0.005);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      pending += 1;
      src.onended = done;
      src.start(t0);
      src.stop(t0 + dur + 0.02);
    };
    const synth: Synth = {
      tone(f0, f1, type, durMs, gain, delayMs = 0) {
        const t0 = c.currentTime + delayMs / 1000;
        const dur = durMs / 1000;
        const osc = c.createOscillator();
        const g = c.createGain();
        osc.type = type;
        osc.frequency.setValueAtTime(f0, t0);
        osc.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t0 + dur);
        osc.connect(g).connect(out);
        attach(osc, g, t0, dur, gain);
      },
      noise(durMs, gain, filterHz, delayMs = 0) {
        if (!noiseBuffer) return;
        const t0 = c.currentTime + delayMs / 1000;
        const src = c.createBufferSource();
        src.buffer = noiseBuffer;
        src.loop = true;
        const filter = c.createBiquadFilter();
        filter.type = "bandpass";
        filter.frequency.value = filterHz;
        const g = c.createGain();
        src.connect(filter).connect(g).connect(out);
        attach(src, g, t0, durMs / 1000, gain);
      }
    };
    try {
      play(synth);
    } catch {
      // A failing voice must never break the frame loop.
    }
    if (pending === 0 && !finished) {
      finished = true;
      active -= 1;
    }
  }

  function handle(
    events: readonly SimulationEvent[],
    names: ReadonlyMap<string, { blueprintId: string; name: string }>
  ): void {
    if (!ready()) return;
    for (const e of events) {
      if (e.type === "node_placed") {
        request(profile.placed);
      } else if (e.type === "threat_leaked") {
        request(profile.leaked);
      } else if (e.type === "wave_cleared") {
        request(profile.cleared);
      } else if (e.type === "node_fired") {
        const id = names.get(e.nodeId)?.blueprintId ?? "";
        const voice = Object.hasOwn(profile.fired, id) ? profile.fired[id] : undefined;
        if (!voice) continue;
        if (firedThisFrame >= MAX_FIRED_PER_FRAME || active >= profile.voiceCap) continue;
        firedThisFrame += 1;
        request(voice);
      }
    }
  }

  function setMuted(next: boolean): void {
    muted = next;
    if (!ctx || !master) return;
    const now = ctx.currentTime;
    master.gain.cancelScheduledValues(now);
    master.gain.setValueAtTime(muted ? 0 : MASTER_LEVEL, now);
  }

  function close(): void {
    muted = true;
    closed = true;
    if (ctx && master) {
      try {
        master.gain.cancelScheduledValues(ctx.currentTime);
        master.gain.setValueAtTime(0, ctx.currentTime);
      } catch {
        // The context may already be closing.
      }
    }
    void ctx?.close().catch(() => undefined);
    ctx = null;
    master = null;
    noiseBuffer = null;
  }

  return {
    unlock,
    beginFrame(): void {
      firedThisFrame = 0;
    },
    handle,
    setMuted,
    close,
    get muted(): boolean {
      return muted;
    }
  };
}
