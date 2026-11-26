import {
  applyActionCommand,
  createActionSimulation,
  getSkillDamage,
  getSkillUpgradeCost,
  stepActionSimulation,
  type ActionCommand,
  type ActionEvent,
  type ActionInput,
  type ActionPlayerState,
  type ActionState,
  type ActionWorldBlueprint,
  type SkillBlueprint,
  type SkillSlotState
} from "@kiroween/flow-defense-core";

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

export interface CameraState {
  x: number;
  y: number;
  viewWidth: number;
  viewHeight: number;
  scale: number;
}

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

/* ------------------------------------------------------------------ */
/* Pure viewport & camera helpers                                      */
/* ------------------------------------------------------------------ */

export function effectiveDpr(v: number): number {
  return typeof v === "number" && Number.isFinite(v) && v > 0 ? v : 1;
}

export function backingSize(cssPx: number, dpr: number): number {
  const size = Math.round(cssPx * effectiveDpr(dpr));
  return Number.isFinite(size) ? size : Math.round(cssPx);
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

/** Computes responsive viewport scale and visible world dimensions for the 640px-tall platformer world. */
export function computeViewportLayout(
  canvasWidth: number,
  canvasHeight: number,
  worldHeight: number
): { scale: number; viewWidth: number; viewHeight: number } {
  if (!(canvasWidth > 0) || !(canvasHeight > 0) || !(worldHeight > 0)) {
    return { scale: 1, viewWidth: 960, viewHeight: 640 };
  }
  const scale = canvasHeight / worldHeight;
  const viewWidth = canvasWidth / scale;
  return { scale, viewWidth, viewHeight: worldHeight };
}

export const CAMERA_DEADZONE_LEFT = 0.32;
export const CAMERA_DEADZONE_RIGHT = 0.5;
export const CAMERA_INITIAL_ANCHOR = 0.4;
export const CAMERA_FOLLOW_RATE = 5.5;
export const CAMERA_SETTLE_EPSILON = 0.1;

/** Frame-rate-independent exponential smoothing factor for horizontal camera follow. */
export function cameraAlpha(dtMs: number, rate = CAMERA_FOLLOW_RATE): number {
  if (!Number.isFinite(dtMs) || dtMs <= 0 || !Number.isFinite(rate) || rate <= 0) return 0;
  return 1 - Math.exp(-(Math.min(dtMs, MAX_FRAME_MS) / 1000) * rate);
}

/** Tracks the player horizontally with a focus deadzone and clamps the viewport inside world bounds. */
export function computeCamera(
  player: Pick<ActionPlayerState, "x" | "y" | "width" | "height" | "facing">,
  worldWidth: number,
  worldHeight: number,
  viewWidth: number,
  viewHeight: number,
  prevX?: number,
  smoothing = 1
): CameraState {
  const vw = Math.max(1, Math.min(worldWidth, viewWidth));
  const vh = Math.max(1, Math.min(worldHeight, viewHeight));
  const maxX = Math.max(0, worldWidth - vw);
  const centerX = player.x + player.width / 2;
  let nextX: number;
  if (prevX === undefined || !Number.isFinite(prevX)) {
    nextX = Math.max(0, Math.min(maxX, centerX - vw * CAMERA_INITIAL_ANCHOR));
  } else {
    const clampedPrevX = Math.max(0, Math.min(maxX, prevX));
    const deadLeft = clampedPrevX + vw * CAMERA_DEADZONE_LEFT;
    const deadRight = clampedPrevX + vw * CAMERA_DEADZONE_RIGHT;
    const targetX =
      centerX > deadRight
        ? centerX - vw * CAMERA_DEADZONE_RIGHT
        : centerX < deadLeft
          ? centerX - vw * CAMERA_DEADZONE_LEFT
          : clampedPrevX;
    const clampedTargetX = Math.max(0, Math.min(maxX, targetX));
    const diff = clampedTargetX - clampedPrevX;
    const alpha = Number.isFinite(smoothing) ? Math.min(1, Math.max(0, smoothing)) : 1;
    nextX =
      Math.abs(diff) <= CAMERA_SETTLE_EPSILON
        ? clampedTargetX
        : Math.max(0, Math.min(maxX, clampedPrevX + diff * alpha));
  }
  const targetY = player.y + player.height / 2 - vh * 0.55;
  const maxY = Math.max(0, worldHeight - vh);
  const nextY = Math.max(0, Math.min(maxY, targetY));
  return { x: nextX, y: nextY, viewWidth: vw, viewHeight: vh, scale: 1 };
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
    lastZone: 1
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
      case "enemy_hit":
        if (e.source === "stomp") {
          view.effects.popups.push({ x: e.x, y: e.y - 26, text: `STOMP! -${e.damage}`, color: "good", bornMs: now });
        } else if (e.effectiveness === "weak") {
          view.effects.popups.push({ x: e.x, y: e.y - 26, text: `WEAK! -${e.damage}`, color: "good", bornMs: now });
        } else if (e.effectiveness === "resist") {
          view.effects.popups.push({ x: e.x, y: e.y - 26, text: `RESIST -${e.damage}`, color: "warn", bornMs: now });
        }
        break;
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

  function dispatch(cmd: ActionCommand): boolean {
    // HALT freezes the field; casting would apply instant dash/nova damage to frozen enemies.
    if (cmd.type === "CAST_SKILL" && view.speed === "pause") return false;
    const r = applyActionCommand(view.sim, cmd);
    if (!r.accepted) {
      const text = r.reason && r.reason.length > 0 ? r.reason : VOCAB.rejected;
      if (cmd.type !== "SET_INPUT") {
        pushFeed(text, "bad");
        view.toast = { text, untilMs: view.effectsClockMs + TOAST_MS };
      }
      return false;
    }
    view.sim = r.state;
    ingest(r.events);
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
      const dt = frameDt(deltaMs, view.speed);
      const r = stepActionSimulation(view.sim, dt);
      view.sim = r.state;
      ingest(r.events);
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
