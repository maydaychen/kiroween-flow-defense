import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  TURRET_WINDUP_MS,
  applyActionCommand,
  computeActualDamage,
  createActionSimulation,
  getSkillDamage,
  getSkillUpgradeCost,
  stepActionSimulation,
  validateActionBlueprint,
  type ActionCommand,
  type ActionState,
  type ActionWorldBlueprint
} from "../src/index.js";

function makeSampleActionBlueprint(): ActionWorldBlueprint {
  return {
    id: "sample-action",
    title: "Sample Platformer",
    domain: "cyber-arena",
    mode: "side-scroll-2d",
    resources: {
      budgetLabel: "Compute",
      integrityLabel: "Health",
      startingBudget: 250,
      maxIntegrity: 100
    },
    physics: {
      worldWidth: 2200,
      worldHeight: 640,
      gravity: 1400,
      moveSpeed: 300,
      jumpVelocity: -560,
      maxFallSpeed: 880,
      coyoteMs: 120,
      jumpBufferMs: 120,
      maxJumps: 2
    },
    spawn: { x: 80, y: 460 },
    goal: { x: 2040, y: 450, width: 64, height: 90 },
    platforms: [
      { x: 0, y: 540, width: 700, height: 100 },
      { x: 760, y: 540, width: 620, height: 100 },
      { x: 1440, y: 540, width: 760, height: 100 },
      { x: 320, y: 410, width: 200, height: 24 }
    ],
    skills: [
      {
        id: "sk-dash",
        name: "Surge Shield",
        kind: "dash_shield",
        cooldownMs: 1200,
        damage: 24,
        damageTag: "kinetic",
        range: 140,
        durationMs: 650,
        upgradeBaseCost: 60,
        upgradeCostScale: 1.5,
        upgradeDamageScale: 1.4,
        maxLevel: 3
      },
      {
        id: "sk-nova",
        name: "Frost Pulse",
        kind: "slow_nova",
        cooldownMs: 1600,
        damage: 18,
        damageTag: "frost",
        range: 220,
        durationMs: 450,
        slowFactor: 0.45,
        slowDurationMs: 2200,
        upgradeBaseCost: 70,
        upgradeCostScale: 1.5,
        upgradeDamageScale: 1.35,
        maxLevel: 3
      },
      {
        id: "sk-beam",
        name: "Prism Lance",
        kind: "pierce_beam",
        cooldownMs: 1400,
        damage: 40,
        damageTag: "radiant",
        range: 640,
        durationMs: 300,
        upgradeBaseCost: 80,
        upgradeCostScale: 1.5,
        upgradeDamageScale: 1.5,
        maxLevel: 3
      },
      {
        id: "sk-volley",
        name: "Drone Swarm",
        kind: "homing_volley",
        cooldownMs: 1800,
        damage: 22,
        damageTag: "energy",
        range: 520,
        durationMs: 1600,
        upgradeBaseCost: 90,
        upgradeCostScale: 1.6,
        upgradeDamageScale: 1.4,
        maxLevel: 3
      }
    ],
    enemyTypes: [
      {
        id: "grunt",
        name: "Patrol Drone",
        behavior: "patrol",
        maxHp: 30,
        speed: 90,
        contactDamage: 15,
        reward: 20,
        armor: 2,
        weakTag: "kinetic",
        width: 34,
        height: 36
      },
      {
        id: "heavy",
        name: "Armored Sentinel",
        behavior: "charger",
        maxHp: 60,
        speed: 120,
        contactDamage: 20,
        reward: 35,
        armor: 10,
        weakTag: "radiant",
        resistTag: "kinetic",
        width: 40,
        height: 44
      },
      {
        id: "turret",
        name: "Static Emitter",
        behavior: "turret",
        maxHp: 45,
        speed: 0,
        contactDamage: 12,
        reward: 30,
        armor: 4,
        width: 36,
        height: 40
      },
      {
        id: "overlord",
        name: "Apex Titan",
        behavior: "boss",
        maxHp: 160,
        speed: 110,
        contactDamage: 25,
        reward: 150,
        armor: 5,
        weakTag: "energy",
        width: 72,
        height: 76
      }
    ],
    enemies: [
      { id: "e-patrol", enemyTypeId: "grunt", x: 300, y: 500, patrolMinX: 220, patrolMaxX: 520 },
      { id: "e-heavy", enemyTypeId: "heavy", x: 920, y: 490, patrolMinX: 800, patrolMaxX: 1250 },
      { id: "e-boss", enemyTypeId: "overlord", x: 1840, y: 460, patrolMinX: 1520, patrolMaxX: 1980 }
    ],
    pickups: [
      { id: "pk-1", x: 180, y: 510, value: 30, heal: 10 }
    ]
  };
}

describe("flow-defense-core action unit suite", () => {
  it("validates action blueprints and rejects malformed configs", () => {
    const bp = makeSampleActionBlueprint();
    expect(validateActionBlueprint(bp).valid).toBe(true);

    const bad = structuredClone(bp);
    bad.physics.jumpVelocity = 300;
    bad.enemies[0]!.enemyTypeId = "missing";
    const res = validateActionBlueprint(bad);
    expect(res.valid).toBe(false);
    expect(res.issues.length).toBeGreaterThanOrEqual(2);
  });

  it("shares computeActualDamage formula across weakTag, resistTag, armor, and min 1 floor", () => {
    const enemy = makeSampleActionBlueprint().enemyTypes[1]!;
    expect(computeActualDamage(40, "radiant", enemy)).toBe(50);
    expect(computeActualDamage(20, "kinetic", enemy)).toBe(1);
    expect(computeActualDamage(25, "frost", enemy)).toBe(15);
  });

  it("supports zero-tunneling landing, coyote time, jump buffer, double jump, and deterministic replay", () => {
    const bp = makeSampleActionBlueprint();
    const runOnce = () => {
      let state = createActionSimulation(bp);
      state = applyActionCommand(state, { type: "START_RUN" }).state;
      const log = [];
      for (let i = 0; i < 15; i += 1) {
        const res = stepActionSimulation(state, 32);
        state = res.state;
        log.push(...res.events);
      }
      expect(state.player.grounded).toBe(true);
      expect(state.player.y).toBe(540 - state.player.height);

      state = applyActionCommand(state, {
        type: "SET_INPUT",
        input: { left: false, right: true, jumpPressed: true, jumpHeld: true }
      }).state;
      const j1 = stepActionSimulation(state, 16);
      state = j1.state;
      log.push(...j1.events);
      expect(j1.events.some((e) => e.type === "player_jumped" && e.jumpNumber === 1)).toBe(true);

      state = stepActionSimulation(state, 96).state;
      state = applyActionCommand(state, {
        type: "SET_INPUT",
        input: { left: false, right: true, jumpPressed: true, jumpHeld: true }
      }).state;
      const j2 = stepActionSimulation(state, 16);
      state = j2.state;
      log.push(...j2.events);
      expect(j2.events.some((e) => e.type === "player_jumped" && e.jumpNumber === 2)).toBe(true);

      state = applyActionCommand(state, {
        type: "SET_INPUT",
        input: { left: false, right: true, jumpPressed: true, jumpHeld: true }
      }).state;
      const j3 = stepActionSimulation(state, 16);
      expect(j3.events.some((e) => e.type === "player_jumped")).toBe(false);
      return { state, log };
    };

    const a = runOnce();
    const b = runOnce();
    expect(a.state).toEqual(b.state);
    expect(a.log).toEqual(b.log);
  });

  it("performs Mario-style head stomp bounce on non-boss enemies and applies 900ms invuln on contact", () => {
    const bp = makeSampleActionBlueprint();
    let state = createActionSimulation(bp);
    state = applyActionCommand(state, { type: "START_RUN" }).state;
    state = stepActionSimulation(state, 320).state;

    state.player.x = state.enemies[0]!.x;
    state.player.y = state.enemies[0]!.y - state.player.height - 6;
    state.player.vy = 260;
    state.player.grounded = false;

    const stompRes = stepActionSimulation(state, 48);
    expect(stompRes.events.some((e) => e.type === "enemy_hit" && e.source === "stomp")).toBe(true);
    expect(stompRes.state.player.vy).toBeLessThan(0);

    let hurtState = createActionSimulation(bp);
    hurtState = applyActionCommand(hurtState, { type: "START_RUN" }).state;
    hurtState = stepActionSimulation(hurtState, 320).state;
    hurtState.player.x = hurtState.enemies[0]!.x - 10;
    hurtState.player.y = hurtState.enemies[0]!.y;
    hurtState.player.vy = 0;

    const dmgRes = stepActionSimulation(hurtState, 32);
    expect(dmgRes.events.some((e) => e.type === "player_damaged")).toBe(true);
    expect(dmgRes.state.player.invulnRemainingMs).toBeGreaterThan(800);
    expect(dmgRes.state.integrity).toBeLessThan(100);
  });

  it("executes all 4 active skills and supports upgrades from Lv.1 to Lv.3", () => {
    const bp = makeSampleActionBlueprint();
    let state = createActionSimulation(bp);
    state = applyActionCommand(state, { type: "START_RUN" }).state;
    state = stepActionSimulation(state, 200).state;

    const expectedCost1 = getSkillUpgradeCost(bp.skills[0]!, 1);
    const up1 = applyActionCommand(state, { type: "UPGRADE_SKILL", skillId: "sk-dash" });
    expect(up1.accepted).toBe(true);
    expect(up1.state.skills[0]!.level).toBe(2);
    expect(up1.state.budget).toBe(250 - expectedCost1);

    const up2 = applyActionCommand(up1.state, { type: "UPGRADE_SKILL", skillId: "sk-dash" });
    expect(up2.accepted).toBe(true);
    expect(up2.state.skills[0]!.level).toBe(3);
    expect(getSkillDamage(bp.skills[0]!, 3)).toBeCloseTo(24 * 1.4 * 1.4);

    const upMax = applyActionCommand(up2.state, { type: "UPGRADE_SKILL", skillId: "sk-dash" });
    expect(upMax.accepted).toBe(false);
    state = up2.state;

    state.player.x = 240;
    state.player.y = 540 - state.player.height;
    const dashCast = applyActionCommand(state, { type: "CAST_SKILL", skillId: "sk-dash" });
    expect(dashCast.accepted).toBe(true);
    expect(dashCast.state.player.shieldRemainingMs).toBeGreaterThan(0);
    state = stepActionSimulation(dashCast.state, 160).state;

    const novaCast = applyActionCommand(state, { type: "CAST_SKILL", skillId: "sk-nova" });
    expect(novaCast.accepted).toBe(true);
    state = novaCast.state;
    state.enemies[0]!.x = state.player.x + 120;
    state.enemies[0]!.y = state.player.y;
    const beamCast = applyActionCommand(state, { type: "CAST_SKILL", skillId: "sk-beam" });
    expect(beamCast.accepted).toBe(true);
    expect(beamCast.state.projectiles.some((p) => p.kind === "beam" && p.piercing)).toBe(true);
    state = stepActionSimulation(beamCast.state, 200).state;

    const volleyCast = applyActionCommand(state, { type: "CAST_SKILL", skillId: "sk-volley" });
    expect(volleyCast.accepted).toBe(true);
    expect(volleyCast.state.projectiles.filter((p) => p.kind === "homing").length).toBe(2);
  });

  it("handles JUMP_TO_BOSS, boss-gated victory, and pit-fall defeat", () => {
    const bp = makeSampleActionBlueprint();
    let state = createActionSimulation(bp);
    const jumped = applyActionCommand(state, { type: "JUMP_TO_BOSS" });
    expect(jumped.accepted).toBe(true);
    state = jumped.state;
    expect(state.phase).toBe("running");
    expect(state.player.x).toBeGreaterThanOrEqual(1440);
    expect(state.skills.some((s) => s.level >= 2)).toBe(true);

    // Reaching goal while boss is alive does NOT win
    state.player.x = bp.goal.x + 10;
    state.player.y = bp.goal.y + 10;
    state = stepActionSimulation(state, 16).state;
    expect(state.phase).toBe("running");

    // Defeat boss then reach goal -> victory
    state.enemies = state.enemies.filter((e) => e.behavior !== "boss");
    state.player.x = bp.goal.x + 10;
    state.player.y = bp.goal.y + 10;
    const winRes = stepActionSimulation(state, 16);
    expect(winRes.state.phase).toBe("victory");
    expect(winRes.events.some((e) => e.type === "victory")).toBe(true);

    // Pit fall with SLA at or below pitFallDamage (default 25) -> defeat
    let pitState = createActionSimulation(bp);
    pitState = applyActionCommand(pitState, { type: "START_RUN" }).state;
    pitState.integrity = 20;
    pitState.player.x = 720;
    pitState.player.y = bp.physics.worldHeight + 40;
    const pitRes = stepActionSimulation(pitState, 16);
    expect(pitRes.state.phase).toBe("defeat");
    expect(pitRes.events.some((e) => e.type === "defeat" && e.reason === "pit_fall")).toBe(true);
  });

  it("covers jumpBufferMs=0, boss under upper platform, patrol validation, and dashSkillId tracking", () => {
    const bp = makeSampleActionBlueprint();
    bp.physics.jumpBufferMs = 0;
    bp.platforms.push({ x: 1800, y: 425, width: 160, height: 20 });
    bp.enemies[2]!.y = 464;
    let state = createActionSimulation(bp);
    state = applyActionCommand(state, { type: "START_RUN" }).state;
    state = stepActionSimulation(state, 320).state;
    const boss = state.enemies.find((e) => e.behavior === "boss")!;
    expect(boss.y).toBe(540 - boss.height);

    state = applyActionCommand(state, {
      type: "SET_INPUT",
      input: { left: false, right: false, jumpPressed: true, jumpHeld: true }
    }).state;
    const jumped = stepActionSimulation(state, 16);
    expect(jumped.events.some((e) => e.type === "player_jumped" && e.jumpNumber === 1)).toBe(true);

    const bad = structuredClone(bp);
    bad.enemies.push({ id: "e-patrol", enemyTypeId: "grunt", x: 400, y: 500 });
    (bad.enemies[0] as unknown as Record<string, unknown>).patrolMinX = "bad";
    const val = validateActionBlueprint(bad);
    expect(val.valid).toBe(false);
    expect(val.issues.some((i) => i.code === "DUPLICATE_ENEMY_ID")).toBe(true);
    expect(val.issues.some((i) => i.code === "INVALID_PATROL_MIN")).toBe(true);

    const dashBp = makeSampleActionBlueprint();
    dashBp.skills.push({ ...dashBp.skills[0]!, id: "sk-dash-2", damage: 55 });
    let dashState = createActionSimulation(dashBp);
    dashState = applyActionCommand(dashState, { type: "START_RUN" }).state;
    dashState = stepActionSimulation(dashState, 250).state;
    dashState.player.x = dashState.enemies[0]!.x - 60;
    dashState = applyActionCommand(dashState, { type: "CAST_SKILL", skillId: "sk-dash-2" }).state;
    expect(dashState.player.dashSkillId).toBe("sk-dash-2");
    dashState = stepActionSimulation(dashState, 120).state;
    const slot2 = dashState.skills.find((s) => s.id === "sk-dash-2")!;
    expect(slot2.totalDamageDealt).toBeGreaterThan(0);
  });
});

describe("flow-defense-core action semantic validation & runtime polish", () => {
  const codesOf = (bp: unknown): string[] => validateActionBlueprint(bp).issues.map((i) => i.code);

  it("rejects non-string weakTag/resistTag and out-of-bounds enemies/pickups", () => {
    const weak = makeSampleActionBlueprint();
    (weak.enemyTypes[0] as unknown as Record<string, unknown>).weakTag = 99;
    const weakRes = validateActionBlueprint(weak);
    expect(weakRes.valid).toBe(false);
    expect(weakRes.issues).toContainEqual(expect.objectContaining({ code: "INVALID_WEAK_TAG", path: "enemyTypes[0].weakTag" }));

    const resist = makeSampleActionBlueprint();
    (resist.enemyTypes[1] as unknown as Record<string, unknown>).resistTag = "   ";
    expect(codesOf(resist)).toContain("INVALID_RESIST_TAG");

    const farEnemy = makeSampleActionBlueprint();
    farEnemy.enemies[0]!.x = 99999;
    const farRes = validateActionBlueprint(farEnemy);
    expect(farRes.valid).toBe(false);
    expect(farRes.issues).toContainEqual(expect.objectContaining({ code: "ENEMY_OUT_OF_BOUNDS", path: "enemies[0]" }));

    const farPickup = makeSampleActionBlueprint();
    farPickup.pickups[0]!.y = -5;
    expect(codesOf(farPickup)).toContain("PICKUP_OUT_OF_BOUNDS");
  });

  it("rejects unsafe spawns and tunneling fall speeds", () => {
    const edge = makeSampleActionBlueprint();
    edge.spawn.x = edge.physics.worldWidth - 10;
    expect(codesOf(edge)).toContain("SPAWN_OUT_OF_BOUNDS");

    const buried = makeSampleActionBlueprint();
    buried.spawn.y = 520;
    expect(codesOf(buried)).toContain("SPAWN_INSIDE_PLATFORM");

    const overPit = makeSampleActionBlueprint();
    overPit.spawn.x = 720;
    expect(codesOf(overPit)).toContain("SPAWN_NO_GROUND");

    const fast = makeSampleActionBlueprint();
    fast.physics.maxFallSpeed = ((44 + 24) * 1000) / 16;
    expect(codesOf(fast)).toContain("FALL_SPEED_TUNNELING");
    fast.physics.maxFallSpeed -= 1;
    expect(validateActionBlueprint(fast).valid).toBe(true);
  });

  it("starts grounded on a resting spawn without a spurious landing event", () => {
    const bp = makeSampleActionBlueprint();
    bp.spawn.y = 540 - 44;
    let state = createActionSimulation(bp);
    expect(state.player.grounded).toBe(true);
    state = applyActionCommand(state, { type: "START_RUN" }).state;
    const first = stepActionSimulation(state, 16);
    expect(first.events.some((e) => e.type === "player_landed")).toBe(false);
    expect(first.state.player.grounded).toBe(true);
  });

  it("reports the integrity actually lost on pit fall and drops non-boss enemies that fall out of the world", () => {
    const bp = makeSampleActionBlueprint();
    bp.enemies.push({ id: "e-pit", enemyTypeId: "grunt", x: 715, y: 500, patrolMinX: 705, patrolMaxX: 755 });
    let state = applyActionCommand(createActionSimulation(bp), { type: "START_RUN" }).state;
    for (let i = 0; i < 80; i += 1) state = stepActionSimulation(state, 16).state;
    expect(state.enemies.some((e) => e.id === "e-pit")).toBe(false);
    expect(state.enemies.some((e) => e.behavior === "boss")).toBe(true);

    const hurt = { ...state, integrity: 18, player: { ...state.player, x: 720, y: bp.physics.worldHeight + 40 } };
    const pit = stepActionSimulation(hurt, 16);
    expect(pit.events).toContainEqual({ type: "player_damaged", damage: 18, integrityRemaining: 0, source: "pit" });
    expect(pit.state.phase).toBe("defeat");
  });
});

describe("flow-defense-core action PBT invariants", () => {
  it("never produces NaN, OOB X, or negative budget/integrity across random commands and ticks", () => {
    const bp = makeSampleActionBlueprint();
    const opArb = fc.oneof(
      fc.record({
        kind: fc.constant("cmd" as const),
        cmd: fc.oneof(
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
          fc.constantFrom("sk-dash", "sk-nova", "sk-beam", "sk-volley").map<ActionCommand>((skillId) => ({
            type: "CAST_SKILL",
            skillId
          })),
          fc.constantFrom("sk-dash", "sk-nova", "sk-beam", "sk-volley").map<ActionCommand>((skillId) => ({
            type: "UPGRADE_SKILL",
            skillId
          }))
        )
      }),
      fc.record({
        kind: fc.constant("tick" as const),
        dtMs: fc.integer({ min: 0, max: 350 })
      })
    );

    fc.assert(
      fc.property(fc.array(opArb, { minLength: 1, maxLength: 60 }), (ops) => {
        let state = createActionSimulation(bp);
        for (const op of ops) {
          if (op.kind === "cmd") {
            const snap = state.budget;
            const res = applyActionCommand(state, op.cmd);
            expect(state.budget).toBe(snap);
            state = res.state;
          } else {
            state = stepActionSimulation(state, op.dtMs).state;
          }
          expect(Number.isFinite(state.player.x)).toBe(true);
          expect(Number.isFinite(state.player.y)).toBe(true);
          expect(state.player.x).toBeGreaterThanOrEqual(0);
          expect(state.player.x).toBeLessThanOrEqual(bp.physics.worldWidth - state.player.width);
          expect(state.budget).toBeGreaterThanOrEqual(0);
          expect(state.integrity).toBeGreaterThanOrEqual(0);
          expect(state.integrity).toBeLessThanOrEqual(bp.resources.maxIntegrity);
          for (const slot of state.skills) {
            expect(slot.level).toBeGreaterThanOrEqual(1);
            expect(slot.cooldownRemainingMs).toBeGreaterThanOrEqual(0);
          }
        }
      }),
      { numRuns: 150 }
    );
  });
});

describe("flow-defense-core action kernel upgrades (codes, pit respawn, boss, turret, tuning)", () => {
  const startSettled = (bp: ActionWorldBlueprint, settleMs = 320): ActionState =>
    stepActionSimulation(applyActionCommand(createActionSimulation(bp), { type: "START_RUN" }).state, settleMs).state;
  const enemyBolts = (s: ActionState) => s.projectiles.filter((p) => p.kind === "enemy_bolt");

  it("attaches structured rejection codes while keeping the text reason", () => {
    const bp = makeSampleActionBlueprint();
    const idle = createActionSimulation(bp);
    const castIdle = applyActionCommand(idle, { type: "CAST_SKILL", skillId: "sk-dash" });
    expect(castIdle).toMatchObject({ accepted: false, code: "INVALID_PHASE" });
    expect(castIdle.reason).toContain("Cannot cast skill");

    const started = applyActionCommand(idle, { type: "START_RUN" });
    expect(started.accepted).toBe(true);
    expect(started.code).toBeUndefined();
    expect(applyActionCommand(started.state, { type: "START_RUN" }).code).toBe("INVALID_PHASE");
    expect(applyActionCommand(started.state, { type: "CAST_SKILL", skillId: "nope" }).code).toBe("UNKNOWN_ENTITY");
    expect(applyActionCommand(started.state, { type: "UPGRADE_SKILL", skillId: "nope" }).code).toBe("UNKNOWN_ENTITY");

    const cast = applyActionCommand(started.state, { type: "CAST_SKILL", skillId: "sk-beam" });
    expect(cast.accepted).toBe(true);
    expect(applyActionCommand(cast.state, { type: "CAST_SKILL", skillId: "sk-beam" }).code).toBe("ON_COOLDOWN");

    let s = started.state;
    s = applyActionCommand(s, { type: "UPGRADE_SKILL", skillId: "sk-dash" }).state;
    s = applyActionCommand(s, { type: "UPGRADE_SKILL", skillId: "sk-dash" }).state;
    expect(applyActionCommand(s, { type: "UPGRADE_SKILL", skillId: "sk-dash" }).code).toBe("MAX_LEVEL");
    const broke = { ...started.state, budget: 0 };
    expect(applyActionCommand(broke, { type: "UPGRADE_SKILL", skillId: "sk-dash" }).code).toBe("INSUFFICIENT_BUDGET");
    const bogus = applyActionCommand(started.state, { type: "DANCE" } as unknown as ActionCommand);
    expect(bogus).toMatchObject({ accepted: false, code: "INVALID_COMMAND" });
  });

  it("initializes safe points from spawn and JUMP_TO_BOSS, and windup at 0", () => {
    const bp = makeSampleActionBlueprint();
    const s = createActionSimulation(bp);
    expect([s.player.lastSafeX, s.player.lastSafeY]).toEqual([bp.spawn.x, bp.spawn.y]);
    expect(s.enemies.every((e) => e.windupRemainingMs === 0)).toBe(true);
    const jumped = applyActionCommand(s, { type: "JUMP_TO_BOSS" }).state;
    expect([jumped.player.lastSafeX, jumped.player.lastSafeY]).toEqual([jumped.player.x, jumped.player.y]);
  });

  it("records an inset safe point on wide platforms and centers it on narrow ones", () => {
    const bp = makeSampleActionBlueprint();
    bp.platforms.push({ x: 1400, y: 300, width: 40, height: 20 });
    const s = startSettled(bp);
    expect(s.player.grounded).toBe(true);
    expect(s.player.lastSafeY).toBe(540 - 44);
    expect(s.player.lastSafeX).toBeGreaterThanOrEqual(24);
    expect(s.player.lastSafeX).toBeLessThanOrEqual(700 - 34 - 24);

    s.player.x = 1403;
    s.player.y = 300 - 44 - 2;
    s.player.vy = 0;
    s.player.grounded = false;
    const landed = stepActionSimulation(s, 48).state;
    expect(landed.player.grounded).toBe(true);
    expect(landed.player.lastSafeX).toBe(1400 + (40 - 34) / 2);
    expect(landed.player.lastSafeY).toBe(300 - 44);
  });

  it("never records a safe point whose hitbox overlaps a wall next to the ledge edge", () => {
    const bp = makeSampleActionBlueprint();
    // Ledge [1400, 1500) with a solid wall standing on its left part: the inset spot (x = 1424) is inside the wall.
    bp.platforms.push({ x: 1400, y: 300, width: 100, height: 20 }, { x: 1400, y: 200, width: 40, height: 100 });
    const s = startSettled(bp);
    s.player.x = 1440;
    s.player.y = 300 - 44 - 2;
    s.player.vx = 0;
    s.player.vy = 0;
    s.player.grounded = false;
    const landed = stepActionSimulation(s, 48).state;
    expect(landed.player.grounded).toBe(true);
    // Inset spot is blocked, so the clean standing spot flush against the wall is kept instead.
    expect([landed.player.lastSafeX, landed.player.lastSafeY]).toEqual([1440, 300 - 44]);
    const overlapsWall = (x: number, y: number) =>
      bp.platforms.some((o) => x < o.x + o.width && x + 34 > o.x && y < o.y + o.height && y + 44 > o.y);
    expect(overlapsWall(landed.player.lastSafeX, landed.player.lastSafeY)).toBe(false);

    // Fall into the pit from the wall edge: the respawn lands clear of the wall and stays playable.
    landed.player.y = bp.physics.worldHeight + 40;
    const pit = stepActionSimulation(landed, 16).state;
    expect(pit.phase).toBe("running");
    expect(overlapsWall(pit.player.x, pit.player.y)).toBe(false);
    expect([pit.player.x, pit.player.y]).toEqual([1440, 300 - 44]);

  });

  it("keeps playing after a pit fall with high SLA: deducts pitFallDamage and respawns at the safe point", () => {
    const bp = makeSampleActionBlueprint();
    const s = startSettled(bp);
    const { lastSafeX, lastSafeY } = s.player;
    s.player.x = 720;
    s.player.y = bp.physics.worldHeight + 40;
    const pit = stepActionSimulation(s, 16);
    expect(pit.events).toContainEqual({ type: "player_damaged", damage: 25, integrityRemaining: 75, source: "pit" });
    expect(pit.events.some((e) => e.type === "defeat")).toBe(false);
    expect(pit.state.phase).toBe("running");
    expect(pit.state.integrity).toBe(75);
    expect([pit.state.player.x, pit.state.player.y]).toEqual([lastSafeX, lastSafeY]);
    expect([pit.state.player.vx, pit.state.player.vy]).toEqual([0, 0]);
    expect(pit.state.player.invulnRemainingMs).toBe(1200);

    const after = stepActionSimulation(pit.state, 200).state;
    expect(after.phase).toBe("running");
    expect(after.player.grounded).toBe(true);
    expect(after.player.y).toBe(540 - 44);

    const custom = makeSampleActionBlueprint();
    custom.physics.pitFallDamage = 0;
    const c = startSettled(custom);
    c.player.y = custom.physics.worldHeight + 40;
    const free = stepActionSimulation(c, 16);
    expect(free.state.integrity).toBe(100);
    expect(free.state.phase).toBe("running");
  });

  it("ends the run with pit_fall when the pit damage exhausts SLA", () => {
    const bp = makeSampleActionBlueprint();
    const s = startSettled(bp);
    s.integrity = 25;
    s.player.y = bp.physics.worldHeight + 40;
    const pit = stepActionSimulation(s, 16);
    expect(pit.events).toEqual([
      { type: "player_damaged", damage: 25, integrityRemaining: 0, source: "pit" },
      { type: "defeat", reason: "pit_fall" }
    ]);
    expect(pit.state.phase).toBe("defeat");
    expect(pit.state.integrity).toBe(0);
  });

  it("stomps the boss from above with a safe bounce and still hurts on side contact", () => {
    const bp = makeSampleActionBlueprint();
    bp.physics.stompDamage = 40;
    const s = startSettled(bp);
    const boss = s.enemies.find((e) => e.behavior === "boss")!;
    s.player.x = boss.x + 20;
    s.player.y = boss.y - s.player.height - 6;
    s.player.vy = 260;
    s.player.grounded = false;
    const res = stepActionSimulation(s, 48);
    const hit = res.events.find((e) => e.type === "enemy_hit" && e.source === "stomp");
    expect(hit).toMatchObject({ enemyId: boss.id, damage: 40 - 5 });
    expect(res.events.some((e) => e.type === "player_damaged")).toBe(false);
    expect(res.state.integrity).toBe(100);
    expect(res.state.player.vy).toBeLessThan(0);
    const after = stepActionSimulation(res.state, 160);
    expect(after.events.some((e) => e.type === "player_damaged")).toBe(false);

    const side = startSettled(bp);
    const sideBoss = side.enemies.find((e) => e.behavior === "boss")!;
    side.player.x = sideBoss.x - 10;
    side.player.y = sideBoss.y + 20;
    side.player.vy = 0;
    const hurt = stepActionSimulation(side, 16);
    expect(hurt.events.some((e) => e.type === "player_damaged" && e.source === sideBoss.id)).toBe(true);
  });

  it("enters boss phase two at half HP: faster pursuit and a three-bolt fan", () => {
    const fire = (hpRatio: number) => {
      const s = startSettled(makeSampleActionBlueprint());
      const boss = s.enemies.find((e) => e.behavior === "boss")!;
      s.player.x = boss.x - 300;
      s.player.y = 540 - 44;
      boss.engaged = true;
      boss.attackCooldownMs = 0;
      boss.hp = boss.maxHp * hpRatio;
      const next = stepActionSimulation(s, 16).state;
      return { bolts: enemyBolts(next), boss: next.enemies.find((e) => e.behavior === "boss")! };
    };
    const one = fire(1);
    expect(one.bolts).toHaveLength(1);
    expect(Math.abs(one.boss.vx)).toBeCloseTo(110);
    const two = fire(0.5);
    expect(two.bolts).toHaveLength(3);
    expect(Math.abs(two.boss.vx)).toBeCloseTo(110 * 1.28);
    const mid = two.bolts[1]!;
    const relative = two.bolts.map((b) => Math.atan2(mid.vx * b.vy - mid.vy * b.vx, mid.vx * b.vx + mid.vy * b.vy));
    expect(relative[0]).toBeCloseTo(-0.25);
    expect(relative[1]).toBeCloseTo(0);
    expect(relative[2]).toBeCloseTo(0.25);
    expect(Math.sign(mid.vx)).toBe(-1);
  });

  it("charges turrets for 350ms before firing and cancels the charge out of range", () => {
    const bp = makeSampleActionBlueprint();
    bp.enemies = [{ id: "e-turret", enemyTypeId: "turret", x: 600, y: 500 }];
    const s = startSettled(bp);
    const turret = s.enemies[0]!;
    expect(turret.windupRemainingMs).toBe(0);
    turret.attackCooldownMs = 0;
    s.player.x = 400;
    s.player.y = 540 - 44;

    let state = stepActionSimulation(s, 16).state;
    expect(state.enemies[0]!.windupRemainingMs).toBe(TURRET_WINDUP_MS);
    expect(enemyBolts(state)).toHaveLength(0);
    state = stepActionSimulation(state, 320).state;
    expect(state.enemies[0]!.windupRemainingMs).toBe(30);
    expect(enemyBolts(state)).toHaveLength(0);
    state = stepActionSimulation(state, 32).state;
    expect(state.enemies[0]!.windupRemainingMs).toBe(0);
    expect(enemyBolts(state)).toHaveLength(1);
    expect(state.enemies[0]!.attackCooldownMs).toBeGreaterThan(1800);

    const away = startSettled(bp);
    away.enemies[0]!.windupRemainingMs = 200;
    away.player.x = 1100;
    away.player.y = 540 - 44;
    const cancelled = stepActionSimulation(away, 16).state;
    expect(cancelled.enemies[0]!.windupRemainingMs).toBe(0);
    expect(enemyBolts(cancelled)).toHaveLength(0);
  });

  it("applies optional fall, apex-hang, and jump-cut gravity scales with backward-compatible defaults", () => {
    const vyAfter = (mutate: (bp: ActionWorldBlueprint) => void, vy: number, jumpHeld: boolean) => {
      const bp = makeSampleActionBlueprint();
      mutate(bp);
      let s = applyActionCommand(createActionSimulation(bp), { type: "START_RUN" }).state;
      s = applyActionCommand(s, { type: "SET_INPUT", input: { left: false, right: false, jumpPressed: false, jumpHeld } }).state;
      s.player.y = 100;
      s.player.vy = vy;
      s.player.grounded = false;
      return stepActionSimulation(s, 16).state.player.vy;
    };
    const g = 1400 * 0.016;
    expect(vyAfter(() => undefined, 10, false)).toBeCloseTo(10 + g);
    expect(vyAfter((bp) => (bp.physics.fallGravityScale = 2), 10, false)).toBeCloseTo(10 + 2 * g);
    expect(vyAfter((bp) => (bp.physics.apexHangThreshold = 50), 10, false)).toBeCloseTo(10 + 0.6 * g);
    expect(vyAfter((bp) => (bp.physics.apexHangThreshold = 50), -10, true)).toBeCloseTo(-10 + 0.6 * g);
    expect(vyAfter(() => undefined, -200, false)).toBeCloseTo(-200 + 1.55 * g);
    expect(vyAfter((bp) => (bp.physics.jumpCutGravityScale = 3), -200, false)).toBeCloseTo(-200 + 3 * g);
    expect(vyAfter((bp) => (bp.physics.apexHangThreshold = 500), -200, false)).toBeCloseTo(-200 + 1.55 * g);
  });

  it("validates optional physics tuning bounds", () => {
    const issuesFor = (field: string, value: unknown) => {
      const bp = makeSampleActionBlueprint() as unknown as { physics: Record<string, unknown> };
      bp.physics[field] = value;
      return validateActionBlueprint(bp).issues;
    };
    const ok: [string, number][] = [
      ["pitFallDamage", 0], ["pitFallDamage", 100], ["stompDamage", 1], ["jumpCutGravityScale", 1],
      ["jumpCutGravityScale", 5], ["fallGravityScale", 0.5], ["fallGravityScale", 5], ["apexHangThreshold", 0]
    ];
    for (const [field, value] of ok) expect(issuesFor(field, value), `${field}=${value}`).toEqual([]);
    const bad: [string, unknown][] = [
      ["pitFallDamage", -1], ["pitFallDamage", Infinity], ["stompDamage", 0], ["stompDamage", "25"],
      ["jumpCutGravityScale", 0.9], ["jumpCutGravityScale", 5.1], ["fallGravityScale", 0], ["fallGravityScale", 6],
      ["apexHangThreshold", -0.1], ["apexHangThreshold", Number.NaN]
    ];
    for (const [field, value] of bad) {
      expect(issuesFor(field, value), `${field}=${String(value)}`).toContainEqual(
        expect.objectContaining({ code: "INVALID_PHYSICS_TUNING", path: `physics.${field}` })
      );
    }
  });
});
