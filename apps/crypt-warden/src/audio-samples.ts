/// <reference types="vite/client" />
import type { SampleBankManifest } from "./audio-sampler";
import bgmCemeteryUrl from "./assets/audio/bgm-cemetery.mp3";
import chillUrl from "./assets/audio/chill.mp3";
import defeatUrl from "./assets/audio/defeat.mp3";
import eliminated1Url from "./assets/audio/eliminated-1.mp3";
import eliminated2Url from "./assets/audio/eliminated-2.mp3";
import fireBallista1Url from "./assets/audio/fire-ballista-1.mp3";
import fireBallista2Url from "./assets/audio/fire-ballista-2.mp3";
import fireFrost1Url from "./assets/audio/fire-frost-1.mp3";
import fireFrost2Url from "./assets/audio/fire-frost-2.mp3";
import fireLantern1Url from "./assets/audio/fire-lantern-1.mp3";
import fireLantern2Url from "./assets/audio/fire-lantern-2.mp3";
import fireMortar1Url from "./assets/audio/fire-mortar-1.mp3";
import fireMortar2Url from "./assets/audio/fire-mortar-2.mp3";
import leakUrl from "./assets/audio/leak.mp3";
import place1Url from "./assets/audio/place-1.mp3";
import place2Url from "./assets/audio/place-2.mp3";
import sellUrl from "./assets/audio/sell.mp3";
import upgradeUrl from "./assets/audio/upgrade.mp3";
import victoryUrl from "./assets/audio/victory.mp3";
import waveClearUrl from "./assets/audio/wave-clear.mp3";
import waveStartUrl from "./assets/audio/wave-start.mp3";

/**
 * CC0 Foley bank for Crypt Warden. Cue keys follow the engine: `placed`, `fired:<blueprintId>`, `eliminated`, and so on.
 * Replace `bgm-cemetery.mp3` with any seamless loop to ship custom music.
 */
export const CRYPT_SAMPLES: SampleBankManifest = {
  cues: {
    placed: { urls: [place1Url, place2Url], gain: 0.72, reverbSend: 0.18, jitter: 0.07 },
    "fired:lantern": { urls: [fireLantern1Url, fireLantern2Url], gain: 0.42, reverbSend: 0.14, jitter: 0.07, minGapMs: 60 },
    "fired:frost_obelisk": { urls: [fireFrost1Url, fireFrost2Url], gain: 0.5, reverbSend: 0.24, jitter: 0.08, minGapMs: 60 },
    "fired:silver_ballista": { urls: [fireBallista1Url, fireBallista2Url], gain: 0.54, reverbSend: 0.12, jitter: 0.08, minGapMs: 50 },
    "fired:alchemical_mortar": { urls: [fireMortar1Url, fireMortar2Url], gain: 0.66, reverbSend: 0.3, jitter: 0.07, minGapMs: 70 },
    // Frost shimmer layered over `fired:<id>` for any blueprint that applies slow. Keyed by effect, not by tower name.
    chill: { urls: [chillUrl], gain: 0.26, reverbSend: 0.28, jitter: 0.08, minGapMs: 65 },
    upgraded: { urls: [upgradeUrl], gain: 0.7, reverbSend: 0.26, jitter: 0.04 },
    sold: { urls: [sellUrl], gain: 0.6, reverbSend: 0.16, jitter: 0.05 },
    eliminated: { urls: [eliminated1Url, eliminated2Url], gain: 0.4, reverbSend: 0.22, jitter: 0.09, minGapMs: 80 },
    waveStarted: { urls: [waveStartUrl], gain: 0.78, reverbSend: 0.3, jitter: 0.015 },
    cleared: { urls: [waveClearUrl], gain: 0.72, reverbSend: 0.32, jitter: 0.015 },
    leaked: { urls: [leakUrl], gain: 0.82, reverbSend: 0.26, jitter: 0.02 },
    victory: { urls: [victoryUrl], gain: 0.8, reverbSend: 0.3, jitter: 0.015 },
    defeat: { urls: [defeatUrl], gain: 0.8, reverbSend: 0.3, jitter: 0.015 }
  },
  bgm: { url: bgmCemeteryUrl, gain: 0.28, duckGain: 0.35 }
};
