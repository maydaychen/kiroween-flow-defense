import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  applyCommand,
  createSimulation,
  getSellRefund,
  stepSimulation,
  validateBlueprint,
  type SimulationCommand,
  type WorldBlueprint
} from "../src/index.js";

function arbValidBlueprint(): fc.Arbitrary<WorldBlueprint> {
  return fc
    .record({
      width: fc.integer({ min: 6, max: 14 }),
      height: fc.integer({ min: 5, max: 10 }),
      startingBudget: fc.integer({ min: 80, max: 600 }),
      maxIntegrity: fc.integer({ min: 1, max: 30 }),
      nodeCost: fc.integer({ min: 20, max: 80 }),
      nodeDamage: fc.integer({ min: 5, max: 40 }),
      threatHp: fc.integer({ min: 15, max: 80 }),
      threatSpeed: fc.double({ min: 0.6, max: 3.5, noNaN: true }),
      threatCount: fc.integer({ min: 1, max: 6 }),
      intervalMs: fc.integer({ min: 100, max: 800 })
    })
    .map((cfg) => {
      const midY = Math.floor(cfg.height / 2);
      return {
        id: "pbt-world",
        title: "PBT Generated World",
        domain: "gothic-td",
        resources: {
          budgetLabel: "Gold",
          integrityLabel: "Core",
          startingBudget: cfg.startingBudget,
          maxIntegrity: cfg.maxIntegrity
        },
        map: {
          width: cfg.width,
          height: cfg.height,
          routes: [
            [
              { x: 0, y: midY },
              { x: cfg.width - 1, y: midY }
            ]
          ],
          blockedCells: [{ x: 1, y: 0 }]
        },
        nodeTypes: [
          {
            id: "tower-a",
            name: "Sentry",
            role: "dps",
            cost: cfg.nodeCost,
            range: 2.6,
            fireIntervalMs: 350,
            damage: cfg.nodeDamage,
            damageTag: "kinetic",
            slowFactor: 0.7,
            slowDurationMs: 500,
            splashRadius: 1.0,
            maxLevel: 3,
            upgradeCostScale: 1.5,
            upgradeDamageScale: 1.4
          }
        ],
        threatTypes: [
          {
            id: "mob-a",
            name: "Crawler",
            maxHp: cfg.threatHp,
            speed: cfg.threatSpeed,
            reward: 10,
            integrityLoss: 2,
            armor: 1,
            weakTag: "kinetic"
          }
        ],
        waves: [
          {
            waveNumber: 1,
            title: "Wave One",
            clearBonus: 30,
            groups: [{ threatTypeId: "mob-a", count: cfg.threatCount, intervalMs: cfg.intervalMs }]
          }
        ]
      };
    });
}

describe("flow-defense-core property-based invariants", () => {
  it("keeps budget >= 0, integrity in [0, max], and sell refund <= invested across random scripts", () => {
    const stepOpArb = fc.oneof(
      fc.record({
        kind: fc.constant("cmd" as const),
        cmd: fc.oneof(
          fc.constant<SimulationCommand>({ type: "START_WAVE" }),
          fc.record({
            type: fc.constant("PLACE_NODE" as const),
            blueprintId: fc.constant("tower-a"),
            x: fc.integer({ min: -1, max: 14 }),
            y: fc.integer({ min: -1, max: 10 })
          }),
          fc.integer({ min: 1, max: 8 }).map<SimulationCommand>((id) => ({
            type: "UPGRADE_NODE",
            nodeId: `node-${id}`
          })),
          fc.integer({ min: 1, max: 8 }).map<SimulationCommand>((id) => ({
            type: "SELL_NODE",
            nodeId: `node-${id}`
          })),
          fc
            .tuple(
              fc.integer({ min: 1, max: 8 }),
              fc.constantFrom("first" as const, "strongest" as const, "closest" as const)
            )
            .map<SimulationCommand>(([id, mode]) => ({
              type: "SET_TARGETING",
              nodeId: `node-${id}`,
              mode
            }))
        )
      }),
      fc.record({
        kind: fc.constant("tick" as const),
        dtMs: fc.integer({ min: 0, max: 1500 })
      })
    );

    fc.assert(
      fc.property(arbValidBlueprint(), fc.array(stepOpArb, { minLength: 1, maxLength: 50 }), (bp, ops) => {
        let state = createSimulation(bp);
        for (const op of ops) {
          if (op.kind === "cmd") {
            const snapshotBudget = state.budget;
            const res = applyCommand(state, op.cmd);
            // Input state must remain untouched
            expect(state.budget).toBe(snapshotBudget);
            if (op.cmd.type === "SELL_NODE" && res.accepted) {
              const soldNodeId = op.cmd.nodeId;
              const soldEvt = res.events.find((e) => e.type === "node_sold");
              const prevNode = state.nodes.find((n) => n.id === soldNodeId);
              expect(soldEvt).toBeDefined();
              expect(prevNode).toBeDefined();
              if (soldEvt?.type === "node_sold" && prevNode) {
                expect(soldEvt.refund).toBe(getSellRefund(prevNode.totalInvested));
                expect(soldEvt.refund).toBeLessThanOrEqual(prevNode.totalInvested);
              }
            }
            state = res.state;
          } else {
            state = stepSimulation(state, op.dtMs).state;
          }

          expect(state.budget).toBeGreaterThanOrEqual(0);
          expect(state.integrity).toBeGreaterThanOrEqual(0);
          expect(state.integrity).toBeLessThanOrEqual(bp.resources.maxIntegrity);
        }
      }),
      { numRuns: 200 }
    );
  });

  it("never places nodes on out-of-bounds, route, blocked, or duplicate coordinates", () => {
    const coordArb = fc.array(
      fc.record({
        x: fc.integer({ min: -3, max: 18 }),
        y: fc.integer({ min: -3, max: 14 })
      }),
      { minLength: 5, maxLength: 40 }
    );

    fc.assert(
      fc.property(arbValidBlueprint(), coordArb, (bp, coords) => {
        let state = createSimulation(bp);
        for (const { x, y } of coords) {
          const res = applyCommand(state, { type: "PLACE_NODE", blueprintId: "tower-a", x, y });
          state = res.state;
        }

        const seen = new Set<string>();
        for (const node of state.nodes) {
          const key = `${node.x},${node.y}`;
          expect(node.x).toBeGreaterThanOrEqual(0);
          expect(node.x).toBeLessThan(bp.map.width);
          expect(node.y).toBeGreaterThanOrEqual(0);
          expect(node.y).toBeLessThan(bp.map.height);
          expect(state.occupiedCells.has(key)).toBe(false);
          expect(seen.has(key)).toBe(false);
          seen.add(key);
        }
      }),
      { numRuns: 200 }
    );
  });

  it("terminates any unopposed wave in finite time without stalling", () => {
    fc.assert(
      fc.property(arbValidBlueprint(), (bp) => {
        let state = createSimulation(bp);
        state = applyCommand(state, { type: "START_WAVE" }).state;
        expect(state.phase).toBe("running");

        for (let i = 0; i < 600 && state.phase === "running"; i += 1) {
          state = stepSimulation(state, 200).state;
        }

        expect(["defeat", "wave_clear", "victory"]).toContain(state.phase);
      }),
      { numRuns: 200 }
    );
  });

  it("maintains finite coordinates under arbitrary non-negative tick spikes up to 5000ms", () => {
    const dtArb = fc.array(fc.integer({ min: 0, max: 5000 }), { minLength: 1, maxLength: 30 });

    fc.assert(
      fc.property(arbValidBlueprint(), dtArb, (bp, deltas) => {
        let state = createSimulation(bp);
        state = applyCommand(state, { type: "PLACE_NODE", blueprintId: "tower-a", x: 2, y: 1 }).state;
        state = applyCommand(state, { type: "START_WAVE" }).state;

        for (const dt of deltas) {
          state = stepSimulation(state, dt).state;
          for (const threat of state.threats) {
            expect(Number.isFinite(threat.x)).toBe(true);
            expect(Number.isFinite(threat.y)).toBe(true);
            expect(threat.progressCells).toBeGreaterThanOrEqual(0);
          }
          for (const node of state.nodes) {
            expect(Number.isFinite(node.cooldownMs)).toBe(true);
            expect(node.cooldownMs).toBeGreaterThanOrEqual(0);
          }
        }
      }),
      { numRuns: 200 }
    );
  });

  it("rejects malformed blueprints with structured issues on diagonal paths, bad bounds, or dangling refs", () => {
    const defectKindArb = fc.constantFrom(
      "diagonal_route",
      "oob_waypoint",
      "negative_cost",
      "dangling_threat",
      "bad_route_index"
    );

    fc.assert(
      fc.property(arbValidBlueprint(), defectKindArb, (bp, defect) => {
        const mutated: WorldBlueprint = structuredClone(bp);
        if (defect === "diagonal_route") {
          mutated.map.routes = [[{ x: 0, y: 0 }, { x: 2, y: 2 }]];
        } else if (defect === "oob_waypoint") {
          mutated.map.routes = [[{ x: 0, y: 0 }, { x: mutated.map.width + 1, y: 0 }]];
        } else if (defect === "negative_cost") {
          mutated.nodeTypes[0]!.cost = -10;
        } else if (defect === "dangling_threat") {
          mutated.waves[0]!.groups[0]!.threatTypeId = "non-existent";
        } else {
          mutated.waves[0]!.groups[0]!.routeIndex = 99;
        }

        const result = validateBlueprint(mutated);
        expect(result.valid).toBe(false);
        expect(result.issues.length).toBeGreaterThan(0);
        for (const issue of result.issues) {
          expect(issue.code.length).toBeGreaterThan(0);
          expect(issue.message.length).toBeGreaterThan(0);
        }
      }),
      { numRuns: 200 }
    );
  });
});
