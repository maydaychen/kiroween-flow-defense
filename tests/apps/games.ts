import { APPS, type AppEntry } from "./apps";

type CryptGame = typeof import("../../apps/crypt-warden/src/game");

/** Widens literal strings and numbers, because each app has its own wording and timings. */
type Widen<T> = T extends string
  ? string
  : T extends number
    ? number
    : T extends (...args: never[]) => unknown
      ? T
      : T extends object
        ? { [K in keyof T]: Widen<T[K]> }
        : T;

/** Shape every app `game.ts` must export (Crypt Warden is the reference). */
export type GameModule = Widen<CryptGame>;

export interface GameEntry {
  app: AppEntry;
  load: () => Promise<GameModule>;
}

function appBySlug(slug: string): AppEntry {
  const app = APPS.find((a) => a.slug === slug);
  if (!app) throw new Error(`Unknown app '${slug}'`);
  return app;
}

/** Registry of app game modules. */
export const GAMES: GameEntry[] = [
  {
    app: appBySlug("crypt-warden"),
    load: () => import("../../apps/crypt-warden/src/game")
  },
  {
    app: appBySlug("ddos-bastion"),
    load: () => import("../../apps/ddos-bastion/src/game")
  }
];

export async function loadAll(): Promise<Array<{ entry: GameEntry; mod: GameModule }>> {
  return Promise.all(GAMES.map(async (entry) => ({ entry, mod: await entry.load() })));
}
