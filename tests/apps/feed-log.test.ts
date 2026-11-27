import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { WorldBlueprint } from "@kiroween/flow-defense-core";
import { createFeedLog as createCryptFeedLog, type FeedLine } from "../../apps/crypt-warden/src/feed-log";
import { createFeedLog as createBastionFeedLog } from "../../apps/ddos-bastion/src/feed-log";
import { FEED_LIMIT as CRYPT_LIMIT, createGame as createCryptGame } from "../../apps/crypt-warden/src/game";
import { createHud as createCryptHud } from "../../apps/crypt-warden/src/hud";
import { createGame as createBastionGame } from "../../apps/ddos-bastion/src/game";
import { createHud as createBastionHud } from "../../apps/ddos-bastion/src/hud";
import { APPS, ACTION_APPS, loadActionBlueprint, loadBlueprint } from "./apps";
import { FakeElement, fakeDocument, fakeWindow, findAll, memoryStorage } from "./fake-dom";

/** Counts DOM writes on the list so "no change" can be asserted as zero work. */
class CountingList extends FakeElement {
  appends = 0;
  removals = 0;
  scrolls = 0;
  private top = 0;
  constructor() {
    super("OL");
    Object.defineProperty(this, "scrollTop", {
      get: () => this.top,
      set: (v: number) => {
        this.scrolls += 1;
        this.top = v;
      }
    });
  }
  override append(...nodes: Array<FakeElement | { text: string }>): void {
    this.appends += nodes.length;
    super.append(...nodes);
  }
  override removeChild<T extends FakeElement | { text: string }>(node: T): T {
    this.removals += 1;
    return super.removeChild(node);
  }
}

const lines = (from: number, to: number): FeedLine[] =>
  Array.from({ length: to - from + 1 }, (_, i) => ({ seq: from + i, text: `line ${from + i}`, kind: "info" }));
const item = (line: FeedLine): HTMLElement => {
  const li = new FakeElement("LI");
  li.textContent = line.text;
  return li as unknown as HTMLElement;
};
const texts = (list: FakeElement): string[] => list.children.map((c) => (c as FakeElement).textContent);

describe.each([
  { name: "crypt-warden", create: createCryptFeedLog },
  { name: "ddos-bastion", create: createBastionFeedLog }
])("$name incremental feed log", ({ create }) => {
  it("appends several same-frame lines with one scroll, and does nothing when nothing is new", () => {
    const list = new CountingList();
    const log = create(list as unknown as HTMLElement, 50, item);
    log.sync(lines(1, 3));
    expect(texts(list)).toEqual(["line 1", "line 2", "line 3"]);
    expect(list.scrolls).toBe(1);
    const kept = [...list.children];
    const before = { appends: list.appends, scrolls: list.scrolls, removals: list.removals };
    log.sync(lines(1, 3));
    log.sync(lines(1, 3));
    expect({ appends: list.appends, scrolls: list.scrolls, removals: list.removals }).toEqual(before);
    log.sync(lines(1, 5));
    expect(list.appends).toBe(5);
    expect(list.scrolls).toBe(2);
    kept.forEach((node, i) => expect(list.children[i]).toBe(node));
    expect(list.replaceCount).toBe(0);
  });

  it("trims the oldest nodes beyond the limit while keeping surviving node identity", () => {
    const list = new CountingList();
    const log = create(list as unknown as HTMLElement, 50, item);
    log.sync(lines(1, 48));
    const survivor = list.children[10];
    // The source feed is capped too, so it only carries the latest 50 lines.
    log.sync(lines(5, 54));
    expect(list.children).toHaveLength(50);
    expect(texts(list)[0]).toBe("line 5");
    expect(texts(list).at(-1)).toBe("line 54");
    expect(list.removals).toBe(4);
    expect(list.children[6]).toBe(survivor);
    expect(list.scrolls).toBe(2);
  });

  it("restarts from seq 1 after reset(), and rebuilds if the source restarts without one", () => {
    const list = new CountingList();
    const log = create(list as unknown as HTMLElement, 50, item);
    log.sync(lines(1, 7));
    log.reset();
    expect(list.children).toHaveLength(0);
    log.sync(lines(1, 2));
    expect(texts(list)).toEqual(["line 1", "line 2"]);
    log.sync(lines(1, 1));
    expect(texts(list)).toEqual(["line 1"]);
  });
});

describe("HUD feed wiring and resetRun()", () => {
  beforeEach(() => {
    vi.stubGlobal("document", fakeDocument);
    vi.stubGlobal("window", { ...fakeWindow, devicePixelRatio: 1 });
    vi.stubGlobal("localStorage", memoryStorage());
  });
  afterEach(() => vi.unstubAllGlobals());

  const logOf = (root: FakeElement): FakeElement => {
    const lists: FakeElement[] = [];
    const walk = (n: FakeElement): void => {
      if (n.tagName === "OL") lists.push(n);
      for (const c of n.children) if (c instanceof FakeElement) walk(c);
    };
    walk(root);
    expect(lists).toHaveLength(1);
    return lists[0]!;
  };

  it("crypt-warden: resetRun() clears the cursor so a retry rebuilds the chronicle from seq 1", () => {
    const bp: WorldBlueprint = loadBlueprint(APPS[0]!);
    const root = new FakeElement("DIV");
    const hud = createCryptHud(root as unknown as HTMLElement, bp, {
      arm: () => undefined, startWave: () => undefined, setSpeed: () => undefined, openBlueprint: () => undefined,
      toggleMute: () => undefined, setTargeting: () => undefined, upgrade: () => undefined, sell: () => undefined, retry: () => undefined
    });
    const game = createCryptGame(bp);
    game.startWave();
    hud.update(game.view, null);
    const log = logOf(root);
    const count = game.view.feed.length;
    expect(count).toBeGreaterThan(0);
    expect(log.children).toHaveLength(count);
    const first = log.children[0];
    hud.update(game.view, null);
    expect(log.children[0]).toBe(first);
    hud.resetRun();
    game.retry();
    expect(log.children).toHaveLength(0);
    game.startWave();
    hud.update(game.view, null);
    expect(log.children).toHaveLength(game.view.feed.length);
    expect(game.view.feed[0]?.seq).toBe(1);
    expect(CRYPT_LIMIT).toBe(50);
  });

  it("ddos-bastion: resetRun() empties the incident log before a Boss Demo restarts seq", () => {
    const bp = loadActionBlueprint(ACTION_APPS[0]!);
    const root = new FakeElement("DIV");
    const noop = (): void => undefined;
    const hud = createBastionHud(root as unknown as HTMLElement, bp, {
      castSkill: noop, upgradeSkill: noop, startRun: noop, jumpToBoss: noop, setSpeed: noop, openBlueprint: noop, toggleMute: noop, retry: noop
    });
    const game = createBastionGame(bp);
    game.startRun();
    hud.update(game.view, game.skillSummaries());
    const log = logOf(root);
    expect(log.children.length).toBe(game.view.feed.length);
    hud.resetRun();
    expect(log.children).toHaveLength(0);
    expect(findAll(root, "cd-fill").length).toBeGreaterThan(0);
  });

  it("both HUDs drop the full replaceChildren rebuild of the log", () => {
    for (const app of ["crypt-warden", "ddos-bastion"]) {
      const src = readFileSync(fileURLToPath(new URL(`../../apps/${app}/src/hud.ts`, import.meta.url)), "utf8");
      expect(src).toContain("feedLog.sync(view.feed)");
      expect(src).not.toMatch(/log\.replaceChildren\(/);
    }
  });
});
