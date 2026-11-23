import { describe, expect, it } from "vitest";
import fc from "fast-check";
import { applyCommand, createSimulation, stepSimulation } from "@kiroween/flow-defense-core";
import type {
  SimulationCommand,
  SimulationEvent,
  SimulationState,
  WorldBlueprint
} from "@kiroween/flow-defense-core";
import { APPS, loadBlueprint } from "./apps";
import type { AppEntry } from "./apps";
import { TIME_LIMIT_MS, playDefeat, playVictory, sendStrict } from "./scripts";

describe.each(APPS)("smoke: $slug", (app: AppEntry) => {
  const blueprint = loadBlueprint(app);

  it("wins with accepted commands, upgrades, and 5 waves", () => {
    const result = playVictory(blueprint, app.priority);
    expect(result.commands.filter((c) => c.type === "PLACE_NODE").length).toBeGreaterThan(0);
    expect(result.commands.filter((c) => c.type === "UPGRADE_NODE").length).toBeGreaterThan(0);
    expect(result.commands.filter((c) => c.type === "START_WAVE")).toHaveLength(5);
    expect(result.state.phase).toBe("victory");
    expect(result.state.integrity).toBeGreaterThan(0);
    expect(result.state.totalElapsedMs).toBeLessThanOrEqual(TIME_LIMIT_MS);
  });

  it("loses when nothing is built", () => {
    const result = playDefeat(blueprint);
    expect(result.commands.some((c) => c.type === "PLACE_NODE")).toBe(false);
    expect(result.state.phase).toBe("defeat");
    expect(result.state.integrity).toBe(0);
    expect(result.state.totalElapsedMs).toBeLessThanOrEqual(TIME_LIMIT_MS);
  });

  it("fails with index, command type, and reason when a command is rejected", () => {
    const state = createSimulation(blueprint);
    const route = state.expandedRoutes[0]![0]!;
    const cmd: SimulationCommand = {
      type: "PLACE_NODE",
      blueprintId: blueprint.nodeTypes[0]!.id,
      x: route.x,
      y: route.y
    };
    expect(() => sendStrict(state, cmd, 3)).toThrowError(/command #3 PLACE_NODE rejected: .*occupied/);
  });

  it("replays deterministically", () => {
    const a = playVictory(blueprint, app.priority);
    const b = playVictory(blueprint, app.priority);
    expect(b.state).toEqual(a.state);
    expect(b.events).toEqual(a.events);
  });

  it("keeps budget, integrity, and score in bounds after every step", () => {
    for (const result of [playVictory(blueprint, app.priority), playDefeat(blueprint)]) {
      expect(result.samples.length).toBeGreaterThan(0);
      for (const s of result.samples) {
        expect(Number.isFinite(s.budget) && Number.isFinite(s.integrity) && Number.isFinite(s.score)).toBe(true);
        expect(s.budget).toBeGreaterThanOrEqual(0);
        expect(s.integrity).toBeGreaterThanOrEqual(0);
        expect(s.integrity).toBeLessThanOrEqual(blueprint.resources.maxIntegrity);
      }
    }
  });

  it("ends routes on the expected unique cells", () => {
    const seen = new Map<string, { x: number; y: number }>();
    for (const route of createSimulation(blueprint).expandedRoutes) {
      const last = route[route.length - 1]!;
      seen.set(`${last.x},${last.y}`, { x: last.x, y: last.y });
    }
    expect([...seen.values()]).toEqual(app.routeEnds);
  });
});

type Op = { kind: "cmd"; cmd: SimulationCommand } | { kind: "step"; dtMs: number };

function opArbitrary(bp: WorldBlueprint): fc.Arbitrary<Op> {
  const coord = fc.oneof(fc.integer({ min: -3, max: 16 }), fc.double({ min: -3, max: 16, noNaN: false }));
  const typeId = fc.oneof(fc.constantFrom(...bp.nodeTypes.map((n) => n.id)), fc.constant("unknown_type"));
  const nodeId = fc.oneof(
    fc.integer({ min: 1, max: 12 }).map((n) => `node-${n}`),
    fc.constant("missing-node")
  );
  const cmds: fc.Arbitrary<SimulationCommand>[] = [
    fc.constant<SimulationCommand>({ type: "START_WAVE" }),
    fc.record({ type: fc.constant("PLACE_NODE" as const), blueprintId: typeId, x: coord, y: coord }),
    fc.record({ type: fc.constant("UPGRADE_NODE" as const), nodeId }),
    fc.record({ type: fc.constant("SELL_NODE" as const), nodeId }),
    fc.record({
      type: fc.constant("SET_TARGETING" as const),
      nodeId,
      mode: fc.constantFrom("first" as const, "strongest" as const, "closest" as const)
    })
  ];
  const cmd = fc.oneof(...cmds);
  return fc.oneof(
    cmd.map((c): Op => ({ kind: "cmd", cmd: c })),
    fc.integer({ min: 0, max: 1000 }).map((dtMs): Op => ({ kind: "step", dtMs }))
  );
}

function runOps(bp: WorldBlueprint, ops: Op[]): { state: SimulationState; events: SimulationEvent[]; ok: boolean } {
  let state = createSimulation(bp);
  const events: SimulationEvent[] = [];
  let ok = true;
  for (const op of ops) {
    if (op.kind === "cmd") {
      const r = applyCommand(state, op.cmd);
      state = r.state;
      events.push(...r.events);
    } else {
      const r = stepSimulation(state, op.dtMs);
      state = r.state;
      events.push(...r.events);
    }
    const finite = [state.budget, state.integrity, state.score].every(Number.isFinite);
    if (!finite || state.budget < 0 || state.integrity < 0 || state.integrity > bp.resources.maxIntegrity) {
      ok = false;
    }
  }
  return { state, events, ok };
}

describe.each(APPS)("property: $slug", (app: AppEntry) => {
  const blueprint = loadBlueprint(app);

  // Feature: flow-defense-apps-completion, Property 1: Deterministic, bounded runs
  it("Property 1: Deterministic, bounded runs", () => {
    fc.assert(
      fc.property(fc.array(opArbitrary(blueprint), { minLength: 1, maxLength: 200 }), (ops) => {
        const first = runOps(blueprint, ops);
        const second = runOps(blueprint, ops);
        expect(first.ok).toBe(true);
        expect(second.state).toEqual(first.state);
        expect(second.events).toEqual(first.events);
      }),
      { numRuns: 100 }
    );
  });
});
