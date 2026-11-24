import { makeImpulse, type AudioProfile } from "./audio-voices";

export interface AudioBus {
  dry: GainNode;
  /** Reverb send input, or null when the convolver could not be built. */
  wet: GainNode | null;
}

/** dry -> lowShelf -> highShelf -> compressor -> out, with an optional convolver send into the highShelf. */
export function buildBus(c: AudioContext, out: AudioNode, reverb: AudioProfile["reverb"]): AudioBus {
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
  try {
    const wet = c.createGain();
    const conv = c.createConvolver();
    conv.buffer = makeImpulse(c, reverb.seconds, reverb.preDelayMs);
    const back = c.createGain();
    back.gain.value = reverb.level;
    wet.connect(conv).connect(back).connect(high);
    return { dry, wet };
  } catch {
    return { dry, wet: null };
  }
}
