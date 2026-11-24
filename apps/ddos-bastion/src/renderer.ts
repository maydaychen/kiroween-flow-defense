import {
  BEAM_MS,
  POPUP_MS,
  RING_MS,
  SLA_ALARM_RATIO,
  SLA_PULSE_MS,
  backingSize,
  cellCenter,
  computeLayout,
  coverageCount,
  effectiveDpr,
  isFreeCell,
  routeEnds,
  type GameView,
  type Layout
} from "./game";
import { drawBlocked, drawCore, drawNode, drawShockRing, drawThreat, type Recoil } from "./sprites";
import { COLORS, FONTS, beamColor, rgba } from "./theme";
import type { SimulationEvent } from "@kiroween/flow-defense-core";

export interface Renderer {
  readonly layout: Layout;
  observe(events: readonly SimulationEvent[], view: GameView, nowMs: number): void;
  render(view: GameView, nowMs: number): void;
  reset(): void;
}

/** Packet dash speed in cells per second at 1x. The 2x clock runs twice as fast. */
const PACKET_CELLS_PER_S = 1.6;
/** Rack grid and scanline overlays stay at or below 0.10 opacity. */
const GRID_ALPHA = 0.08;
const SCANLINE_ALPHA = 0.04;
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

function isBlocked(view: GameView, x: number, y: number): boolean {
  return (view.sim.blueprint.map.blockedCells ?? []).some((c) => c.x === x && c.y === y);
}

function drawBackdrop(f: Frame): void {
  const { ctx, l, view, w, h } = f;
  const { width, height } = view.sim.blueprint.map;
  ctx.fillStyle = COLORS.bgCanvas;
  ctx.fillRect(0, 0, w, h);
  const gw = width * l.cellSize;
  const gh = height * l.cellSize;
  ctx.fillStyle = COLORS.bgSurface;
  ctx.fillRect(l.offsetX, l.offsetY, gw, gh);
  ctx.strokeStyle = rgba(COLORS.textPhosphor, GRID_ALPHA);
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let x = 0; x <= width; x += 1) {
    const px = Math.round(l.offsetX + x * l.cellSize) + 0.5;
    ctx.moveTo(px, l.offsetY);
    ctx.lineTo(px, l.offsetY + gh);
  }
  for (let y = 0; y <= height; y += 1) {
    const py = Math.round(l.offsetY + y * l.cellSize) + 0.5;
    ctx.moveTo(l.offsetX, py);
    ctx.lineTo(l.offsetX + gw, py);
  }
  ctx.stroke();
}

/** One continuous link-trace polyline per route, with packet dashes that travel toward the route end. */
function drawLinks(f: Frame): void {
  const { ctx, l, view } = f;
  const routes = view.sim.expandedRoutes;
  const trace = (route: readonly { x: number; y: number }[]): void => {
    ctx.beginPath();
    route.forEach((cell, i) => {
      const c = cellCenter(l, cell.x, cell.y);
      if (i === 0) ctx.moveTo(c.x, c.y);
      else ctx.lineTo(c.x, c.y);
    });
  };
  ctx.save();
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  ctx.setLineDash([]);
  ctx.lineWidth = l.cellSize * 0.46;
  ctx.strokeStyle = COLORS.linkTrace;
  for (const route of routes) {
    trace(route);
    ctx.stroke();
  }
  ctx.lineCap = "butt";
  ctx.lineWidth = Math.max(2, l.cellSize * 0.07);
  ctx.strokeStyle = rgba(COLORS.accentHealthy, 0.85);
  const dash = l.cellSize * 0.2;
  ctx.setLineDash([dash, l.cellSize * 0.6]);
  // A negative offset moves the dash pattern forward along the path.
  ctx.lineDashOffset = -((view.animClockMs / 1000) * PACKET_CELLS_PER_S * l.cellSize);
  for (const route of routes) {
    trace(route);
    ctx.stroke();
  }
  ctx.restore();
  ctx.font = `700 ${Math.max(9, l.cellSize * 0.2)}px ${FONTS.telemetry}`;
  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  ctx.fillStyle = rgba(COLORS.textMuted, 0.9);
  routes.forEach((route, i) => {
    const first = route[0];
    if (first) ctx.fillText(`IN-${i}`, l.offsetX + first.x * l.cellSize + 3, l.offsetY + first.y * l.cellSize + 3);
  });
}

function drawSwitches(f: Frame): void {
  const { ctx, l, view } = f;
  for (const cell of view.sim.blueprint.map.blockedCells ?? []) {
    const c = cellCenter(l, cell.x, cell.y);
    drawBlocked(ctx, c.x, c.y, l.cellSize);
  }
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
      ctx.fillStyle = rgba(COLORS.accentHealthy, 0.07);
      ctx.fillRect(px + 1, py + 1, l.cellSize - 2, l.cellSize - 2);
      ctx.strokeStyle = rgba(COLORS.accentHealthy, 0.22);
      ctx.lineWidth = 1;
      ctx.strokeRect(px + 1.5, py + 1.5, l.cellSize - 3, l.cellSize - 3);
    }
  }
}

/** One origin core cluster on every unique route end, never on a single merged endpoint. */
function drawOrigins(f: Frame, recoil: Recoil | null): void {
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
      if (bp) dashedCircle(f, c.x, c.y, bp.range * l.cellSize, rgba(beamColor(bp.id), 0.9));
      ctx.strokeStyle = COLORS.accentHealthy;
      ctx.lineWidth = 2;
      ctx.strokeRect(c.x - l.cellSize / 2 + 1, c.y - l.cellSize / 2 + 1, l.cellSize - 2, l.cellSize - 2);
    }
    drawNode(ctx, node.blueprintId, c.x, c.y, l.cellSize * 0.9, node.level, t);
  }
}

/**
 * Topology probe. On a deployable cell it shows a footprint frame, and, when a range is known
 * (the hovered node, or the armed device on an empty cell), a ghost, a range circle, and the
 * integer coverage count. Blocked cells and off-grid pointers get no circle and no label.
 */
function drawProbe(f: Frame): void {
  const { ctx, l, view, t } = f;
  const cell = view.hover;
  if (!cell) return;
  const x = l.offsetX + cell.x * l.cellSize;
  const y = l.offsetY + cell.y * l.cellSize;
  if (isBlocked(view, cell.x, cell.y)) {
    ctx.strokeStyle = rgba(COLORS.dangerSla, 0.6);
    ctx.lineWidth = 1;
    ctx.strokeRect(x + 0.5, y + 0.5, l.cellSize - 1, l.cellSize - 1);
    return;
  }
  const { nodeTypes } = view.sim.blueprint;
  const placed = view.sim.nodes.find((n) => n.x === cell.x && n.y === cell.y);
  const bp = placed
    ? nodeTypes.find((n) => n.id === placed.blueprintId)
    : view.buildId
      ? nodeTypes.find((n) => n.id === view.buildId)
      : undefined;
  const valid = !placed && isFreeCell(view.sim, cell);
  const tint = placed ? COLORS.accentHealthy : valid ? COLORS.accentHealthy : COLORS.dangerSla;
  ctx.strokeStyle = rgba(tint, 0.8);
  ctx.lineWidth = 1;
  ctx.strokeRect(x + 0.5, y + 0.5, l.cellSize - 1, l.cellSize - 1);
  if (!bp) return;
  const c = cellCenter(l, cell.x, cell.y);
  if (!placed) {
    ctx.fillStyle = rgba(tint, 0.18);
    ctx.fillRect(x, y, l.cellSize, l.cellSize);
    ctx.save();
    ctx.globalAlpha = 0.6;
    drawNode(ctx, bp.id, c.x, c.y, l.cellSize * 0.9, 0, t);
    ctx.restore();
  }
  dashedCircle(f, c.x, c.y, bp.range * l.cellSize, rgba(tint, 0.9));
  const count = coverageCount(view.sim.expandedRoutes, cell, bp.range);
  const text = String(Math.round(count));
  const px = Math.max(11, l.cellSize * 0.26);
  ctx.font = `700 ${px}px ${FONTS.telemetry}`;
  const tw = ctx.measureText(`COV ${text}`).width + px * 1.6;
  const th = px * 1.5;
  const below = y - th - 4 < 0;
  const ly = below ? y + l.cellSize + 4 : y - th - 4;
  const lx = Math.min(Math.max(c.x - tw / 2, 2), f.w - tw - 2);
  ctx.fillStyle = rgba(COLORS.bgCanvas, 0.92);
  ctx.fillRect(lx, ly, tw, th);
  ctx.strokeStyle = tint;
  ctx.strokeRect(lx + 0.5, ly + 0.5, tw - 1, th - 1);
  ctx.textBaseline = "middle";
  ctx.textAlign = "left";
  ctx.fillStyle = COLORS.textMuted;
  ctx.fillText("COV", lx + px * 0.5, ly + th / 2);
  ctx.textAlign = "right";
  ctx.fillStyle = COLORS.textPhosphor;
  ctx.fillText(text, lx + tw - px * 0.5, ly + th / 2);
}

function drawBar(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, frac: number, color: string): void {
  ctx.fillStyle = rgba(COLORS.bgCanvas, 0.85);
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = color;
  ctx.fillRect(x, y, w * Math.min(1, Math.max(0, frac)), h);
}

function drawThreats(f: Frame, hitFlashUntil: ReadonlyMap<string, number>): void {
  const { ctx, l, view, t } = f;
  for (const th of view.sim.threats) {
    const px = l.offsetX + th.x * l.cellSize;
    const py = l.offsetY + th.y * l.cellSize;
    if (th.slowRemainingMs > 0) {
      // Throttle zone: 0.5 cell radius while the Token Bucket slow is active.
      ctx.beginPath();
      ctx.arc(px, py, l.cellSize * 0.5, 0, Math.PI * 2);
      ctx.fillStyle = rgba(COLORS.accentThrottle, 0.22);
      ctx.fill();
      ctx.strokeStyle = rgba(COLORS.accentThrottle, 0.8);
      ctx.lineWidth = 1;
      ctx.stroke();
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
    drawBar(ctx, bx, by, bw, 4, hpFrac, hpFrac > 0.5 ? COLORS.accentHealthy : hpFrac > 0.25 ? COLORS.accentWaf : COLORS.dangerSla);
  }
}

function drawEffects(f: Frame): void {
  const { ctx, l, view } = f;
  const now = view.effectsClockMs;
  for (const b of view.effects.beams) {
    const age = (now - b.bornMs) / BEAM_MS;
    if (age < 0 || age >= 1) continue;
    const color = beamColor(b.blueprintId);
    ctx.strokeStyle = rgba(color, 0.3 * (1 - age));
    ctx.lineWidth = l.cellSize * 0.14;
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
    ctx.strokeStyle = rgba(beamColor(r.blueprintId), 0.9 * (1 - age));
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
    ctx.fillStyle = rgba(COLORS.accentHealthy, alpha);
    ctx.fillText(`+${Math.round(p.reward)}`, l.offsetX + p.x * l.cellSize, l.offsetY + (p.y - 0.35 - (age / POPUP_MS) * 0.6) * l.cellSize);
  }
}

function drawScanlines(f: Frame): void {
  const { ctx, l, view } = f;
  const { width, height } = view.sim.blueprint.map;
  ctx.fillStyle = rgba(COLORS.textPhosphor, SCANLINE_ALPHA);
  const bottom = l.offsetY + height * l.cellSize;
  for (let y = l.offsetY; y < bottom; y += 3) ctx.fillRect(l.offsetX, y, width * l.cellSize, 1);
}

/** SLA border: solid for 600 ms after a leak, pulsing once per second at or below 30% integrity. */
function drawSlaBorder(f: Frame): void {
  const { ctx, view, w, h } = f;
  const { integrity } = view.sim;
  const { maxIntegrity } = view.sim.blueprint.resources;
  const flash = view.effectsClockMs < view.effects.leakFlashUntilMs ? 0.95 : 0;
  const low = integrity <= maxIntegrity * SLA_ALARM_RATIO;
  const pulse = low ? 0.2 + 0.5 * (0.5 - 0.5 * Math.cos((2 * Math.PI * view.effectsClockMs) / SLA_PULSE_MS)) : 0;
  const alpha = Math.max(flash, pulse);
  if (alpha <= 0) return;
  ctx.strokeStyle = rgba(COLORS.dangerSla, alpha);
  ctx.lineWidth = 6;
  ctx.strokeRect(3, 3, w - 6, h - 6);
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
    const fg = c.kind === "weak" ? COLORS.accentHealthy : COLORS.textMuted;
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
    const f: Frame = { ctx, l: baseLayout, view, t: nowMs, w, h };
    drawBackdrop(f);
    drawLinks(f);
    drawSwitches(f);
    drawBuildHighlights(f);
    drawOrigins(f, recoil);
    drawNodes(f);
    drawProbe(f);
    drawThreats(f, hitFlashUntil);
    drawEffects(f);
    drawCallouts(f, callouts);
    drawScanlines(f);
    drawSlaBorder(f);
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
