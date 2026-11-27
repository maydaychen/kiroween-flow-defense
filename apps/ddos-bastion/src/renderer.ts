import type { ActionEvent, ActiveActionEnemy, ActiveProjectile } from "@kiroween/flow-defense-core";
import { backingSize, computeViewportLayout, createCameraRig, effectiveDpr, stepCameraRig, type CameraState } from "./camera";
import { createCombatFx, drawTurretWindup } from "./combat-fx";
import {
  BEAM_MS,
  DASH_TRAIL_MS,
  MAX_FRAME_MS,
  POPUP_MS,
  RING_MS,
  SLA_ALARM_RATIO,
  SLA_PULSE_MS,
  type ActionGameView
} from "./game";
import { drawParallaxBackdrop, drawPlatformsAndProps, drawSpawnAndGoal, planPlatformProps, type PlatformPropPlacement } from "./side-scroll-scenery";
import { drawHero, drawNode, drawPickup, drawThreat } from "./sprites";
import { COLORS, FONTS, beamColor, rgba } from "./theme";
import { UPGRADE_FX_MS, drawUpgradeBurst, type UpgradeBurst } from "./upgrade-fx";

export interface Renderer {
  readonly camera: CameraState;
  observe(events: readonly ActionEvent[], view: ActionGameView, nowMs: number): void;
  render(view: ActionGameView, nowMs: number): void;
  reset(): void;
}

const SCANLINE_ALPHA = 0.04;

function hashId(id: string): number {
  let h = 0;
  for (let i = 0; i < id.length; i += 1) h = (h * 31 + id.charCodeAt(i)) % 9973;
  return h;
}

function drawBar(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, frac: number, color: string): void {
  ctx.fillStyle = rgba(COLORS.bgCanvas, 0.85);
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = color;
  ctx.fillRect(x, y, w * Math.min(1, Math.max(0, frac)), h);
}

/** Non-filter hit flash fallback: a brief phosphor halo over the struck enemy. */
function drawHitHalo(ctx: CanvasRenderingContext2D, x: number, y: number, size: number): void {
  const r = size * 0.6;
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, rgba(COLORS.textPhosphor, 0.5));
  g.addColorStop(1, rgba(COLORS.textPhosphor, 0));
  ctx.fillStyle = g;
  ctx.fillRect(x - r, y - r, r * 2, r * 2);
  ctx.restore();
}

function drawEnemies(
  ctx: CanvasRenderingContext2D,
  enemies: readonly ActiveActionEnemy[],
  cam: CameraState,
  tMs: number
): void {
  for (const e of enemies) {
    if (e.hp <= 0) continue;
    const cx = e.x + e.width / 2 - cam.x;
    const cy = e.y + e.height / 2 - cam.y;
    if (cx + e.width < -60 || cx - e.width > cam.viewWidth + 60) continue;

    if (e.slowRemainingMs > 0) {
      ctx.beginPath();
      ctx.arc(cx, cy, Math.max(e.width, e.height) * 0.66, 0, Math.PI * 2);
      ctx.fillStyle = rgba(COLORS.accentThrottle, 0.18);
      ctx.fill();
      ctx.strokeStyle = rgba(COLORS.accentThrottle, 0.8);
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }

    const flashing = e.hitFlashMs > 0;
    const size = Math.max(e.width, e.height);
    // A baked white sprite replaces `ctx.filter`; without one (vector pose or no offscreen canvas) a soft halo marks the hit.
    if (drawThreat(ctx, e.blueprintId, cx, cy, size, tMs, hashId(e.id), e.facing, flashing) === false && flashing) drawHitHalo(ctx, cx, cy, size);
    drawTurretWindup(ctx, e, cam);

    const bw = Math.max(36, e.width * 0.9);
    const bx = cx - bw / 2;
    const by = e.y - cam.y - 11;
    const frac = e.maxHp > 0 ? e.hp / e.maxHp : 0;
    const barCol = frac > 0.5 ? COLORS.accentHealthy : frac > 0.25 ? COLORS.accentWaf : COLORS.dangerSla;
    drawBar(ctx, bx, by, bw, 5, frac, barCol);
    if (e.behavior === "boss") {
      ctx.font = `700 10px ${FONTS.telemetry}`;
      ctx.textAlign = "center";
      ctx.fillStyle = COLORS.dangerSla;
      ctx.fillText("BOSS // SYN TSUNAMI", cx, by - 5);
    }
  }
}

function drawProjectiles(
  ctx: CanvasRenderingContext2D,
  projectiles: readonly ActiveProjectile[],
  cam: CameraState,
  tMs: number
): void {
  for (const pr of projectiles) {
    const cx = pr.x + pr.width / 2 - cam.x;
    const cy = pr.y + pr.height / 2 - cam.y;
    if (cx < -80 || cx > cam.viewWidth + 80) continue;

    if (pr.kind === "beam") {
      ctx.save();
      ctx.fillStyle = rgba(COLORS.accentWaf, 0.35);
      ctx.fillRect(pr.x - cam.x - 6, pr.y - cam.y - 3, pr.width + 12, pr.height + 6);
      ctx.fillStyle = "#fde68a";
      ctx.fillRect(pr.x - cam.x, pr.y - cam.y + 3, pr.width, pr.height - 6);
      ctx.restore();
    } else if (pr.kind === "homing") {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(tMs / 120);
      ctx.fillStyle = rgba(COLORS.textPhosphor, 0.9);
      ctx.strokeStyle = COLORS.accentHealthy;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(0, 0, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    } else {
      ctx.save();
      ctx.fillStyle = COLORS.dangerSla;
      ctx.beginPath();
      ctx.arc(cx, cy, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#fbcfe8";
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.restore();
    }
  }
}

/** Draws an Elastic Worker Pool drone sprite on every live homing projectile in `sim.projectiles`. */
function drawPoolDrones(
  ctx: CanvasRenderingContext2D,
  view: ActionGameView,
  cam: CameraState,
  tMs: number,
  reducedMotion: boolean
): void {
  for (const pr of view.sim.projectiles) {
    if (pr.owner !== "player" || pr.kind !== "homing" || !pr.skillId) continue;
    const cx = pr.x + pr.width / 2 - cam.x;
    const cy = pr.y + pr.height / 2 - cam.y;
    if (cx < -80 || cx > cam.viewWidth + 80) continue;
    // Prefer the cast-time tier so an upgrade mid-flight does not restyle drones already launched.
    const level = pr.level ?? view.sim.skills.find((s) => s.id === pr.skillId)?.level ?? 1;
    drawNode(ctx, pr.skillId, cx, cy, 26, level, tMs, undefined, reducedMotion);
  }
}

function drawSkillEffects(
  ctx: CanvasRenderingContext2D,
  view: ActionGameView,
  cam: CameraState,
  tMs: number,
  reducedMotion: boolean
): void {
  const now = view.effectsClockMs;
  for (const tr of view.effects.trails) {
    const age = (now - tr.bornMs) / DASH_TRAIL_MS;
    if (age < 0 || age >= 1) continue;
    ctx.save();
    ctx.globalAlpha = 0.38 * (1 - age);
    ctx.fillStyle = COLORS.accentHealthy;
    ctx.fillRect(tr.x - cam.x + 4, tr.y - cam.y + 4, 26, 36);
    ctx.restore();
  }

  for (const r of view.effects.rings) {
    const age = (now - r.bornMs) / RING_MS;
    if (age < 0 || age >= 1) continue;
    const color = beamColor(r.colorId);
    ctx.save();
    ctx.strokeStyle = rgba(color, 0.9 * (1 - age));
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(r.x - cam.x, r.y - cam.y, r.radius * age, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  for (const b of view.effects.beams) {
    const age = (now - b.bornMs) / BEAM_MS;
    if (age < 0 || age >= 1) continue;
    const color = beamColor(b.colorId);
    ctx.save();
    ctx.strokeStyle = rgba(color, 0.35 * (1 - age));
    ctx.lineWidth = 12;
    ctx.beginPath();
    ctx.moveTo(b.x0 - cam.x, b.y0 - cam.y);
    ctx.lineTo(b.x1 - cam.x, b.y1 - cam.y);
    ctx.stroke();
    ctx.strokeStyle = rgba("#fef3c7", 1 - age);
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.restore();
  }

  drawPoolDrones(ctx, view, cam, tMs, reducedMotion);
}

function drawPopups(ctx: CanvasRenderingContext2D, view: ActionGameView, cam: CameraState): void {
  const now = view.effectsClockMs;
  ctx.save();
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const fontMd = `700 12px ${FONTS.telemetry}`;
  const fontSm = `700 10px ${FONTS.telemetry}`;
  ctx.lineJoin = "round";
  ctx.lineWidth = 3;
  for (const p of view.effects.popups) {
    const age = now - p.bornMs;
    if (age < 0 || age >= POPUP_MS) continue;
    ctx.font = p.size === "sm" ? fontSm : fontMd;
    const alpha = age < 550 ? 1 : 1 - (age - 550) / (POPUP_MS - 550);
    const sx = p.x - cam.x;
    const sy = p.y - cam.y - (age / POPUP_MS) * 26;
    const fg = p.color === "good" ? COLORS.accentHealthy : p.color === "warn" ? COLORS.accentWaf : COLORS.dangerSla;
    ctx.strokeStyle = rgba(COLORS.bgCanvas, 0.9 * alpha);
    ctx.strokeText(p.text, sx, sy);
    ctx.fillStyle = rgba(fg, alpha);
    ctx.fillText(p.text, sx, sy);
  }
  ctx.restore();
}

type ScanlineSource = HTMLCanvasElement | OffscreenCanvas;

/** 1x3 tile with one faint phosphor row, reused as a CanvasPattern instead of ~240 fillRect calls per frame. */
function makeScanlineTile(): ScanlineSource | null {
  let tile: ScanlineSource | null = null;
  if (typeof OffscreenCanvas !== "undefined") tile = new OffscreenCanvas(1, 3);
  else if (typeof document !== "undefined") {
    const c = document.createElement("canvas");
    c.width = 1;
    c.height = 3;
    tile = c;
  }
  const tctx = tile?.getContext("2d") as CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | null | undefined;
  if (!tile || !tctx) return null;
  tctx.fillStyle = rgba(COLORS.textPhosphor, SCANLINE_ALPHA);
  tctx.fillRect(0, 0, 1, 1);
  return tile;
}

export function createRenderer(canvas: HTMLCanvasElement, container: HTMLElement): Renderer {
  const ctx = canvas.getContext("2d");
  let cw = -1;
  let ch = -1;
  let cdpr = -1;
  let rig = createCameraRig();
  let fx: ReturnType<typeof createCombatFx> | null = null;
  let fxBlueprintId = "";
  let scanPattern: CanvasPattern | null | undefined;
  let lastRenderMs: number | undefined;
  let lastCam: CameraState = { x: 0, y: 0, viewWidth: 960, viewHeight: 640, scale: 1 };
  let propsCache: { bpId: string; count: number; props: PlatformPropPlacement[] } | null = null;
  const upgradeBursts: UpgradeBurst[] = [];

  const reducedMotionNow = (): boolean =>
    typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true;

  function combatFx(view: ActionGameView): ReturnType<typeof createCombatFx> {
    if (!fx || fxBlueprintId !== view.sim.blueprint.id) {
      fxBlueprintId = view.sim.blueprint.id;
      fx = createCombatFx(new Set(view.sim.blueprint.enemyTypes.filter((e) => e.behavior === "boss").map((e) => e.id)));
    }
    return fx;
  }

  function drawScanlines(c: CanvasRenderingContext2D, w: number, h: number): void {
    if (scanPattern === undefined) {
      const tile = makeScanlineTile();
      scanPattern = tile ? (c.createPattern(tile as CanvasImageSource, "repeat") ?? null) : null;
    }
    if (scanPattern) {
      c.fillStyle = scanPattern;
      c.fillRect(0, 0, w, h);
      return;
    }
    c.fillStyle = rgba(COLORS.textPhosphor, SCANLINE_ALPHA);
    for (let y = 0; y < h; y += 3) c.fillRect(0, y, w, 1);
  }

  function observe(events: readonly ActionEvent[], view: ActionGameView, nowMs: number): void {
    combatFx(view).observe(events, nowMs, reducedMotionNow());
    for (const ev of events) {
      if (ev.type === "skill_upgraded") {
        const bp = view.sim.blueprint.skills.find((s) => s.id === ev.skillId);
        const stale = upgradeBursts.findIndex((b) => b.skillId === ev.skillId);
        if (stale >= 0) upgradeBursts.splice(stale, 1);
        upgradeBursts.push({
          skillId: ev.skillId,
          x: view.sim.player.x + view.sim.player.width / 2,
          y: view.sim.player.y + view.sim.player.height / 2,
          level: ev.level,
          maxLevel: bp?.maxLevel ?? 3,
          bornMs: nowMs
        });
      }
    }
    for (let i = upgradeBursts.length - 1; i >= 0; i -= 1) {
      const b = upgradeBursts[i];
      if (b && nowMs - b.bornMs >= UPGRADE_FX_MS) upgradeBursts.splice(i, 1);
    }
  }

  function reset(): void {
    rig = createCameraRig();
    fx?.reset();
    lastRenderMs = undefined;
    upgradeBursts.length = 0;
  }

  function render(view: ActionGameView, nowMs: number): void {
    if (!ctx) return;
    const dtMs =
      lastRenderMs === undefined || !Number.isFinite(lastRenderMs) || !Number.isFinite(nowMs)
        ? 0
        : Math.min(Math.max(nowMs - lastRenderMs, 0), MAX_FRAME_MS);
    if (Number.isFinite(nowMs)) lastRenderMs = nowMs;

    const w = container.clientWidth;
    const h = container.clientHeight;
    const dpr = effectiveDpr(typeof window !== "undefined" ? window.devicePixelRatio : 1);
    if (w !== cw || h !== ch || dpr !== cdpr) {
      cw = w;
      ch = h;
      cdpr = dpr;
      canvas.width = backingSize(w, dpr);
      canvas.height = backingSize(h, dpr);
    }
    if (w <= 0 || h <= 0) return;

    const { physics, platforms, spawn, goal, id } = view.sim.blueprint;
    const vp = computeViewportLayout(w, h, physics.worldHeight);
    const reducedMotion = reducedMotionNow();
    const boss = view.sim.bossEngaged ? view.sim.enemies.find((e) => e.behavior === "boss" && e.hp > 0) : undefined;
    const cam = stepCameraRig(rig, {
      player: view.sim.player,
      worldWidth: physics.worldWidth,
      worldHeight: physics.worldHeight,
      viewWidth: vp.viewWidth,
      viewHeight: vp.viewHeight,
      dtMs,
      reducedMotion,
      boss: boss ? { x: boss.x, width: boss.width } : null
    });
    cam.scale = vp.scale;
    lastCam = cam;
    view.camera = cam;

    if (!propsCache || propsCache.bpId !== id || propsCache.count !== platforms.length) {
      propsCache = { bpId: id, count: platforms.length, props: planPlatformProps(platforms, spawn, goal) };
    }

    // Screen shake only offsets this draw transform; the camera itself never moves.
    const cfx = combatFx(view);
    const shake = cfx.shakeOffset(nowMs, reducedMotion);
    const k = dpr * vp.scale;
    ctx.setTransform(k, 0, 0, k, shake.x * k, shake.y * k);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";

    drawParallaxBackdrop(ctx, cam, vp.viewWidth, vp.viewHeight, physics.worldWidth, nowMs, reducedMotion);
    drawPlatformsAndProps(ctx, view.sim.blueprint, propsCache.props, cam);
    drawSpawnAndGoal(ctx, view, cam, nowMs);

    for (const pk of view.sim.pickups) {
      if (pk.collected) continue;
      if (pk.x < cam.x - 40 || pk.x > cam.x + cam.viewWidth + 40) continue;
      drawPickup(ctx, pk.x - cam.x, pk.y - cam.y, pk.value, pk.heal, nowMs, reducedMotion);
    }

    drawEnemies(ctx, view.sim.enemies, cam, nowMs);
    cfx.drawDebris(ctx, cam, nowMs);
    drawProjectiles(ctx, view.sim.projectiles, cam, nowMs);
    drawSkillEffects(ctx, view, cam, nowMs, reducedMotion);

    const p = view.sim.player;
    const heroX = p.x + p.width / 2 - cam.x;
    const heroY = p.y + p.height / 2 - cam.y;
    drawHero(ctx, p, heroX, heroY, nowMs, reducedMotion, cfx.landAgeMs(nowMs));

    for (const b of upgradeBursts) {
      const progress = (nowMs - b.bornMs) / UPGRADE_FX_MS;
      if (progress < 0 || progress >= 1) continue;
      const bx = b.x - cam.x;
      const by = b.y - cam.y;
      drawNode(ctx, b.skillId, bx, by - 36, 44, b.level, nowMs, progress, reducedMotion, b.maxLevel ?? 3);
      drawUpgradeBurst(ctx, bx, by, 56, b.level, beamColor(b.skillId), progress, reducedMotion, b.maxLevel ?? 3, vp.viewWidth, vp.viewHeight);
    }

    drawPopups(ctx, view, cam);

    // Subtle CRT scanlines + SLA damage border in screen pixels.
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    drawScanlines(ctx, w, h);

    const { maxIntegrity } = view.sim.blueprint.resources;
    const flash = view.effectsClockMs < view.effects.leakFlashUntilMs ? 0.92 : 0;
    const low = view.sim.integrity <= maxIntegrity * SLA_ALARM_RATIO;
    const pulse = low ? 0.2 + 0.5 * (0.5 - 0.5 * Math.cos((2 * Math.PI * view.effectsClockMs) / SLA_PULSE_MS)) : 0;
    const alpha = Math.max(flash, pulse);
    if (alpha > 0) {
      ctx.strokeStyle = rgba(COLORS.dangerSla, alpha);
      ctx.lineWidth = 6;
      ctx.strokeRect(3, 3, w - 6, h - 6);
    }
  }

  return {
    get camera(): CameraState {
      return lastCam;
    },
    observe,
    render,
    reset
  };
}
