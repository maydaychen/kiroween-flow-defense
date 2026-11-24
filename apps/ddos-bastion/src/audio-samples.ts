/// <reference types="vite/client" />
import type { SampleBankManifest } from "./audio-sampler";
import bgmNocUrl from "./assets/audio/bgm-noc.mp3";
import defeatUrl from "./assets/audio/defeat.mp3";
import eliminated1Url from "./assets/audio/eliminated-1.mp3";
import eliminated2Url from "./assets/audio/eliminated-2.mp3";
import fireCdn1Url from "./assets/audio/fire-cdn-1.mp3";
import fireCdn2Url from "./assets/audio/fire-cdn-2.mp3";
import fireLimiter1Url from "./assets/audio/fire-limiter-1.mp3";
import fireLimiter2Url from "./assets/audio/fire-limiter-2.mp3";
import firePool1Url from "./assets/audio/fire-pool-1.mp3";
import firePool2Url from "./assets/audio/fire-pool-2.mp3";
import fireWaf1Url from "./assets/audio/fire-waf-1.mp3";
import fireWaf2Url from "./assets/audio/fire-waf-2.mp3";
import leakUrl from "./assets/audio/leak.mp3";
import place1Url from "./assets/audio/place-1.mp3";
import place2Url from "./assets/audio/place-2.mp3";
import sellUrl from "./assets/audio/sell.mp3";
import upgradeUrl from "./assets/audio/upgrade.mp3";
import victoryUrl from "./assets/audio/victory.mp3";
import waveClearUrl from "./assets/audio/wave-clear.mp3";
import waveStartUrl from "./assets/audio/wave-start.mp3";

/**
 * CC0 Foley bank for DDoS Bastion. Cue keys follow the engine: `placed`, `fired:<blueprintId>`, `eliminated`, and so on.
 * Replace `bgm-noc.mp3` with any seamless loop to ship custom music.
 */
export const BASTION_SAMPLES: SampleBankManifest = {
  cues: {
    placed: { urls: [place1Url, place2Url], gain: 0.66, reverbSend: 0.1, jitter: 0.07 },
    "fired:edge_cdn": { urls: [fireCdn1Url, fireCdn2Url], gain: 0.44, reverbSend: 0.1, jitter: 0.07, minGapMs: 60 },
    "fired:waf_engine": { urls: [fireWaf1Url, fireWaf2Url], gain: 0.4, reverbSend: 0.08, jitter: 0.08, minGapMs: 50 },
    "fired:rate_limiter": { urls: [fireLimiter1Url, fireLimiter2Url], gain: 0.5, reverbSend: 0.14, jitter: 0.07, minGapMs: 60 },
    "fired:elastic_pool": { urls: [firePool1Url, firePool2Url], gain: 0.52, reverbSend: 0.16, jitter: 0.08, minGapMs: 70 },
    upgraded: { urls: [upgradeUrl], gain: 0.62, reverbSend: 0.14, jitter: 0.04 },
    sold: { urls: [sellUrl], gain: 0.56, reverbSend: 0.1, jitter: 0.05 },
    eliminated: { urls: [eliminated1Url, eliminated2Url], gain: 0.38, reverbSend: 0.12, jitter: 0.09, minGapMs: 80 },
    waveStarted: { urls: [waveStartUrl], gain: 0.72, reverbSend: 0.16, jitter: 0.015 },
    cleared: { urls: [waveClearUrl], gain: 0.66, reverbSend: 0.18, jitter: 0.015 },
    leaked: { urls: [leakUrl], gain: 0.78, reverbSend: 0.14, jitter: 0.02 },
    victory: { urls: [victoryUrl], gain: 0.76, reverbSend: 0.18, jitter: 0.015 },
    defeat: { urls: [defeatUrl], gain: 0.78, reverbSend: 0.2, jitter: 0.015 }
  },
  bgm: { url: bgmNocUrl, gain: 0.28, duckGain: 0.35 }
};
