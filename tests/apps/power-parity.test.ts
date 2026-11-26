import { readFileSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { describe, expect, it } from "vitest";
import { validateActionBlueprint } from "@kiroween/flow-defense-core";

type Validator = (bp: unknown) => { valid: boolean; issues: { code: string; path: string }[] };

const powerModuleUrl = pathToFileURL(
  fileURLToPath(new URL("../../power/scripts/validate-blueprint.mjs", import.meta.url))
).href;
const power = (await import(powerModuleUrl)) as { validateWorldBlueprint: Validator };
type ActionBalance = { stageSummary: Record<string, number | null>; warnings: string[] };
const actionModuleUrl = pathToFileURL(fileURLToPath(new URL("../../power/scripts/validate-action.mjs", import.meta.url))).href;
const powerAction = (await import(actionModuleUrl)) as {
  validateActionBlueprint: (bp: unknown) => { valid: boolean; metrics: unknown };
  analyzeActionBalance: (bp: unknown, validation: unknown) => ActionBalance;
};

function loadJson(relative: string): Record<string, unknown> {
  return JSON.parse(readFileSync(fileURLToPath(new URL(`../../${relative}`, import.meta.url)), "utf8")) as Record<string, unknown>;
}

type Bp = Record<string, any>;

const MUTATIONS: [string, (bp: Bp) => void][] = [
  ["unchanged", () => undefined],
  ["weakTag number", (bp) => (bp.enemyTypes[0].weakTag = 99)],
  ["weakTag blank", (bp) => (bp.enemyTypes[0].weakTag = "  ")],
  ["resistTag empty", (bp) => (bp.enemyTypes[0].resistTag = "")],
  ["resistTag removed", (bp) => delete bp.enemyTypes[0].resistTag],
  ["enemy x far right", (bp) => (bp.enemies[0].x = 99999)],
  ["enemy y negative", (bp) => (bp.enemies[0].y = -1)],
  ["enemy x at world edge", (bp) => (bp.enemies[0].x = bp.physics.worldWidth)],
  ["pickup x negative", (bp) => (bp.pickups[0].x = -10)],
  ["pickup y below world", (bp) => (bp.pickups[0].y = bp.physics.worldHeight + 1)],
  ["spawn past right edge", (bp) => (bp.spawn.x = bp.physics.worldWidth - 20)],
  ["spawn at right hitbox edge", (bp) => (bp.spawn.x = bp.physics.worldWidth - 34)],
  ["spawn below world", (bp) => (bp.spawn.y = bp.physics.worldHeight - 10)],
  ["spawn inside platform", (bp) => (bp.spawn.y = bp.platforms[0].y - 20)],
  ["spawn over pit", (bp) => (bp.platforms = bp.platforms.filter((p: Bp) => p.x > 200))],
  [
    "spawn ground only below worldHeight",
    (bp) => {
      bp.platforms = bp.platforms.filter((p: Bp) => p.x > bp.spawn.x + 34 || p.x + p.width < bp.spawn.x);
      bp.platforms.push({ x: bp.spawn.x - 20, y: bp.physics.worldHeight + 10, width: 120, height: 40 });
    }
  ],
  [
    "huge platform array",
    (bp) => {
      for (let i = 0; i < 200_000; i += 1) bp.platforms.push({ x: bp.physics.worldWidth - 20, y: 40, width: 10, height: 24 });
    }
  ],
  ["maxFallSpeed tunnels", (bp) => (bp.physics.maxFallSpeed = 99999)],
  ["maxFallSpeed just safe", (bp) => (bp.physics.maxFallSpeed = 4249)],
  ["mode unknown", (bp) => (bp.mode = "hex-grid")],
  ["skill name blank", (bp) => (bp.skills[0].name = " ")],
  ["skill kind invalid", (bp) => (bp.skills[0].kind = "laser")],
  ["maxJumps zero", (bp) => (bp.physics.maxJumps = 0)],
  ["platforms empty", (bp) => (bp.platforms = [])],
  ["unknown enemy type", (bp) => (bp.enemies[0].enemyTypeId = "ghost")],
  ["duplicate enemy id", (bp) => bp.enemies.push({ ...bp.enemies[0] })],
  ["patrol min not finite", (bp) => (bp.enemies[0].patrolMinX = "bad")],
  ["goal out of bounds", (bp) => (bp.goal.x = bp.physics.worldWidth)],
  ["pickup heal negative", (bp) => (bp.pickups[0].heal = -1)],
  ["enemies not array", (bp) => (bp.enemies = {})]
];

const SOURCES = [
  "apps/ddos-bastion/src/blueprint.json",
  "power/skills/summon-defense-app/templates/action-blueprint.template.json"
];

describe("core vs Power side-scroll-2d validator parity", () => {
  for (const source of SOURCES) {
    it.each(MUTATIONS)(`${source}: %s yields identical valid booleans`, (_name, mutate) => {
      const bp = structuredClone(loadJson(source)) as Bp;
      mutate(bp);
      const core = validateActionBlueprint(bp);
      const pow = power.validateWorldBlueprint(bp);
      expect(pow.valid, JSON.stringify({ core: core.issues, power: pow.issues })).toBe(core.valid);
    });
  }

  it("ships valid blueprints and rejects the targeted semantic mutations in both validators", () => {
    const bp = loadJson(SOURCES[0]!) as Bp;
    expect(validateActionBlueprint(bp).valid).toBe(true);
    expect(power.validateWorldBlueprint(bp).valid).toBe(true);
    for (const name of ["weakTag number", "enemy x far right", "spawn inside platform", "maxFallSpeed tunnels", "spawn ground only below worldHeight"]) {
      const mutate = MUTATIONS.find(([n]) => n === name)![1];
      const bad = structuredClone(bp);
      mutate(bad);
      expect(validateActionBlueprint(bad).valid, name).toBe(false);
      expect(power.validateWorldBlueprint(bad).valid, name).toBe(false);
    }
  });

  it("validates huge platform arrays in both validators without a RangeError", () => {
    const bp = structuredClone(loadJson(SOURCES[0]!)) as Bp;
    MUTATIONS.find(([n]) => n === "huge platform array")![1](bp);
    expect(() => validateActionBlueprint(bp)).not.toThrow();
    expect(validateActionBlueprint(bp).valid).toBe(true);
    expect(power.validateWorldBlueprint(bp).valid).toBe(true);
  });
});

describe("Power side-scroll-2d balance budget", () => {
  const analyze = (bp: Bp): ActionBalance => powerAction.analyzeActionBalance(bp, powerAction.validateActionBlueprint(bp));

  it("excludes pickups embedded inside solid platforms from the reachable budget", () => {
    const bp = structuredClone(loadJson(SOURCES[1]!)) as Bp;
    const base = analyze(bp).stageSummary;
    expect(base.embeddedPickupCount).toBe(0);
    expect(base.totalAvailableBudget).toBe(base.theoreticalBudgetCeiling);

    const ground = bp.platforms[0] as Bp;
    bp.pickups.push({ x: ground.x + ground.width / 2, y: ground.y + ground.height / 2, value: 500 });
    const report = analyze(bp);
    expect(report.stageSummary.embeddedPickupCount).toBe(1);
    expect(report.stageSummary.pickupBudgetTotal).toBe((base.pickupBudgetTotal as number) + 500);
    expect(report.stageSummary.reachablePickupBudget).toBe(base.reachablePickupBudget);
    expect(report.stageSummary.totalAvailableBudget).toBe(base.totalAvailableBudget);
    expect(report.stageSummary.theoreticalBudgetCeiling).toBe((base.theoreticalBudgetCeiling as number) + 500);
    expect(report.warnings.some((w) => w.includes("inside solid platforms"))).toBe(true);
  });

  it("reports a zero upgrade ratio without Infinity or tight-budget warnings when every skill is maxLevel 1", () => {
    const bp = structuredClone(loadJson(SOURCES[1]!)) as Bp;
    for (const s of bp.skills) s.maxLevel = 1;
    bp.resources.startingBudget = 0;
    bp.pickups = [];
    for (const et of bp.enemyTypes) et.reward = 0;
    const report = analyze(bp);
    expect(report.stageSummary.totalUpgradeCostAllSkills).toBe(0);
    expect(report.stageSummary.upgradeBudgetRatio).toBe(0);
    expect(JSON.stringify(report)).not.toContain("Infinity");
    expect(report.warnings.some((w) => w.includes("upgrade"))).toBe(false);
  });
});
