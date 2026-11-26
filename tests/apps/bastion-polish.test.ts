import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  applyActionCommand,
  createActionSimulation,
  stepActionSimulation,
  type ActionEvent,
  type ActionState,
  type ActionWorldBlueprint
} from "@kiroween/flow-defense-core";
import {
  CAMERA_BOSS_WEIGHT,
  CAMERA_DASH_FOLLOW_RATE,
  CAMERA_FOLLOW_RATE,
  CAMERA_LOOKAHEAD_RATE,
  CAMERA_LOOKAHEAD_RATIO,
  bossFramingWeight,
  cameraAlpha,
  createCameraRig,
  stepCameraRig,
  type CameraFrameInput
} from "../../apps/ddos-bastion/src/camera";
import {
  HIT_STOP_MS,
  SHAKE_HURT_PX,
  SHAKE_MS,
  createCombatFx,
  drawTurretWindup,
  hitPopup,
  hitStopCause,
  landSquash,
  windupProgress
} from "../../apps/ddos-bastion/src/combat-fx";
import { isBossDemoLaunch, isPauseKey, togglePauseSpeed } from "../../apps/ddos-bastion/src/controls";
import * as gameModule from "../../apps/ddos-bastion/src/game";
import { createGame, frameDt } from "../../apps/ddos-bastion/src/game";
import { bossPhaseKey, corridorPercent, threatOrderForZone } from "../../apps/ddos-bastion/src/intel-bar";
import { buildPostmortem, formatPostmortemMarkdown } from "../../apps/ddos-bastion/src/postmortem";
import {
  LEGACY_RECORDS_KEY,
  RECORDS_KEY,
  clearSessionRecords,
  defaultStorage,
  describeRecord,
  getBest,
  readRecords,
  recordBucket,
  recordVictory
} from "../../apps/ddos-bastion/src/records";
import { createRenderer } from "../../apps/ddos-bastion/src/renderer";
import { RUNBOOK_FALLBACK, isCooldownNudge, runbookMessage } from "../../apps/ddos-bastion/src/runbook";
import { memoryStorage } from "./fake-dom";

function loadBp(): ActionWorldBlueprint {
  const full = fileURLToPath(new URL("../../apps/ddos-bastion/src/blueprint.json", import.meta.url));
  return JSON.parse(readFileSync(full, "utf8")) as ActionWorldBlueprint;
}

/** Puts the hero just above `enemyId`, falling, so the next step lands a head stomp. */
function stompSetup(state: ActionState, enemyId: string): ActionState {
  const enemy = state.enemies.find((e) => e.id === enemyId)!;
  return {
    ...state,
    player: {
      ...state.player,
      x: enemy.x + enemy.width / 2 - state.player.width / 2,
      y: enemy.y - state.player.height - 2,
      vy: 240,
      vx: 0,
      grounded: false
    }
  };
}

describe("DDoS Bastion D1/D3/D4 blueprint tuning", () => {
  const bp = loadBp();

  it("ships a 1150 HP SYN Flood Tsunami and the phase-1 jump-feel physics", () => {
    expect(bp.enemyTypes.find((e) => e.id === "syn_tsunami")?.maxHp).toBe(1150);
    expect(bp.physics).toMatchObject({
      stompDamage: 46,
      pitFallDamage: 25,
      jumpCutGravityScale: 2.3,
      fallGravityScale: 1.35,
      apexHangThreshold: 60
    });
  });

  it("stompDamage=46 removes a 46 HP Bot Scraper in a single head stomp", () => {
    expect(bp.enemyTypes.find((e) => e.id === "bot_scraper")?.maxHp).toBe(46);
    let state = applyActionCommand(createActionSimulation(bp), { type: "START_RUN" }).state;
    state = stompSetup(state, "z1-bot-3");
    const events: ActionEvent[] = [];
    for (let i = 0; i < 4; i += 1) {
      const r = stepActionSimulation(state, 16);
      state = r.state;
      events.push(...r.events);
    }
    const hit = events.find((e) => e.type === "enemy_hit" && e.enemyId === "z1-bot-3");
    expect(hit).toMatchObject({ source: "stomp", damage: 46 });
    expect(events.some((e) => e.type === "enemy_defeated" && e.enemyId === "z1-bot-3")).toBe(true);
    expect(events.some((e) => e.type === "player_damaged")).toBe(false);
  });

  it("Boss Arena Demo gives a real 1150 HP fight that reaches PHASE 2 // SURGE before the boss falls", () => {
    const game = createGame(bp);
    game.jumpToBoss();
    expect(game.view.bossDemo).toBe(true);
    const boss0 = game.view.sim.enemies.find((e) => e.behavior === "boss")!;
    expect(boss0).toMatchObject({ hp: 1150, maxHp: 1150 });
    expect(bossPhaseKey(boss0)).toBe("standby");
    let surgeAt = -1;
    let frozenTicks = 0;
    let t = 0;
    while (game.view.sim.phase === "running" && t < 20_000) {
      for (let i = 1; i <= 4; i += 1) game.castSkill(i);
      if (game.view.hitStopRemainingMs > 0) frozenTicks += 1;
      game.tick(16);
      t += 16;
      const boss = game.view.sim.enemies.find((e) => e.behavior === "boss");
      if (!boss) break;
      if (surgeAt < 0 && bossPhaseKey(boss) === "surge") surgeAt = t;
    }
    // Even with every skill on cooldown-perfect spam, the boss survives the first two seconds.
    expect(surgeAt).toBeGreaterThan(2000);
    expect(frozenTicks).toBeGreaterThan(0);
  });
});

describe("DDoS Bastion D5 hit-stop and combat feedback", () => {
  const bp = loadBp();

  it("freezes only the following frames for 55ms after a stomp, then resumes with the leftover time", () => {
    const game = createGame(bp);
    game.startRun();
    game.view.sim = stompSetup(game.view.sim, "z1-bot-3");
    game.tick(16);
    expect(game.drainEvents().some((e) => e.type === "enemy_hit" && e.source === "stomp")).toBe(true);
    expect(game.view.hitStopRemainingMs).toBe(HIT_STOP_MS);
    const frozenAt = game.view.sim.elapsedMs;
    game.tick(16);
    game.tick(16);
    game.tick(16);
    expect(game.view.sim.elapsedMs).toBe(frozenAt);
    game.tick(16); // 7ms of freeze left, 9ms simulates.
    expect(game.view.hitStopRemainingMs).toBe(0);
    expect(game.view.sim.elapsedMs).toBeCloseTo(frozenAt + 9, 6);
    game.tick(16);
    expect(game.view.sim.elapsedMs).toBeCloseTo(frozenAt + 25, 6);
  });

  it("a single instant Slow Nova hit on the boss inside dispatch() also arms the 55ms hit-stop", () => {
    const game = createGame(bp);
    game.jumpToBoss();
    const boss = game.view.sim.enemies.find((e) => e.behavior === "boss")!;
    game.view.sim = {
      ...game.view.sim,
      player: { ...game.view.sim.player, x: boss.x - game.view.sim.player.width - 20, y: boss.y + boss.height - game.view.sim.player.height }
    };
    game.drainEvents();
    expect(game.view.hitStopRemainingMs).toBe(0);
    expect(game.castSkill("rate_limiter")).toBe(true);
    const hits = game.drainEvents().filter((e) => e.type === "enemy_hit" && e.blueprintId === boss.blueprintId);
    expect(hits).toHaveLength(1);
    expect(game.view.hitStopRemainingMs).toBe(HIT_STOP_MS);
  });

  it("identifies stomp and boss impacts and labels every hit with a damage number", () => {
    const bossIds = new Set(["syn_tsunami"]);
    const hit = (o: Partial<Extract<ActionEvent, { type: "enemy_hit" }>>): Extract<ActionEvent, { type: "enemy_hit" }> => ({
      type: "enemy_hit",
      enemyId: "e1",
      blueprintId: "bot_scraper",
      damage: 24,
      damageTag: "compute",
      effectiveness: "normal",
      x: 0,
      y: 0,
      source: "skill",
      ...o
    });
    expect(hitStopCause([hit({})], bossIds)).toBeNull();
    expect(hitStopCause([hit({ blueprintId: "syn_tsunami" })], bossIds)).toBe("boss");
    expect(hitStopCause([hit({ blueprintId: "syn_tsunami" }), hit({ source: "stomp" })], bossIds)).toBe("stomp");
    expect(hitPopup(hit({}))).toEqual({ text: "-24", color: "warn", size: "sm" });
    expect(hitPopup(hit({ source: "stomp", damage: 46 })).text).toBe("STOMP! -46");
    expect(hitPopup(hit({ effectiveness: "weak" })).text).toBe("WEAK! -24");
    expect(hitPopup(hit({ effectiveness: "resist" })).text).toBe("RESIST -24");

    const game = createGame(bp);
    game.ingest([hit({ damage: 24.4 })]);
    expect(game.view.effects.popups.at(-1)).toMatchObject({ text: "-24", size: "sm" });
  });

  it("shakes up to 6px for 120ms, respects reduced motion, and squashes the hero on landing", () => {
    const fx = createCombatFx(new Set(["syn_tsunami"]));
    fx.observe([{ type: "player_damaged", damage: 10, integrityRemaining: 90, source: "contact" }], 1000, false);
    for (let t = 1000; t < 1000 + SHAKE_MS; t += 8) {
      const o = fx.shakeOffset(t, false);
      expect(Math.abs(o.x)).toBeLessThanOrEqual(SHAKE_HURT_PX);
      expect(Math.abs(o.y)).toBeLessThanOrEqual(SHAKE_HURT_PX);
    }
    expect(fx.shakeOffset(1000 + SHAKE_MS, false)).toEqual({ x: 0, y: 0 });
    expect(fx.shakeOffset(1010, true)).toEqual({ x: 0, y: 0 });

    fx.observe([{ type: "player_landed", x: 0, y: 0 }], 2000, false);
    expect(fx.landAgeMs(2030)).toBe(30);
    const sq = landSquash(30, false);
    expect(sq.sx).toBeGreaterThan(1);
    expect(sq.sy).toBeLessThan(1);
    expect(landSquash(100, false)).toEqual({ sx: 1, sy: 1 });
    expect(landSquash(30, true)).toEqual({ sx: 1, sy: 1 });
  });

  it("spawns fading debris on enemy_defeated only without reduced motion", () => {
    const count = (reducedMotion: boolean): number => {
      const fx = createCombatFx(new Set());
      fx.observe([{ type: "enemy_defeated", enemyId: "z1-bot-1", blueprintId: "bot_scraper", reward: 22, isBoss: false, x: 360, y: 520 }], 0, reducedMotion);
      let rects = 0;
      const ctx = { save() {}, restore() {}, fillRect: () => { rects += 1; }, globalAlpha: 1, fillStyle: "" } as unknown as CanvasRenderingContext2D;
      fx.drawDebris(ctx, { x: 0, y: 0, viewWidth: 960, viewHeight: 640, scale: 1 }, 100);
      return rects;
    };
    expect(count(false)).toBeGreaterThan(0);
    expect(count(true)).toBe(0);
  });

  it("draws a charge telegraph only while an SQLi turret winds up", () => {
    const sim = createActionSimulation(loadBp());
    const turret = sim.enemies.find((e) => e.behavior === "turret")!;
    expect(windupProgress(turret)).toBeNull();
    let arcs = 0;
    const ctx = new Proxy({}, {
      get: (_t, k) => (k === "arc" ? () => { arcs += 1; } : () => undefined),
      set: () => true
    }) as unknown as CanvasRenderingContext2D;
    const cam = { x: 0, y: 0, viewWidth: 960, viewHeight: 640, scale: 1 };
    drawTurretWindup(ctx, turret, cam);
    expect(arcs).toBe(0);
    const charging = { ...turret, windupRemainingMs: 100 };
    expect(windupProgress(charging)).toBeCloseTo(1 - 100 / 350, 6);
    drawTurretWindup(ctx, charging, cam);
    expect(arcs).toBeGreaterThan(0);
  });
});

describe("DDoS Bastion D6/G6 cooldown nudges and Runbook rejection copy", () => {
  const bp = loadBp();

  it("a cooldown tap writes no Syslog line or Toast and bumps the card nudge instead", () => {
    const game = createGame(bp);
    game.jumpToBoss();
    expect(game.castSkill(1)).toBe(true);
    const feedLen = game.view.feed.length;
    for (let i = 0; i < 5; i += 1) expect(game.castSkill(1)).toBe(false);
    expect(game.view.feed).toHaveLength(feedLen);
    expect(game.view.toast).toBeNull();
    expect(game.view.cooldownNudge).toEqual({ skillId: "edge_cdn", seq: 5 });
    expect(isCooldownNudge({ type: "CAST_SKILL", skillId: "edge_cdn" }, "ON_COOLDOWN")).toBe(true);
    expect(isCooldownNudge({ type: "UPGRADE_SKILL", skillId: "edge_cdn" }, "ON_COOLDOWN")).toBe(false);
  });

  it("maps every RejectionCode to NOC runbook copy without internal skill ids", () => {
    const game = createGame(bp);
    game.startRun();
    game.view.sim = { ...game.view.sim, budget: 0 };
    expect(game.upgradeSkill(1)).toBe(false);
    const line = game.view.feed.at(-1)!;
    expect(line.kind).toBe("bad");
    expect(line.text).toBe("[RUNBOOK] Scale-up denied -- Edge CDN Lv.2 needs 75 Compute (have 0).");
    expect(game.view.toast?.text).toBe(line.text);

    const sim = game.view.sim;
    const cast = { type: "CAST_SKILL", skillId: "waf_engine" } as const;
    const msgs = [
      runbookMessage(cast, "ON_COOLDOWN", sim, bp),
      runbookMessage({ type: "UPGRADE_SKILL", skillId: "waf_engine" }, "MAX_LEVEL", sim, bp),
      runbookMessage(cast, "INVALID_PHASE", { ...sim, phase: "idle" }, bp),
      runbookMessage(cast, "INVALID_PHASE", { ...sim, phase: "defeat" }, bp),
      runbookMessage({ type: "CAST_SKILL", skillId: "nope_x" }, "UNKNOWN_ENTITY", sim, bp),
      runbookMessage(cast, "INVALID_COMMAND", sim, bp),
      runbookMessage(cast, undefined, sim, bp)
    ];
    expect(msgs[0]).toContain("WAF Rule Engine");
    expect(msgs[1]).toBe("[RUNBOOK] WAF Rule Engine already runs at max tier (Lv.3).");
    expect(msgs[2]).toContain("LAUNCH RUN");
    expect(msgs[3]).toContain("Incident already closed");
    expect(msgs[5]).toBe(RUNBOOK_FALLBACK);
    expect(msgs[6]).toBe(RUNBOOK_FALLBACK);
    for (const m of msgs) {
      expect(m.startsWith("[RUNBOOK]")).toBe(true);
      for (const id of [...bp.skills.map((s) => s.id), "nope_x"]) expect(m).not.toContain(id);
    }
  });
});

describe("DDoS Bastion G5 localStorage best records", () => {
  const bp = loadBp();
  beforeEach(clearSessionRecords);

  it("stores the highest score and fastest clear per blueprint id, with a separate Boss Demo slot", () => {
    const store = memoryStorage();
    const first = recordVictory(bp.id, 9000, 60_000, store);
    expect(first).toMatchObject({ previous: null, isNewBest: true, best: { score: 9000, bestElapsedMs: 60_000 } });
    const worse = recordVictory(bp.id, 8000, 70_000, store);
    expect(worse.isNewBest).toBe(false);
    const faster = recordVictory(bp.id, 8500, 50_000, store);
    expect(faster).toMatchObject({ newScore: false, newTime: true, best: { score: 9000, bestElapsedMs: 50_000 } });
    expect(getBest(bp.id, store)).toEqual({ score: 9000, bestElapsedMs: 50_000 });
    expect(recordBucket(true)).toBe("bossDemo");
    expect(recordBucket(false)).toBe("normal");
    expect(getBest(bp.id, store, "bossDemo")).toBeNull();
    expect(JSON.parse(store.data.get(RECORDS_KEY)!)).toEqual({ normal: { [bp.id]: { score: 9000, bestElapsedMs: 50_000 } }, bossDemo: {} });

    expect(describeRecord(faster).line).toBe("NEW BEST! 9000 pts · 0:50 (prev 9000 pts · 1:00)");
    expect(describeRecord(worse)).toEqual({ newBest: false, line: "Best 9000 pts · 1:00 (not beaten this run)" });
    expect(describeRecord(null, null).line).toBe("No clear recorded yet");
  });

  it("treats Object.prototype names like constructor / toString as ordinary first-clear blueprint ids", () => {
    for (const id of ["constructor", "toString", "__proto__", "valueOf"]) {
      const store = memoryStorage();
      expect(getBest(id, store), id).toBeNull();
      const first = recordVictory(id, 7000, 80_000, store);
      expect(first, id).toMatchObject({ previous: null, isNewBest: true, newScore: true, newTime: true });
      expect(getBest(id, store), id).toEqual({ score: 7000, bestElapsedMs: 80_000 });
      expect(getBest(id, store, "bossDemo"), id).toBeNull();
    }
  });

  it("never throws on missing, corrupt, or throwing storage", () => {
    expect(readRecords(null)).toEqual({});
    expect(recordVictory(bp.id, 100, 1000, null).isNewBest).toBe(true);
    clearSessionRecords();
    const corrupt = memoryStorage();
    corrupt.data.set(RECORDS_KEY, "{not json");
    expect(readRecords(corrupt)).toEqual({});
    corrupt.data.set(RECORDS_KEY, JSON.stringify({ [bp.id]: { score: -1, bestElapsedMs: "x" } }));
    expect(getBest(bp.id, corrupt)).toBeNull();
    clearSessionRecords();
    const failing = memoryStorage(true);
    expect(() => recordVictory(bp.id, 100, 1000, failing)).not.toThrow();
    // The unsaved best lives in the session table only.
    expect(getBest(bp.id, failing)).toEqual({ score: 100, bestElapsedMs: 1000 });
    expect(failing.data.size).toBe(0);
    clearSessionRecords();
    expect(getBest(bp.id, failing)).toBeNull();

    const desc = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
    Object.defineProperty(globalThis, "localStorage", { configurable: true, get: () => { throw new Error("denied"); } });
    try {
      expect(defaultStorage()).toBeNull();
    } finally {
      if (desc) Object.defineProperty(globalThis, "localStorage", desc);
      else delete (globalThis as { localStorage?: unknown }).localStorage;
    }
  });

  it("keeps Boss Demo clears in their own bucket even when a blueprint id looks like the old demo key", () => {
    const store = memoryStorage();
    const tricky = `${bp.id}#boss-demo`;
    recordVictory(tricky, 5000, 30_000, store);
    expect(recordVictory(bp.id, 2000, 20_000, store, "bossDemo")).toMatchObject({ previous: null, isNewBest: true, persisted: true });
    expect(getBest(tricky, store)).toEqual({ score: 5000, bestElapsedMs: 30_000 });
    expect(getBest(bp.id, store)).toBeNull();
    expect(getBest(bp.id, store, "bossDemo")).toEqual({ score: 2000, bestElapsedMs: 20_000 });
    const file = JSON.parse(store.data.get(RECORDS_KEY)!) as Record<string, Record<string, unknown>>;
    expect(Object.keys(file)).toEqual(["normal", "bossDemo"]);
    expect(Object.keys(file.normal!)).toEqual([tricky]);
    expect(Object.keys(file.bossDemo!)).toEqual([bp.id]);
  });

  it("migrates v1 flat records into the normal / bossDemo buckets", () => {
    const store = memoryStorage();
    store.data.set(LEGACY_RECORDS_KEY, JSON.stringify({ [bp.id]: { score: 10, bestElapsedMs: 9000 }, [`${bp.id}#boss-demo`]: { score: 4, bestElapsedMs: 3000 } }));
    expect(getBest(bp.id, store)).toEqual({ score: 10, bestElapsedMs: 9000 });
    expect(getBest(bp.id, store, "bossDemo")).toEqual({ score: 4, bestElapsedMs: 3000 });
    expect(getBest(`${bp.id}#boss-demo`, store)).toBeNull();
  });

  it("does not hail a worse rerun as NEW BEST! when storage is unavailable", () => {
    clearSessionRecords();
    for (const store of [null, memoryStorage(true)]) {
      clearSessionRecords();
      const first = recordVictory(bp.id, 9000, 60_000, store);
      expect(first).toMatchObject({ isNewBest: true, persisted: false });
      expect(describeRecord(first).line).toBe("NEW BEST! 9000 pts · 1:00 (first clear) · this session only");
      const worse = recordVictory(bp.id, 8000, 70_000, store);
      expect(worse).toMatchObject({ previous: { score: 9000, bestElapsedMs: 60_000 }, isNewBest: false, persisted: false });
      expect(describeRecord(worse).newBest).toBe(false);
      expect(getBest(bp.id, store, "bossDemo")).toBeNull();
    }
    clearSessionRecords();
  });

  it("writes the record note into the Markdown postmortem", () => {
    const game = createGame(bp);
    game.view.sim = { ...game.view.sim, phase: "victory", integrity: 100, elapsedMs: 42_000, score: 9000 };
    const note = describeRecord(recordVictory(bp.id, 9000, 42_000, memoryStorage()));
    const pm = buildPostmortem(game.view, bp, note);
    expect(pm.newBest).toBe(true);
    const md = formatPostmortemMarkdown(pm);
    expect(md).toContain("**NEW BEST!**");
    expect(md).toContain("| Personal Best | NEW BEST! 9000 pts · 0:42 (first clear) |");
    const plain = formatPostmortemMarkdown(buildPostmortem(game.view, bp));
    expect(plain).not.toContain("Personal Best");
  });
});

describe("DDoS Bastion G1/G7 deep link and pause shortcuts", () => {
  it("parses ?demo=boss case-insensitively and ignores other values", () => {
    expect(isBossDemoLaunch("?demo=boss")).toBe(true);
    expect(isBossDemoLaunch("?foo=1&demo=BOSS")).toBe(true);
    expect(isBossDemoLaunch("")).toBe(false);
    expect(isBossDemoLaunch("?demo=wave5")).toBe(false);
  });

  it("toggles HALT with P / Escape only when no studio or Run_Overlay is open", () => {
    const k = (code: string, extra: Partial<KeyboardEvent> = {}) =>
      ({ code, key: code === "Escape" ? "Escape" : "p", repeat: false, ctrlKey: false, metaKey: false, altKey: false, ...extra }) as KeyboardEvent;
    const free = { studioOpen: false, overlayOpen: false };
    expect(isPauseKey(k("KeyP"), free)).toBe(true);
    expect(isPauseKey(k("Escape"), free)).toBe(true);
    expect(isPauseKey(k("KeyP"), { studioOpen: true, overlayOpen: false })).toBe(false);
    expect(isPauseKey(k("Escape"), { studioOpen: false, overlayOpen: true })).toBe(false);
    expect(isPauseKey(k("KeyP", { repeat: true }), free)).toBe(false);
    expect(isPauseKey(k("KeyP", { metaKey: true }), free)).toBe(false);
    expect(isPauseKey(k("KeyO"), free)).toBe(false);
    expect(togglePauseSpeed("1x")).toBe("pause");
    expect(togglePauseSpeed("2x")).toBe("pause");
    expect(togglePauseSpeed("pause")).toBe("1x");
    // The "2x" Speed stays in game.ts for tooling and tests.
    expect(frameDt(16, "2x")).toBe(32);
  });
});

describe("DDoS Bastion D10 camera rig", () => {
  const frame = (over: Partial<CameraFrameInput> & { px: number; facing?: 1 | -1; dash?: number }): CameraFrameInput => ({
    player: { x: over.px, y: 496, width: 34, height: 44, facing: over.facing ?? 1, dashRemainingMs: over.dash ?? 0 },
    worldWidth: 3600,
    worldHeight: 640,
    viewWidth: 1000,
    viewHeight: 640,
    dtMs: 16,
    reducedMotion: false,
    boss: null,
    ...over
  });

  it("re-exports the camera API from game.ts for existing imports", () => {
    expect(gameModule.stepCameraRig).toBe(stepCameraRig);
    expect(gameModule.CAMERA_LOOKAHEAD_RATIO).toBe(0.06);
  });

  it("eases the facing look-ahead at ~2.5/s so rapid turnarounds never whip the view", () => {
    expect(CAMERA_LOOKAHEAD_RATIO).toBe(0.06);
    expect(CAMERA_LOOKAHEAD_RATE).toBe(2.5);
    const rig = createCameraRig();
    stepCameraRig(rig, frame({ px: 1500 }));
    expect(rig.lookAhead).toBeCloseTo(60, 6);
    const startX = rig.x!;
    stepCameraRig(rig, frame({ px: 1500, facing: -1 }));
    // One 16ms frame moves the offset by 120 * alpha(16ms @ 2.5/s) ~= 4.7px, not the full 120px swing.
    expect(60 - rig.lookAhead).toBeCloseTo(120 * cameraAlpha(16, CAMERA_LOOKAHEAD_RATE), 6);
    let minX = startX;
    let maxX = startX;
    for (let i = 0; i < 120; i += 1) {
      const cam = stepCameraRig(rig, frame({ px: 1500, facing: Math.floor(i / 6) % 2 === 0 ? -1 : 1 }));
      minX = Math.min(minX, cam.x);
      maxX = Math.max(maxX, cam.x);
    }
    expect(maxX - minX).toBeLessThan(1000 * 0.03);
  });

  it("follows faster while dashing", () => {
    expect(CAMERA_DASH_FOLLOW_RATE).toBeGreaterThan(CAMERA_FOLLOW_RATE);
    const run = (dash: number): number => {
      const rig = createCameraRig();
      stepCameraRig(rig, frame({ px: 1500 }));
      const x0 = rig.x!;
      return stepCameraRig(rig, frame({ px: 1900, dash })).x - x0;
    };
    expect(run(200)).toBeGreaterThan(run(0) * 1.5);
  });

  it("pulls the view toward the player/boss midpoint only for a nearby engaged boss", () => {
    expect(bossFramingWeight(300, 1000)).toBeCloseTo(CAMERA_BOSS_WEIGHT, 6);
    expect(bossFramingWeight(1200, 1000)).toBe(0);
    const settle = (boss: CameraFrameInput["boss"]): number => {
      const rig = createCameraRig();
      let x = 0;
      for (let i = 0; i < 400; i += 1) x = stepCameraRig(rig, frame({ px: 2700, boss })).x;
      return x;
    };
    const plain = settle(null);
    const framed = settle({ x: 3150, width: 96 });
    const far = settle({ x: 2700 + 1400, width: 96 });
    expect(framed).toBeGreaterThan(plain);
    expect(far).toBeCloseTo(plain, 6);
  });

  it("snaps to the plain deadzone camera under reduced motion", () => {
    const rig = createCameraRig();
    stepCameraRig(rig, frame({ px: 1500, reducedMotion: true }));
    expect(rig.lookAhead).toBe(0);
    const cam = stepCameraRig(rig, frame({ px: 2000, reducedMotion: true }));
    expect(cam.x).toBeCloseTo(2017 - 1000 * 0.5, 6);
  });
});

describe("DDoS Bastion D8/D9 intel helpers and renderer scanline pattern", () => {
  const bp = loadBp();

  it("orders intel chips by the current zone, including the boss in Zone 03", () => {
    expect(threatOrderForZone(bp, 1)).toEqual({ here: ["bot_scraper"], later: ["cache_stampede", "sqli_payload", "syn_tsunami"] });
    expect(threatOrderForZone(bp, 3).here).toEqual(["cache_stampede", "syn_tsunami"]);
    expect(corridorPercent(1800, 3600)).toBe("50.0%");
    expect(corridorPercent(-50, 3600)).toBe("0.0%");
    expect(corridorPercent(5000, 3600)).toBe("100.0%");
    expect(bossPhaseKey(undefined)).toBe("mitigated");
    expect(bossPhaseKey({ hp: 575, maxHp: 1150, engaged: true })).toBe("surge");
    expect(bossPhaseKey({ hp: 900, maxHp: 1150, engaged: true })).toBe("engaged");
  });

  describe("scanlines", () => {
    beforeEach(() => {
      vi.stubGlobal(
        "OffscreenCanvas",
        class {
          constructor(readonly width: number, readonly height: number) {}
          getContext() {
            return { fillStyle: "", fillRect: () => undefined };
          }
        }
      );
    });
    afterEach(() => vi.unstubAllGlobals());

    it("fills one reusable CanvasPattern instead of a per-row fillRect loop", () => {
      const rects: Array<[number, number, number, number]> = [];
      let patterns = 0;
      const ctx = new Proxy({}, {
        get(_t, key) {
          if (key === "fillRect") return (x: number, y: number, w: number, h: number) => rects.push([x, y, w, h]);
          if (key === "createPattern") return () => { patterns += 1; return { pattern: true }; };
          if (key === "measureText") return (t: string) => ({ width: t.length * 6 });
          if (key === "createRadialGradient" || key === "createLinearGradient") return () => ({ addColorStop: () => undefined });
          if (key === "getTransform") return () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 });
          return () => undefined;
        },
        set: () => true
      }) as unknown as CanvasRenderingContext2D;
      const canvas = { getContext: () => ctx, width: 0, height: 0 } as unknown as HTMLCanvasElement;
      const renderer = createRenderer(canvas, { clientWidth: 1280, clientHeight: 720 } as unknown as HTMLElement);
      const game = createGame(bp);
      renderer.render(game.view, 0);
      renderer.render(game.view, 16);
      expect(patterns).toBe(1);
      expect(rects.filter(([, , w, h]) => w === 1280 && h === 1)).toHaveLength(0);
      expect(rects.filter(([x, y, w, h]) => x === 0 && y === 0 && w === 1280 && h === 720)).toHaveLength(2);
    });
  });
});
