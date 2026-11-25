import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  applyActionCommand,
  validateActionBlueprint,
  type ActionCommand,
  type ActionWorldBlueprint
} from "@kiroween/flow-defense-core";
import { createRenderer } from "../../apps/ddos-bastion/src/renderer";
import { buildPostmortem } from "../../apps/ddos-bastion/src/postmortem";
import {
  backingSize,
  computeCamera,
  computeViewportLayout,
  createGame,
  effectiveDpr,
  frameDt,
  zoneForX
} from "../../apps/ddos-bastion/src/game";

function loadBastionBlueprint(): ActionWorldBlueprint {
  const full = fileURLToPath(new URL("../../apps/ddos-bastion/src/blueprint.json", import.meta.url));
  return JSON.parse(readFileSync(full, "utf8")) as ActionWorldBlueprint;
}

describe("DDoS Bastion 2D side-scrolling blueprint & 3-zone level", () => {
  const bp = loadBastionBlueprint();

  it("passes strict validateActionBlueprint in side-scroll-2d mode", () => {
    const res = validateActionBlueprint(bp);
    expect(res).toMatchObject({ valid: true, issues: [] });
    expect(bp.mode).toBe("side-scroll-2d");
    expect(bp.physics.worldWidth).toBe(3600);
    expect(bp.physics.worldHeight).toBe(640);
  });

  it("defines 4 upgradable cloud skills, 4 enemy archetypes, pickups, and Boss Arena goal", () => {
    expect(bp.skills.map((s) => s.id)).toEqual(["edge_cdn", "rate_limiter", "waf_engine", "elastic_pool"]);
    expect(bp.skills.map((s) => s.kind)).toEqual(["dash_shield", "slow_nova", "pierce_beam", "homing_volley"]);
    expect(bp.enemyTypes.map((e) => e.id)).toEqual(["bot_scraper", "cache_stampede", "sqli_payload", "syn_tsunami"]);
    expect(bp.enemies.some((e) => e.enemyTypeId === "syn_tsunami")).toBe(true);
    expect(bp.pickups.length).toBeGreaterThanOrEqual(10);
    expect(bp.goal.x).toBeGreaterThan(bp.physics.worldWidth * 0.85);
  });

  it("maps X positions to the 3 cyber NOC zones cleanly", () => {
    expect(zoneForX(80, 3600).index).toBe(1);
    expect(zoneForX(1600, 3600).index).toBe(2);
    expect(zoneForX(3100, 3600).index).toBe(3);
  });
});

describe("DDoS Bastion platformer gameplay & skills", () => {
  const bp = loadBastionBlueprint();

  it("supports horizontal movement, jumping, double-jumping, and skill upgrades Lv.1->Lv.3", () => {
    const game = createGame(bp);
    expect(game.view.sim.phase).toBe("idle");
    game.startRun();
    expect(game.view.sim.phase).toBe("running");

    const startX = game.view.sim.player.x;
    game.setInput({ left: false, right: true, jumpPressed: true, jumpHeld: true });
    for (let i = 0; i < 12; i += 1) game.tick(16);
    expect(game.view.sim.player.x).toBeGreaterThan(startX);
    expect(game.view.sim.player.y).toBeLessThan(bp.spawn.y);

    // Double jump mid-air.
    game.setInput({ left: false, right: true, jumpPressed: true, jumpHeld: true });
    game.tick(16);
    expect(game.view.sim.player.jumpsUsed).toBe(2);

    // Upgrade skill 1 -> Lv.2 -> Lv.3 using budget.
    game.view.sim = { ...game.view.sim, budget: 1000 };
    expect(game.upgradeSkill(1)).toBe(true);
    expect(game.upgradeSkill("edge_cdn")).toBe(true);
    expect(game.view.sim.skills[0]!.level).toBe(3);
    expect(game.upgradeSkill(1)).toBe(false);
  });

  it("casts all 4 active skills and respects cooldowns", () => {
    const game = createGame(bp);
    game.jumpToBoss();
    expect(game.castSkill(1)).toBe(true);
    expect(game.castSkill(2)).toBe(true);
    expect(game.castSkill(3)).toBe(true);
    expect(game.castSkill(4)).toBe(true);
    expect(game.castSkill(1)).toBe(false);
    expect(game.view.sim.projectiles.length).toBeGreaterThan(0);
    const evs = game.drainEvents();
    expect(evs.filter((e) => e.type === "skill_cast")).toHaveLength(4);
  });

  it("wins when Boss is defeated and player reaches Origin Core goal, and loses on pit fall", () => {
    const game = createGame(bp);
    game.jumpToBoss();
    game.view.sim = {
      ...game.view.sim,
      enemies: game.view.sim.enemies.filter((e) => e.behavior !== "boss"),
      player: { ...game.view.sim.player, x: bp.goal.x + 10, y: bp.goal.y + 10 }
    };
    game.tick(16);
    expect(game.view.sim.phase).toBe("victory");

    const loseGame = createGame(bp);
    loseGame.startRun();
    loseGame.view.sim = {
      ...loseGame.view.sim,
      player: { ...loseGame.view.sim.player, y: bp.physics.worldHeight + 64 }
    };
    loseGame.tick(16);
    expect(loseGame.view.sim.phase).toBe("defeat");
  });

  it("resets cleanly on retry()", () => {
    const game = createGame(bp);
    game.jumpToBoss();
    game.castSkill(1);
    game.setSpeed("2x");
    game.tick(100);
    game.retry();
    expect(game.view.sim.phase).toBe("idle");
    expect(game.view.sim.elapsedMs).toBe(0);
    expect(game.view.speed).toBe("1x");
    expect(game.view.computeSpent).toBe(0);
    expect(game.view.feed).toHaveLength(0);
    expect(game.drainEvents()).toEqual([]);
  });

  it("renders active projectiles in render() and tracks computeSpent / STOMP popups / SLA %", () => {
    const game = createGame(bp);
    game.jumpToBoss();
    expect(game.view.computeSpent).toBe(0);
    expect(game.upgradeSkill("rate_limiter")).toBe(true);
    expect(game.view.computeSpent).toBeGreaterThan(0);

    game.castSkill("waf_engine");
    game.castSkill("elastic_pool");
    expect(game.view.sim.projectiles.length).toBeGreaterThan(0);

    let arcCalls = 0;
    const fillRectCalls: number[] = [];
    const ctx = new Proxy(
      {},
      {
        get(_t, key) {
          if (key === "arc") return () => { arcCalls += 1; };
          if (key === "fillRect") return (_x: number, _y: number, w: number) => fillRectCalls.push(w);
          if (key === "measureText") return (txt: string) => ({ width: txt.length * 6 });
          if (key === "createRadialGradient" || key === "createLinearGradient") return () => ({ addColorStop: () => undefined });
          if (key === "getTransform") return () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 });
          return () => undefined;
        },
        set: () => true
      }
    ) as unknown as CanvasRenderingContext2D;
    const canvas = { getContext: () => ctx, width: 0, height: 0 } as unknown as HTMLCanvasElement;
    const container = { clientWidth: 1280, clientHeight: 720 } as unknown as HTMLElement;
    const renderer = createRenderer(canvas, container);
    renderer.render(game.view, 100);
    expect(arcCalls).toBeGreaterThan(0);
    expect(fillRectCalls.some((w) => w === 44)).toBe(true);

    game.ingest([{
      type: "enemy_hit",
      enemyId: "z1-bot-1",
      blueprintId: "bot_scraper",
      damage: 25,
      damageTag: "stomp",
      effectiveness: "normal",
      x: 360,
      y: 500,
      source: "stomp"
    }]);
    expect(game.view.effects.popups.at(-1)?.text).toBe("STOMP! -25");

    const customBp = { ...bp, resources: { ...bp.resources, maxIntegrity: 200 } };
    game.view.sim = { ...game.view.sim, phase: "victory", integrity: 100 };
    const pm = buildPostmortem(game.view, customBp);
    expect(pm.slaRemaining).toContain("50%");
    expect(pm.computeInvested).toBe(game.view.computeSpent);
  });
});

describe("DDoS Bastion viewport, camera, and deterministic PBT invariants", () => {
  const bp = loadBastionBlueprint();

  it("computeViewportLayout and DPR helpers handle edge values safely", () => {
    expect(effectiveDpr(0)).toBe(1);
    expect(effectiveDpr(Number.NaN)).toBe(1);
    expect(backingSize(800, 1.5)).toBe(1200);
    expect(frameDt(1000, "1x")).toBe(250);
    expect(frameDt(1000, "2x")).toBe(500);
    expect(frameDt(16, "pause")).toBe(0);

    const vp = computeViewportLayout(1280, 720, 640);
    expect(vp.scale).toBeCloseTo(720 / 640, 8);
    expect(vp.viewHeight).toBe(640);
    expect(vp.viewWidth).toBeCloseTo(1280 / (720 / 640), 6);
  });

  it("Property: computeCamera always clamps inside world bounds", () => {
    fc.assert(
      fc.property(
        fc.double({ min: -200, max: 4000, noNaN: true }),
        fc.double({ min: -100, max: 800, noNaN: true }),
        fc.constantFrom<1 | -1>(1, -1),
        fc.integer({ min: 320, max: 2000 }),
        fc.integer({ min: 200, max: 800 }),
        (px, py, facing, vw, vh) => {
          const cam = computeCamera({ x: px, y: py, width: 34, height: 44, facing }, 3600, 640, vw, vh);
          expect(Number.isFinite(cam.x) && Number.isFinite(cam.y)).toBe(true);
          expect(cam.x).toBeGreaterThanOrEqual(0);
          expect(cam.x).toBeLessThanOrEqual(Math.max(0, 3600 - cam.viewWidth) + 1e-9);
          expect(cam.y).toBeGreaterThanOrEqual(0);
          expect(cam.y).toBeLessThanOrEqual(Math.max(0, 640 - cam.viewHeight) + 1e-9);
        }
      ),
      { numRuns: 150 }
    );
  });

  it("Property: random command & tick sequences keep action simulation finite, bounded, and deterministic", () => {
    const skillId = fc.constantFrom("edge_cdn", "rate_limiter", "waf_engine", "elastic_pool", "unknown");
    const cmdArb: fc.Arbitrary<ActionCommand> = fc.oneof(
      fc.constant<ActionCommand>({ type: "START_RUN" }),
      fc.constant<ActionCommand>({ type: "JUMP_TO_BOSS" }),
      fc.record({
        type: fc.constant("SET_INPUT" as const),
        input: fc.record({
          left: fc.boolean(),
          right: fc.boolean(),
          jumpPressed: fc.boolean(),
          jumpHeld: fc.boolean()
        })
      }),
      fc.record({ type: fc.constant("CAST_SKILL" as const), skillId }),
      fc.record({ type: fc.constant("UPGRADE_SKILL" as const), skillId })
    );

    const opArb = fc.oneof(
      cmdArb.map((cmd) => ({ k: "cmd" as const, cmd })),
      fc.integer({ min: 0, max: 200 }).map((dt) => ({ k: "tick" as const, dt }))
    );

    fc.assert(
      fc.property(fc.array(opArb, { minLength: 1, maxLength: 80 }), (ops) => {
        const g1 = createGame(bp);
        const g2 = createGame(bp);
        for (const op of ops) {
          if (op.k === "cmd") {
            const before = g1.view.sim;
            const expected = applyActionCommand(before, op.cmd);
            const ok1 = g1.dispatch(op.cmd);
            const ok2 = g2.dispatch(op.cmd);
            expect(ok1).toBe(expected.accepted);
            expect(ok2).toBe(ok1);
            if (!ok1) expect(g1.view.sim).toBe(before);
          } else {
            g1.tick(op.dt);
            g2.tick(op.dt);
          }
          const s = g1.view.sim;
          expect(Number.isFinite(s.budget) && s.budget >= 0).toBe(true);
          expect(Number.isFinite(s.integrity) && s.integrity >= 0 && s.integrity <= bp.resources.maxIntegrity).toBe(true);
          expect(Number.isFinite(s.player.x) && Number.isFinite(s.player.y)).toBe(true);
        }
        expect(g1.view.sim).toEqual(g2.view.sim);
      }),
      { numRuns: 80 }
    );
  });
});
