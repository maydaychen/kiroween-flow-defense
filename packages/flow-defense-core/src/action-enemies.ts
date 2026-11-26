import { PLAYER_HEIGHT, rectsOverlap } from "./action-physics.js";
import type {
  ActionEnemyBlueprint,
  ActionEvent,
  ActionState,
  ActiveActionEnemy,
  ActiveProjectile,
  EnemySpawnSpec,
  PlatformRect
} from "./action-types.js";

export function buildEnemy(
  spec: EnemySpawnSpec,
  idx: number,
  bp: ActionEnemyBlueprint,
  worldWidth: number
): ActiveActionEnemy {
  const minX = spec.patrolMinX ?? Math.max(0, spec.x - 140);
  const maxX = spec.patrolMaxX ?? Math.min(worldWidth, spec.x + bp.width + 140);
  return {
    id: spec.id ?? `enemy-${idx + 1}`,
    blueprintId: bp.id,
    behavior: bp.behavior,
    x: spec.x,
    y: spec.y,
    vx: 0,
    vy: 0,
    width: bp.width,
    height: bp.height,
    hp: bp.maxHp,
    maxHp: bp.maxHp,
    facing: -1,
    patrolMinX: minX,
    patrolMaxX: Math.max(minX + bp.width, maxX),
    slowFactor: 1,
    slowRemainingMs: 0,
    attackCooldownMs: 600,
    hitFlashMs: 0,
    engaged: false
  };
}

export function spawnActionProjectile(
  next: ActionState,
  proj: Omit<ActiveProjectile, "id">
): void {
  const id = `proj-${next.nextEntitySeq}`;
  next.nextEntitySeq += 1;
  next.projectiles.push({ id, ...proj });
}

function spawnEnemyBolt(
  next: ActionState,
  enemy: ActiveActionEnemy,
  bp: ActionEnemyBlueprint,
  dx: number,
  dy: number
): void {
  const dist = Math.hypot(dx, dy) || 1;
  const boltSpeed = enemy.behavior === "boss" ? 340 : 280;
  spawnActionProjectile(next, {
    owner: "enemy",
    kind: "enemy_bolt",
    x: enemy.x + enemy.width / 2 - 7,
    y: enemy.y + enemy.height * 0.4,
    vx: (dx / dist) * boltSpeed,
    vy: (dy / dist) * boltSpeed,
    width: 14,
    height: 14,
    damage: Math.max(1, Math.round(bp.contactDamage * 0.85)),
    damageTag: "hazard",
    remainingMs: 2200,
    piercing: false,
    hitEnemyIds: []
  });
}

export function stepEnemies(
  next: ActionState,
  subDt: number,
  enemyBpMap: ReadonlyMap<string, ActionEnemyBlueprint>,
  events: ActionEvent[]
): void {
  const dtSec = subDt / 1000;
  const { physics, platforms } = next.blueprint;
  const px = next.player.x + next.player.width / 2;
  const py = next.player.y + next.player.height / 2;

  for (const enemy of next.enemies) {
    if (enemy.hp <= 0) continue;
    const bp = enemyBpMap.get(enemy.blueprintId);
    if (!bp) continue;

    enemy.hitFlashMs = Math.max(0, enemy.hitFlashMs - subDt);
    enemy.attackCooldownMs = Math.max(0, enemy.attackCooldownMs - subDt);
    enemy.slowRemainingMs = Math.max(0, enemy.slowRemainingMs - subDt);
    if (enemy.slowRemainingMs === 0) enemy.slowFactor = 1;

    const ex = enemy.x + enemy.width / 2;
    const ey = enemy.y + enemy.height / 2;
    const dx = px - ex;
    const dy = py - ey;
    const distX = Math.abs(dx);
    const speed = bp.speed * enemy.slowFactor;

    if (enemy.behavior === "boss" && !enemy.engaged && distX <= 620) {
      enemy.engaged = true;
      next.bossEngaged = true;
      events.push({ type: "boss_engaged", enemyId: enemy.id, blueprintId: enemy.blueprintId });
    }

    if (enemy.behavior === "patrol") {
      enemy.vx = enemy.facing * speed;
    } else if (enemy.behavior === "charger") {
      if (distX <= 360 && Math.abs(dy) <= 130) {
        enemy.facing = dx >= 0 ? 1 : -1;
        enemy.vx = enemy.facing * speed * 1.35;
      } else {
        enemy.vx = enemy.facing * speed * 0.65;
      }
    } else if (enemy.behavior === "turret") {
      enemy.vx = 0;
      enemy.facing = dx >= 0 ? 1 : -1;
      if (distX <= 420 && Math.abs(dy) <= 200 && enemy.attackCooldownMs === 0) {
        enemy.attackCooldownMs = 1900;
        spawnEnemyBolt(next, enemy, bp, dx, dy);
      }
    } else {
      enemy.facing = dx >= 0 ? 1 : -1;
      enemy.vx = enemy.engaged && distX > 48 ? enemy.facing * speed : 0;
      if (enemy.engaged && enemy.attackCooldownMs === 0) {
        enemy.attackCooldownMs = 1500;
        spawnEnemyBolt(next, enemy, bp, dx, dy);
      }
    }

    enemy.x += enemy.vx * dtSec;
    if (enemy.x <= enemy.patrolMinX) {
      enemy.x = enemy.patrolMinX;
      if (enemy.behavior === "patrol" || enemy.behavior === "charger") enemy.facing = 1;
    } else if (enemy.x + enemy.width >= enemy.patrolMaxX) {
      enemy.x = enemy.patrolMaxX - enemy.width;
      if (enemy.behavior === "patrol" || enemy.behavior === "charger") enemy.facing = -1;
    }

    const prevBottom = enemy.y + enemy.height;
    enemy.vy = Math.min(physics.maxFallSpeed, enemy.vy + physics.gravity * dtSec);
    enemy.y += enemy.vy * dtSec;
    for (const plat of platforms) {
      if (!rectsOverlap(enemy.x, enemy.y, enemy.width, enemy.height, plat.x, plat.y, plat.width, plat.height)) continue;
      if (enemy.vy >= 0 && prevBottom <= plat.y + 4) {
        enemy.y = plat.y - enemy.height;
        enemy.vy = 0;
      }
    }
    if (enemy.behavior === "boss" && enemy.y > physics.worldHeight) {
      const safePlat = findSafeArenaPlatform(platforms, enemy.x + enemy.width / 2);
      enemy.x = Math.max(safePlat.x, Math.min(safePlat.x + safePlat.width - enemy.width, enemy.x));
      enemy.y = safePlat.y - enemy.height;
      enemy.vy = 0;
    }
  }
  next.enemies = next.enemies.filter((e) => e.behavior === "boss" || e.y <= physics.worldHeight);
}

export function cloneActionState(state: ActionState): ActionState {
  return {
    ...state,
    input: { ...state.input },
    player: { ...state.player, dashHitEnemyIds: [...state.player.dashHitEnemyIds] },
    skills: state.skills.map((s) => ({ ...s })),
    enemies: state.enemies.map((e) => ({ ...e })),
    pickups: state.pickups.map((p) => ({ ...p })),
    projectiles: state.projectiles.map((pr) => ({ ...pr, hitEnemyIds: [...pr.hitEnemyIds] }))
  };
}

function findSafeArenaPlatform(platforms: readonly PlatformRect[], targetX: number): PlatformRect {
  let best = platforms[0]!;
  let bestDist = Infinity;
  for (const plat of platforms) {
    if (plat.y < PLAYER_HEIGHT) continue;
    const clampedX = Math.max(plat.x, Math.min(plat.x + plat.width, targetX));
    const dist = Math.abs(clampedX - targetX);
    if (dist < bestDist) {
      bestDist = dist;
      best = plat;
    }
  }
  return best;
}

export function applyJumpToBoss(state: ActionState): ActionState {
  const next = cloneActionState(state);
  const { blueprint } = next;
  const enemyBpMap = new Map(blueprint.enemyTypes.map((e) => [e.id, e]));
  // Defeated enemies are filtered out of `next.enemies`, so a missing boss is respawned from its spec.
  let boss = next.enemies.find((e) => e.behavior === "boss");
  if (!boss) {
    blueprint.enemies.forEach((spec, idx) => {
      const bp = enemyBpMap.get(spec.enemyTypeId);
      if (bp?.behavior === "boss") {
        const spawned = buildEnemy(spec, idx, bp, blueprint.physics.worldWidth);
        next.enemies.push(spawned);
        boss ??= spawned;
      }
    });
  }

  const rawTargetX = boss
    ? (boss.x >= 300 ? boss.x - 260 : boss.x + boss.width + 180)
    : blueprint.goal.x - 520;
  const targetX = Math.max(40, Math.min(blueprint.physics.worldWidth - 120, rawTargetX));
  const plat = findSafeArenaPlatform(blueprint.platforms, targetX);
  const minPx = plat.x + 8;
  const maxPx = Math.max(minPx, plat.x + plat.width - next.player.width - 8);
  next.player.x = Math.max(minPx, Math.min(maxPx, targetX));
  next.player.y = plat.y - next.player.height;
  next.player.vx = 0;
  next.player.vy = 0;
  next.player.facing = boss && boss.x < next.player.x ? -1 : 1;
  next.player.grounded = true;
  next.player.coyoteRemainingMs = blueprint.physics.coyoteMs;
  next.player.jumpsUsed = 0;
  next.player.invulnRemainingMs = 0;

  const skillBpMap = new Map(blueprint.skills.map((s) => [s.id, s]));
  next.skills.forEach((slot, idx) => {
    const bp = skillBpMap.get(slot.id);
    if (!bp) return;
    slot.level = Math.max(slot.level, Math.min(bp.maxLevel, idx % 2 === 0 ? 3 : 2));
    slot.cooldownRemainingMs = 0;
  });
  next.budget = Math.max(next.budget + 250, 450);
  next.integrity = Math.max(next.integrity, Math.ceil(blueprint.resources.maxIntegrity * 0.8));
  next.projectiles = [];
  next.phase = "running";
  return next;
}
