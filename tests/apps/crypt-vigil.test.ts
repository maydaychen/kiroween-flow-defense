import { describe, expect, it } from "vitest";
import {
  applyCommand,
  computeActualDamage,
  createSimulation,
  getNodeDamage,
  getNodeIntervalMs,
  getNodeRange,
  getUpgradeCost,
  stepSimulation,
  type SimulationEvent,
  type SimulationState,
  type WorldBlueprint
} from "@kiroween/flow-defense-core";
import { APPS, loadBlueprint } from "./apps";
import { BOSS_BANNER_TEXT, coverageCount, createGame, isFreeCell } from "../../apps/crypt-warden/src/game";
import { bannerFor, GUIDE_TEXT } from "../../apps/crypt-warden/src/guidance";
import { isInteractiveTarget, resolveShortcut } from "../../apps/crypt-warden/src/input";
import { computePlacementHeat, placementHint, staticCoverageTable } from "../../apps/crypt-warden/src/placement-heat";
import { RECORDS_KEY, clearSessionRecords, formatElapsed, readRecords, recordVictory, type StorageLike } from "../../apps/crypt-warden/src/records";
import { BOSS_DEMO_PLACEMENTS, buildBossDemoBlueprint, isBossDemoLaunch } from "../../apps/crypt-warden/src/studio";
import { bossStatus } from "../../apps/crypt-warden/src/boss-bar";
import { createCombatFx, mortarArc, recoilState, soulCount, RECOIL_MS } from "../../apps/crypt-warden/src/combat-fx";

const blueprint = loadBlueprint(APPS[0]!);
const SOUL = blueprint.resources.budgetLabel;

function memoryStorage(seed?: Record<string, string>): StorageLike & { data: Map<string, string> } {
  const data = new Map(Object.entries(seed ?? {}));
  return { data, getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v) };
}

function placeAt(game: ReturnType<typeof createGame>, index: number, x: number, y: number): void {
  game.armBuild(index);
  game.pointerDown({ x, y });
  game.pointerUp({ x, y });
}

describe("C1 upgrade economy", () => {
  it("keeps every tower inside the tuned upgrade bands", () => {
    for (const n of blueprint.nodeTypes) {
      expect(n.upgradeCostScale).toBeCloseTo(1.25, 5);
      expect(n.upgradeDamageScale).toBeGreaterThanOrEqual(1.55);
      expect(n.upgradeDamageScale).toBeLessThanOrEqual(1.65);
      expect(n.upgradeRangeBonus ?? 0).toBeGreaterThanOrEqual(0.35);
      expect(n.upgradeRangeBonus ?? 0).toBeLessThanOrEqual(0.6);
      expect(n.upgradeIntervalScale ?? 1).toBeGreaterThanOrEqual(0.9);
      expect(n.upgradeIntervalScale ?? 1).toBeLessThanOrEqual(0.94);
    }
  });

  it("a Tier III ward beats spending the same Soul on Lv.1 wards (late-wave, armor-aware, path-weighted)", () => {
    const sim = createSimulation(blueprint);
    const mix = new Map<string, number>();
    let total = 0;
    for (const w of blueprint.waves.slice(2)) {
      for (const g of w.groups) {
        const t = blueprint.threatTypes.find((tt) => tt.id === g.threatTypeId)!;
        mix.set(t.id, (mix.get(t.id) ?? 0) + t.maxHp * g.count);
        total += t.maxHp * g.count;
      }
    }
    for (const n of blueprint.nodeTypes) {
      const dps = (lv: number): number => {
        let hit = 0;
        for (const [id, hp] of mix) hit += (hp / total) * computeActualDamage(getNodeDamage(n, lv), n.damageTag, blueprint.threatTypes.find((t) => t.id === id)!);
        return (hit * 1000) / getNodeIntervalMs(n, lv);
      };
      const plots: { x: number; y: number; c: number }[] = [];
      for (let y = 0; y < blueprint.map.height; y += 1) {
        for (let x = 0; x < blueprint.map.width; x += 1) {
          if (isFreeCell(sim, { x, y })) plots.push({ x, y, c: coverageCount(sim.expandedRoutes, { x, y }, n.range) });
        }
      }
      plots.sort((a, b) => b.c - a.c);
      const best = plots[0]!;
      const tier3Soul = n.cost + getUpgradeCost(n, 1) + getUpgradeCost(n, 2);
      const tier3 = (dps(3) * coverageCount(sim.expandedRoutes, best, getNodeRange(n, 3))) / tier3Soul;
      const spamCount = Math.floor(tier3Soul / n.cost);
      let spam = 0;
      for (let i = 0; i < spamCount; i += 1) spam += dps(1) * plots[i]!.c;
      expect(tier3, n.id).toBeGreaterThan((spam / (spamCount * n.cost)) * 1.04);
    }
  });

  it("the Boss Wave 5 Demo preset holds the crypt", () => {
    let state = createSimulation(buildBossDemoBlueprint(blueprint));
    for (const p of BOSS_DEMO_PLACEMENTS) {
      state = applyCommand(state, { type: "PLACE_NODE", blueprintId: p.blueprintId, x: p.x, y: p.y }).state;
      const node = state.nodes.find((n) => n.x === p.x && n.y === p.y)!;
      if (p.upgrade) state = applyCommand(state, { type: "UPGRADE_NODE", nodeId: node.id }).state;
    }
    state = applyCommand(state, { type: "START_WAVE" }).state;
    for (let i = 0; i < 3000 && state.phase === "running"; i += 1) state = stepSimulation(state, 50).state;
    expect(state.phase).toBe("victory");
  });
});

describe("C3 Lich Sovereign", () => {
  it("raises two Crypt Crawlers where the Lich falls", () => {
    expect(blueprint.threatTypes.find((t) => t.id === "necromancer_lich")?.spawnOnDeath).toEqual({ threatTypeId: "crypt_crawler", count: 2 });
    const bp: WorldBlueprint = structuredClone(blueprint);
    const lich = bp.threatTypes.find((t) => t.id === "necromancer_lich")!;
    Object.assign(lich, { maxHp: 1, armor: 0 });
    bp.waves = [{ waveNumber: 1, title: "t", clearBonus: 0, groups: [{ threatTypeId: "necromancer_lich", count: 1, intervalMs: 100, routeIndex: 0 }] }];
    let state: SimulationState = applyCommand(createSimulation(bp), { type: "PLACE_NODE", blueprintId: "lantern", x: 1, y: 3 }).state;
    state = applyCommand(state, { type: "START_WAVE" }).state;
    const events: SimulationEvent[] = [];
    for (let i = 0; i < 400 && state.phase === "running"; i += 1) {
      const r = stepSimulation(state, 50);
      state = r.state;
      events.push(...r.events);
    }
    const died = events.findIndex((e) => e.type === "threat_eliminated" && e.blueprintId === "necromancer_lich");
    expect(died).toBeGreaterThanOrEqual(0);
    const children = events.slice(died).filter((e) => e.type === "threat_spawned" && e.blueprintId === "crypt_crawler");
    expect(children).toHaveLength(2);
  });

  it("fans Lich children apart when the Lich falls on the very first frame at the entrance", () => {
    const bp: WorldBlueprint = structuredClone(blueprint);
    const lich = bp.threatTypes.find((t) => t.id === "necromancer_lich")!;
    Object.assign(lich, { maxHp: 1, armor: 0 });
    bp.waves = [{ waveNumber: 1, title: "t", clearBonus: 0, groups: [{ threatTypeId: "necromancer_lich", count: 1, intervalMs: 100, routeIndex: 0 }] }];
    // Lantern right beside the route entrance (0, 2) kills the Lich in the same 16ms frame it spawns.
    let state: SimulationState = applyCommand(createSimulation(bp), { type: "PLACE_NODE", blueprintId: "lantern", x: 0, y: 3 }).state;
    state = applyCommand(state, { type: "START_WAVE" }).state;
    const first = stepSimulation(state, 16);
    expect(first.events.some((e) => e.type === "threat_eliminated" && e.blueprintId === "necromancer_lich")).toBe(true);
    const kids = first.state.threats.filter((t) => t.blueprintId === "crypt_crawler");
    expect(kids).toHaveLength(2);
    const progress = kids.map((k) => k.progressCells);
    expect(new Set(progress).size).toBe(2);
    expect(new Set(kids.map((k) => `${k.x},${k.y}`)).size).toBe(2);
    for (const p of progress) {
      expect(p).toBeGreaterThanOrEqual(0);
      expect(p).toBeLessThan(1);
    }
  });

  it("announces the Lich once per wave and reports aggregated boss health", () => {
    const game = createGame(blueprint);
    game.ingest([{ type: "threat_spawned", threatId: "t1", blueprintId: "necromancer_lich", routeIndex: 0 }]);
    const first = game.view.bossBanner;
    expect(first?.text).toBe(BOSS_BANNER_TEXT);
    expect(bannerFor(game.view, "Wave 1")).toEqual({ text: BOSS_BANNER_TEXT, kind: "boss" });
    game.tick(100);
    game.ingest([{ type: "threat_spawned", threatId: "t2", blueprintId: "necromancer_lich", routeIndex: 0 }]);
    expect(game.view.bossBanner?.untilMs).toBe(first!.untilMs);
    for (let i = 0; i < 20; i += 1) game.tick(250);
    expect(game.view.bossBanner).toBeNull();

    const sim = createSimulation(blueprint);
    const base = { routeIndex: 0, progressCells: 0, x: 0, y: 0, speed: 1, armor: 7, slowRemainingMs: 0, slowFactor: 1, reachedEnd: false };
    const withLiches = {
      ...sim,
      threats: [
        { ...base, id: "a", blueprintId: "necromancer_lich", hp: 100, maxHp: 420 },
        { ...base, id: "b", blueprintId: "necromancer_lich", hp: 320, maxHp: 420 },
        { ...base, id: "c", blueprintId: "crypt_crawler", hp: 10, maxHp: 42 }
      ]
    } as unknown as SimulationState;
    expect(bossStatus(withLiches)).toEqual({ name: "Necromancer Lich", hp: 420, maxHp: 840, count: 2 });
    expect(bossStatus(sim)).toBeNull();
  });
});

describe("C2 guidance and shortcuts", () => {
  it("shows the opening guidance until the first tower is placed", () => {
    const game = createGame(blueprint);
    expect(bannerFor(game.view, "x")).toEqual({ text: GUIDE_TEXT, kind: "guide" });
    placeAt(game, 1, 1, 3);
    expect(game.view.sim.nodes).toHaveLength(1);
    expect(bannerFor(game.view, "x")).toBeNull();
    placeAt(game, 1, 1, 3);
    game.sellSelected();
    expect(game.view.sim.nodes).toHaveLength(0);
    expect(bannerFor(game.view, "x")).toBeNull();
  });

  it("maps keys to actions and keeps Space/Enter away from focused controls and the end sheet", () => {
    const free = { interactiveFocus: false, overlayOpen: false };
    expect(resolveShortcut({ key: " ", code: "Space" }, free)).toEqual({ type: "start" });
    expect(resolveShortcut({ key: "Enter", code: "Enter" }, free)).toEqual({ type: "start" });
    expect(resolveShortcut({ key: " ", code: "Space" }, { ...free, interactiveFocus: true })).toBeNull();
    expect(resolveShortcut({ key: "Enter", code: "Enter" }, { ...free, overlayOpen: true })).toBeNull();
    expect(resolveShortcut({ key: "u", code: "KeyU" }, free)).toEqual({ type: "upgrade" });
    for (const k of [{ key: "s", code: "KeyS" }, { key: "Delete", code: "Delete" }, { key: "Backspace", code: "Backspace" }]) {
      expect(resolveShortcut(k, free)).toEqual({ type: "sell" });
    }
    expect(resolveShortcut({ key: "t", code: "KeyT" }, free)).toEqual({ type: "cycleTarget" });
    expect(resolveShortcut({ key: "3", code: "Digit3" }, free)).toEqual({ type: "arm", index: 3 });
    expect(resolveShortcut({ key: "Escape", code: "Escape" }, free)).toEqual({ type: "cancel" });
    expect(resolveShortcut({ key: "u", code: "KeyU", ctrlKey: true }, free)).toBeNull();
    expect(resolveShortcut({ key: "x", code: "KeyX" }, free)).toBeNull();
    const attr = (role: string | null) => ({ getAttribute: () => role, hasAttribute: () => false });
    expect(isInteractiveTarget({ tagName: "BUTTON", ...attr(null) })).toBe(true);
    expect(isInteractiveTarget({ tagName: "DIV", ...attr("radio") })).toBe(true);
    expect(isInteractiveTarget({ tagName: "CANVAS", ...attr(null) })).toBe(false);
    expect(isInteractiveTarget(null)).toBe(false);
  });

  it("ignores auto-repeat keydowns for one-shot upgrade / sell / cycleTarget / start shortcuts", () => {
    const free = { interactiveFocus: false, overlayOpen: false };
    for (const k of [
      { key: "u", code: "KeyU" },
      { key: "s", code: "KeyS" },
      { key: "Delete", code: "Delete" },
      { key: "Backspace", code: "Backspace" },
      { key: "t", code: "KeyT" },
      { key: " ", code: "Space" },
      { key: "Enter", code: "Enter" }
    ]) {
      expect(resolveShortcut({ ...k, repeat: true }, free), k.code).toBeNull();
      expect(resolveShortcut({ ...k, repeat: false }, free), k.code).not.toBeNull();
    }
    expect(resolveShortcut({ key: "2", code: "Digit2", repeat: true }, free)).toEqual({ type: "arm", index: 2 });
    expect(resolveShortcut({ key: "Escape", code: "Escape", repeat: true }, free)).toEqual({ type: "cancel" });
  });

  it("cycles targeting first -> strongest -> closest -> first", () => {
    const game = createGame(blueprint);
    placeAt(game, 1, 1, 3);
    placeAt(game, 1, 1, 3);
    const modes: string[] = [];
    for (let i = 0; i < 3; i += 1) {
      game.cycleTargeting();
      modes.push(game.view.sim.nodes[0]!.targetingMode);
    }
    expect(modes).toEqual(["strongest", "closest", "first"]);
  });
});

describe("C5 placement heat", () => {
  it("scores each free plot with coverageCount and hints weakness against the next wave", () => {
    const sim = createSimulation(blueprint);
    const heat = computePlacementHeat(sim, "lantern");
    const lantern = blueprint.nodeTypes[0]!;
    expect(heat.counts.get("1,3")).toBe(coverageCount(sim.expandedRoutes, { x: 1, y: 3 }, lantern.range));
    expect(heat.counts.has("0,2")).toBe(false);
    expect(heat.max).toBe(Math.max(...heat.counts.values()));
    // Both routes share column 9, so the hottest plot sits beside it.
    const hottest = [...heat.counts.entries()].filter(([, n]) => n === heat.max).map(([k]) => Number(k.split(",")[0]));
    expect(hottest.some((x) => Math.abs(x - 9) <= 2)).toBe(true);
    expect(placementHint(sim, "lantern", { x: 1, y: 3 })).toEqual([`Covers ${heat.counts.get("1,3")} tiles`, "WEAK vs Crypt Crawler"]);
    expect(placementHint(sim, "frost_obelisk", { x: 1, y: 3 })).toHaveLength(1);
    expect(placementHint(sim, "lantern", { x: 0, y: 2 })).toBeNull();
  });

  it("reuses one static coverage table per tower type and only filters occupied plots on build/sell", () => {
    const game = createGame(blueprint);
    const table = staticCoverageTable(game.view.sim, "lantern")!;
    expect(table).not.toBeNull();
    expect(staticCoverageTable(game.view.sim, "frost_obelisk")).not.toBe(table);
    placeAt(game, 1, 1, 3);
    const built = game.view.sim;
    expect(built.nodes).toHaveLength(1);
    // Cloned states share the route topology, so the table is not rebuilt after placing a tower.
    expect(staticCoverageTable(built, "lantern")).toBe(table);
    const heat = computePlacementHeat(built, "lantern");
    expect(heat.counts.has("1,3")).toBe(false);
    const lantern = blueprint.nodeTypes[0]!;
    const { width, height } = blueprint.map;
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        const expected = isFreeCell(built, { x, y }) ? coverageCount(built.expandedRoutes, { x, y }, lantern.range) : undefined;
        expect(heat.counts.get(`${x},${y}`)).toBe(expected);
      }
    }
    expect(heat.max).toBe(Math.max(...heat.counts.values()));
    // A fresh simulation (e.g. a Blueprint Lab edit) gets its own topology-keyed table.
    expect(staticCoverageTable(createSimulation(blueprint), "lantern")).not.toBe(table);
  });
});

describe("C6 Chronicle tally and rejection wording", () => {
  it("writes one summary line per wave instead of one line per kill", () => {
    const game = createGame(blueprint);
    for (const [i, x, y] of [[1, 1, 3], [1, 3, 3], [4, 5, 5], [3, 8, 4]] as const) placeAt(game, i, x, y);
    game.startWave();
    for (let i = 0; i < 2000 && game.view.sim.phase === "running"; i += 1) game.tick(50);
    expect(game.view.sim.phase).toBe("wave_clear");
    const texts = game.view.feed.map((l) => l.text);
    expect(texts.some((t) => /laid to rest, \+/.test(t))).toBe(false);
    const summary = texts.find((t) => t.startsWith("Wave 1 cleared"));
    expect(summary).toMatch(new RegExp(`^Wave 1 cleared: ${game.view.eliminated} undead laid to rest \\(\\+\\d+ ${SOUL}\\), \\+55 ${SOUL} bonus$`));
    expect(game.view.tally).toEqual({ kills: 0, reward: 0 });
  });

  it("maps rejection codes to vigil wording without kernel ids", () => {
    const game = createGame(blueprint);
    placeAt(game, 1, 1, 3);
    game.dispatch({ type: "PLACE_NODE", blueprintId: "lantern", x: 1, y: 3 });
    expect(game.view.toast?.text).toBe("That plot already holds a ward.");
    game.dispatch({ type: "PLACE_NODE", blueprintId: "lantern", x: 0, y: 2 });
    expect(game.view.toast?.text).toBe("Hallowed paths and graves cannot hold a ward.");
    placeAt(game, 1, 1, 3); // Clicking the built plot selects its ward.
    game.view.sim = { ...game.view.sim, budget: 0 };
    game.upgradeSelected();
    expect(game.view.lastRejection).toBe("INSUFFICIENT_BUDGET");
    expect(game.view.toast?.text).toBe(`Insufficient ${SOUL} for this rite.`);
    game.view.sim = { ...game.view.sim, budget: 10_000 };
    game.upgradeSelected();
    game.upgradeSelected();
    game.upgradeSelected();
    expect(game.view.sim.nodes[0]!.level).toBe(3);
    expect(game.view.lastRejection).toBe("MAX_LEVEL");
    expect(game.view.toast?.text).toBe("This ward has already reached Tier III.");
    game.dispatch({ type: "UPGRADE_NODE", nodeId: "node-99" });
    expect(game.view.toast?.text).not.toContain("node-99");
  });

  it("reads the ward's real maxLevel for the MAX_LEVEL rejection instead of hard-coding Tier III", () => {
    const bp = structuredClone(blueprint);
    bp.nodeTypes[0]!.maxLevel = 2;
    const game = createGame(bp);
    placeAt(game, 1, 1, 3);
    placeAt(game, 1, 1, 3);
    game.view.sim = { ...game.view.sim, budget: 10_000 };
    game.upgradeSelected();
    game.upgradeSelected();
    expect(game.view.sim.nodes[0]!.level).toBe(2);
    expect(game.view.lastRejection).toBe("MAX_LEVEL");
    expect(game.view.toast?.text).toBe("This ward has already reached Tier II.");
    expect(game.view.toast?.text).not.toContain("Tier III");
  });
});

describe("C4 combat fx", () => {
  it("launches projectiles, recoils, and releases 6-8 souls, honoring reduced motion", () => {
    const game = createGame(blueprint);
    placeAt(game, 4, 5, 5);
    const node = game.view.sim.nodes[0]!;
    game.view.lastSeen.set("t1", { x: 4.5, y: 6.5 });
    const fired: SimulationEvent = { type: "node_fired", nodeId: node.id, targetId: "t1", targetX: 4.5, targetY: 6.5, damage: 64, damageTag: "fire", splashRadius: 1.8 };
    const died: SimulationEvent = { type: "threat_eliminated", threatId: "t1", blueprintId: "crypt_crawler", reward: 12, byNodeId: node.id };
    const fx = createCombatFx();
    fx.observe([fired, died], game.view, 1000, false);
    expect(fx.shots).toHaveLength(1);
    expect(fx.shots[0]).toMatchObject({ kind: "mortar", splash: 1.8 });
    expect(fx.souls.length).toBe(soulCount("t1"));
    expect(fx.souls.length).toBeGreaterThanOrEqual(6);
    expect(fx.souls.length).toBeLessThanOrEqual(8);
    expect(fx.recoil(node.id, 1000 + RECOIL_MS / 2)?.scale).toBeLessThan(1);
    expect(recoilState(1000, 1000 + RECOIL_MS)).toBeNull();
    fx.observe([], game.view, 5000, false);
    expect([fx.shots.length, fx.souls.length]).toEqual([0, 0]);
    const calm = createCombatFx();
    calm.observe([fired, died], game.view, 1000, true);
    expect([calm.shots.length, calm.souls.length]).toEqual([0, 0]);
    const apex = mortarArc(0.5, 0, 0, 4, 0);
    expect(apex.y).toBeLessThan(0);
    expect(mortarArc(1, 0, 0, 4, 0)).toEqual({ x: 4, y: 0 });
  });

  it("releases souls at the kernel death position when a Silver Ballista kills a threat on its spawn frame", () => {
    const bp = structuredClone(blueprint);
    for (const t of bp.threatTypes) Object.assign(t, { maxHp: 1, armor: 0 });
    const start = bp.map.routes[0]![0]!;
    let state = createSimulation(bp);
    const cell = [
      [1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1], [2, 0], [0, 2], [-2, 0], [0, -2]
    ]
      .map(([dx, dy]) => ({ x: start.x + dx!, y: start.y + dy! }))
      .find((c) => isFreeCell(state, c))!;
    state = applyCommand(state, { type: "PLACE_NODE", blueprintId: "silver_ballista", x: cell.x, y: cell.y }).state;
    state = applyCommand(state, { type: "START_WAVE" }).state;
    let events: SimulationEvent[] = [];
    for (let i = 0; i < 400 && !events.some((e) => e.type === "threat_eliminated"); i += 1) {
      const r = stepSimulation(state, 16);
      state = r.state;
      events = r.events;
    }
    const died = events.find((e) => e.type === "threat_eliminated");
    expect(died?.type).toBe("threat_eliminated");
    if (died?.type !== "threat_eliminated") return;
    expect(events.some((e) => e.type === "threat_spawned" && e.threatId === died.threatId)).toBe(true);
    expect(Number.isFinite(died.x) && Number.isFinite(died.y)).toBe(true);

    const game = createGame(bp);
    expect(game.view.lastSeen.has(died.threatId)).toBe(false);
    const fx = createCombatFx();
    fx.observe(events, game.view, 1000, false);
    expect(fx.souls.length).toBe(soulCount(died.threatId));
    for (const s of fx.souls) {
      expect(Math.abs(s.x - died.x!)).toBeLessThanOrEqual(0.2);
      expect(Math.abs(s.y - died.y!)).toBeLessThanOrEqual(0.2);
    }
  });
});

describe("G1 + G5 deep link and best records", () => {
  it("recognizes ?demo=boss", () => {
    expect(isBossDemoLaunch("?demo=boss")).toBe(true);
    expect(isBossDemoLaunch("?x=1&demo=BOSS")).toBe(true);
    expect(isBossDemoLaunch("")).toBe(false);
    expect(isBossDemoLaunch("?demo=wave")).toBe(false);
  });

  it("keeps the highest score and fastest clear per level", () => {
    const store = memoryStorage();
    const first = recordVictory("lvl", 900, 200_000, store);
    expect(first).toMatchObject({ previous: null, isNewBest: true, best: { score: 900, bestElapsedMs: 200_000 } });
    const slower = recordVictory("lvl", 800, 250_000, store);
    expect(slower.isNewBest).toBe(false);
    const faster = recordVictory("lvl", 850, 150_000, store);
    expect(faster).toMatchObject({ newScore: false, newTime: true, best: { score: 900, bestElapsedMs: 150_000 } });
    expect(readRecords(store)).toEqual({ lvl: { score: 900, bestElapsedMs: 150_000 } });
    expect(recordVictory("other", 10, 1000, store).previous).toBeNull();
    expect(formatElapsed(150_000)).toBe("2:30");
  });

  it("treats Object.prototype names like constructor / toString as ordinary first-clear level ids", () => {
    for (const id of ["constructor", "toString", "__proto__", "hasOwnProperty"]) {
      const store = memoryStorage();
      const first = recordVictory(id, 500, 90_000, store);
      expect(first, id).toMatchObject({ previous: null, isNewBest: true, newScore: true, newTime: true });
      expect(Object.hasOwn(readRecords(store), id), id).toBe(true);
      expect(recordVictory(id, 400, 95_000, store)).toMatchObject({ previous: { score: 500, bestElapsedMs: 90_000 }, isNewBest: false });
    }
    expect(recordVictory("constructor", 10, 1000, memoryStorage()).previous).toBeNull();
  });

  it("survives missing, corrupt, and throwing storage", () => {
    expect(recordVictory("lvl", 5, 1000, null).isNewBest).toBe(true);
    clearSessionRecords();
    expect(readRecords(memoryStorage({ [RECORDS_KEY]: "{not json" }))).toEqual({});
    expect(readRecords(memoryStorage({ [RECORDS_KEY]: JSON.stringify({ a: { score: "x" }, b: { score: 3, bestElapsedMs: 9 } }) }))).toEqual({ b: { score: 3, bestElapsedMs: 9 } });
    const throwing: StorageLike = {
      getItem: () => {
        throw new Error("denied");
      },
      setItem: () => {
        throw new Error("quota");
      }
    };
    expect(() => recordVictory("lvl", 5, 1000, throwing)).not.toThrow();
  });

  it("falls back to an in-memory session table instead of re-hailing a worse clear as NEW BEST!", () => {
    clearSessionRecords();
    const throwing: StorageLike = {
      getItem: () => {
        throw new Error("denied");
      },
      setItem: () => {
        throw new Error("quota");
      }
    };
    for (const store of [null, throwing]) {
      clearSessionRecords();
      const first = recordVictory("lvl", 900, 200_000, store);
      expect(first).toMatchObject({ previous: null, isNewBest: true, persisted: false });
      const worse = recordVictory("lvl", 500, 260_000, store);
      expect(worse).toMatchObject({ previous: { score: 900, bestElapsedMs: 200_000 }, isNewBest: false, persisted: false });
      expect(readRecords(store)).toEqual({ lvl: { score: 900, bestElapsedMs: 200_000 } });
    }

    // Reads work but writes hit the quota: the stored best is not replaced and the session keeps the new one.
    clearSessionRecords();
    const quota = memoryStorage({ [RECORDS_KEY]: JSON.stringify({ other: { score: 1, bestElapsedMs: 5 } }) });
    quota.setItem = () => {
      throw new Error("quota");
    };
    expect(recordVictory("lvl", 700, 90_000, quota)).toMatchObject({ isNewBest: true, persisted: false });
    expect(recordVictory("lvl", 600, 95_000, quota).isNewBest).toBe(false);
    expect(JSON.parse(quota.getItem(RECORDS_KEY)!)).toEqual({ other: { score: 1, bestElapsedMs: 5 } });

    // Once storage works again the session bests are written out and the fallback table is cleared.
    clearSessionRecords();
    recordVictory("lvl", 300, 50_000, null);
    const healthy = memoryStorage();
    expect(recordVictory("lvl", 400, 60_000, healthy)).toMatchObject({ previous: { score: 300, bestElapsedMs: 50_000 }, isNewBest: true, persisted: true });
    expect(readRecords(healthy)).toEqual({ lvl: { score: 400, bestElapsedMs: 50_000 } });
    expect(readRecords(null)).toEqual({});
  });
});
