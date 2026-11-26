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
  const groundUnder = (x: number, feetY: number): boolean =>
    platforms.some((pl) => x >= pl.x && x <= pl.x + pl.width && pl.y >= feetY - 2);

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
    if (((ahead && ahead.dx < 150) || boltIncoming) && p.shieldRemainingMs <= 0 && ready("edge_cdn")) {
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
      right = gap > 260;
      left = gap < 160 && p.x > 2500;
    } else if (ahead && ahead.dx < 70 && !ready("edge_cdn") && p.grounded) {
      right = false;
    }

    // Jumping: leap pits from the edge, stomp/hop over close ground threats, double-jump at apex over pits.
    const feet = p.y + p.height;
    const probeX = p.x + p.width + 26;
    const pitAhead = right && p.grounded && !groundUnder(probeX, feet);
    const hopThreat = right && p.grounded && ahead !== undefined && ahead.dx < 90 && ahead.dx > 20 && !ready("edge_cdn");
    let jumpPressed = pitAhead || hopThreat;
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
