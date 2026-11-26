import type { SimulationState } from "@kiroween/flow-defense-core";
import { BOSS_THREAT_ID } from "./game";
import { COLORS, FIELD, FONTS, rgba, threatColor } from "./theme";

export interface BossStatus {
  name: string;
  hp: number;
  maxHp: number;
  count: number;
}

/** Combined health of every living Lich on the field, or null when none walks. */
export function bossStatus(sim: SimulationState): BossStatus | null {
  let hp = 0;
  let maxHp = 0;
  let count = 0;
  for (const t of sim.threats) {
    if (t.blueprintId !== BOSS_THREAT_ID || t.hp <= 0 || t.reachedEnd) continue;
    hp += t.hp;
    maxHp += t.maxHp;
    count += 1;
  }
  if (count === 0 || maxHp <= 0) return null;
  const name = sim.blueprint.threatTypes.find((t) => t.id === BOSS_THREAT_ID)?.name ?? "Lich Sovereign";
  return { name, hp, maxHp, count };
}

/** Gothic global boss bar across the top of the battlefield: carved frame, name, HP and percentage. */
export function drawBossBar(ctx: CanvasRenderingContext2D, status: BossStatus, w: number, tMs: number): void {
  const bw = Math.min(440, Math.max(200, w * 0.5));
  const bh = 12;
  const x = (w - bw) / 2;
  const y = 30;
  const frac = Math.min(1, Math.max(0, status.hp / status.maxHp));
  const pct = Math.round(frac * 100);
  const hue = threatColor(BOSS_THREAT_ID);
  ctx.save();
  ctx.fillStyle = rgba(COLORS.bgCanvas, 0.82);
  ctx.fillRect(x - 10, y - 24, bw + 20, bh + 32);
  ctx.strokeStyle = COLORS.borderStone;
  ctx.lineWidth = 1;
  ctx.strokeRect(x - 9.5, y - 23.5, bw + 19, bh + 31);

  ctx.textBaseline = "alphabetic";
  ctx.font = `700 13px ${FONTS.display}`;
  ctx.textAlign = "left";
  ctx.fillStyle = COLORS.textParchment;
  const label = status.count > 1 ? `${status.name.toUpperCase()} \u00d7${status.count}` : status.name.toUpperCase();
  ctx.fillText(label, x, y - 7);
  ctx.font = `600 12px ${FONTS.telemetry}`;
  ctx.textAlign = "right";
  ctx.fillStyle = frac <= 0.3 ? COLORS.dangerBlood : COLORS.textAsh;
  ctx.fillText(`${Math.ceil(status.hp)}/${Math.round(status.maxHp)} \u00b7 ${pct}%`, x + bw, y - 7);

  ctx.fillStyle = FIELD.ground;
  ctx.fillRect(x, y, bw, bh);
  const g = ctx.createLinearGradient(x, 0, x + bw, 0);
  g.addColorStop(0, frac <= 0.3 ? COLORS.dangerBlood : hue);
  g.addColorStop(1, rgba(frac <= 0.3 ? COLORS.dangerBlood : hue, 0.7));
  ctx.fillStyle = g;
  ctx.fillRect(x, y, bw * frac, bh);
  const pulse = 0.18 + 0.12 * Math.sin(tMs * 0.006);
  ctx.fillStyle = rgba(COLORS.textParchment, pulse);
  ctx.fillRect(x, y, bw * frac, 2);
  ctx.strokeStyle = rgba(COLORS.textParchment, 0.35);
  ctx.strokeRect(x + 0.5, y + 0.5, bw - 1, bh - 1);

  // Sigil studs at both ends of the carved frame.
  ctx.fillStyle = hue;
  for (const sx of [x - 5, x + bw + 5]) {
    ctx.beginPath();
    ctx.moveTo(sx, y + bh / 2 - 5);
    ctx.lineTo(sx + 4, y + bh / 2);
    ctx.lineTo(sx, y + bh / 2 + 5);
    ctx.lineTo(sx - 4, y + bh / 2);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}
