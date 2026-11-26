import { resolveEnemyContacts } from "./action-contacts.js";
import { applyJumpToBoss, buildEnemy, cloneActionState, stepEnemies } from "./action-enemies.js";
import { MAX_ACTION_SUBSTEP_MS, PLAYER_HEIGHT, PLAYER_WIDTH, rectsOverlap, stepPlayerPhysics } from "./action-physics.js";
import { activateSkill, stepSkillsAndProjectiles } from "./action-skills.js";
import type {
  ActionCommand,
  ActionEnemyBlueprint,
  ActionEvent,
  ActionState,
  ActionWorldBlueprint,
  SkillBlueprint
} from "./action-types.js";
import { validateActionBlueprint } from "./action-validator.js";
import { getSkillUpgradeCost } from "./combat.js";
import type { RejectionCode } from "./types.js";

/** Result of `applyActionCommand`; rejected commands carry a human-readable `reason` and a structured `code`. */
export interface ActionCommandResult {
  state: ActionState;
  accepted: boolean;
  reason?: string;
  code?: RejectionCode;
  events: ActionEvent[];
}

/** Creates an initialized 2D action simulation after validating `blueprint` once at entry. */
export function createActionSimulation(blueprint: ActionWorldBlueprint): ActionState {
  const validation = validateActionBlueprint(blueprint);
  if (!validation.valid) {
    const summary = validation.issues.map((i) => `${i.code}@${i.path}: ${i.message}`).join("; ");
    throw new Error(`Invalid ActionWorldBlueprint: ${summary}`);
  }

  const enemyBpMap = new Map(blueprint.enemyTypes.map((e) => [e.id, e]));
  const { x: spawnX, y: spawnY } = blueprint.spawn;
  const grounded = blueprint.platforms.some(
    (p) => Math.abs(spawnY + PLAYER_HEIGHT - p.y) < 1e-6 && spawnX < p.x + p.width && spawnX + PLAYER_WIDTH > p.x
  );
  const enemies = blueprint.enemies.map((spec, idx) =>
    buildEnemy(spec, idx, enemyBpMap.get(spec.enemyTypeId)!, blueprint.physics.worldWidth)
  );

  return {
    blueprint,
    phase: "idle",
    elapsedMs: 0,
    budget: blueprint.resources.startingBudget,
    integrity: blueprint.resources.maxIntegrity,
    score: 0,
    nextEntitySeq: 1,
    input: { left: false, right: false, jumpPressed: false, jumpHeld: false },
    player: {
      x: spawnX,
      y: spawnY,
      vx: 0,
      vy: 0,
      width: PLAYER_WIDTH,
      height: PLAYER_HEIGHT,
      facing: 1,
      grounded,
      coyoteRemainingMs: blueprint.physics.coyoteMs,
      jumpBufferRemainingMs: 0,
      jumpsUsed: 0,
      invulnRemainingMs: 0,
      shieldRemainingMs: 0,
      dashRemainingMs: 0,
      dashHitEnemyIds: [],
      novaRemainingMs: 0,
      novaRadius: 0,
      knockbackRemainingMs: 0,
      lastSafeX: spawnX,
      lastSafeY: spawnY
    },
    skills: blueprint.skills.map((s) => ({
      id: s.id,
      kind: s.kind,
      level: 1,
      cooldownRemainingMs: 0,
      activeRemainingMs: 0,
      totalCasts: 0,
      totalDamageDealt: 0
    })),
    enemies,
    pickups: blueprint.pickups.map((pk, idx) => ({
      id: pk.id ?? `pickup-${idx + 1}`,
      x: pk.x,
      y: pk.y,
      value: pk.value,
      heal: pk.heal ?? 0,
      collected: false
    })),
    projectiles: [],
    bossEngaged: false
  };
}

function rejectAction(state: ActionState, reason: string, code: RejectionCode): ActionCommandResult {
  return { state, accepted: false, reason, code, events: [] };
}

/** Applies a player command immutably to `ActionState` and returns updated state + events. */
export function applyActionCommand(state: ActionState, cmd: ActionCommand): ActionCommandResult {
  if (cmd.type === "START_RUN") {
    if (state.phase !== "idle") return rejectAction(state, `Cannot start run while phase is '${state.phase}'.`, "INVALID_PHASE");
    const next = cloneActionState(state);
    next.phase = "running";
    return { state: next, accepted: true, events: [{ type: "run_started" }] };
  }
  if (cmd.type === "JUMP_TO_BOSS") {
    return { state: applyJumpToBoss(state), accepted: true, events: [{ type: "run_started" }] };
  }
  if (state.phase === "victory" || state.phase === "defeat") {
    return rejectAction(state, `Simulation has already ended in '${state.phase}'.`, "INVALID_PHASE");
  }
  if (cmd.type === "SET_INPUT") {
    const next = cloneActionState(state);
    next.input = { ...cmd.input };
    if (cmd.input.jumpPressed) next.player.jumpBufferRemainingMs = next.blueprint.physics.jumpBufferMs;
    return { state: next, accepted: true, events: [] };
  }
  if (cmd.type === "UPGRADE_SKILL") {
    const next = cloneActionState(state);
    const slot = next.skills.find((s) => s.id === cmd.skillId);
    if (!slot) return rejectAction(state, `Unknown skill '${cmd.skillId}'.`, "UNKNOWN_ENTITY");
    const bp = next.blueprint.skills.find((s) => s.id === slot.id);
    if (!bp) return rejectAction(state, `Missing blueprint for skill '${cmd.skillId}'.`, "UNKNOWN_ENTITY");
    if (slot.level >= bp.maxLevel) return rejectAction(state, `Skill '${cmd.skillId}' is already at max level.`, "MAX_LEVEL");
    const cost = getSkillUpgradeCost(bp, slot.level);
    if (next.budget < cost) return rejectAction(state, `Insufficient budget: need ${cost}, have ${next.budget}.`, "INSUFFICIENT_BUDGET");
    next.budget -= cost;
    slot.level += 1;
    return { state: next, accepted: true, events: [{ type: "skill_upgraded", skillId: slot.id, level: slot.level, cost }] };
  }

  if (cmd.type !== "CAST_SKILL") {
    return rejectAction(state, `Unsupported command '${String((cmd as { type?: unknown }).type)}'.`, "INVALID_COMMAND");
  }
  if (state.phase !== "running") return rejectAction(state, `Cannot cast skill while phase is '${state.phase}'.`, "INVALID_PHASE");
  const next = cloneActionState(state);
  const slot = next.skills.find((s) => s.id === cmd.skillId);
  if (!slot) return rejectAction(state, `Unknown skill '${cmd.skillId}'.`, "UNKNOWN_ENTITY");
  if (slot.cooldownRemainingMs > 0) return rejectAction(state, `Skill '${cmd.skillId}' is on cooldown.`, "ON_COOLDOWN");
  const skillBp = next.blueprint.skills.find((s) => s.id === slot.id);
  if (!skillBp) return rejectAction(state, `Missing blueprint for skill '${cmd.skillId}'.`, "UNKNOWN_ENTITY");

  const enemyBpMap = new Map(next.blueprint.enemyTypes.map((e) => [e.id, e]));
  const events: ActionEvent[] = [];
  activateSkill(next, slot, skillBp, enemyBpMap, events);
  next.enemies = next.enemies.filter((e) => e.hp > 0);
  return { state: next, accepted: true, events };
}

function advanceActionSubstep(
  next: ActionState,
  subDt: number,
  skillBpMap: ReadonlyMap<string, SkillBlueprint>,
  enemyBpMap: ReadonlyMap<string, ActionEnemyBlueprint>,
  events: ActionEvent[]
): void {
  next.elapsedMs += subDt;
  const prevBottom = stepPlayerPhysics(next, subDt, events);
  if (next.phase !== "running") return;

  stepEnemies(next, subDt, enemyBpMap, events);
  stepSkillsAndProjectiles(next, subDt, skillBpMap, enemyBpMap, events);
  next.enemies = next.enemies.filter((e) => e.hp > 0);
  resolveEnemyContacts(next, prevBottom, enemyBpMap, events);
  next.enemies = next.enemies.filter((e) => e.hp > 0);
  if (next.phase !== "running") return;

  const p = next.player;
  for (const pk of next.pickups) {
    if (pk.collected) continue;
    if (rectsOverlap(p.x, p.y, p.width, p.height, pk.x - 14, pk.y - 14, 28, 28)) {
      pk.collected = true;
      next.budget += pk.value;
      next.score += pk.value * 5;
      if (pk.heal > 0) next.integrity = Math.min(next.blueprint.resources.maxIntegrity, next.integrity + pk.heal);
      events.push({ type: "pickup_collected", pickupId: pk.id, value: pk.value, heal: pk.heal, x: pk.x, y: pk.y });
    }
  }

  const hasAliveBoss = next.enemies.some((e) => e.behavior === "boss" && e.hp > 0);
  const { goal } = next.blueprint;
  if (!hasAliveBoss && rectsOverlap(p.x, p.y, p.width, p.height, goal.x, goal.y, goal.width, goal.height)) {
    next.phase = "victory";
    next.score += next.integrity * 20;
    events.push({ type: "victory", elapsedMs: next.elapsedMs, score: next.score });
  }
}

/** Advances the 2D action simulation by `dtMs` using fixed <= 16ms physics substeps. */
export function stepActionSimulation(
  state: ActionState,
  dtMs: number
): { state: ActionState; events: ActionEvent[] } {
  if (state.phase !== "running" || !Number.isFinite(dtMs) || dtMs <= 0) {
    return { state, events: [] };
  }
  const next = cloneActionState(state);
  const events: ActionEvent[] = [];
  const skillBpMap = new Map(next.blueprint.skills.map((s) => [s.id, s]));
  const enemyBpMap = new Map(next.blueprint.enemyTypes.map((e) => [e.id, e]));

  let remaining = dtMs;
  while (remaining > 0 && next.phase === "running") {
    const subDt = Math.min(remaining, MAX_ACTION_SUBSTEP_MS);
    remaining -= subDt;
    advanceActionSubstep(next, subDt, skillBpMap, enemyBpMap, events);
  }
  return { state: next, events };
}
