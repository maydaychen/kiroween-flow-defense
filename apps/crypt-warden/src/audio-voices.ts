/** Crypt Warden sound palette. Every voice is synthesized at runtime from oscillators, FM pairs, and noise. */

export interface FilterOptions {
  type: BiquadFilterType;
  f0: number;
  f1?: number;
  q?: number;
}

export interface ToneOptions {
  f0: number;
  f1?: number;
  type: OscillatorType;
  durMs: number;
  gain: number;
  attackMs?: number;
  detuneCents?: number;
  filter?: FilterOptions;
  /** Reverb send, 0..1. */
  reverbSend?: number;
  delayMs?: number;
}

export interface FmOptions {
  carrierF0: number;
  carrierF1?: number;
  modRatio: number;
  modIndex0: number;
  modIndex1?: number;
  carrierType?: OscillatorType;
  /** Optional output lowpass cutoff. */
  filterHz?: number;
  durMs: number;
  gain: number;
  attackMs?: number;
  reverbSend?: number;
  delayMs?: number;
}

export interface NoiseOptions {
  color: "white" | "pink";
  type: "bandpass" | "lowpass" | "highpass";
  f0: number;
  f1?: number;
  q?: number;
  durMs: number;
  gain: number;
  attackMs?: number;
  reverbSend?: number;
  delayMs?: number;
}

/** Voice building blocks handed to the palette. Panning is applied per request by the engine. */
export interface Synth {
  tone(opts: ToneOptions): void;
  fm(opts: FmOptions): void;
  noise(opts: NoiseOptions): void;
}

export type Voice = (s: Synth) => void;

/** Seamless looped atmosphere bed: filtered pink noise plus a quiet sine drone. */
export interface AmbienceConfig {
  noise: {
    filters: readonly { type: BiquadFilterType; hz: number; q?: number }[];
    gain: number;
    /** Slow sweep of the last filter cutoff. `lfoDepth` is a fraction of that cutoff. */
    lfoHz?: number;
    lfoDepth?: number;
  };
  drone: {
    partials: readonly { hz: number; gain: number }[];
    lowpassHz: number;
    /** Slow amplitude wobble. `lfoDepth` is a fraction of each partial gain. */
    lfoHz?: number;
    lfoDepth?: number;
  };
}

export interface AudioProfile {
  /** Concurrent `node_fired` / `threat_eliminated` voice cap. */
  voiceCap: number;
  /** Generated reverb impulse response and its return level. */
  reverb: { seconds: number; preDelayMs: number; level: number };
  ambience: AmbienceConfig;
  placed: Voice;
  fired(s: Synth, blueprintId: string, chill: boolean): void;
  leaked: Voice;
  cleared: Voice;
  waveStarted: Voice;
  upgraded: Voice;
  sold: Voice;
  /** `step` counts played eliminations so the wisps walk a pentatonic scale. */
  eliminated(s: Synth, step: number): void;
  victory: Voice;
  defeat: Voice;
}

const PAN_LIMIT = 0.65;

/** Maps a grid column to a stereo position inside [-0.65, 0.65]. Invalid input stays centered. */
export function cellToPan(x: number, mapWidth: number): number {
  if (!Number.isFinite(x) || !Number.isFinite(mapWidth) || mapWidth <= 1) return 0;
  const unit = Math.max(-1, Math.min(1, ((x + 0.5) / mapWidth) * 2 - 1));
  return unit * PAN_LIMIT;
}

const WISPS = [587, 698, 784, 880, 1046];
const BELL_D4 = 293.7;

/** Modal bronze bell: partial ratio, level, and ring time. */
const BELL_PARTIALS = [
  { ratio: 0.5, gain: 0.1, ms: 1250 },
  { ratio: 1, gain: 0.16, ms: 1250 },
  { ratio: 1.183, gain: 0.07, ms: 1050 },
  { ratio: 1.506, gain: 0.05, ms: 850 },
  { ratio: 2, gain: 0.04, ms: 650 }
] as const;

/** Crypt palette: stone thud, four tower voices, chill pulse, war-horn, bronze bell, lifecycle cues. */
export const CRYPT_AUDIO: AudioProfile = {
  voiceCap: 8,
  reverb: { seconds: 0.95, preDelayMs: 8, level: 0.26 },
  ambience: {
    noise: { filters: [{ type: "bandpass", hz: 320, q: 1.6 }], gain: 0.032, lfoHz: 0.09, lfoDepth: 0.35 },
    drone: {
      partials: [
        { hz: 73.4, gain: 0.014 },
        { hz: 110, gain: 0.008 }
      ],
      lowpassHz: 180
    }
  },
  placed(s) {
    s.tone({ f0: 118, f1: 44, type: "sine", durMs: 210, gain: 0.55, attackMs: 4 });
    s.noise({ color: "white", type: "lowpass", f0: 520, f1: 180, durMs: 120, gain: 0.2 });
    s.tone({ f0: 145, type: "triangle", durMs: 90, gain: 0.15, filter: { type: "lowpass", f0: 700, q: 4 }, reverbSend: 0.45 });
  },
  fired(s, id, chill) {
    switch (id) {
      case "lantern":
        s.fm({ carrierF0: 587, carrierF1: 523, modRatio: 2, modIndex0: 1.4, modIndex1: 0.1, durMs: 165, gain: 0.16, reverbSend: 0.35 });
        s.noise({ color: "white", type: "highpass", f0: 2400, durMs: 90, gain: 0.03, attackMs: 14 });
        break;
      case "frost_obelisk":
        s.fm({ carrierF0: 988, modRatio: 2.76, modIndex0: 1.8, modIndex1: 0.05, durMs: 175, gain: 0.12, reverbSend: 0.5 });
        break;
      case "silver_ballista":
        s.noise({ color: "white", type: "bandpass", f0: 2400, q: 3, durMs: 22, gain: 0.25 });
        s.tone({
          f0: 275,
          f1: 135,
          type: "sawtooth",
          durMs: 185,
          gain: 0.11,
          filter: { type: "lowpass", f0: 1850, f1: 420, q: 1.5 },
          reverbSend: 0.25
        });
        break;
      case "alchemical_mortar":
        s.tone({ f0: 128, f1: 40, type: "sine", durMs: 245, gain: 0.5 });
        s.noise({ color: "pink", type: "lowpass", f0: 950, f1: 180, durMs: 255, gain: 0.3, reverbSend: 0.65 });
        s.noise({ color: "white", type: "bandpass", f0: 1600, f1: 2600, q: 2, durMs: 170, gain: 0.05 });
        break;
      default:
        s.tone({ f0: 440, f1: 392, type: "triangle", durMs: 140, gain: 0.15, filter: { type: "lowpass", f0: 1600, f1: 600 } });
    }
    if (chill) s.noise({ color: "pink", type: "bandpass", f0: 3800, f1: 1400, q: 2.2, durMs: 210, gain: 0.16, reverbSend: 0.3 });
  },
  leaked(s) {
    const horn = { type: "lowpass", f0: 680, f1: 260 } as const;
    s.tone({ f0: 146.8, f1: 138, type: "sawtooth", durMs: 780, gain: 0.15, attackMs: 35, filter: horn, reverbSend: 0.75 });
    s.tone({ f0: 103.8, f1: 98, type: "sawtooth", durMs: 780, gain: 0.15, attackMs: 35, filter: horn, reverbSend: 0.75, detuneCents: -6 });
  },
  cleared(s) {
    s.noise({ color: "white", type: "bandpass", f0: 3000, q: 1.2, durMs: 20, gain: 0.05 });
    for (const p of BELL_PARTIALS) {
      s.tone({ f0: BELL_D4 * p.ratio, type: "sine", durMs: p.ms, gain: p.gain, attackMs: 3, reverbSend: 0.8 });
    }
    s.tone({ f0: 440, type: "sine", durMs: 700, gain: 0.06, delayMs: 240, reverbSend: 0.8 });
  },
  waveStarted(s) {
    s.noise({ color: "pink", type: "lowpass", f0: 260, f1: 90, durMs: 520, gain: 0.22, attackMs: 120, reverbSend: 0.65 });
    s.tone({ f0: 110, f1: 108, type: "sawtooth", durMs: 520, gain: 0.09, attackMs: 70, filter: { type: "lowpass", f0: 500, f1: 300 }, reverbSend: 0.65 });
    s.tone({ f0: 165, type: "triangle", durMs: 520, gain: 0.09, attackMs: 90, reverbSend: 0.65 });
  },
  upgraded(s) {
    [587, 740, 880].forEach((f, i) => {
      s.fm({ carrierF0: f, modRatio: 2, modIndex0: 1.1, modIndex1: 0.05, durMs: 360, gain: 0.12, reverbSend: 0.55, delayMs: i * 75 });
    });
  },
  sold(s) {
    s.fm({ carrierF0: 392, carrierF1: 293, modRatio: 1, modIndex0: 0.6, modIndex1: 0.05, durMs: 220, gain: 0.13, reverbSend: 0.3 });
    s.noise({ color: "white", type: "lowpass", f0: 700, f1: 220, durMs: 220, gain: 0.2 });
  },
  eliminated(s, step) {
    const f = WISPS[step % WISPS.length] ?? 587;
    s.tone({ f0: f, type: "sine", durMs: 110, gain: 0.065, attackMs: 6, reverbSend: 0.55 });
  },
  victory(s) {
    [293.7, 370, 440, 587.3].forEach((f, i) => {
      s.tone({
        f0: f,
        type: i % 2 === 0 ? "triangle" : "sine",
        durMs: 1300,
        gain: 0.08,
        attackMs: 90,
        detuneCents: i % 2 === 0 ? 5 : -5,
        filter: { type: "lowpass", f0: 1800 },
        reverbSend: 0.8
      });
    });
  },
  defeat(s) {
    [293.7, 261.6, 220].forEach((f, i) => {
      const delayMs = i * 280;
      const durMs = 1200 - delayMs;
      s.fm({ carrierF0: f, carrierF1: f * 0.995, modRatio: 1.4, modIndex0: 1.2, modIndex1: 0.1, durMs, gain: 0.14, attackMs: 8, reverbSend: 0.85, delayMs });
      s.tone({ f0: f / 2, type: "sine", durMs, gain: 0.08, attackMs: 12, reverbSend: 0.85, delayMs });
    });
  }
};

/* ---- Generated buffers ---- */

export function makeWhite(c: AudioContext): AudioBuffer {
  const len = Math.floor(c.sampleRate * 1.5);
  const buf = c.createBuffer(1, len, c.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i += 1) d[i] = Math.random() * 2 - 1;
  return buf;
}

/** Kellet-filtered pink noise, peak-normalized, with a cosine crossfade so `loop = true` never clicks. */
export function makePink(c: AudioContext): AudioBuffer {
  const len = Math.floor(c.sampleRate * 4);
  const fade = 2048;
  const raw = new Float32Array(len + fade);
  let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
  for (let i = -2048; i < raw.length; i += 1) {
    const w = Math.random() * 2 - 1;
    b0 = 0.99886 * b0 + w * 0.0555179;
    b1 = 0.99332 * b1 + w * 0.0750759;
    b2 = 0.969 * b2 + w * 0.153852;
    b3 = 0.8665 * b3 + w * 0.3104856;
    b4 = 0.55 * b4 + w * 0.5329522;
    b5 = -0.7616 * b5 - w * 0.016898;
    const v = b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362;
    b6 = w * 0.115926;
    if (i >= 0) raw[i] = v;
  }
  const buf = c.createBuffer(1, len, c.sampleRate);
  const d = buf.getChannelData(0);
  d.set(raw.subarray(0, len));
  // Blend the continuation of the stream (raw[len + i]) into the head so the loop seam is continuous.
  for (let i = 0; i < fade; i += 1) {
    const a = (i / fade) * (Math.PI / 2);
    d[i] = (raw[i] ?? 0) * Math.sin(a) + (raw[len + i] ?? 0) * Math.cos(a);
  }
  let peak = 0;
  for (let i = 0; i < len; i += 1) peak = Math.max(peak, Math.abs(d[i] ?? 0));
  const scale = peak > 0 ? 0.9 / peak : 1;
  for (let i = 0; i < len; i += 1) d[i] = (d[i] ?? 0) * scale;
  return buf;
}

/** Stereo damped impulse response: uncorrelated noise, exponential decay, one-pole darkening, short pre-delay. */
export function makeImpulse(c: AudioContext, seconds: number, preDelayMs: number): AudioBuffer {
  const sr = c.sampleRate;
  const pre = Math.floor((sr * preDelayMs) / 1000);
  const len = pre + Math.floor(sr * seconds);
  const buf = c.createBuffer(2, len, sr);
  for (let ch = 0; ch < 2; ch += 1) {
    const d = buf.getChannelData(ch);
    let lp = 0;
    for (let i = pre; i < len; i += 1) {
      const t = (i - pre) / sr;
      const x = (Math.random() * 2 - 1) * Math.exp((-6.9 * t) / seconds);
      lp += (0.08 + 0.5 * Math.exp(-t * 4)) * (x - lp);
      d[i] = lp;
    }
  }
  return buf;
}

/* ---- Atmosphere bed ---- */

export interface AmbienceSession {
  gain: GainNode;
  nodes: AudioNode[];
  sources: AudioScheduledSourceNode[];
  torn: boolean;
}

/** Builds and starts the atmosphere bed into `out`. Returns null if the graph could not be built. */
export function buildAmbience(c: AudioContext, out: AudioNode, buf: AudioBuffer, cfg: AmbienceConfig, fadeInS: number): AmbienceSession | null {
  const nodes: AudioNode[] = [];
  const sources: AudioScheduledSourceNode[] = [];
  const mk = <T extends AudioNode>(n: T): T => {
    nodes.push(n);
    return n;
  };
  const bus = mk(c.createGain());
  const session: AmbienceSession = { gain: bus, nodes, sources, torn: false };
  try {
    const now = c.currentTime;
    bus.gain.setValueAtTime(0, now);
    bus.gain.linearRampToValueAtTime(1, now + fadeInS);
    bus.connect(out);
    const noise = mk(c.createBufferSource());
    noise.buffer = buf;
    noise.loop = true;
    sources.push(noise);
    let tail: AudioNode = noise;
    let lastFilter: BiquadFilterNode | null = null;
    for (const f of cfg.noise.filters) {
      const node = mk(c.createBiquadFilter());
      node.type = f.type;
      node.frequency.value = f.hz;
      node.Q.value = f.q ?? 0.707;
      tail.connect(node);
      tail = node;
      lastFilter = node;
    }
    const noiseGain = mk(c.createGain());
    noiseGain.gain.value = cfg.noise.gain;
    tail.connect(noiseGain).connect(bus);
    if (lastFilter && cfg.noise.lfoHz) {
      const lfo = mk(c.createOscillator());
      lfo.frequency.value = cfg.noise.lfoHz;
      const depth = mk(c.createGain());
      depth.gain.value = (cfg.noise.filters[cfg.noise.filters.length - 1]?.hz ?? 0) * (cfg.noise.lfoDepth ?? 0.3);
      lfo.connect(depth).connect(lastFilter.frequency);
      sources.push(lfo);
    }
    const droneLp = mk(c.createBiquadFilter());
    droneLp.type = "lowpass";
    droneLp.frequency.value = cfg.drone.lowpassHz;
    droneLp.connect(bus);
    const droneLfo = cfg.drone.lfoHz ? mk(c.createOscillator()) : null;
    if (droneLfo) {
      droneLfo.frequency.value = cfg.drone.lfoHz ?? 0.1;
      sources.push(droneLfo);
    }
    for (const p of cfg.drone.partials) {
      const osc = mk(c.createOscillator());
      osc.type = "sine";
      osc.frequency.value = p.hz;
      const amp = mk(c.createGain());
      amp.gain.value = p.gain;
      osc.connect(amp).connect(droneLp);
      if (droneLfo) {
        const wobble = mk(c.createGain());
        wobble.gain.value = p.gain * (cfg.drone.lfoDepth ?? 0.3);
        droneLfo.connect(wobble).connect(amp.gain);
      }
      sources.push(osc);
    }
    for (const s of sources) {
      if (s === noise) noise.start(now, Math.random() * Math.max(0, buf.duration - 0.5));
      else s.start(now);
    }
    return session;
  } catch {
    teardownAmbience(session);
    return null;
  }
}

export function teardownAmbience(session: AmbienceSession | null): void {
  if (!session || session.torn) return;
  session.torn = true;
  for (const s of session.sources) {
    try {
      s.stop();
    } catch {
      // Never started or already stopped.
    }
  }
  for (const n of session.nodes) {
    try {
      n.disconnect();
    } catch {
      // Already disconnected.
    }
  }
}
