import { describe, expect, it } from "vitest";
import fc from "fast-check";
import { applyCommand } from "@kiroween/flow-defense-core";
import type { GridPoint, SimulationCommand, SimulationEvent, SimulationPhase, TargetingMode } from "@kiroween/flow-defense-core";
import { loadBlueprint } from "./apps";
import { loadAll, type GameModule } from "./games";

const RUNS = { numRuns: 120 };
const loaded = await loadAll();

type Game = ReturnType<GameModule["createGame"]>;

function firstFreeCell(mod: GameModule, game: Game, skip = 0): GridPoint {
  const { width, height } = game.view.sim.blueprint.map;
  let n = 0;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if (mod.isFreeCell(game.view.sim, { x, y }) && n++ >= skip) return { x, y };
    }
  }
  throw new Error("no free cell");
}

function place(mod: GameModule, game: Game, index: number, skip = 0): GridPoint {
  const cell = firstFreeCell(mod, game, skip);
  game.armBuild(index);
  game.pointerDown(cell);
  game.pointerUp(cell);
  return cell;
}

describe.each(loaded.map((l) => [l.entry.app.slug, l] as const))("%s game logic", (_slug, { entry, mod }) => {
  const blueprint = loadBlueprint(entry.app);
  const cols = blueprint.map.width;
  const rows = blueprint.map.height;
  const typeIds = blueprint.nodeTypes.map((n) => n.id);

  it("keeps nodeNames after a sale and falls back to the raw id", () => {
    const game = mod.createGame(blueprint);
    place(mod, game, 1);
    const node = game.view.sim.nodes[0]!;
    expect(game.view.nodeNames.get(node.id)?.name).toBe(blueprint.nodeTypes[0]!.name);
    game.pointerDown({ x: node.x, y: node.y });
    game.pointerUp({ x: node.x, y: node.y });
    game.sellSelected();
    expect(game.view.sim.nodes).toHaveLength(0);
    expect(game.view.nodeNames.get(node.id)?.name).toBe(blueprint.nodeTypes[0]!.name);
    expect(game.view.feed.at(-1)?.text).toContain(blueprint.nodeTypes[0]!.name);
    game.ingest([{ type: "node_sold", nodeId: "ghost-9", refund: 3 }]);
    expect(game.view.feed.at(-1)?.text).toContain("ghost-9");
    expect(() => game.ingest([{ type: "node_fired", nodeId: "ghost-9", targetId: "t", targetX: 1, targetY: 1, damage: 1, damageTag: "x" }])).not.toThrow();
  });

  it("retains lastSeen after a threat leaves and positions the reward popup", () => {
    const game = mod.createGame(blueprint);
    game.startWave();
    let id: string | undefined;
    for (let i = 0; i < 4000 && game.view.sim.phase === "running"; i += 1) {
      game.tick(50);
      id ??= game.view.sim.threats[0]?.id;
      if (id && !game.view.sim.threats.some((t) => t.id === id)) break;
    }
    expect(id).toBeDefined();
    const pos = game.view.lastSeen.get(id!);
    expect(pos).toBeDefined();
    const before = game.view.feed.length;
    game.ingest([{ type: "threat_eliminated", threatId: id!, blueprintId: "x", reward: 12, byNodeId: "n" }]);
    expect(game.view.effects.popups.at(-1)).toMatchObject({ x: pos!.x, y: pos!.y, reward: 12 });
    game.ingest([{ type: "threat_eliminated", threatId: "never-seen", blueprintId: "x", reward: 5, byNodeId: "n" }]);
    expect(game.view.effects.popups).toHaveLength(1);
    // Kills are tallied per wave instead of one Chronicle line per undead.
    expect(game.view.feed.length).toBe(before);
    expect(game.view.tally).toMatchObject({ reward: 17 });
  });

  it("retry() resets every field", () => {
    const game = mod.createGame(blueprint);
    place(mod, game, 1);
    game.hover({ x: 0, y: 0 });
    game.setSpeed("2x");
    game.startWave();
    for (let i = 0; i < 20; i += 1) game.tick(100);
    game.dispatch({ type: "UPGRADE_NODE", nodeId: "missing" });
    game.retry();
    const v = game.view;
    expect(v.sim.phase).toBe("idle");
    expect(v.sim.nodes).toHaveLength(0);
    expect(v.sim.budget).toBe(blueprint.resources.startingBudget);
    expect(v.sim.integrity).toBe(blueprint.resources.maxIntegrity);
    expect([v.speed, v.buildId, v.selectedNodeId, v.hover, v.toast]).toEqual(["1x", null, null, null, null]);
    expect(v.feed).toHaveLength(0);
    expect(v.effects).toEqual({ beams: [], rings: [], popups: [], leakFlashUntilMs: 0 });
    expect([v.nodeNames.size, v.lastSeen.size, v.wavesCleared, v.eliminated]).toEqual([0, 0, 0, 0]);
    expect([v.effectsClockMs, v.animClockMs]).toEqual([0, 0]);
    expect(game.drainEvents()).toEqual([]);
  });

  it("pointerCancel clears hover and pending click and dispatches nothing", () => {
    const game = mod.createGame(blueprint);
    game.armBuild(1);
    const cell = firstFreeCell(mod, game);
    const sim = game.view.sim;
    game.hover(cell);
    game.pointerDown(cell);
    game.pointerCancel();
    game.pointerUp(cell);
    expect(game.view.hover).toBeNull();
    expect(game.view.sim).toBe(sim);
    expect(game.view.feed).toHaveLength(0);
    expect(game.view.buildId).toBe(typeIds[0]);
  });

  it("ignores an out-of-range build index and clears on Escape", () => {
    const game = mod.createGame(blueprint);
    place(mod, game, 2);
    const node = game.view.sim.nodes[0]!;
    game.pointerDown({ x: node.x, y: node.y });
    game.pointerUp({ x: node.x, y: node.y });
    const sim = game.view.sim;
    for (const bad of [0, -1, typeIds.length + 1, 99, 1.5]) game.armBuild(bad);
    expect(game.view.buildId).toBe(typeIds[1]);
    expect(game.view.selectedNodeId).toBe(node.id);
    expect(game.view.sim).toBe(sim);
    game.clearSelection();
    expect([game.view.buildId, game.view.selectedNodeId]).toEqual([null, null]);
  });

  /* ---------- generators ---------- */

  const cell = fc.option(fc.record({ x: fc.integer({ min: 0, max: cols - 1 }), y: fc.integer({ min: 0, max: rows - 1 }) }), { nil: null });
  const mode = fc.constantFrom<TargetingMode>("first", "strongest", "closest");
  const command: fc.Arbitrary<SimulationCommand> = fc.oneof(
    fc.constant<SimulationCommand>({ type: "START_WAVE" }),
    fc.record({
      type: fc.constant("PLACE_NODE" as const),
      blueprintId: fc.constantFrom(...typeIds, "bogus"),
      x: fc.integer({ min: -2, max: cols + 2 }),
      y: fc.integer({ min: -2, max: rows + 2 })
    }),
    fc.record({ type: fc.constant("UPGRADE_NODE" as const), nodeId: fc.constantFrom("node-1", "node-2", "bogus") }),
    fc.record({ type: fc.constant("SELL_NODE" as const), nodeId: fc.constantFrom("node-1", "node-2", "bogus") }),
    fc.record({ type: fc.constant("SET_TARGETING" as const), nodeId: fc.constantFrom("node-1", "bogus"), mode })
  );
  type Op =
    | { k: "dispatch"; cmd: SimulationCommand }
    | { k: "tick"; dt: number }
    | { k: "arm"; i: number }
    | { k: "down" | "up" | "hover" | "click"; cell: GridPoint | null }
    | { k: "cancel" | "clear" | "start" | "upgrade" | "sell" }
    | { k: "target"; mode: TargetingMode };
  // Cells of the two nodes that Property 7 pre-places, so clicks often hit a node.
  const seedGame = mod.createGame(blueprint);
  const nodeCells = [place(mod, seedGame, 1), place(mod, seedGame, 2, 3)];
  const clickCell = fc.oneof({ weight: 1, arbitrary: cell }, { weight: 2, arbitrary: fc.constantFrom<GridPoint | null>(...nodeCells) });
  const op: fc.Arbitrary<Op> = fc.oneof(
    command.map((cmd) => ({ k: "dispatch" as const, cmd })),
    fc.integer({ min: 0, max: 1000 }).map((dt) => ({ k: "tick" as const, dt })),
    fc.integer({ min: -1, max: 6 }).map((i) => ({ k: "arm" as const, i })),
    fc.record({ k: fc.constantFrom("down" as const, "up" as const, "hover" as const), cell }),
    clickCell.map((c) => ({ k: "click" as const, cell: c })),
    fc.constantFrom("cancel" as const, "clear" as const, "start" as const, "upgrade" as const, "sell" as const).map((k) => ({ k })),
    mode.map((m) => ({ k: "target" as const, mode: m }))
  );
  function apply(game: Game, o: Op): void {
    switch (o.k) {
      case "dispatch": game.dispatch(o.cmd); break;
      case "tick": game.tick(o.dt); break;
      case "arm": game.armBuild(o.i); break;
      case "down": game.pointerDown(o.cell); break;
      case "up": game.pointerUp(o.cell); break;
      case "hover": game.hover(o.cell); break;
      case "click": game.pointerDown(o.cell); game.pointerUp(o.cell); break;
      case "cancel": game.pointerCancel(); break;
      case "clear": game.clearSelection(); break;
      case "start": game.startWave(); break;
      case "upgrade": game.upgradeSelected(); break;
      case "sell": game.sellSelected(); break;
      case "target": game.setTargeting(o.mode); break;
    }
  }

  // Feature: flow-defense-apps-completion, Property 2: Rejected dispatch changes nothing
  it("Property 2: Rejected dispatch changes nothing", () => {
    fc.assert(
      fc.property(fc.array(op, { minLength: 1, maxLength: 100 }), (ops) => {
        const game = mod.createGame(blueprint);
        for (const o of ops) {
          if (o.k !== "dispatch") {
            apply(game, o);
            continue;
          }
          const { sim, buildId, selectedNodeId } = game.view;
          const expected = applyCommand(sim, o.cmd);
          const ok = game.dispatch(o.cmd);
          expect(ok).toBe(expected.accepted);
          if (!ok) {
            expect(game.view.sim).toBe(sim);
            expect(game.view.buildId).toBe(buildId);
            expect(game.view.selectedNodeId).toBe(selectedNodeId);
            const text = mod.rejectionText(o.cmd, expected.code, sim, blueprint.resources.budgetLabel);
            expect(game.view.feed.at(-1)?.text).toBe(text);
            expect(text).not.toMatch(/node-|threat-|'/);
            expect(game.view.lastRejection).toBe(expected.code ?? null);
          }
        }
      }),
      RUNS
    );
  });

  // Feature: flow-defense-apps-completion, Property 3: Frame scheduler
  it("Property 3: Frame scheduler", () => {
    const phases: SimulationPhase[] = ["idle", "running", "wave_clear", "victory", "defeat"];
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 2000 }),
        fc.constantFrom<"1x" | "2x" | "pause">("1x", "2x", "pause"),
        fc.constantFrom(...phases),
        (delta, speed, phase) => {
          const game = mod.createGame(blueprint);
          if (phase === "running") game.startWave();
          else if (phase !== "idle") game.view.sim = { ...game.view.sim, phase };
          game.setSpeed(speed);
          const before = game.view.sim;
          game.tick(delta);
          if (phase === "running" && speed !== "pause") {
            const factor = speed === "2x" ? 2 : 1;
            expect(game.view.sim.totalElapsedMs).toBeCloseTo(before.totalElapsedMs + Math.min(delta, 250) * factor, 6);
          } else {
            expect(game.view.sim).toBe(before);
          }
        }
      ),
      RUNS
    );
  });

  // Feature: flow-defense-apps-completion, Property 6: Event feed bound and content
  it("Property 6: Event feed bound and content", () => {
    const nodeId = fc.constantFrom("node-1", "node-2", "ghost");
    const bpId = fc.constantFrom(...typeIds, "unknown");
    const threatId = fc.constantFrom("threat-1", "threat-2", "threat-3");
    const threatBp = fc.constantFrom(...blueprint.threatTypes.map((t) => t.id), "unknown");
    const n = fc.integer({ min: 0, max: 500 });
    const rec = <T extends string>(type: T, fields: Record<string, fc.Arbitrary<unknown>>) =>
      fc.record({ type: fc.constant(type), ...fields }) as unknown as fc.Arbitrary<SimulationEvent>;
    const event = fc.oneof(
      rec("wave_started", { waveNumber: n, title: fc.string() }),
      rec("node_placed", { nodeId, blueprintId: bpId, x: n, y: n, cost: n }),
      rec("node_upgraded", { nodeId, level: n, cost: n }),
      rec("node_sold", { nodeId, refund: n }),
      rec("threat_spawned", { threatId, blueprintId: threatBp, routeIndex: n }),
      rec("node_fired", { nodeId, targetId: threatId, targetX: n, targetY: n, damage: n, damageTag: fc.string() }),
      rec("threat_eliminated", { threatId, blueprintId: threatBp, reward: n, byNodeId: nodeId }),
      rec("threat_leaked", { threatId, blueprintId: threatBp, integrityLoss: n }),
      rec("wave_cleared", { waveNumber: n, bonus: n }),
      rec("victory", { totalWaves: n }),
      rec("defeat", { waveNumber: n })
    );
    // threat_eliminated is tallied into the wave_cleared / defeat summary line instead of its own line.
    const worthy = new Set(["wave_started", "node_placed", "node_upgraded", "node_sold", "threat_leaked", "wave_cleared", "victory", "defeat"]);
    fc.assert(
      fc.property(fc.array(event, { minLength: 1, maxLength: 130 }), (events) => {
        const batch = mod.createGame(blueprint);
        batch.ingest(events);
        const single = mod.createGame(blueprint);
        let count = 0;
        for (const e of events) {
          const prevLen = single.view.feed.length;
          single.ingest([e]);
          if (!worthy.has(e.type)) {
            expect(single.view.feed.length).toBe(prevLen);
            continue;
          }
          count += 1;
          expect(single.view.feed.length).toBe(Math.min(50, prevLen + 1));
          const text = single.view.feed.at(-1)!.text;
          const key =
            "nodeId" in e ? (single.view.nodeNames.get(e.nodeId)?.name ?? e.nodeId)
            : e.type === "threat_leaked" ? (blueprint.threatTypes.find((t) => t.id === e.blueprintId)?.name ?? e.blueprintId)
            : e.type === "victory" ? String(e.totalWaves)
            : String("waveNumber" in e ? e.waveNumber : "");
          expect(text).toContain(key);
        }
        expect(batch.view.feed.length).toBe(Math.min(50, count));
        expect(batch.view.feed.map((l) => l.text)).toEqual(single.view.feed.map((l) => l.text));
        expect(batch.drainEvents()).toHaveLength(events.length);
      }),
      RUNS
    );
  });

  // Feature: flow-defense-apps-completion, Property 7: Node click selects without disarming
  it("Property 7: Node click selects without disarming", () => {
    fc.assert(
      fc.property(fc.array(op, { minLength: 1, maxLength: 100 }), (ops) => {
        const game = mod.createGame(blueprint);
        place(mod, game, 1);
        place(mod, game, 2, 3);
        let pending: GridPoint | null = null;
        for (const o of ops) {
          if (o.k !== "up" && o.k !== "click") {
            if (o.k === "down") pending = o.cell;
            if (o.k === "cancel") pending = null;
            apply(game, o);
            continue;
          }
          if (o.k === "click") {
            game.pointerDown(o.cell);
            pending = o.cell;
          }
          const down: GridPoint | null = pending;
          pending = null;
          const { sim, buildId, selectedNodeId, feed } = game.view;
          const feedLen = feed.length;
          game.pointerUp(o.cell);
          const acts = o.cell !== null && down !== null && down.x === o.cell.x && down.y === o.cell.y;
          const node = acts ? sim.nodes.find((nn) => nn.x === o.cell!.x && nn.y === o.cell!.y) : undefined;
          if (node) {
            expect(game.view.selectedNodeId).toBe(node.id);
            expect(game.view.buildId).toBe(buildId);
            expect(game.view.sim).toBe(sim);
            expect(game.view.feed.length).toBe(feedLen);
          } else if (acts && buildId) {
            expect(game.view.buildId).toBe(buildId);
          } else if (acts) {
            expect(game.view.selectedNodeId).toBeNull();
          } else {
            expect(game.view.sim).toBe(sim);
            expect(game.view.buildId).toBe(buildId);
            expect(game.view.selectedNodeId).toBe(selectedNodeId);
          }
        }
      }),
      RUNS
    );
  });
});
