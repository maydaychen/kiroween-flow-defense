import { describe, expect, it } from "vitest";
import {
  applyCommand,
  createSimulation,
  getSellRefund,
  getUpgradeCost,
  stepSimulation,
  validateBlueprint,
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
