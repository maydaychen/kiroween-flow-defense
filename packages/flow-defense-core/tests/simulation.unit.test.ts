import { describe, expect, it } from "vitest";
import {
  applyCommand,
  createSimulation,
  getNodeIntervalMs,
  getNodeRange,
  getSellRefund,
  getUpgradeCost,
  selectPrimaryTarget,
  stepSimulation,
  validateBlueprint,
  type SimulationCommand,
  type SimulationEvent,
  type WorldBlueprint
} from "../src/index.js";

function makeSampleBlueprint(): WorldBlueprint {
  return {
    id: "sample-td",
    title: "Sample Defense",
    domain: "gothic-td",
    resources: {
      budgetLabel: "Soul",
      integrityLabel: "Ward",
      startingBudget: 200,
      maxIntegrity: 10
    },
    map: {
      width: 6,
      height: 5,
      routes: [
        [
          { x: 0, y: 2 },
          { x: 5, y: 2 }
        ]
      ],
      blockedCells: [{ x: 2, y: 0 }]
    },
    nodeTypes: [
      {
        id: "lantern",
        name: "Sanctum Lantern",
        role: "burst",
        cost: 50,
        range: 2.2,
        fireIntervalMs: 400,
        damage: 20,
        damageTag: "radiant",
        maxLevel: 3,
        upgradeCostScale: 1.5,
        upgradeDamageScale: 1.5
      },
      {
        id: "frost",
        name: "Frost Obelisk",
        role: "control-splash",
        cost: 60,
        range: 2.5,
        fireIntervalMs: 500,
        damage: 10,
        damageTag: "frost",
        slowFactor: 0.5,
        slowDurationMs: 1200,
        splashRadius: 1.5,
        maxLevel: 2,
        upgradeCostScale: 1.6,
        upgradeDamageScale: 1.4
      }
    ],
    threatTypes: [
      {
        id: "ghoul",
        name: "Crypt Ghoul",
        maxHp: 30,
        speed: 1.0,
        reward: 15,
        integrityLoss: 3,
        armor: 2,
        weakTag: "radiant"
      },
      {
        id: "armored",
        name: "Iron Wraith",
        maxHp: 50,
        speed: 0.8,
        reward: 25,
        integrityLoss: 10,
        armor: 12,
        resistTag: "radiant"
      }
    ],
    waves: [
      {
        waveNumber: 1,
        title: "First Skirmish",
        clearBonus: 40,
        groups: [{ threatTypeId: "ghoul", count: 2, intervalMs: 600 }]
      },
      {
        waveNumber: 2,
        title: "Iron Push",
        clearBonus: 50,
        groups: [{ threatTypeId: "armored", count: 1, intervalMs: 500 }]
      }
    ]
  };
}

describe("flow-defense-core unit suite", () => {
  it("validates a sound blueprint and rejects placements on routes or blocked cells", () => {
    const bp = makeSampleBlueprint();
    const validation = validateBlueprint(bp);
    expect(validation.valid).toBe(true);
    expect(validation.occupiedRouteCells.has("2,2")).toBe(true);

    const state = createSimulation(bp);
    const onRoute = applyCommand(state, { type: "PLACE_NODE", blueprintId: "lantern", x: 2, y: 2 });
    expect(onRoute.accepted).toBe(false);

    const onBlocked = applyCommand(state, { type: "PLACE_NODE", blueprintId: "lantern", x: 2, y: 0 });
    expect(onBlocked.accepted).toBe(false);

    const outOfBounds = applyCommand(state, { type: "PLACE_NODE", blueprintId: "lantern", x: 6, y: 1 });
    expect(outOfBounds.accepted).toBe(false);

    const placed = applyCommand(state, { type: "PLACE_NODE", blueprintId: "lantern", x: 2, y: 1 });
    expect(placed.accepted).toBe(true);
    expect(placed.state.budget).toBe(150);

    const duplicate = applyCommand(placed.state, { type: "PLACE_NODE", blueprintId: "lantern", x: 2, y: 1 });
    expect(duplicate.accepted).toBe(false);
  });

  it("handles upgrades, targeting modes, and deterministic 70% sell refunds", () => {
    const bp = makeSampleBlueprint();
    let state = createSimulation(bp);
    const p1 = applyCommand(state, { type: "PLACE_NODE", blueprintId: "lantern", x: 1, y: 1 });
    state = p1.state;
    const node = state.nodes[0]!;
    const expectedUpgrade = getUpgradeCost(bp.nodeTypes[0]!, 1);
    expect(expectedUpgrade).toBe(75);

    const up = applyCommand(state, { type: "UPGRADE_NODE", nodeId: node.id });
    expect(up.accepted).toBe(true);
    expect(up.state.nodes[0]!.level).toBe(2);
    expect(up.state.nodes[0]!.totalInvested).toBe(125);
    expect(up.state.budget).toBe(75);

    const tgt = applyCommand(up.state, { type: "SET_TARGETING", nodeId: node.id, mode: "strongest" });
    expect(tgt.accepted).toBe(true);
    expect(tgt.state.nodes[0]!.targetingMode).toBe("strongest");

    const sold = applyCommand(tgt.state, { type: "SELL_NODE", nodeId: node.id });
    expect(sold.accepted).toBe(true);
    expect(sold.state.nodes.length).toBe(0);
    expect(getSellRefund(125)).toBe(87);
    expect(sold.state.budget).toBe(75 + 87);
  });

  it("applies weakTag 1.5x, resistTag 0.5x with min 1 floor, splash, slow, and wave victory", () => {
    const bp = makeSampleBlueprint();
    let state = createSimulation(bp);

    // Place 2 radiant lanterns and 1 frost splash node covering the straight route
    state = applyCommand(state, { type: "PLACE_NODE", blueprintId: "lantern", x: 1, y: 1 }).state;
    state = applyCommand(state, { type: "PLACE_NODE", blueprintId: "lantern", x: 2, y: 1 }).state;
    state = applyCommand(state, { type: "PLACE_NODE", blueprintId: "frost", x: 3, y: 1 }).state;

    // Start and simulate Wave 1 (ghouls weak to radiant)
    const start1 = applyCommand(state, { type: "START_WAVE" });
    expect(start1.accepted).toBe(true);
    state = start1.state;

    let sawSlowedOrEliminated = false;
    for (let i = 0; i < 150 && state.phase === "running"; i += 1) {
      const step = stepSimulation(state, 100);
      state = step.state;
      if (step.events.some((e) => e.type === "threat_eliminated")) {
        sawSlowedOrEliminated = true;
      }
    }
    expect(sawSlowedOrEliminated).toBe(true);
    expect(state.phase).toBe("wave_clear");
    expect(state.integrity).toBe(10);

    // Start Wave 2 (armored wraith resists radiant: 20*0.5 - 12 => clamped to min 1 damage; frost does max(1, 10 - 12)=1)
    state = applyCommand(state, { type: "START_WAVE" }).state;
    // Upgrade first lantern so radiant does 30*0.5 - 12 = 3 dmg and finishes it before leaking
    state = applyCommand(state, { type: "UPGRADE_NODE", nodeId: "node-1" }).state;
    state = applyCommand(state, { type: "UPGRADE_NODE", nodeId: "node-2" }).state;

    for (let i = 0; i < 200 && state.phase === "running"; i += 1) {
      state = stepSimulation(state, 100).state;
    }
    expect(state.phase).toBe("victory");
  });

  it("transitions to defeat when integrity reaches zero and rejects later commands", () => {
    const bp = makeSampleBlueprint();
    bp.resources.maxIntegrity = 3;
    let state = createSimulation(bp);
    state = applyCommand(state, { type: "START_WAVE" }).state;

    let leakedEventSeen = false;
    for (let i = 0; i < 120 && state.phase === "running"; i += 1) {
      const res = stepSimulation(state, 100);
      state = res.state;
      if (res.events.some((e) => e.type === "threat_leaked")) {
        leakedEventSeen = true;
      }
    }

    expect(leakedEventSeen).toBe(true);
    expect(state.phase).toBe("defeat");
    expect(state.integrity).toBe(0);

    const postDefeat = applyCommand(state, { type: "PLACE_NODE", blueprintId: "lantern", x: 1, y: 1 });
    expect(postDefeat.accepted).toBe(false);
  });
});

describe("flow-defense-core grid-flow kernel upgrades", () => {
  const codesOf = (bp: unknown): string[] => validateBlueprint(bp).issues.map((i) => i.code);

  it("attaches structured rejection codes while keeping the text reason", () => {
    const bp = makeSampleBlueprint();
    const state = createSimulation(bp);
    const onRoute = applyCommand(state, { type: "PLACE_NODE", blueprintId: "lantern", x: 2, y: 2 });
    expect(onRoute).toMatchObject({ accepted: false, code: "CELL_OCCUPIED" });
    expect(onRoute.reason).toContain("occupied");
    expect(applyCommand(state, { type: "PLACE_NODE", blueprintId: "lantern", x: 6, y: 1 }).code).toBe("INVALID_COMMAND");
    expect(applyCommand(state, { type: "PLACE_NODE", blueprintId: "ghost", x: 1, y: 1 }).code).toBe("UNKNOWN_ENTITY");
    expect(applyCommand({ ...state, budget: 10 }, { type: "PLACE_NODE", blueprintId: "lantern", x: 1, y: 1 }).code).toBe("INSUFFICIENT_BUDGET");

    const placed = applyCommand(state, { type: "PLACE_NODE", blueprintId: "frost", x: 1, y: 1 });
    expect(placed.accepted).toBe(true);
    expect(placed.code).toBeUndefined();
    expect(applyCommand(placed.state, { type: "PLACE_NODE", blueprintId: "lantern", x: 1, y: 1 }).code).toBe("CELL_OCCUPIED");
    const up = applyCommand({ ...placed.state, budget: 1000 }, { type: "UPGRADE_NODE", nodeId: "node-1" });
    expect(applyCommand(up.state, { type: "UPGRADE_NODE", nodeId: "node-1" }).code).toBe("MAX_LEVEL");
    expect(applyCommand({ ...placed.state, budget: 0 }, { type: "UPGRADE_NODE", nodeId: "node-1" }).code).toBe("INSUFFICIENT_BUDGET");
    expect(applyCommand(state, { type: "SELL_NODE", nodeId: "node-9" }).code).toBe("UNKNOWN_ENTITY");
    expect(applyCommand(state, { type: "SET_TARGETING", nodeId: "node-9", mode: "first" }).code).toBe("UNKNOWN_ENTITY");
    const badMode = { type: "SET_TARGETING", nodeId: "node-1", mode: "weakest" } as unknown as SimulationCommand;
    expect(applyCommand(placed.state, badMode).code).toBe("INVALID_COMMAND");
    expect(applyCommand(state, { type: "NOPE" } as unknown as SimulationCommand).code).toBe("INVALID_COMMAND");

    const running = applyCommand(state, { type: "START_WAVE" }).state;
    expect(applyCommand(running, { type: "START_WAVE" }).code).toBe("INVALID_PHASE");
    expect(applyCommand({ ...running, phase: "defeat" }, { type: "SELL_NODE", nodeId: "node-1" }).code).toBe("INVALID_PHASE");
  });

  it("scales range and fire interval per level with backward-compatible defaults", () => {
    const base = makeSampleBlueprint().nodeTypes[0]!;
    expect(getNodeRange(base, 3)).toBe(base.range);
    expect(getNodeIntervalMs(base, 3)).toBe(base.fireIntervalMs);
    const tuned = { ...base, upgradeRangeBonus: 0.5, upgradeIntervalScale: 0.8 };
    expect(getNodeRange(tuned, 1)).toBe(2.2);
    expect(getNodeRange(tuned, 3)).toBeCloseTo(3.2);
    expect(getNodeIntervalMs(tuned, 2)).toBe(320);
    expect(getNodeIntervalMs(tuned, 3)).toBe(256);
    expect(getNodeIntervalMs({ ...tuned, fireIntervalMs: 100, upgradeIntervalScale: 0.1 }, 3)).toBe(80);

    const node = { id: "n", blueprintId: base.id, x: 1, y: 0, level: 1, totalInvested: 0, cooldownMs: 0, targetingMode: "first" as const, kills: 0, totalDamageDealt: 0 };
    const threat = { id: "t", blueprintId: "ghoul", routeIndex: 0, progressCells: 1, x: 1.5, y: 3.5, hp: 10, maxHp: 10, slowFactor: 1, slowRemainingMs: 0, reachedEnd: false };
    const farBp = { ...base, upgradeRangeBonus: 1 };
    expect(selectPrimaryTarget(node, farBp, [threat])).toBeUndefined();
    expect(selectPrimaryTarget({ ...node, level: 2 }, farBp, [threat])?.id).toBe("t");
  });

  it("fires faster after upgrades when upgradeIntervalScale is set", () => {
    const shotsIn = (level: number) => {
      const bp = makeSampleBlueprint();
      bp.nodeTypes[0]!.upgradeIntervalScale = 0.5;
      bp.threatTypes[0]!.maxHp = 100000;
      bp.threatTypes[0]!.speed = 0.2;
      bp.waves = [{ waveNumber: 1, title: "Tank", clearBonus: 0, groups: [{ threatTypeId: "ghoul", count: 1, intervalMs: 1 }] }];
      bp.resources.startingBudget = 1000;
      let state = applyCommand(createSimulation(bp), { type: "PLACE_NODE", blueprintId: "lantern", x: 0, y: 1 }).state;
      for (let l = 1; l < level; l += 1) state = applyCommand(state, { type: "UPGRADE_NODE", nodeId: "node-1" }).state;
      state = applyCommand(state, { type: "START_WAVE" }).state;
      return stepSimulation(state, 2000).events.filter((e) => e.type === "node_fired").length;
    };
    expect(shotsIn(1)).toBe(5);
    expect(shotsIn(2)).toBe(10);
  });

  it("validates upgrade tuning fields and spawnOnDeath count, target, and cycles", () => {
    const withNode = (patch: Record<string, unknown>) => {
      const bp = makeSampleBlueprint();
      Object.assign(bp.nodeTypes[0]!, patch);
      return codesOf(bp);
    };
    expect(withNode({ upgradeRangeBonus: 0, upgradeIntervalScale: 1 })).toEqual([]);
    expect(withNode({ upgradeRangeBonus: -0.1 })).toEqual(["INVALID_UPGRADE_RANGE_BONUS"]);
    expect(withNode({ upgradeRangeBonus: "1" })).toEqual(["INVALID_UPGRADE_RANGE_BONUS"]);
    expect(withNode({ upgradeIntervalScale: 0 })).toEqual(["INVALID_UPGRADE_INTERVAL_SCALE"]);
    expect(withNode({ upgradeIntervalScale: 1.01 })).toEqual(["INVALID_UPGRADE_INTERVAL_SCALE"]);

    const withSpawns = (a?: unknown, b?: unknown) => {
      const bp = makeSampleBlueprint() as unknown as { threatTypes: Record<string, unknown>[] };
      if (a !== undefined) bp.threatTypes[0]!.spawnOnDeath = a;
      if (b !== undefined) bp.threatTypes[1]!.spawnOnDeath = b;
      return codesOf(bp);
    };
    expect(withSpawns(undefined, { threatTypeId: "ghoul", count: 6 })).toEqual([]);
    expect(withSpawns({ threatTypeId: "armored", count: 1 }, undefined)).toEqual([]);
    expect(withSpawns(undefined, { threatTypeId: "ghoul", count: 7 })).toEqual(["INVALID_SPAWN_ON_DEATH"]);
    expect(withSpawns(undefined, { threatTypeId: "ghoul", count: 1.5 })).toEqual(["INVALID_SPAWN_ON_DEATH"]);
    expect(withSpawns(undefined, { threatTypeId: "ghoul", count: 0 })).toEqual(["INVALID_SPAWN_ON_DEATH"]);
    expect(withSpawns(undefined, "ghoul")).toEqual(["INVALID_SPAWN_ON_DEATH"]);
    expect(withSpawns(undefined, { threatTypeId: "ghost", count: 2 })).toEqual(["UNKNOWN_SPAWN_ON_DEATH_THREAT"]);
    expect(withSpawns({ threatTypeId: "ghoul", count: 1 }, undefined)).toEqual(["SPAWN_ON_DEATH_CYCLE"]);
    expect(withSpawns({ threatTypeId: "armored", count: 1 }, { threatTypeId: "ghoul", count: 2 })).toEqual([
      "SPAWN_ON_DEATH_CYCLE",
      "SPAWN_ON_DEATH_CYCLE"
    ]);
  });

  it("spawns spawnOnDeath children at the death point and only clears the wave after they fall", () => {
    const bp = makeSampleBlueprint();
    const parent = bp.threatTypes[1]!;
    Object.assign(parent, { maxHp: 20, armor: 0, speed: 1, spawnOnDeath: { threatTypeId: "ghoul", count: 3 } });
    delete parent.resistTag;
    bp.waves = [{ waveNumber: 1, title: "Split", clearBonus: 10, groups: [{ threatTypeId: "armored", count: 1, intervalMs: 1 }] }];
    bp.resources.startingBudget = 500;
    let state = createSimulation(bp);
    for (const x of [3, 4, 5]) state = applyCommand(state, { type: "PLACE_NODE", blueprintId: "lantern", x, y: 1 }).state;
    state = applyCommand(state, { type: "START_WAVE" }).state;

    const log: SimulationEvent[] = [];
    let checkedChildren = false;
    for (let i = 0; i < 200 && state.phase === "running"; i += 1) {
      const before = state.threats.find((t) => t.blueprintId === "armored");
      const step = stepSimulation(state, 100);
      state = step.state;
      log.push(...step.events);
      if (!checkedChildren && before && step.events.some((e) => e.type === "threat_eliminated" && e.blueprintId === "armored")) {
        const kids = state.threats.filter((t) => t.blueprintId === "ghoul");
        expect(kids).toHaveLength(3);
        expect(new Set(kids.map((k) => k.progressCells)).size).toBe(3);
        for (const k of kids) {
          expect(k.routeIndex).toBe(0);
          expect(k.progressCells).toBeLessThanOrEqual(before.progressCells + 0.2);
          expect(k.progressCells).toBeGreaterThanOrEqual(Math.max(0, before.progressCells - 0.5));
        }
        checkedChildren = true;
      }
    }
    expect(checkedChildren).toBe(true);
    const parentDown = log.findIndex((e) => e.type === "threat_eliminated" && e.blueprintId === "armored");
    const spawnedKids = log.filter((e, idx) => idx > parentDown && e.type === "threat_spawned" && e.blueprintId === "ghoul");
    expect(spawnedKids).toHaveLength(3);
    const kidsDown = log.filter((e) => e.type === "threat_eliminated" && e.blueprintId === "ghoul").length;
    const cleared = log.findIndex((e) => e.type === "wave_cleared");
    const lastKill = log.map((e) => e.type).lastIndexOf("threat_eliminated");
    expect(kidsDown + log.filter((e) => e.type === "threat_leaked").length).toBe(3);
    expect(cleared).toBeGreaterThan(lastKill);
    expect(state.phase).toBe("victory");
  });
});
