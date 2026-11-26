import type { SimulationEvent } from "@kiroween/flow-defense-core";
import type { GameView, Layout } from "./game";
import { COLORS, rgba, towerColor } from "./theme";

/*
 * Presentation-only combat flourishes. The kernel has already applied damage when `node_fired`
 * arrives; nothing here feeds back into the simulation.
 */

export const MORTAR_FLIGHT_MS = 420;
export const BOLT_FLIGHT_MS = 130;
export const IMPACT_MS = 420;
export const RECOIL_MS = 80;
export const SOUL_MS = 520;
const MAX_SHOTS = 48;
const MAX_SOULS = 96;

export type ProjectileKind = "mortar" | "bolt";

/** Towers whose shots fly as projectiles. Every other tower keeps the instant beam. */
export function projectileKind(blueprintId: string): ProjectileKind | null {
  if (blueprintId === "alchemical_mortar") return "mortar";
  if (blueprintId === "silver_ballista") return "bolt";
  return null;
}

export interface Shot {
  kind: ProjectileKind;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  splash: number;
  color: string;
  bornMs: number;
}

export interface SoulWisp {
  x: number;
  y: number;
  drift: number;
  rise: number;
  size: number;
  bornMs: number;
}

/** Parabolic mortar arc in cell space. `p` in [0, 1]; apex height grows with distance. */
export function mortarArc(p: number, x0: number, y0: number, x1: number, y1: number): { x: number; y: number } {
  const k = Math.min(1, Math.max(0, p));
  const apex = Math.max(0.8, Math.hypot(x1 - x0, y1 - y0) * 0.38);
  return { x: x0 + (x1 - x0) * k, y: y0 + (y1 - y0) * k - apex * 4 * k * (1 - k) };
}

/** Deterministic wisp count in 6..8 per eliminated threat. */
export function soulCount(threatId: string): number {
  let h = 0;
  for (let i = 0; i < threatId.length; i += 1) h = (h * 33 + threatId.charCodeAt(i)) >>> 0;
  return 6 + (h % 3);
}

/** Recoil squash (scale < 1) and muzzle glow (0..1) for `RECOIL_MS` after a shot. */
export function recoilState(firedMs: number | undefined, nowMs: number): { scale: number; glow: number } | null {
  if (firedMs === undefined) return null;
  const age = nowMs - firedMs;
  if (age < 0 || age >= RECOIL_MS) return null;
  const p = 1 - age / RECOIL_MS;
  return { scale: 1 - 0.07 * p, glow: p };
}

export interface CombatFx {
  observe(events: readonly SimulationEvent[], view: GameView, nowMs: number, reducedMotion: boolean): void;
  /** Recoil for one tower, or null when idle. The scale part is dropped under reduced motion by the caller. */
  recoil(nodeId: string, nowMs: number): { scale: number; glow: number } | null;
  drawProjectiles(ctx: CanvasRenderingContext2D, l: Layout, nowMs: number): void;
  drawSouls(ctx: CanvasRenderingContext2D, l: Layout, nowMs: number): void;
  reset(): void;
  readonly shots: readonly Shot[];
  readonly souls: readonly SoulWisp[];
}

export function createCombatFx(): CombatFx {
  const shots: Shot[] = [];
  const souls: SoulWisp[] = [];
  const firedAt = new Map<string, number>();

  function observe(events: readonly SimulationEvent[], view: GameView, nowMs: number, reducedMotion: boolean): void {
    for (const e of events) {
      if (e.type === "node_fired") {
        firedAt.set(e.nodeId, nowMs);
        const node = view.sim.nodes.find((n) => n.id === e.nodeId);
        const kind = node ? projectileKind(node.blueprintId) : null;
        if (!node || !kind || reducedMotion) continue;
        shots.push({
          kind,
          x0: node.x + 0.5,
          y0: node.y + 0.5,
          x1: e.targetX,
          y1: e.targetY,
          splash: e.splashRadius ?? 0,
          color: towerColor(node.blueprintId),
          bornMs: nowMs
        });
        if (shots.length > MAX_SHOTS) shots.shift();
      } else if (e.type === "threat_eliminated" && !reducedMotion) {
        // Prefer the kernel's death position: a threat killed on its spawn frame never reached lastSeen.
        const pos =
          typeof e.x === "number" && typeof e.y === "number" ? { x: e.x, y: e.y } : view.lastSeen.get(e.threatId);
        if (!pos) continue;
        const n = soulCount(e.threatId);
        for (let i = 0; i < n; i += 1) {
          const a = (i / n) * Math.PI * 2;
          souls.push({
            x: pos.x + Math.cos(a) * 0.18,
            y: pos.y + Math.sin(a) * 0.1,
            drift: Math.cos(a) * 0.25,
            rise: 0.7 + ((i * 37) % 5) * 0.08,
            size: 0.06 + ((i * 13) % 3) * 0.015,
            bornMs: nowMs + i * 18
          });
        }
        if (souls.length > MAX_SOULS) souls.splice(0, souls.length - MAX_SOULS);
      }
    }
    prune(view, nowMs);
  }

  function prune(view: GameView, nowMs: number): void {
    for (let i = shots.length - 1; i >= 0; i -= 1) {
      const s = shots[i];
      if (s && nowMs - s.bornMs >= flightMs(s) + (s.kind === "mortar" ? IMPACT_MS : 0)) shots.splice(i, 1);
    }
    for (let i = souls.length - 1; i >= 0; i -= 1) {
      const s = souls[i];
      if (s && nowMs - s.bornMs >= SOUL_MS) souls.splice(i, 1);
    }
    const alive = new Set(view.sim.nodes.map((n) => n.id));
    for (const [id, t] of firedAt) if (!alive.has(id) || nowMs - t >= RECOIL_MS) firedAt.delete(id);
  }

  function drawBolt(ctx: CanvasRenderingContext2D, l: Layout, s: Shot, p: number): void {
    const dx = s.x1 - s.x0;
    const dy = s.y1 - s.y0;
    const len = Math.hypot(dx, dy) || 1;
    const hx = l.offsetX + (s.x0 + dx * p) * l.cellSize;
    const hy = l.offsetY + (s.y0 + dy * p) * l.cellSize;
    const trail = Math.min(p * len, 0.9) * l.cellSize;
    const tx = hx - (dx / len) * trail;
    const ty = hy - (dy / len) * trail;
    const g = ctx.createLinearGradient(tx, ty, hx, hy);
    g.addColorStop(0, rgba(s.color, 0));
    g.addColorStop(1, rgba(COLORS.textParchment, 0.95));
    ctx.strokeStyle = g;
    ctx.lineCap = "round";
    ctx.lineWidth = Math.max(2, l.cellSize * 0.06);
    ctx.beginPath();
    ctx.moveTo(tx, ty);
    ctx.lineTo(hx, hy);
    ctx.stroke();
    ctx.fillStyle = rgba(s.color, 0.9);
    ctx.beginPath();
    ctx.arc(hx, hy, Math.max(2, l.cellSize * 0.055), 0, Math.PI * 2);
    ctx.fill();
  }

  function drawMortar(ctx: CanvasRenderingContext2D, l: Layout, s: Shot, age: number): void {
    if (age < MORTAR_FLIGHT_MS) {
      const p = age / MORTAR_FLIGHT_MS;
      for (let k = 3; k >= 1; k -= 1) {
        const q = mortarArc(Math.max(0, p - k * 0.06), s.x0, s.y0, s.x1, s.y1);
        ctx.fillStyle = rgba(COLORS.textAsh, 0.12 * (4 - k));
        ctx.beginPath();
        ctx.arc(l.offsetX + q.x * l.cellSize, l.offsetY + q.y * l.cellSize, l.cellSize * (0.05 + k * 0.015), 0, Math.PI * 2);
        ctx.fill();
      }
      const at = mortarArc(p, s.x0, s.y0, s.x1, s.y1);
      const px = l.offsetX + at.x * l.cellSize;
      const py = l.offsetY + at.y * l.cellSize;
      const glow = ctx.createRadialGradient(px, py, 0, px, py, l.cellSize * 0.22);
      glow.addColorStop(0, rgba(s.color, 0.95));
      glow.addColorStop(1, rgba(s.color, 0));
      ctx.fillStyle = glow;
      ctx.fillRect(px - l.cellSize * 0.22, py - l.cellSize * 0.22, l.cellSize * 0.44, l.cellSize * 0.44);
      ctx.fillStyle = COLORS.bgCanvas;
      ctx.beginPath();
      ctx.arc(px, py, l.cellSize * 0.07, 0, Math.PI * 2);
      ctx.fill();
      return;
    }
    const p = Math.min(1, (age - MORTAR_FLIGHT_MS) / IMPACT_MS);
    const cx = l.offsetX + s.x1 * l.cellSize;
    const cy = l.offsetY + s.y1 * l.cellSize;
    const r = Math.max(0.6, s.splash) * l.cellSize;
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = rgba(s.color, 0.9 * (1 - p));
    ctx.beginPath();
    ctx.arc(cx, cy, r * (0.25 + 0.75 * p), 0, Math.PI * 2);
    ctx.stroke();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = rgba(COLORS.accentSpectral, 0.55 * (1 - p));
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.6 * p, 0, Math.PI * 2);
    ctx.stroke();
  }

  function drawProjectiles(ctx: CanvasRenderingContext2D, l: Layout, nowMs: number): void {
    if (shots.length === 0) return;
    ctx.save();
    for (const s of shots) {
      const age = nowMs - s.bornMs;
      if (age < 0) continue;
      if (s.kind === "bolt") {
        if (age < BOLT_FLIGHT_MS) drawBolt(ctx, l, s, age / BOLT_FLIGHT_MS);
      } else {
        drawMortar(ctx, l, s, age);
      }
    }
    ctx.restore();
  }

  function drawSouls(ctx: CanvasRenderingContext2D, l: Layout, nowMs: number): void {
    if (souls.length === 0) return;
    ctx.save();
    ctx.globalCompositeOperation = "screen";
    for (const s of souls) {
      const age = nowMs - s.bornMs;
      if (age < 0 || age >= SOUL_MS) continue;
      const p = age / SOUL_MS;
      const x = l.offsetX + (s.x + s.drift * p + Math.sin(p * 9 + s.drift * 10) * 0.05) * l.cellSize;
      const y = l.offsetY + (s.y - s.rise * p) * l.cellSize;
      const r = Math.max(1.5, s.size * l.cellSize * (1 - 0.4 * p));
      const alpha = p < 0.2 ? p / 0.2 : 1 - (p - 0.2) / 0.8;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r * 2.4);
      g.addColorStop(0, rgba(COLORS.accentSpectral, 0.85 * alpha));
      g.addColorStop(1, rgba(COLORS.accentSpectral, 0));
      ctx.fillStyle = g;
      ctx.fillRect(x - r * 2.4, y - r * 2.4, r * 4.8, r * 4.8);
      ctx.fillStyle = rgba(COLORS.textParchment, 0.8 * alpha);
      ctx.beginPath();
      ctx.arc(x, y, r * 0.5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  return {
    observe,
    recoil: (nodeId, nowMs) => recoilState(firedAt.get(nodeId), nowMs),
    drawProjectiles,
    drawSouls,
    reset(): void {
      shots.length = 0;
      souls.length = 0;
      firedAt.clear();
    },
    shots,
    souls
  };
}

function flightMs(s: Shot): number {
  return s.kind === "mortar" ? MORTAR_FLIGHT_MS : BOLT_FLIGHT_MS;
}
