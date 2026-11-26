import {
  applyActionCommand,
  createActionSimulation,
  getSkillUpgradeCost,
  stepActionSimulation,
  type ActionCommand,
  type ActionEvent,
  type ActionInput,
  type ActionState,
  type ActionWorldBlueprint
} from "@kiroween/flow-defense-core";

export const PLAYTHROUGH_FRAME_MS = 16;
export const PLAYTHROUGH_CAP_MS = 180_000;

export interface PlaythroughResult {
  state: ActionState;
  events: ActionEvent[];
  commands: ActionCommand[];
  /** Zone index (1..3) the hero first reached, in order. */
  zonesVisited: number[];
}

/** Upgrade priority: boss-weak Elastic Pool first, then WAF, Edge CDN, Limiter. */
const UPGRADE_ORDER = ["elastic_pool", "waf_engine", "edge_cdn", "rate_limiter"];

/** Leftmost X the controller retreats to during the boss fight (stays inside Zone 03). */
const ZONE3_RETREAT_FLOOR_X = 2540;

function zoneOf(x: number, worldWidth: number): number {
  const r = x / worldWidth;
  return r < 0.34 ? 1 : r < 0.68 ? 2 : 3;
}

/**
 * Plays the shipped DDoS Bastion level end to end with a deterministic controller.
 * It only reads `ActionState` and issues public commands through `applyActionCommand`
 * (`START_RUN`, `SET_INPUT`, `CAST_SKILL`, `UPGRADE_SKILL`) and `stepActionSimulation`.
 * It never mutates state, teleports, or removes enemies.
 */
export function playBastionLevel(bp: ActionWorldBlueprint): PlaythroughResult {
  let state = createActionSimulation(bp);
  const events: ActionEvent[] = [];
  const commands: ActionCommand[] = [];
  const zonesVisited: number[] = [];

  const send = (cmd: ActionCommand): boolean => {
    const r = applyActionCommand(state, cmd);
    if (!r.accepted) return false;
    commands.push(cmd);
    state = r.state;
    events.push(...r.events);
    return true;
  };

  const { platforms, physics } = bp;
  /** Highest platform top at or below `feetY` that covers world X `x`. */
  const groundTop = (x: number, feetY: number): number | undefined => {
    let top: number | undefined;
    for (const pl of platforms) {
      if (x >= pl.x && x <= pl.x + pl.width && pl.y >= feetY - 2 && (top === undefined || pl.y < top)) top = pl.y;
    }
    return top;
  };
  const groundUnder = (x: number, feetY: number): boolean => groundTop(x, feetY) !== undefined;
  /** True when every 8px step of a hitbox sliding from `x0` to `x1` keeps a platform top at `feetY` under it. */
  const footingAlong = (x0: number, x1: number, width: number, feetY: number): boolean => {
    for (let x = x0; x <= x1 + 1e-6; x += 8) {
      if (!platforms.some((pl) => Math.abs(pl.y - feetY) <= 2 && pl.x < x + width && pl.x + pl.width > x)) return false;
    }
    return true;
  };
  /** Walking off at full speed must land the whole hitbox on one platform, not clip the far wall of a gap. */
  const walkOffLandsSafely = (px: number, width: number, probeX: number, feetY: number): boolean => {
    const top = groundTop(probeX, feetY);
    if (top === undefined) return false;
    const leftX = px + physics.moveSpeed * Math.sqrt((2 * Math.max(0, top - feetY)) / physics.gravity);
    return platforms.some((pl) => pl.y === top && pl.x <= leftX && pl.x + pl.width >= leftX + width);
  };

  let lastInput: ActionInput = { left: false, right: false, jumpPressed: false, jumpHeld: false };
  send({ type: "START_RUN" });

  while (state.phase === "running" && state.elapsedMs < PLAYTHROUGH_CAP_MS) {
    const p = state.player;
    const zone = zoneOf(p.x, physics.worldWidth);
    if (zonesVisited[zonesVisited.length - 1] !== zone) zonesVisited.push(zone);

    for (const id of UPGRADE_ORDER) {
      const slot = state.skills.find((s) => s.id === id);
      const skillBp = bp.skills.find((s) => s.id === id);
      if (slot && skillBp && slot.level < skillBp.maxLevel && state.budget >= getSkillUpgradeCost(skillBp, slot.level)) {
        send({ type: "UPGRADE_SKILL", skillId: id });
      }
    }

    const cx = p.x + p.width / 2;
    const cy = p.y + p.height / 2;
    const alive = state.enemies.filter((e) => e.hp > 0);
    const boss = alive.find((e) => e.behavior === "boss");
    const ahead = alive
      .filter((e) => e.behavior !== "boss")
      .map((e) => ({ e, dx: e.x + e.width / 2 - cx, dy: e.y + e.height / 2 - cy }))
      .filter((t) => t.dx > -30 && t.dx < 260 && Math.abs(t.dy) < 90)
      .sort((a, b) => a.dx - b.dx)[0];
    const ready = (id: string): boolean => (state.skills.find((s) => s.id === id)?.cooldownRemainingMs ?? 1) <= 0;
    const near = (range: number): boolean =>
      alive.some((e) => Math.hypot(e.x + e.width / 2 - cx, e.y + e.height / 2 - cy) <= range);

    // Combat: raise the Edge CDN shield against close threats or incoming bolts, then beam/nova/volley.
    const boltIncoming = state.projectiles.some(
      (pr) => pr.owner === "enemy" && Math.hypot(pr.x + pr.width / 2 - cx, pr.y + pr.height / 2 - cy) < 150
    );
    // The shield also dashes ~180px along `facing`; never cast it when that dash would leave the ground.
    const dashEndX = p.x + p.facing * physics.moveSpeed * 2.2 * 0.26;
    const dashSafe = p.grounded && footingAlong(Math.min(p.x, dashEndX), Math.max(p.x, dashEndX), p.width, p.y + p.height);
    if (((ahead && ahead.dx < 150) || boltIncoming) && dashSafe && p.shieldRemainingMs <= 0 && ready("edge_cdn")) {
      send({ type: "CAST_SKILL", skillId: "edge_cdn" });
    }
    if (near(600) && ready("elastic_pool")) send({ type: "CAST_SKILL", skillId: "elastic_pool" });
    const beamTarget = alive.some((e) => {
      const dx = (e.x + e.width / 2 - cx) * p.facing;
      return dx > 0 && dx < 640 && Math.abs(e.y + e.height / 2 - cy) < 40;
    });
    if (beamTarget && ready("waf_engine")) send({ type: "CAST_SKILL", skillId: "waf_engine" });
    if (near(170) && ready("rate_limiter")) send({ type: "CAST_SKILL", skillId: "rate_limiter" });

    // Movement: hold position at a safe distance from the boss until it falls, otherwise push right.
    let right = true;
    let left = false;
    if (boss && boss.engaged) {
      const gap = boss.x - (p.x + p.width);
      // Step fully onto the arena floor so boss-bolt knockback never shoves the hero back over the Zone 02 pit.
      right = gap > 260 || p.x < ZONE3_RETREAT_FLOOR_X;
      // Never back out of the Zone 03 arena while kiting the boss.
      left = gap < 160 && p.x > ZONE3_RETREAT_FLOOR_X;
    } else if (ahead && ahead.dx < 70 && !ready("edge_cdn") && p.grounded) {
      right = false;
    }

    // Jumping: leap pits from the edge, stomp/hop over close ground threats, double-jump at apex over pits.
    const feet = p.y + p.height;
    const probeX = p.x + p.width + 26;
    const pitAhead = right && p.grounded && !walkOffLandsSafely(p.x, p.width, probeX, feet);
    const hopThreat = right && p.grounded && ahead !== undefined && ahead.dx < 90 && ahead.dx > 20 && !ready("edge_cdn");
    // Hop over aimed boss bolts once the Edge CDN shield is unavailable.
    const boltClose = state.projectiles.some((pr) => {
      if (pr.owner !== "enemy") return false;
      const dx = pr.x + pr.width / 2 - cx;
      return Math.sign(pr.vx) === -Math.sign(dx) && Math.abs(dx) < 120 && Math.abs(pr.y + pr.height / 2 - cy) < 40;
    });
    const dodgeBolt = boss?.engaged === true && boltClose && p.grounded && p.shieldRemainingMs <= 0;
    let jumpPressed = pitAhead || hopThreat || dodgeBolt;
    if (!p.grounded && p.jumpsUsed === 1 && p.vy > -40 && !groundUnder(p.x + p.width / 2 + 60, feet)) {
      jumpPressed = true;
    }

    const input: ActionInput = { left, right, jumpPressed, jumpHeld: true };
    if (
      input.jumpPressed ||
      input.left !== lastInput.left ||
      input.right !== lastInput.right ||
      input.jumpHeld !== lastInput.jumpHeld
    ) {
      send({ type: "SET_INPUT", input });
      lastInput = input;
    }

    const r = stepActionSimulation(state, PLAYTHROUGH_FRAME_MS);
    state = r.state;
    events.push(...r.events);
  }

  return { state, events, commands, zonesVisited };
}
