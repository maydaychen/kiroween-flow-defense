import { APPS, type AppEntry } from "./apps";

/** Shape every app `game.ts` must export (Crypt Warden is the reference). */
export type GameModule = typeof import("../../apps/crypt-warden/src/game");

export interface GameEntry {
  app: AppEntry;
  load: () => Promise<GameModule>;
}

function appBySlug(slug: string): AppEntry {
  const app = APPS.find((a) => a.slug === slug);
  if (!app) throw new Error(`Unknown app '${slug}'`);
  return app;
}

/** Registry of app game modules. Task 3.2 adds ddos-bastion. */
export const GAMES: GameEntry[] = [
  {
    app: appBySlug("crypt-warden"),
    load: () => import("../../apps/crypt-warden/src/game")
  }
];

export async function loadAll(): Promise<Array<{ entry: GameEntry; mod: GameModule }>> {
  return Promise.all(GAMES.map(async (entry) => ({ entry, mod: await entry.load() })));
}
