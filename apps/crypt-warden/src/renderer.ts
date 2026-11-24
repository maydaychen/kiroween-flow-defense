import {
  BEAM_MS,
  POPUP_MS,
  RING_MS,
  backingSize,
  cellCenter,
  computeLayout,
  effectiveDpr,
  isFreeCell,
  routeEnds,
  type GameView,
  type Layout
} from "./game";
import { drawBlocked, drawCore, drawNode, drawRune, drawShockRing, drawThreat, type Recoil } from "./sprites";
import { COLORS, FIELD, FONTS, rgba, towerColor } from "./theme";
import { cellKey, sampleRoutePosition, type SimulationEvent } from "@kiroween/flow-defense-core";

export interface Renderer {
  readonly layout: Layout;
  observe(events: readonly SimulationEvent[], view: GameView, nowMs: number): void;
  render(view: GameView, nowMs: number): void;
  reset(): void;
}

const MIST_PER_ROUTE = 6;
const MIST_CYCLE_MS = 14000;
const HIT_FLASH_MS = 90;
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

function drawBackdrop(f: Frame, w: number, h: number): void {
  const { ctx, l, view } = f;
  const { width, height } = view.sim.blueprint.map;
  ctx.fillStyle = COLORS.bgCanvas;
  ctx.fillRect(0, 0, w, h);
  const gw = width * l.cellSize;
  const gh = height * l.cellSize;
  ctx.fillStyle = FIELD.ground;
  ctx.fillRect(l.offsetX, l.offsetY, gw, gh);
  ctx.strokeStyle = rgba(COLORS.borderStone, 0.35);
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let x = 0; x <= width; x += 1) {
    ctx.moveTo(l.offsetX + x * l.cellSize, l.offsetY);
    ctx.lineTo(l.offsetX + x * l.cellSize, l.offsetY + gh);
  }
  for (let y = 0; y <= height; y += 1) {
    ctx.moveTo(l.offsetX, l.offsetY + y * l.cellSize);
    ctx.lineTo(l.offsetX + gw, l.offsetY + y * l.cellSize);
  }
  ctx.stroke();
  const cx = l.offsetX + gw / 2;
  const cy = l.offsetY + gh / 2;
  const light = ctx.createRadialGradient(cx, cy, 0, cx, cy, Math.max(gw, gh) * 0.75);
  light.addColorStop(0, rgba(COLORS.accentLantern, 0.09));
  light.addColorStop(0.6, rgba(COLORS.accentLantern, 0.02));
  light.addColorStop(1, rgba(COLORS.bgCanvas, 0.55));
  ctx.fillStyle = light;
  ctx.fillRect(l.offsetX, l.offsetY, gw, gh);
}

function drawRoutes(f: Frame): void {
  const { ctx, l, view, t } = f;
  const sim = view.sim;
  const flashing = view.effectsClockMs < view.effects.leakFlashUntilMs;
  const seen = new Set<string>();
  const pulse = flashing ? 0.55 + 0.35 * Math.sin(t / 70) : 0.3;
  const runeColor = flashing ? rgba(COLORS.dangerBlood, pulse) : rgba(COLORS.textAsh, pulse);
  for (const route of sim.expandedRoutes) {
    for (const cell of route) {
      const key = cellKey(cell.x, cell.y);
      if (seen.has(key)) continue;
      seen.add(key);
      const x = l.offsetX + cell.x * l.cellSize;
      const y = l.offsetY + cell.y * l.cellSize;
      ctx.fillStyle = COLORS.routeEarth;
      ctx.fillRect(x, y, l.cellSize, l.cellSize);
      ctx.strokeStyle = rgba(COLORS.borderStone, 0.5);
      ctx.strokeRect(x + 0.5, y + 0.5, l.cellSize - 1, l.cellSize - 1);
      const c = cellCenter(l, cell.x, cell.y);
      drawRune(ctx, c.x, c.y, l.cellSize, cell.x * 3 + cell.y * 5, runeColor);
    }
  }
  // Mist drifts along every path toward its exit.
  for (const route of sim.expandedRoutes) {
    const last = route.length - 1;
    if (last < 1) continue;
    for (let i = 0; i < MIST_PER_ROUTE; i += 1) {
      const p = ((t / MIST_CYCLE_MS + i / MIST_PER_ROUTE) % 1) * last;
      const pos = sampleRoutePosition(route, p);
      const wobble = Math.sin(t / 900 + i * 2.1) * 0.12;
      const px = l.offsetX + (pos.x + wobble) * l.cellSize;
      const py = l.offsetY + (pos.y - wobble) * l.cellSize;
      const fade = Math.sin((p / last) * Math.PI);
      const g = ctx.createRadialGradient(px, py, 0, px, py, l.cellSize * 0.55);
      g.addColorStop(0, rgba(COLORS.accentSpectral, 0.16 * fade));
      g.addColorStop(1, rgba(COLORS.accentSpectral, 0));
      ctx.fillStyle = g;
      ctx.fillRect(px - l.cellSize, py - l.cellSize, l.cellSize * 2, l.cellSize * 2);
    }
  }
}

function drawGraves(f: Frame): void {
  const { ctx, l, view } = f;
  for (const cell of view.sim.blueprint.map.blockedCells ?? []) {
    const c = cellCenter(l, cell.x, cell.y);
    drawBlocked(ctx, c.x, c.y, l.cellSize);
  }
}

function drawLanternLight(f: Frame): void {
  const { ctx, l, view } = f;
  ctx.save();
  ctx.globalCompositeOperation = "screen";
  for (const node of view.sim.nodes) {
    const bp = view.sim.blueprint.nodeTypes.find((n) => n.id === node.blueprintId);
    if (!bp) continue;
    const c = cellCenter(l, node.x, node.y);
    const r = bp.range * l.cellSize;
    const g = ctx.createRadialGradient(c.x, c.y, 0, c.x, c.y, r);
    g.addColorStop(0, rgba(towerColor(bp.id), 0.14));
    g.addColorStop(1, rgba(towerColor(bp.id), 0));
    ctx.fillStyle = g;
    ctx.fillRect(c.x - r, c.y - r, r * 2, r * 2);
  }
  ctx.restore();
}

function drawBuildHighlights(f: Frame): void {
  const { ctx, l, view } = f;
  if (!view.buildId) return;
  const { width, height } = view.sim.blueprint.map;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if (!isFreeCell(view.sim, { x, y })) continue;
      const px = l.offsetX + x * l.cellSize;
      const py = l.offsetY + y * l.cellSize;
      ctx.fillStyle = rgba(COLORS.accentSpectral, 0.12);
      ctx.fillRect(px + 1, py + 1, l.cellSize - 2, l.cellSize - 2);
      ctx.strokeStyle = rgba(COLORS.accentSpectral, 0.4);
      ctx.strokeRect(px + 1.5, py + 1.5, l.cellSize - 3, l.cellSize - 3);
    }
  }
}

function drawWards(f: Frame, recoil: Recoil | null): void {
  const { ctx, l, view, t } = f;
  const flash = view.effectsClockMs < view.effects.leakFlashUntilMs;
  for (const end of routeEnds(view.sim.expandedRoutes)) {
    const c = cellCenter(l, end.x, end.y);
    const cx = c.x + (recoil?.dx ?? 0);
    const cy = c.y + (recoil?.dy ?? 0);
    if (recoil) drawShockRing(ctx, cx, cy, l.cellSize, recoil.pulse);
    drawCore(ctx, cx, cy, l.cellSize, flash, t);
  }
}

function drawNodes(f: Frame): void {
  const { ctx, l, view, t } = f;
  const { nodeTypes } = view.sim.blueprint;
  for (const node of view.sim.nodes) {
    const c = cellCenter(l, node.x, node.y);
    if (node.id === view.selectedNodeId) {
      const bp = nodeTypes.find((n) => n.id === node.blueprintId);
      if (bp) dashedCircle(f, c.x, c.y, bp.range * l.cellSize, rgba(towerColor(bp.id), 0.9));
      ctx.strokeStyle = COLORS.accentLantern;
      ctx.lineWidth = 2;
      ctx.strokeRect(c.x - l.cellSize / 2 + 1, c.y - l.cellSize / 2 + 1, l.cellSize - 2, l.cellSize - 2);
    }
    drawNode(ctx, node.blueprintId, c.x, c.y, l.cellSize, node.level, t);
  }
}

function drawPreview(f: Frame): void {
  const { ctx, l, view, t } = f;
  const cell = view.hover;
  if (!cell) return;
  const c = cellCenter(l, cell.x, cell.y);
  const x = l.offsetX + cell.x * l.cellSize;
  const y = l.offsetY + cell.y * l.cellSize;
  if (!view.buildId) {
    ctx.strokeStyle = rgba(COLORS.textParchment, 0.35);
    ctx.lineWidth = 1;
    ctx.strokeRect(x + 0.5, y + 0.5, l.cellSize - 1, l.cellSize - 1);
    return;
  }
  const bp = view.sim.blueprint.nodeTypes.find((n) => n.id === view.buildId);
  if (!bp) return;
  const ok = isFreeCell(view.sim, cell);
  const tint = ok ? COLORS.accentSpectral : COLORS.dangerBlood;
  ctx.fillStyle = rgba(tint, 0.25);
  ctx.fillRect(x, y, l.cellSize, l.cellSize);
  ctx.save();
  ctx.globalAlpha = 0.55;
  drawNode(ctx, bp.id, c.x, c.y, l.cellSize, 0, t);
  ctx.restore();
  dashedCircle(f, c.x, c.y, bp.range * l.cellSize, rgba(tint, 0.9));
}

function drawBar(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, frac: number, color: string): void {
  ctx.fillStyle = rgba(COLORS.bgCanvas, 0.85);
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = color;
  ctx.fillRect(x, y, w * Math.min(1, Math.max(0, frac)), h);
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
    if (flashing) {
      ctx.save();
      ctx.filter = "brightness(2.3) saturate(0.2)";
    }
    drawThreat(ctx, th.blueprintId, px, py, l.cellSize, t, hashId(th.id));
    if (flashing) ctx.restore();
    const bw = l.cellSize * 0.7;
    const bx = px - bw / 2;
    const by = py - l.cellSize * 0.58;
    const hpFrac = th.maxHp > 0 ? th.hp / th.maxHp : 0;
    drawBar(ctx, bx, by, bw, 4, hpFrac, hpFrac > 0.5 ? COLORS.accentSpectral : hpFrac > 0.25 ? COLORS.accentLantern : COLORS.dangerBlood);
    if (slowed && bpMax > 0) drawBar(ctx, bx, by + 5, bw, 3, th.slowRemainingMs / bpMax, COLORS.accentFrost);
  }
}

function drawEffects(f: Frame): void {
  const { ctx, l, view } = f;
  const now = view.effectsClockMs;
  for (const b of view.effects.beams) {
    const age = (now - b.bornMs) / BEAM_MS;
    if (age < 0 || age >= 1) continue;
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
    if (age < 0 || age >= 1) continue;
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
  const calloutCooldown = new Map<string, number>();
  const callouts: Callout[] = [];
  let shakeStartMs = 0;
  let shakeUntilMs = 0;

  function observe(events: readonly SimulationEvent[], view: GameView, nowMs: number): void {
    for (const th of view.sim.threats) threatKindById.set(th.id, th.blueprintId);
    for (const ev of events) {
      if (ev.type === "threat_spawned" || ev.type === "threat_eliminated") {
        threatKindById.set(ev.threatId, ev.blueprintId);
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
      } else if (ev.type === "threat_leaked") {
        shakeStartMs = nowMs;
        shakeUntilMs = nowMs + SHAKE_MS;
      }
    }
    while (callouts[0] && nowMs - callouts[0].bornMs >= CALLOUT_MS) callouts.shift();
    for (const [id, until] of hitFlashUntil) if (until <= nowMs) hitFlashUntil.delete(id);
    for (const [key, until] of calloutCooldown) if (until <= nowMs) calloutCooldown.delete(key);
    const alive = new Set(view.sim.threats.map((th) => th.id));
    for (const id of threatKindById.keys()) if (!alive.has(id)) threatKindById.delete(id);
  }

  function reset(): void {
    hitFlashUntil.clear();
    threatKindById.clear();
    calloutCooldown.clear();
    callouts.length = 0;
    shakeStartMs = 0;
    shakeUntilMs = 0;
  }

  function render(view: GameView, nowMs: number): void {
    if (!ctx) return;
    const w = container.clientWidth;
    const h = container.clientHeight;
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
    ctx.imageSmoothingQuality = "high";
    ctx.fillStyle = COLORS.bgCanvas;
    ctx.fillRect(0, 0, w, h);
    const reducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true;
    let recoil: Recoil | null = null;
    if (!reducedMotion && nowMs < shakeUntilMs && shakeUntilMs > shakeStartMs) {
      const pulse = 1 - (nowMs - shakeStartMs) / (shakeUntilMs - shakeStartMs);
      const amp = Math.min(1, Math.max(0, pulse)) * 4.5;
      recoil = { dx: Math.sin(nowMs * 0.14) * amp, dy: Math.cos(nowMs * 0.19) * amp, pulse };
    }
    // Only the exit cores recoil, so `layout` stays clean for pointer hit-testing and hover preview.
    const f: Frame = { ctx, l: baseLayout, view, t: nowMs };
    drawBackdrop(f, w, h);
    drawRoutes(f);
    drawGraves(f);
    drawLanternLight(f);
    drawBuildHighlights(f);
    drawWards(f, recoil);
    drawNodes(f);
    drawPreview(f);
    drawThreats(f, hitFlashUntil);
    drawEffects(f);
    drawCallouts(f, callouts);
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
