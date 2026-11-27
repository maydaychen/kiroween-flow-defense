import {
  BEAM_MS,
  POPUP_MS,
  RING_MS,
  backingSize,
  cellCenter,
  computeLayout,
  effectiveDpr,
  routeEnds,
  type GameView,
  type Layout
} from "./game";
import { drawConsecratedPaths, drawCemeteryGround, drawNightAtmosphere } from "./scenery";
import { drawNodeFoundations, drawOffPathScenery } from "./scenery-props";
import { drawGlow } from "./scenery-cache";
import { drawBlocked, drawCore, drawNode, drawShockRing, drawThreat, type Recoil } from "./sprites";
import { COLORS, FONTS, rgba, towerColor } from "./theme";
import { UPGRADE_FX_MS, drawUpgradeBurst, type UpgradeBurst } from "./upgrade-fx";
import { cellKey, getNodeRange, type SimulationEvent } from "@kiroween/flow-defense-core";
import { bossStatus, drawBossBar } from "./boss-bar";
import { createCombatFx, projectileKind, type CombatFx } from "./combat-fx";
import { createHeatCache, drawBuildHeat, drawPlacementPreview } from "./placement-heat";

export interface Renderer {
  readonly layout: Layout;
  observe(events: readonly SimulationEvent[], view: GameView, nowMs: number): void;
  render(view: GameView, nowMs: number): void;
  reset(): void;
}

const HIT_FLASH_MS = 90;
const LANTERN_ALPHA = 0.14;
const SHAKE_MS = 180;
const CALLOUT_MS = 750;
const CALLOUT_THROTTLE_MS = 650;
const MAX_CALLOUTS = 24;

interface Callout {
  x: number;
  y: number;
  text: string;
  kind: "weak" | "resist";
  bornMs: number;
}

function prefersReducedMotion(): boolean {
  return typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true;
}

function hashId(id: string): number {
  let h = 0;
  for (let i = 0; i < id.length; i += 1) h = (h * 31 + id.charCodeAt(i)) % 9973;
  return h;
}

interface Frame {
  ctx: CanvasRenderingContext2D;
  l: Layout;
  view: GameView;
  t: number;
  w: number;
  h: number;
}

function dashedCircle(f: Frame, x: number, y: number, r: number, color: string): void {
  const { ctx } = f;
  ctx.save();
  ctx.setLineDash([6, 5]);
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = color;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

function drawGraves(f: Frame): void {
  const { ctx, l, view } = f;
  for (const cell of view.sim.blueprint.map.blockedCells ?? []) {
    const c = cellCenter(l, cell.x, cell.y);
    drawBlocked(ctx, c.x, c.y, l.cellSize);
  }
}

/** Each lamp is its own `screen` blit of one cached per-color stamp scaled to its range, so overlapping lamps blend exactly as before. */
function drawLanternLight(f: Frame): void {
  const { ctx, l, view } = f;
  if (view.sim.nodes.length === 0) return;
  ctx.save();
  ctx.globalCompositeOperation = "screen";
  for (const node of view.sim.nodes) {
    const bp = view.sim.blueprint.nodeTypes.find((n) => n.id === node.blueprintId);
    if (!bp) continue;
    const c = cellCenter(l, node.x, node.y);
    drawGlow(ctx, towerColor(bp.id), LANTERN_ALPHA, c.x, c.y, getNodeRange(bp, node.level) * l.cellSize);
  }
  ctx.restore();
}

interface RecoilWindow {
  startMs: number;
  untilMs: number;
}

/** Local recoil for one exit, or null once its window ends (or under reduced motion). */
function recoilAt(win: RecoilWindow | undefined, nowMs: number, reducedMotion: boolean): Recoil | null {
  if (!win || reducedMotion || nowMs >= win.untilMs || win.untilMs <= win.startMs) return null;
  const pulse = Math.min(1, Math.max(0, 1 - (nowMs - win.startMs) / (win.untilMs - win.startMs)));
  const amp = pulse * 4.5;
  return { dx: Math.sin(nowMs * 0.14) * amp, dy: Math.cos(nowMs * 0.19) * amp, pulse };
}

function drawWards(f: Frame, recoilByEnd: ReadonlyMap<string, RecoilWindow>, reducedMotion: boolean): void {
  const { ctx, l, view, t } = f;
  const flash = view.effectsClockMs < view.effects.leakFlashUntilMs;
  for (const end of routeEnds(view.sim.expandedRoutes)) {
    const recoil = recoilAt(recoilByEnd.get(cellKey(end.x, end.y)), t, reducedMotion);
    const c = cellCenter(l, end.x, end.y);
    const cx = c.x + (recoil?.dx ?? 0);
    const cy = c.y + (recoil?.dy ?? 0);
    if (recoil) drawShockRing(ctx, cx, cy, l.cellSize, recoil.pulse);
    drawCore(ctx, cx, cy, l.cellSize, flash, t);
  }
}

function drawNodes(f: Frame, upgradeBursts: readonly UpgradeBurst[], reducedMotion: boolean, fx: CombatFx): void {
  const { ctx, l, view, t } = f;
  const { nodeTypes } = view.sim.blueprint;
  for (const node of view.sim.nodes) {
    const c = cellCenter(l, node.x, node.y);
    if (node.id === view.selectedNodeId) {
      const bp = nodeTypes.find((n) => n.id === node.blueprintId);
      if (bp) dashedCircle(f, c.x, c.y, getNodeRange(bp, node.level) * l.cellSize, rgba(towerColor(bp.id), 0.9));
      ctx.strokeStyle = COLORS.accentLantern;
      ctx.lineWidth = 2;
      ctx.strokeRect(c.x - l.cellSize / 2 + 1, c.y - l.cellSize / 2 + 1, l.cellSize - 2, l.cellSize - 2);
    }
    const burst = upgradeBursts.find((b) => b.nodeId === node.id);
    const progress = burst ? (t - burst.bornMs) / UPGRADE_FX_MS : undefined;
    const maxLevel = nodeTypes.find((n) => n.id === node.blueprintId)?.maxLevel ?? 3;
    const kick = fx.recoil(node.id, t);
    ctx.save();
    if (kick && !reducedMotion) {
      ctx.translate(c.x, c.y);
      ctx.scale(kick.scale, kick.scale);
      ctx.translate(-c.x, -c.y);
    }
    drawNode(ctx, node.blueprintId, c.x, c.y, l.cellSize, node.level, t, progress, reducedMotion, maxLevel);
    ctx.restore();
    if (kick) drawMuzzleGlow(ctx, c.x, c.y - l.cellSize * 0.18, l.cellSize, towerColor(node.blueprintId), kick.glow);
  }
}

/** Brief muzzle flare above a tower that just fired. */
function drawMuzzleGlow(ctx: CanvasRenderingContext2D, x: number, y: number, size: number, color: string, k: number): void {
  const r = size * 0.32;
  ctx.save();
  ctx.globalCompositeOperation = "screen";
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, rgba(color, 0.75 * k));
  g.addColorStop(1, rgba(color, 0));
  ctx.fillStyle = g;
  ctx.fillRect(x - r, y - r, r * 2, r * 2);
  ctx.restore();
}

/** Foreground upgrade bursts: beam, shockwaves, particles and label above the evolved unit. */
function drawUpgradeBursts(f: Frame, upgradeBursts: readonly UpgradeBurst[], reducedMotion: boolean): void {
  const { ctx, l, t, w, h } = f;
  for (const b of upgradeBursts) {
    const progress = (t - b.bornMs) / UPGRADE_FX_MS;
    if (progress < 0 || progress >= 1) continue;
    const c = cellCenter(l, b.x, b.y);
    drawUpgradeBurst(ctx, c.x, c.y, l.cellSize, b.level, towerColor(b.blueprintId), progress, reducedMotion, b.maxLevel ?? 3, w, h);
  }
}

function drawBar(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, frac: number, color: string): void {
  ctx.fillStyle = rgba(COLORS.bgCanvas, 0.85);
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = color;
  ctx.fillRect(x, y, w * Math.min(1, Math.max(0, frac)), h);
}

/** Non-filter hit flash fallback: a brief pale halo over the struck undead. */
function drawHitHalo(ctx: CanvasRenderingContext2D, x: number, y: number, size: number): void {
  const r = size * 0.5;
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, rgba(COLORS.textParchment, 0.5));
  g.addColorStop(1, rgba(COLORS.textParchment, 0));
  ctx.fillStyle = g;
  ctx.fillRect(x - r, y - r, r * 2, r * 2);
  ctx.restore();
}

function drawThreats(f: Frame, hitFlashUntil: ReadonlyMap<string, number>): void {
  const { ctx, l, view, t } = f;
  const bpMax = view.maxSlowMs;
  for (const th of view.sim.threats) {
    const px = l.offsetX + th.x * l.cellSize;
    const py = l.offsetY + th.y * l.cellSize;
    const slowed = th.slowRemainingMs > 0;
    if (slowed) {
      const g = ctx.createRadialGradient(px, py, 0, px, py, l.cellSize * 0.6);
      g.addColorStop(0, rgba(COLORS.accentFrost, 0.4));
      g.addColorStop(1, rgba(COLORS.accentFrost, 0));
      ctx.fillStyle = g;
      ctx.fillRect(px - l.cellSize, py - l.cellSize, l.cellSize * 2, l.cellSize * 2);
    }
    const flashing = (hitFlashUntil.get(th.id) ?? 0) > t;
    // A baked white sprite replaces `ctx.filter`; without one (vector pose or no offscreen canvas) a soft halo marks the hit.
    if (drawThreat(ctx, th.blueprintId, px, py, l.cellSize, t, hashId(th.id), flashing) === false && flashing) drawHitHalo(ctx, px, py, l.cellSize);
    const bw = l.cellSize * 0.7;
    const bx = px - bw / 2;
    const by = py - l.cellSize * 0.58;
    const hpFrac = th.maxHp > 0 ? th.hp / th.maxHp : 0;
    drawBar(ctx, bx, by, bw, 4, hpFrac, hpFrac > 0.5 ? COLORS.accentSpectral : hpFrac > 0.25 ? COLORS.accentLantern : COLORS.dangerBlood);
    if (slowed && bpMax > 0) drawBar(ctx, bx, by + 5, bw, 3, th.slowRemainingMs / bpMax, COLORS.accentFrost);
  }
}

/** Instant beams and splash rings. Projectile towers draw through combat-fx unless motion is reduced. */
function drawEffects(f: Frame, reducedMotion: boolean): void {
  const { ctx, l, view } = f;
  const now = view.effectsClockMs;
  const flies = (id: string): boolean => !reducedMotion && projectileKind(id) !== null;
  for (const b of view.effects.beams) {
    const age = (now - b.bornMs) / BEAM_MS;
    if (age < 0 || age >= 1 || flies(b.blueprintId)) continue;
    const color = towerColor(b.blueprintId);
    ctx.strokeStyle = rgba(color, 0.35 * (1 - age));
    ctx.lineWidth = l.cellSize * 0.16;
    ctx.beginPath();
    ctx.moveTo(l.offsetX + b.x0 * l.cellSize, l.offsetY + b.y0 * l.cellSize);
    ctx.lineTo(l.offsetX + b.x1 * l.cellSize, l.offsetY + b.y1 * l.cellSize);
    ctx.stroke();
    ctx.strokeStyle = rgba(color, 1 - age);
    ctx.lineWidth = Math.max(1.5, l.cellSize * 0.05);
    ctx.stroke();
  }
  for (const r of view.effects.rings) {
    const age = (now - r.bornMs) / RING_MS;
    if (age < 0 || age >= 1 || flies(r.blueprintId)) continue;
    ctx.strokeStyle = rgba(towerColor(r.blueprintId), 0.9 * (1 - age));
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(l.offsetX + r.x * l.cellSize, l.offsetY + r.y * l.cellSize, r.radiusCells * l.cellSize * age, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = `700 ${Math.max(11, l.cellSize * 0.3)}px ${FONTS.telemetry}`;
  for (const p of view.effects.popups) {
    const age = now - p.bornMs;
    if (age < 0 || age >= POPUP_MS) continue;
    const alpha = age < 600 ? 1 : 1 - (age - 600) / (POPUP_MS - 600);
    ctx.fillStyle = rgba(COLORS.accentLantern, alpha);
    ctx.fillText(`+${Math.round(p.reward)}`, l.offsetX + p.x * l.cellSize, l.offsetY + (p.y - 0.35 - (age / POPUP_MS) * 0.6) * l.cellSize);
  }
}

function drawCallouts(f: Frame, callouts: readonly Callout[]): void {
  const { ctx, l, t } = f;
  if (callouts.length === 0) return;
  ctx.save();
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.lineJoin = "round";
  ctx.lineWidth = 3;
  ctx.font = `700 ${Math.max(10, Math.round(l.cellSize * 0.24))}px ${FONTS.telemetry}`;
  for (const c of callouts) {
    const age = t - c.bornMs;
    if (age < 0 || age >= CALLOUT_MS) continue;
    const alpha = age < 450 ? 1 : 1 - (age - 450) / (CALLOUT_MS - 450);
    const px = l.offsetX + c.x * l.cellSize;
    const py = l.offsetY + (c.y - 0.68 - (age / CALLOUT_MS) * 0.45) * l.cellSize;
    const fg = c.kind === "weak" ? COLORS.accentLantern : COLORS.textAsh;
    ctx.strokeStyle = rgba(COLORS.bgCanvas, 0.92 * alpha);
    ctx.strokeText(c.text, px, py);
    ctx.fillStyle = rgba(fg, alpha);
    ctx.fillText(c.text, px, py);
  }
  ctx.restore();
}

export function createRenderer(canvas: HTMLCanvasElement, container: HTMLElement): Renderer {
  const ctx = canvas.getContext("2d");
  let cw = -1;
  let ch = -1;
  let cdpr = -1;
  let layout: Layout = { cellSize: 0, offsetX: 0, offsetY: 0 };
  const hitFlashUntil = new Map<string, number>();
  const threatKindById = new Map<string, string>();
  const threatRouteById = new Map<string, number>();
  const recoilByEnd = new Map<string, RecoilWindow>();
  const calloutCooldown = new Map<string, number>();
  const callouts: Callout[] = [];
  const upgradeBursts: UpgradeBurst[] = [];
  const combatFx = createCombatFx();
  const heatFor = createHeatCache();
  // Container size from ResizeObserver, so frames never force a synchronous layout read once observed.
  let obsW = 0;
  let obsH = 0;
  const resizeObs =
    typeof ResizeObserver === "function"
      ? new ResizeObserver((entries) => {
          const box = entries[0]?.contentRect;
          if (box && box.width > 0 && box.height > 0) {
            obsW = Math.round(box.width);
            obsH = Math.round(box.height);
          }
        })
      : null;
  resizeObs?.observe(container);

  function observe(events: readonly SimulationEvent[], view: GameView, nowMs: number): void {
    combatFx.observe(events, view, nowMs, prefersReducedMotion());
    for (const th of view.sim.threats) threatKindById.set(th.id, th.blueprintId);
    for (const ev of events) {
      if (ev.type === "threat_spawned" || ev.type === "threat_eliminated") {
        threatKindById.set(ev.threatId, ev.blueprintId);
        if (ev.type === "threat_spawned") threatRouteById.set(ev.threatId, ev.routeIndex);
      } else if (ev.type === "node_fired") {
        hitFlashUntil.set(ev.targetId, nowMs + HIT_FLASH_MS);
        const kindId = threatKindById.get(ev.targetId);
        const tb = kindId ? view.sim.blueprint.threatTypes.find((tt) => tt.id === kindId) : undefined;
        const tagKind =
          tb?.weakTag === ev.damageTag ? "weak" : tb?.resistTag === ev.damageTag ? "resist" : null;
        if (tagKind) {
          const key = `${ev.targetId}:${tagKind}`;
          if ((calloutCooldown.get(key) ?? 0) <= nowMs) {
            calloutCooldown.set(key, nowMs + CALLOUT_THROTTLE_MS);
            callouts.push({
              x: ev.targetX,
              y: ev.targetY,
              text: tagKind === "weak" ? "WEAK!" : "RESIST",
              kind: tagKind,
              bornMs: nowMs
            });
            if (callouts.length > MAX_CALLOUTS) callouts.shift();
          }
        }
      } else if (ev.type === "node_upgraded") {
        const node = view.sim.nodes.find((n) => n.id === ev.nodeId);
        if (node) {
          const bp = view.sim.blueprint.nodeTypes.find((n) => n.id === node.blueprintId);
          const stale = upgradeBursts.findIndex((b) => b.nodeId === ev.nodeId);
          if (stale >= 0) upgradeBursts.splice(stale, 1);
          upgradeBursts.push({ nodeId: node.id, x: node.x, y: node.y, blueprintId: node.blueprintId, level: ev.level, maxLevel: bp?.maxLevel ?? 3, bornMs: nowMs });
        }
      } else if (ev.type === "threat_leaked") {
        // Only the exit of the route this threat travelled recoils.
        const routeIndex = threatRouteById.get(ev.threatId);
        const route = routeIndex === undefined ? undefined : view.sim.expandedRoutes[routeIndex];
        const end = route?.[route.length - 1];
        if (end) recoilByEnd.set(cellKey(end.x, end.y), { startMs: nowMs, untilMs: nowMs + SHAKE_MS });
      }
    }
    while (callouts[0] && nowMs - callouts[0].bornMs >= CALLOUT_MS) callouts.shift();
    for (let i = upgradeBursts.length - 1; i >= 0; i -= 1) {
      const b = upgradeBursts[i];
      if (b && (nowMs - b.bornMs >= UPGRADE_FX_MS || !view.sim.nodes.some((n) => n.id === b.nodeId))) upgradeBursts.splice(i, 1);
    }
    for (const [id, until] of hitFlashUntil) if (until <= nowMs) hitFlashUntil.delete(id);
    for (const [key, until] of calloutCooldown) if (until <= nowMs) calloutCooldown.delete(key);
    const alive = new Set(view.sim.threats.map((th) => th.id));
    for (const id of threatKindById.keys()) if (!alive.has(id)) threatKindById.delete(id);
    for (const id of threatRouteById.keys()) if (!alive.has(id)) threatRouteById.delete(id);
    for (const [key, win] of recoilByEnd) if (win.untilMs <= nowMs) recoilByEnd.delete(key);
  }

  function reset(): void {
    hitFlashUntil.clear();
    threatKindById.clear();
    threatRouteById.clear();
    recoilByEnd.clear();
    calloutCooldown.clear();
    callouts.length = 0;
    upgradeBursts.length = 0;
    combatFx.reset();
  }

  function render(view: GameView, nowMs: number): void {
    if (!ctx) return;
    const w = obsW > 0 ? obsW : container.clientWidth;
    const h = obsH > 0 ? obsH : container.clientHeight;
    const dpr = effectiveDpr(window.devicePixelRatio);
    if (w !== cw || h !== ch || dpr !== cdpr) {
      cw = w;
      ch = h;
      cdpr = dpr;
      canvas.width = backingSize(w, dpr);
      canvas.height = backingSize(h, dpr);
    }
    const map = view.sim.blueprint.map;
    const baseLayout = computeLayout(w, h, map.width, map.height);
    layout = baseLayout;
    if (w <= 0 || h <= 0 || baseLayout.cellSize <= 0) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "medium";
    ctx.fillStyle = COLORS.bgCanvas;
    ctx.fillRect(0, 0, w, h);
    const reducedMotion = prefersReducedMotion();
    // Only the exit cores recoil, so `layout` stays clean for pointer hit-testing and hover preview.
    const f: Frame = { ctx, l: baseLayout, view, t: nowMs, w, h };
    drawCemeteryGround(ctx, baseLayout, map, w, h, nowMs);
    drawConsecratedPaths(ctx, baseLayout, view, nowMs, w, h);
    drawOffPathScenery(ctx, baseLayout, view, w, h);
    drawGraves(f);
    drawLanternLight(f);
    if (view.buildId) drawBuildHeat(ctx, baseLayout, view, heatFor(view.sim, view.buildId));
    drawWards(f, recoilByEnd, reducedMotion);
    drawNodeFoundations(ctx, baseLayout, view);
    drawNodes(f, upgradeBursts, reducedMotion, combatFx);
    drawUpgradeBursts(f, upgradeBursts, reducedMotion);
    drawThreats(f, hitFlashUntil);
    drawNightAtmosphere(ctx, baseLayout, map, nowMs, reducedMotion);
    drawEffects(f, reducedMotion);
    combatFx.drawProjectiles(ctx, baseLayout, nowMs);
    combatFx.drawSouls(ctx, baseLayout, nowMs);
    drawCallouts(f, callouts);
    drawPlacementPreview(ctx, baseLayout, view, nowMs, w);
    const boss = bossStatus(view.sim);
    if (boss) drawBossBar(ctx, boss, w, nowMs);
  }

  return {
    get layout(): Layout {
      return layout;
    },
    observe,
    render,
    reset
  };
}
