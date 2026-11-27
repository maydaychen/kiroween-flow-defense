import type { ActionWorldBlueprint, PlatformRect } from "@kiroween/flow-defense-core";
import {
  getBackdropImage,
  getBlockedSprite,
  getCoreSprite,
  getFloorTile,
  getIngressSprite,
  getJunctionSprite,
  getSceneryProp,
  type SceneryPropKind
} from "./sprite-assets";
import { cacheDpr } from "./camera";
import {
  BACKDROP_ALPHA,
  drawCachedGlow,
  getBakedBackdrop,
  getBakedPlatform,
  getCachedSweep,
  paintPlatform
} from "./scenery-cache";
import { COLORS, FONTS, rgba } from "./theme";
import type { ActionGameView, CameraState } from "./game";

export { BACKDROP_ALPHA };

type Ctx = CanvasRenderingContext2D;

export interface PlatformPropPlacement {
  x: number;
  y: number;
  kind: SceneryPropKind | "junction" | "switch";
  size: number;
  flip: boolean;
}

const KINDS: readonly (SceneryPropKind | "junction" | "switch")[] = [
  "rack",
  "cooling",
  "cable",
  "console",
  "junction",
  "switch"
];

function hashNum(v: number): number {
  const s = Math.sin(v * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
}

/** Deterministic decorative props anchored along platform top surfaces, skipping spawn & goal zones. */
export function planPlatformProps(
  platforms: readonly PlatformRect[],
  spawn: { x: number; y: number },
  goal: PlatformRect
): PlatformPropPlacement[] {
  const props: PlatformPropPlacement[] = [];
  platforms.forEach((plat, pIdx) => {
    if (plat.width < 150) return;
    const step = plat.height >= 60 ? 220 : 210;
    let cursor = plat.x + 56;
    let slot = 0;
    while (cursor <= plat.x + plat.width - 56) {
      const nearSpawn = Math.abs(cursor - spawn.x) < 95 && Math.abs(plat.y - spawn.y) < 120;
      const nearGoal = cursor >= goal.x - 70 && cursor <= goal.x + goal.width + 40 && Math.abs(plat.y - (goal.y + goal.height)) < 120;
      if (!nearSpawn && !nearGoal) {
        const h = hashNum(pIdx * 97 + slot * 31);
        if (h < 0.78) {
          const kind = KINDS[(pIdx + slot) % KINDS.length]!;
          const size = plat.height >= 60 ? 52 : 42;
          props.push({
            x: cursor,
            y: plat.y,
            kind,
            size,
            flip: kind !== "console" && kind !== "cable" && hashNum(cursor) > 0.5
          });
        }
      }
      cursor += step;
      slot += 1;
    }
  });
  return props;
}

/** Main-canvas device pixel ratio recovered from the world transform `a = dpr * cam.scale` set by the renderer. */
function contextDpr(ctx: Ctx, cam: CameraState): number {
  return cacheDpr(typeof ctx.getTransform === "function" ? ctx.getTransform().a / Math.max(cam.scale || 1, 0.01) : 1);
}

export function drawParallaxBackdrop(
  ctx: Ctx,
  cam: CameraState,
  viewW: number,
  viewH: number,
  worldWidth: number,
  tMs: number,
  reducedMotion: boolean
): void {
  const bg = getBackdropImage();
  if (bg && bg.naturalWidth > 0 && bg.naturalHeight > 0) {
    const scale = Math.max(viewH / bg.naturalHeight, 1);
    const tileW = bg.naturalWidth * scale;
    const tileH = bg.naturalHeight * scale;
    const scroll = (cam.x * 0.25) % tileW;
    const yOff = (viewH - tileH) * 0.5;
    const baked = getBakedBackdrop(bg, tileW, tileH, contextDpr(ctx, cam));
    if (baked) {
      // Opaque baked tiles (bgCanvas + backdrop at BACKDROP_ALPHA) cover the view; only fill margins they leave.
      if (yOff > 0) {
        ctx.fillStyle = COLORS.bgCanvas;
        ctx.fillRect(0, 0, viewW, yOff);
        ctx.fillRect(0, yOff + tileH, viewW, viewH - yOff - tileH);
      }
      for (let x = -scroll; x < viewW; x += tileW) ctx.drawImage(baked, x, yOff, tileW, tileH);
    } else {
      ctx.fillStyle = COLORS.bgCanvas;
      ctx.fillRect(0, 0, viewW, viewH);
      ctx.save();
      // The old 0.55 backdrop under a 0.45 bgCanvas scrim, folded into one alpha: 0.55 * (1 - 0.45). No full-screen scrim fill.
      ctx.globalAlpha = BACKDROP_ALPHA;
      for (let x = -scroll; x < viewW; x += tileW) ctx.drawImage(bg, x, yOff, tileW, tileH);
      ctx.restore();
    }
  } else {
    ctx.fillStyle = COLORS.bgCanvas;
    ctx.fillRect(0, 0, viewW, viewH);
  }

  // Subtle vertical parallax rack gridlines.
  ctx.strokeStyle = rgba(COLORS.borderTelemetry, 0.18);
  ctx.lineWidth = 1;
  const gridSpacing = 120;
  const offset = -((cam.x * 0.32) % gridSpacing);
  ctx.beginPath();
  for (let x = offset; x < viewW; x += gridSpacing) {
    ctx.moveTo(x, 0);
    ctx.lineTo(x, viewH);
  }
  ctx.stroke();

  if (!reducedMotion) {
    const sweepX = ((tMs / 6500) % 1) * (viewW + 200) - 100;
    const strip = getCachedSweep(COLORS.accentHealthy);
    if (strip) ctx.drawImage(strip, sweepX, 0, 140, viewH);
    else {
      const grad = ctx.createLinearGradient(sweepX, 0, sweepX + 140, 0);
      grad.addColorStop(0, rgba(COLORS.accentHealthy, 0));
      grad.addColorStop(0.5, rgba(COLORS.accentHealthy, 0.04));
      grad.addColorStop(1, rgba(COLORS.accentHealthy, 0));
      ctx.fillStyle = grad;
      ctx.fillRect(sweepX, 0, 140, viewH);
    }
  }

  // Zone boundary telemetry markers in world space.
  const zones = [
    { x: 40, label: "ZONE 01 // INGRESS EDGE" },
    { x: Math.round(worldWidth * 0.34), label: "ZONE 02 // MIDDLEWARE CATWALKS" },
    { x: Math.round(worldWidth * 0.68), label: "ZONE 03 // ORIGIN CORE ARENA" }
  ];
  ctx.save();
  ctx.font = `700 11px ${FONTS.telemetry}`;
  ctx.textBaseline = "top";
  ctx.textAlign = "left";
  for (const z of zones) {
    const sx = z.x - cam.x;
    if (sx < -280 || sx > viewW + 40) continue;
    ctx.strokeStyle = rgba(COLORS.accentHealthy, 0.22);
    ctx.setLineDash([4, 6]);
    ctx.beginPath();
    ctx.moveTo(sx, 0);
    ctx.lineTo(sx, viewH);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = rgba(COLORS.accentHealthy, 0.7);
    ctx.fillText(z.label, sx + 8, 12);
  }
  ctx.restore();
}

export function drawPlatformsAndProps(
  ctx: Ctx,
  bp: ActionWorldBlueprint,
  props: readonly PlatformPropPlacement[],
  cam: CameraState
): void {
  const tile = getFloorTile();
  const minX = cam.x - 80;
  const maxX = cam.x + cam.viewWidth + 80;

  // Decorative background props planted on platforms.
  ctx.save();
  ctx.globalAlpha = 0.72;
  for (const p of props) {
    if (p.x + p.size < minX || p.x - p.size > maxX) continue;
    const img =
      p.kind === "junction"
        ? getJunctionSprite()
        : p.kind === "switch"
          ? getBlockedSprite()
          : getSceneryProp(p.kind);
    const dx = p.x - cam.x;
    const dy = p.y - cam.y;
    ctx.fillStyle = rgba(COLORS.bgCanvas, 0.55);
    ctx.beginPath();
    ctx.ellipse(dx, dy - 2, p.size * 0.38, 4, 0, 0, Math.PI * 2);
    ctx.fill();
    if (img) {
      ctx.save();
      ctx.translate(dx, dy - p.size * 0.48);
      if (p.flip) ctx.scale(-1, 1);
      ctx.drawImage(img, -p.size / 2, -p.size / 2, p.size, p.size);
      ctx.restore();
    } else {
      ctx.fillStyle = rgba(COLORS.bgElevated, 0.85);
      ctx.fillRect(dx - p.size * 0.35, dy - p.size * 0.85, p.size * 0.7, p.size * 0.85);
      ctx.strokeStyle = rgba(COLORS.borderTelemetry, 0.9);
      ctx.strokeRect(dx - p.size * 0.35, dy - p.size * 0.85, p.size * 0.7, p.size * 0.85);
    }
  }
  ctx.restore();

  // Solid tiled rack-floor platforms with glowing cyber top rails.
  // Each platform is baked once (base, tiled floor, scrim, border, rail) and blitted; without an offscreen canvas it paints live.
  const readyTile = tile && tile.naturalWidth > 0 && tile.naturalHeight > 0 ? tile : null;
  const dpr = contextDpr(ctx, cam);
  for (const plat of bp.platforms) {
    if (plat.x + plat.width < minX || plat.x > maxX) continue;
    const px = plat.x - cam.x;
    const py = plat.y - cam.y;
    const baked = getBakedPlatform(plat, readyTile, dpr);
    if (baked) {
      ctx.drawImage(baked, px, py, plat.width, plat.height);
      continue;
    }
    ctx.save();
    ctx.translate(px, py);
    paintPlatform(ctx, plat.width, plat.height, readyTile);
    ctx.restore();
  }
}

export function drawSpawnAndGoal(ctx: Ctx, view: ActionGameView, cam: CameraState, tMs: number): void {
  const { blueprint } = view.sim;
  const spawnImg = getIngressSprite();
  const sx = blueprint.spawn.x + 17 - cam.x;
  const sy = blueprint.spawn.y + 44 - cam.y;
  if (sx > -90 && sx < cam.viewWidth + 90) {
    const pulse = 0.5 + 0.5 * Math.sin(tMs / 420);
    drawCachedGlow(ctx, COLORS.accentHealthy, 0.22 + 0.14 * pulse, sx, sy - 26, 46);
    if (spawnImg) {
      ctx.drawImage(spawnImg, sx - 28, sy - 56, 56, 56);
    } else {
      ctx.strokeStyle = COLORS.accentHealthy;
      ctx.strokeRect(sx - 20, sy - 44, 40, 44);
    }
    ctx.font = `700 10px ${FONTS.telemetry}`;
    ctx.textAlign = "center";
    ctx.fillStyle = COLORS.accentHealthy;
    ctx.fillText("INGRESS", sx, sy - 62);
  }

  const g = blueprint.goal;
  const gx = g.x + g.width / 2 - cam.x;
  const gy = g.y + g.height / 2 - cam.y;
  if (gx > -120 && gx < cam.viewWidth + 120) {
    const bossAlive = view.sim.enemies.some((e) => e.behavior === "boss" && e.hp > 0);
    const color = bossAlive ? COLORS.dangerSla : COLORS.accentHealthy;
    const pulse = 1 + 0.04 * Math.sin(tMs / 350);
    drawCachedGlow(ctx, color, bossAlive ? 0.26 : 0.4, gx, gy, 74);

    ctx.save();
    ctx.strokeStyle = rgba(color, bossAlive ? 0.55 : 0.95);
    ctx.lineWidth = 2;
    ctx.setLineDash(bossAlive ? [6, 5] : []);
    ctx.beginPath();
    ctx.arc(gx, gy, 44 * pulse, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    const coreImg = getCoreSprite();
    if (coreImg) {
      const sz = Math.min(g.width, g.height) * 0.96 * pulse;
      ctx.drawImage(coreImg, gx - sz / 2, gy - sz / 2, sz, sz);
    } else {
      ctx.fillStyle = rgba(color, 0.28);
      ctx.fillRect(g.x - cam.x, g.y - cam.y, g.width, g.height);
      ctx.strokeStyle = color;
      ctx.strokeRect(g.x - cam.x, g.y - cam.y, g.width, g.height);
    }
    ctx.font = `700 10px ${FONTS.telemetry}`;
    ctx.textAlign = "center";
    ctx.fillStyle = color;
    ctx.fillText(bossAlive ? "CORE LOCKED" : "ORIGIN CORE", gx, g.y - cam.y - 10);
  }
}
