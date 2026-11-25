import { ACTION_APPS, APPS, type ActionAppEntry, type AppEntry } from "./apps";

type CryptGame = typeof import("../../apps/crypt-warden/src/game");
type BastionGame = typeof import("../../apps/ddos-bastion/src/game");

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

/** Shape every Grid-TD app `game.ts` must export (Crypt Warden is the reference). */
export type GameModule = Widen<CryptGame>;

/** Shape every Side-Scroll Action app `game.ts` must export (DDoS Bastion). */
export type ActionGameModule = Widen<BastionGame>;

export interface GameEntry {
  app: AppEntry;
  load: () => Promise<GameModule>;
}

export interface ActionGameEntry {
  app: ActionAppEntry;
  load: () => Promise<ActionGameModule>;
}

function appBySlug(slug: string): AppEntry {
  const app = APPS.find((a) => a.slug === slug);
  if (!app) throw new Error(`Unknown grid app '${slug}'`);
  return app;
}

function actionAppBySlug(slug: string): ActionAppEntry {
  const app = ACTION_APPS.find((a) => a.slug === slug);
  if (!app) throw new Error(`Unknown action app '${slug}'`);
  return app;
}

/** Registry of Grid-TD app game modules. */
export const GAMES: GameEntry[] = [
  {
    app: appBySlug("crypt-warden"),
    load: () => import("../../apps/crypt-warden/src/game")
  }
];

/** Registry of 2D Side-Scroll Action app game modules. */
export const ACTION_GAMES: ActionGameEntry[] = [
  {
    app: actionAppBySlug("ddos-bastion"),
    load: () => import("../../apps/ddos-bastion/src/game")
  }
];

export async function loadAll(): Promise<Array<{ entry: GameEntry; mod: GameModule }>> {
  return Promise.all(GAMES.map(async (entry) => ({ entry, mod: await entry.load() })));
}

export async function loadAllAction(): Promise<Array<{ entry: ActionGameEntry; mod: ActionGameModule }>> {
  return Promise.all(ACTION_GAMES.map(async (entry) => ({ entry, mod: await entry.load() })));
}
