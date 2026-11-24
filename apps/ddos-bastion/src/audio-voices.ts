/** DDoS Bastion sound palette. Every voice is synthesized at runtime from oscillators, FM pairs, and noise. */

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
  /** One cue per device id. Ids without an entry stay silent. */
  fired: Readonly<Record<string, Voice>>;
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

const BLIPS = [880, 1046, 1175, 1318];

/**
 * Bastion palette. Cue lengths sit inside the requirement ranges (each includes the 25 ms release tail):
 * rack latch 60 ms, CDN 145 ms, WAF 85 ms, throttle 235 ms, pool 230 ms, SLA alarm 780 ms, all-green chime 460 ms.
 */
export const BASTION_AUDIO: AudioProfile = {
  voiceCap: 16,
  reverb: { seconds: 0.28, preDelayMs: 2, level: 0.16 },
  ambience: {
    noise: {
      filters: [
        { type: "lowpass", hz: 420 },
        { type: "bandpass", hz: 240, q: 0.7 }
      ],
      gain: 0.026
    },
    drone: {
      partials: [
        { hz: 100, gain: 0.011 },
        { hz: 150, gain: 0.006 }
      ],
      lowpassHz: 400,
      lfoHz: 0.13,
      lfoDepth: 0.4
    }
  },
  placed(s) {
    s.noise({ color: "white", type: "bandpass", f0: 4200, q: 6, durMs: 14, gain: 0.26, attackMs: 1 });
    s.noise({ color: "white", type: "bandpass", f0: 1950, q: 4, durMs: 22, gain: 0.24, attackMs: 1, delayMs: 16 });
    s.tone({ f0: 210, f1: 95, type: "sine", durMs: 48, gain: 0.35, attackMs: 2, reverbSend: 0.18 });
  },
  fired: {
    edge_cdn: (s) => {
      s.fm({ carrierF0: 580, carrierF1: 490, modRatio: 2.5, modIndex0: 1.3, modIndex1: 0.1, durMs: 145, gain: 0.14, reverbSend: 0.28 });
      s.noise({ color: "white", type: "highpass", f0: 3200, durMs: 65, gain: 0.03, attackMs: 10 });
    },
    waf_engine: (s) => {
      s.tone({ f0: 1180, f1: 760, type: "triangle", durMs: 85, gain: 0.13, attackMs: 2, filter: { type: "lowpass", f0: 2400, f1: 1100 }, reverbSend: 0.2 });
      s.noise({ color: "white", type: "bandpass", f0: 4800, q: 5, durMs: 18, gain: 0.1, attackMs: 1 });
    },
    rate_limiter: (s) => {
      const hum = { type: "lowpass", f0: 620, f1: 260 } as const;
      s.tone({ f0: 185, f1: 132, type: "sine", durMs: 235, gain: 0.22, filter: hum, reverbSend: 0.22 });
      s.tone({ f0: 277, f1: 198, type: "sine", durMs: 235, gain: 0.07, filter: hum, reverbSend: 0.22 });
    },
    elastic_pool: (s) => {
      const swell = { type: "lowpass", f0: 1350, f1: 480 } as const;
      s.tone({ f0: 330, f1: 310, type: "sawtooth", durMs: 230, gain: 0.09, attackMs: 14, detuneCents: 6, filter: swell, reverbSend: 0.35 });
      s.tone({ f0: 495, f1: 465, type: "sawtooth", durMs: 230, gain: 0.07, attackMs: 14, detuneCents: -6, filter: swell, reverbSend: 0.35 });
    }
  },
  leaked(s) {
    [784, 587, 784, 587].forEach((f, i) => {
      s.fm({
        carrierF0: f,
        carrierType: "triangle",
        modRatio: 2,
        modIndex0: 0.5,
        modIndex1: 0.05,
        filterHz: 2200,
        durMs: i === 3 ? 200 : 180,
        gain: 0.17,
        reverbSend: 0.4,
        delayMs: i * 185
      });
    });
  },
  cleared(s) {
    [523, 784, 1046].forEach((f, i) => {
      s.fm({ carrierF0: f, modRatio: 2, modIndex0: 0.5, modIndex1: 0.02, durMs: 225, gain: 0.15, reverbSend: 0.45, delayMs: i * 105 });
    });
  },
  waveStarted(s) {
    s.tone({ f0: 196, f1: 392, type: "triangle", durMs: 420, gain: 0.13, attackMs: 60, filter: { type: "lowpass", f0: 600, f1: 1800 }, reverbSend: 0.35 });
    s.fm({ carrierF0: 392, carrierF1: 196, modRatio: 1, modIndex0: 0.3, modIndex1: 0.02, durMs: 420, gain: 0.05, attackMs: 80, reverbSend: 0.35 });
    s.tone({ f0: 988, type: "sine", durMs: 140, gain: 0.07, delayMs: 260, reverbSend: 0.35 });
  },
  upgraded(s) {
    [660, 990].forEach((f, i) => {
      const delayMs = i * 70;
      s.fm({ carrierF0: f, modRatio: 2, modIndex0: 0.9, modIndex1: 0.05, durMs: 220 - delayMs, gain: 0.14, reverbSend: 0.3, delayMs });
    });
  },
  sold(s) {
    s.tone({ f0: 420, f1: 140, type: "triangle", durMs: 210, gain: 0.16, filter: { type: "lowpass", f0: 1200, f1: 300 } });
    s.noise({ color: "white", type: "bandpass", f0: 1800, q: 3, durMs: 18, gain: 0.1, attackMs: 1 });
  },
  eliminated(s, step) {
    const f = BLIPS[step % BLIPS.length] ?? 880;
    s.tone({ f0: f, f1: f * 0.9, type: "sine", durMs: 65, gain: 0.055, attackMs: 3, reverbSend: 0.25 });
  },
  victory(s) {
    [261.6, 392, 493.9, 587.3, 659.3].forEach((f, i) => {
      s.tone({
        f0: f,
        type: i % 2 === 0 ? "triangle" : "sine",
        durMs: 950,
        gain: 0.07,
        attackMs: 70,
        detuneCents: i % 2 === 0 ? 4 : -4,
        filter: { type: "lowpass", f0: 2400 },
        reverbSend: 0.5
      });
    });
  },
  defeat(s) {
    [392, 293, 196].forEach((f, i) => {
      const delayMs = i * 220;
      const durMs = 950 - delayMs;
      s.tone({ f0: f, f1: f * 0.97, type: "triangle", durMs, gain: 0.14, attackMs: 8, filter: { type: "lowpass", f0: 1100, f1: 350 }, reverbSend: 0.5, delayMs });
      s.tone({ f0: f / 2, type: "sine", durMs, gain: 0.09, attackMs: 10, reverbSend: 0.5, delayMs });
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
