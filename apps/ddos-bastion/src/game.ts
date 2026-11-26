import {
  applyActionCommand,
  createActionSimulation,
  getSkillDamage,
  getSkillUpgradeCost,
  stepActionSimulation,
  type ActionCommand,
  type ActionEvent,
  type ActionInput,
  type ActionState,
  type ActionWorldBlueprint,
  type SkillBlueprint,
  type SkillSlotState
} from "@kiroween/flow-defense-core";
import { computeCamera, type CameraState } from "./camera";
import { HIT_STOP_BOSS_GAP_MS, HIT_STOP_MS, hitPopup, hitStopCause } from "./combat-fx";
import { isCooldownNudge, runbookMessage } from "./runbook";

// Camera helpers moved to camera.ts; re-exported so existing imports from "./game" keep working.
export * from "./camera";

export const FEED_LIMIT = 50;
export const TOAST_MS = 3000;
export const MAX_FRAME_MS = 250;
export const POPUP_MS = 900;
export const CALLOUT_MS = 750;
export const RING_MS = 520;
export const BEAM_MS = 240;
export const DASH_TRAIL_MS = 240;
export const LEAK_FLASH_MS = 600;
export const SLA_PULSE_MS = 1000;
export const SLA_ALARM_RATIO = 0.3;
export const POPUP_LIMIT = 28;

export const VOCAB = {
  startRun: "LAUNCH RUN",
  bossDemo: "Boss Arena Demo",
  upgrade: "Upgrade",
  maxLevel: "MAX",
  victory: "INCIDENT RESOLVED",
  defeat: "SLA BREACHED",
  replay: "RETRY INCIDENT",
  rejected: "Runbook rejected that action.",
  chronicle: "Syslog"
} as const;

export type Speed = "1x" | "2x" | "pause";
export const SPEED_FACTOR: Record<Speed, number> = { "1x": 1, "2x": 2, pause: 0 };

export interface FeedLine {
  seq: number;
  text: string;
  kind: "info" | "good" | "bad";
}

export interface DashGhost {
  x: number;
  y: number;
  facing: 1 | -1;
  bornMs: number;
}

export interface Popup {
  x: number;
  y: number;
  text: string;
  color: "good" | "warn" | "bad";
  bornMs: number;
  /** "sm" for plain damage numbers; labelled callouts use the default size. */
  size?: "sm" | "md";
}

export interface ActionEffects {
  rings: { x: number; y: number; radius: number; colorId: string; bornMs: number }[];
  beams: { x0: number; y0: number; x1: number; y1: number; colorId: string; bornMs: number }[];
  trails: DashGhost[];
  popups: Popup[];
  leakFlashUntilMs: number;
  bossBannerUntilMs: number;
}

export interface ActionGameView {
  sim: ActionState;
  speed: Speed;
  camera: CameraState;
  feed: FeedLine[];
  effects: ActionEffects;
  eliminated: number;
  pickupsCollected: number;
  computeSpent: number;
  bossDefeated: boolean;
  toast: { text: string; untilMs: number } | null;
  effectsClockMs: number;
  animClockMs: number;
  lastZone: number;
  /** Remaining hit-stop freeze; consumed before the next simulation step. */
  hitStopRemainingMs: number;
  /** Effects-clock time before which another boss-hit freeze is ignored. */
  hitStopReadyAtMs: number;
  /** True after `jumpToBoss()` until `retry()`. */
  bossDemo: boolean;
  /** Last cast attempted during cooldown; `seq` increases on every nudge. */
  cooldownNudge: { skillId: string; seq: number } | null;
}

export interface SkillCardSummary {
  slot: SkillSlotState;
  blueprint: SkillBlueprint;
  damage: number;
  upgradeCost: number | null;
}

export interface ActionGame {
  readonly view: ActionGameView;
  tick(deltaMs: number): void;
  dispatch(cmd: ActionCommand): boolean;
  ingest(events: ActionEvent[]): void;
  setInput(input: ActionInput): void;
  castSkill(indexOrId: number | string): boolean;
  upgradeSkill(indexOrId: number | string): boolean;
  startRun(): void;
  jumpToBoss(): void;
  setSpeed(s: Speed): void;
  skillSummaries(): SkillCardSummary[];
  retry(): void;
  drainEvents(): ActionEvent[];
}

export function frameDt(deltaMs: number, speed: Speed): number {
  const d = Number.isFinite(deltaMs) ? Math.min(Math.max(deltaMs, 0), MAX_FRAME_MS) : 0;
  return d * SPEED_FACTOR[speed];
}

export function zoneForX(x: number, worldWidth: number): { index: number; label: string } {
  const w = worldWidth > 0 ? worldWidth : 3600;
  const ratio = x / w;
  if (ratio < 0.34) return { index: 1, label: "ZONE 01 // INGRESS EDGE" };
  if (ratio < 0.68) return { index: 2, label: "ZONE 02 // MIDDLEWARE CATWALKS" };
  return { index: 3, label: "ZONE 03 // ORIGIN CORE ARENA" };
}

function freshEffects(): ActionEffects {
  return {
    rings: [],
    beams: [],
    trails: [],
    popups: [],
    leakFlashUntilMs: 0,
    bossBannerUntilMs: 0
  };
}

function freshView(blueprint: ActionWorldBlueprint): ActionGameView {
  const sim = createActionSimulation(blueprint);
  const cam = computeCamera(
    sim.player,
    blueprint.physics.worldWidth,
    blueprint.physics.worldHeight,
    960,
    blueprint.physics.worldHeight
  );
  return {
    sim,
    speed: "1x",
    camera: cam,
    feed: [],
    effects: freshEffects(),
    eliminated: 0,
    pickupsCollected: 0,
    computeSpent: 0,
    bossDefeated: false,
    toast: null,
    effectsClockMs: 0,
    animClockMs: 0,
    lastZone: 1,
    hitStopRemainingMs: 0,
    hitStopReadyAtMs: 0,
    bossDemo: false,
    cooldownNudge: null
  };
}

export function createGame(blueprint: ActionWorldBlueprint): ActionGame {
  const view = freshView(blueprint);
  let seq = 0;
  let queue: ActionEvent[] = [];
  let lastTrailMs = -Infinity;
  const { budgetLabel, integrityLabel } = blueprint.resources;

  const skillName = (id: string): string => blueprint.skills.find((s) => s.id === id)?.name ?? id;
  const enemyName = (id: string): string => blueprint.enemyTypes.find((e) => e.id === id)?.name ?? id;
  const bossTypeIds = new Set(blueprint.enemyTypes.filter((e) => e.behavior === "boss").map((e) => e.id));
  let nudgeSeq = 0;

  function pushFeed(text: string, kind: FeedLine["kind"]): void {
    seq += 1;
    view.feed.push({ seq, text, kind });
    if (view.feed.length > FEED_LIMIT) view.feed.splice(0, view.feed.length - FEED_LIMIT);
  }

  function resolveSkillId(indexOrId: number | string): string | null {
    if (typeof indexOrId === "string") {
      return blueprint.skills.some((s) => s.id === indexOrId) ? indexOrId : null;
    }
    if (!Number.isInteger(indexOrId)) return null;
    return blueprint.skills[indexOrId - 1]?.id ?? null;
  }

  function ingestOne(e: ActionEvent): void {
    const now = view.effectsClockMs;
    switch (e.type) {
      case "run_started":
        pushFeed("[BOOT] Perimeter run active -- clear threats and stabilize Origin Core", "info");
        break;
      case "skill_cast":
        pushFeed(`[CAST] ${skillName(e.skillId)} Lv.${e.level} triggered`, "info");
        if (e.kind === "slow_nova") {
          const bp = blueprint.skills.find((s) => s.id === e.skillId);
          view.effects.rings.push({ x: e.x, y: e.y, radius: bp?.range ?? 180, colorId: e.skillId, bornMs: now });
        } else if (e.kind === "pierce_beam") {
          const beamRange = blueprint.skills.find((s) => s.id === e.skillId)?.range ?? 0;
          view.effects.beams.push({
            x0: e.x,
            y0: e.y,
            x1: e.x + e.facing * beamRange,
            y1: e.y,
            colorId: e.skillId,
            bornMs: now
          });
        }
        break;
      case "skill_upgraded":
        view.computeSpent += e.cost;
        pushFeed(`[SCALE] ${skillName(e.skillId)} evolved to Lv.${e.level} (-${e.cost} ${budgetLabel})`, "good");
        view.effects.popups.push({
          x: view.sim.player.x + view.sim.player.width / 2,
          y: view.sim.player.y - 16,
          text: `LV.${e.level} ↑`,
          color: "good",
          bornMs: now
        });
        break;
      case "enemy_hit": {
        const pop = hitPopup(e);
        // Stagger plain numbers slightly so volley hits on one target stay readable.
        const jitter = pop.size === "sm" ? ((view.effects.popups.length % 3) - 1) * 10 : 0;
        view.effects.popups.push({ x: e.x + jitter, y: e.y - 26, text: pop.text, color: pop.color, size: pop.size, bornMs: now });
        if (view.effects.popups.length > POPUP_LIMIT) view.effects.popups.splice(0, view.effects.popups.length - POPUP_LIMIT);
        break;
      }
      case "enemy_defeated":
        view.eliminated += 1;
        if (e.isBoss) view.bossDefeated = true;
        pushFeed(`[MITIGATED] ${enemyName(e.blueprintId)} dropped (+${e.reward} ${budgetLabel})`, "good");
        view.effects.popups.push({ x: e.x, y: e.y - 12, text: `+${e.reward}`, color: "good", bornMs: now });
        break;
      case "player_damaged":
        view.effects.leakFlashUntilMs = now + LEAK_FLASH_MS;
        pushFeed(`[BREACH] ${integrityLabel} -${e.damage} (${e.integrityRemaining}% left)`, "bad");
        break;
      case "pickup_collected":
        view.pickupsCollected += 1;
        view.effects.popups.push({
          x: e.x,
          y: e.y - 10,
          text: e.heal > 0 ? `+${e.value} / +${e.heal}%` : `+${e.value}`,
          color: "good",
          bornMs: now
        });
        break;
      case "boss_engaged":
        view.effects.bossBannerUntilMs = now + 2600;
        pushFeed(`[ALERT] ${enemyName(e.blueprintId)} engaged in Zone 03!`, "bad");
        break;
      case "victory":
        pushFeed(`[RESOLVED] Origin Core secured in ${(e.elapsedMs / 1000).toFixed(1)}s`, "good");
        break;
      case "defeat":
        pushFeed(
          e.reason === "pit_fall"
            ? "[SLA BREACH] Operator fell into rack abyss!"
            : `[SLA BREACH] ${integrityLabel} exhausted!`,
          "bad"
        );
        break;
      default:
        break;
    }
  }

  function ingest(events: ActionEvent[]): void {
    for (const e of events) {
      ingestOne(e);
      queue.push(e);
    }
  }

  /** Shared by dispatch() (instant Slow Nova / Dash Shield hits) and tick() so every boss hit can freeze a frame. */
  function triggerHitStop(events: readonly ActionEvent[]): void {
    const now = view.effectsClockMs;
    const cause = hitStopCause(events, bossTypeIds);
    if (cause === "stomp" || (cause === "boss" && now >= view.hitStopReadyAtMs)) {
      view.hitStopRemainingMs = HIT_STOP_MS;
      view.hitStopReadyAtMs = now + HIT_STOP_BOSS_GAP_MS;
    }
  }

  function dispatch(cmd: ActionCommand): boolean {
    // HALT freezes the field; casting would apply instant dash/nova damage to frozen enemies.
    if (cmd.type === "CAST_SKILL" && view.speed === "pause") return false;
    const r = applyActionCommand(view.sim, cmd);
    if (!r.accepted) {
      if (cmd.type === "SET_INPUT") return false;
      if (cmd.type === "CAST_SKILL" && isCooldownNudge(cmd, r.code)) {
        // Cooldown taps never spam Syslog or Toast; the HUD shakes the card and audio plays a short pulse.
        nudgeSeq += 1;
        view.cooldownNudge = { skillId: cmd.skillId, seq: nudgeSeq };
        return false;
      }
      const text = r.code ? runbookMessage(cmd, r.code, view.sim, blueprint) : VOCAB.rejected;
      pushFeed(text, "bad");
      view.toast = { text, untilMs: view.effectsClockMs + TOAST_MS };
      return false;
    }
    view.sim = r.state;
    ingest(r.events);
    triggerHitStop(r.events);
    return true;
  }

  function tick(deltaMs: number): void {
    const capped = Number.isFinite(deltaMs) ? Math.min(Math.max(deltaMs, 0), MAX_FRAME_MS) : 0;
    view.effectsClockMs += capped;
    view.animClockMs += capped * SPEED_FACTOR[view.speed];
    const now = view.effectsClockMs;
    const fx = view.effects;
    fx.rings = fx.rings.filter((r) => now - r.bornMs < RING_MS);
    fx.beams = fx.beams.filter((b) => now - b.bornMs < BEAM_MS);
    fx.trails = fx.trails.filter((t) => now - t.bornMs < DASH_TRAIL_MS);
    fx.popups = fx.popups.filter((p) => now - p.bornMs < POPUP_MS);
    if (view.toast && now >= view.toast.untilMs) view.toast = null;

    if (view.sim.phase === "running" && view.speed !== "pause") {
      // Hit-stop only freezes time left over from an earlier impact; the rest of this frame still simulates.
      const frozen = Math.min(view.hitStopRemainingMs, capped);
      view.hitStopRemainingMs -= frozen;
      const dt = frameDt(capped - frozen, view.speed);
      const r = stepActionSimulation(view.sim, dt);
      view.sim = r.state;
      ingest(r.events);
      triggerHitStop(r.events);
      if (view.sim.player.dashRemainingMs > 0 && now - lastTrailMs >= 36) {
        lastTrailMs = now;
        fx.trails.push({
          x: view.sim.player.x,
          y: view.sim.player.y,
          facing: view.sim.player.facing,
          bornMs: now
        });
      }
      const z = zoneForX(view.sim.player.x, blueprint.physics.worldWidth).index;
      if (z !== view.lastZone) {
        view.lastZone = z;
        pushFeed(`[SECTOR] Entered ${zoneForX(view.sim.player.x, blueprint.physics.worldWidth).label}`, "info");
      }
    }
  }

  return {
    view,
    tick,
    dispatch,
    ingest,
    setInput(input: ActionInput): void {
      if (view.sim.phase === "running" || view.sim.phase === "idle") {
        dispatch({ type: "SET_INPUT", input });
      }
    },
    castSkill(indexOrId: number | string): boolean {
      const id = resolveSkillId(indexOrId);
      if (!id) return false;
      return dispatch({ type: "CAST_SKILL", skillId: id });
    },
    upgradeSkill(indexOrId: number | string): boolean {
      const id = resolveSkillId(indexOrId);
      if (!id) return false;
      return dispatch({ type: "UPGRADE_SKILL", skillId: id });
    },
    startRun(): void {
      if (view.sim.phase === "idle") dispatch({ type: "START_RUN" });
    },
    jumpToBoss(): void {
      dispatch({ type: "JUMP_TO_BOSS" });
      view.bossDemo = true;
      view.lastZone = 3;
      view.effects.bossBannerUntilMs = view.effectsClockMs + 2600;
    },
    setSpeed(s: Speed): void {
      view.speed = s;
    },
    skillSummaries(): SkillCardSummary[] {
      return view.sim.skills.map((slot) => {
        const bp = blueprint.skills.find((s) => s.id === slot.id)!;
        return {
          slot,
          blueprint: bp,
          damage: getSkillDamage(bp, slot.level),
          upgradeCost: slot.level >= bp.maxLevel ? null : getSkillUpgradeCost(bp, slot.level)
        };
      });
    },
    retry(): void {
      Object.assign(view, freshView(blueprint));
      seq = 0;
      queue = [];
      lastTrailMs = -Infinity;
    },
    drainEvents(): ActionEvent[] {
      const out = queue;
      queue = [];
      return out;
    }
  };
}
