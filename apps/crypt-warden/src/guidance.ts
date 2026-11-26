import type { GameView } from "./game";

/** Opening guidance shown in the banner until the first tower is placed. */
export const GUIDE_TEXT = "1-4 Select Tower \u00b7 Click Plot \u00b7 Space to Start Vigil";
export const KEYS_TEXT = "U Empower \u00b7 S Dismantle \u00b7 T Target \u00b7 Esc/Right-Click Cancel";

/** Banner priority: Lich arrival, then the wave title, then the opening guidance before the first tower. */
export function bannerFor(view: GameView, waveLabel: string): { text: string; kind: "boss" | "wave" | "guide" } | null {
  const sim = view.sim;
  if (view.bossBanner && view.effectsClockMs < view.bossBanner.untilMs) return { text: view.bossBanner.text, kind: "boss" };
  if (sim.phase === "running" && sim.waveElapsedMs < 2400) return { text: waveLabel, kind: "wave" };
  if (sim.phase === "idle" && !view.hasBuilt) return { text: GUIDE_TEXT, kind: "guide" };
  return null;
}
