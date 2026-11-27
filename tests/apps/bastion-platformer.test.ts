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
import { RETRY_GUARD_MS, createRetryGuard, handleSkillKey } from "../../apps/ddos-bastion/src/controls";
import { createRenderer } from "../../apps/ddos-bastion/src/renderer";
import { buildPostmortem } from "../../apps/ddos-bastion/src/postmortem";
import {
  CAMERA_DEADZONE_LEFT,
  CAMERA_DEADZONE_RIGHT,
  CAMERA_INITIAL_ANCHOR,
  backingSize,
  cacheDpr,
  cameraAlpha,
  computeCamera,
  computeViewportLayout,
  createGame,
  effectiveDpr,
  frameDt,
  zoneForX
} from "../../apps/ddos-bastion/src/game";
import { PLAYTHROUGH_CAP_MS, playBastionLevel } from "./bastion-playthrough";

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
    // A pit fall with full SLA costs pitFallDamage (default 25) and respawns at the last safe point.
    expect(loseGame.view.sim.phase).toBe("running");
    expect(loseGame.view.sim.integrity).toBe(bp.resources.maxIntegrity - (bp.physics.pitFallDamage ?? 25));

    loseGame.view.sim = {
      ...loseGame.view.sim,
      integrity: 10,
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
    expect(effectiveDpr(1.5)).toBe(1.5);
    expect(effectiveDpr(3)).toBe(3);
    expect(backingSize(800, 3)).toBe(2400);
    expect(cacheDpr(3)).toBe(2);
    expect(cacheDpr(1.5)).toBe(1.5);
    expect(cacheDpr(0)).toBe(1);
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

  it("computeCamera holds steady on direction flips within deadzone, follows past edges, and damps frame-rate-independently", () => {
    const vw = 1000;
    const prevX = 1000;
    const insideCenterX = prevX + vw * ((CAMERA_DEADZONE_LEFT + CAMERA_DEADZONE_RIGHT) / 2);
    const px = insideCenterX - 17;

    // 1. Turning around inside the focus deadzone does not jerk the camera.
    const camRight = computeCamera({ x: px, y: 400, width: 34, height: 44, facing: 1 }, 3600, 640, vw, 640, prevX, 0.2);
    const camLeft = computeCamera({ x: px, y: 400, width: 34, height: 44, facing: -1 }, 3600, 640, vw, 640, prevX, 0.2);
    expect(camRight.x).toBe(prevX);
    expect(camLeft.x).toBe(prevX);

    // 2. Stepping beyond the right/left deadzone edges triggers smooth follow.
    const beyondRightPx = prevX + vw * CAMERA_DEADZONE_RIGHT + 80 - 17;
    const movedRight = computeCamera({ x: beyondRightPx, y: 400, width: 34, height: 44, facing: 1 }, 3600, 640, vw, 640, prevX, cameraAlpha(16.667));
    expect(movedRight.x).toBeGreaterThan(prevX);
    expect(movedRight.x).toBeLessThan(prevX + 80);

    const beyondLeftPx = prevX + vw * CAMERA_DEADZONE_LEFT - 80 - 17;
    const movedLeft = computeCamera({ x: beyondLeftPx, y: 400, width: 34, height: 44, facing: -1 }, 3600, 640, vw, 640, prevX, cameraAlpha(16.667));
    expect(movedLeft.x).toBeLessThan(prevX);
    expect(movedLeft.x).toBeGreaterThan(prevX - 80);

    // 3. Two 120Hz half-steps match one 60Hz step in cumulative exponential damping.
    const a120 = cameraAlpha(1000 / 120);
    const a60 = cameraAlpha(1000 / 60);
    expect(1 - (1 - a120) ** 2).toBeCloseTo(a60, 10);
    expect(cameraAlpha(0)).toBe(0);
    expect(cameraAlpha(Number.NaN)).toBe(0);

    // 4. Initial framing uses CAMERA_INITIAL_ANCHOR clamped to [0, maxX].
    const initCam = computeCamera({ x: 1500 - 17, y: 400, width: 34, height: 44, facing: 1 }, 3600, 640, vw, 640);
    expect(initCam.x).toBeCloseTo(1500 - vw * CAMERA_INITIAL_ANCHOR, 6);
    const clampLeft = computeCamera({ x: 80, y: 400, width: 34, height: 44, facing: 1 }, 3600, 640, vw, 640);
    expect(clampLeft.x).toBe(0);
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

describe("DDoS Bastion keyboard skill guards", () => {
  const bp = loadBastionBlueprint();
  const key = (code: string, opts: { shiftKey?: boolean; repeat?: boolean } = {}) => ({
    code,
    key: code.replace("Digit", ""),
    shiftKey: opts.shiftKey ?? false,
    repeat: opts.repeat ?? false
  });

  it("ignores auto-repeat on Shift+1 and 1 so holding a digit never rapid-upgrades or floods Syslog", () => {
    const game = createGame(bp);
    game.startRun();
    game.view.sim = { ...game.view.sim, budget: 1000 };
    expect(handleSkillKey(key("Digit1", { shiftKey: true }), game)).toBe("upgrade");
    expect(game.view.sim.skills[0]!.level).toBe(2);
    const feedLen = game.view.feed.length;
    const budget = game.view.sim.budget;

    for (let i = 0; i < 10; i += 1) {
      expect(handleSkillKey(key("Digit1", { shiftKey: true, repeat: true }), game)).toBe("repeat");
      expect(handleSkillKey(key("Digit1", { repeat: true }), game)).toBe("repeat");
    }
    expect(game.view.sim.skills[0]!.level).toBe(2);
    expect(game.view.sim.budget).toBe(budget);
    expect(game.view.sim.skills[0]!.totalCasts).toBe(0);
    expect(game.view.feed).toHaveLength(feedLen);
    expect(game.drainEvents().filter((e) => e.type === "skill_cast")).toHaveLength(0);
    expect(handleSkillKey(key("KeyA"), game)).toBe("none");
  });

  it("rejects skill casts while paused without dealing damage, starting the run, or logging errors", () => {
    const game = createGame(bp);
    game.setSpeed("pause");
    expect(handleSkillKey(key("Digit2"), game)).toBe("paused");
    expect(game.view.sim.phase).toBe("idle");

    game.jumpToBoss();
    game.setSpeed("pause");
    game.drainEvents();
    const before = game.view.sim;
    const feedLen = game.view.feed.length;
    for (const code of ["Digit1", "Digit2", "Digit3", "Digit4"]) {
      expect(handleSkillKey(key(code), game)).toBe("paused");
    }
    expect(game.castSkill(1)).toBe(false);
    const skillId = game.view.sim.skills[0]!.id;
    expect(game.dispatch({ type: "CAST_SKILL", skillId })).toBe(false);
    expect(game.view.sim).toBe(before);
    expect(game.view.feed).toHaveLength(feedLen);
    expect(game.drainEvents()).toEqual([]);

    game.setSpeed("1x");
    expect(handleSkillKey(key("Digit1"), game)).toBe("cast");
    expect(game.drainEvents().some((e) => e.type === "skill_cast")).toBe(true);
  });

  it("guards Retry for 350ms and defers focus until Space is released", () => {
    const guard = createRetryGuard();
    expect(RETRY_GUARD_MS).toBe(350);
    expect(guard.canActivate(0)).toBe(false);
    guard.open(1000);
    expect(guard.canActivate(1000)).toBe(false);
    expect(guard.canActivate(1000 + RETRY_GUARD_MS - 1)).toBe(false);
    expect(guard.takeFocus(1100, false)).toBe(false);
    expect(guard.takeFocus(1400, true)).toBe(false);
    expect(guard.canActivate(1000 + RETRY_GUARD_MS)).toBe(true);
    expect(guard.takeFocus(1600, false)).toBe(true);
    expect(guard.takeFocus(1700, false)).toBe(false);
    guard.close();
    expect(guard.canActivate(5000)).toBe(false);
  });
});

describe("DDoS Bastion scripted full-level playthrough", () => {
  const bp = loadBastionBlueprint();
  const allowed = new Set(["START_RUN", "SET_INPUT", "CAST_SKILL", "UPGRADE_SKILL"]);

  it("clears Zone 1, Zone 2, defeats the Zone 3 Boss, and reaches the Origin Core Goal using only public commands", () => {
    const run = playBastionLevel(bp);
    expect(run.commands.every((c) => allowed.has(c.type))).toBe(true);
    expect(run.commands.some((c) => c.type === "UPGRADE_SKILL")).toBe(true);
    expect(run.zonesVisited).toEqual([1, 2, 3]);

    const bossDown = run.events.findIndex((e) => e.type === "enemy_defeated" && e.isBoss);
    const victory = run.events.findIndex((e) => e.type === "victory");
    expect(bossDown).toBeGreaterThanOrEqual(0);
    expect(victory).toBeGreaterThan(bossDown);

    const { state } = run;
    expect(state.phase).toBe("victory");
    expect(state.elapsedMs).toBeLessThan(PLAYTHROUGH_CAP_MS);
    expect(state.integrity).toBeGreaterThan(0);
    expect(state.enemies.some((e) => e.behavior === "boss")).toBe(false);
    const p = state.player;
    const g = bp.goal;
    expect(p.x < g.x + g.width && p.x + p.width > g.x && p.y < g.y + g.height && p.y + p.height > g.y).toBe(true);
  });

  it("replays the playthrough deterministically", () => {
    const a = playBastionLevel(bp);
    const b = playBastionLevel(bp);
    expect(b.state).toEqual(a.state);
    expect(b.commands).toEqual(a.commands);
  });
});
