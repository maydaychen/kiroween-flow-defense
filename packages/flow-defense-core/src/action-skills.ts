import { damageEnemy, damagePlayer } from "./action-contacts.js";
import { spawnActionProjectile } from "./action-enemy-attacks.js";
import { rectsOverlap } from "./action-physics.js";
import type {
  ActionEnemyBlueprint,
  ActionEvent,
  ActionState,
  ActiveProjectile,
  SkillBlueprint,
  SkillSlotState
} from "./action-types.js";
import { getSkillDamage } from "./combat.js";

export function activateSkill(
  next: ActionState,
  slot: SkillSlotState,
  skillBp: SkillBlueprint,
  enemyBpMap: ReadonlyMap<string, ActionEnemyBlueprint>,
  events: ActionEvent[]
): void {
  const p = next.player;
  const rawDmg = getSkillDamage(skillBp, slot.level);
  slot.cooldownRemainingMs = skillBp.cooldownMs;
  slot.activeRemainingMs = skillBp.durationMs;
  slot.totalCasts += 1;

  events.push({
    type: "skill_cast",
    skillId: slot.id,
    kind: skillBp.kind,
    level: slot.level,
    x: p.x + p.width / 2,
    y: p.y + p.height / 2,
    facing: p.facing
  });

  if (skillBp.kind === "dash_shield") {
    p.dashRemainingMs = Math.min(skillBp.durationMs, 260);
    p.shieldRemainingMs = skillBp.durationMs;
    p.dashSkillId = slot.id;
    p.dashHitEnemyIds = [];
    for (const enemy of next.enemies) {
      if (enemy.hp <= 0) continue;
      if (rectsOverlap(p.x - 16, p.y - 8, p.width + 32, p.height + 16, enemy.x, enemy.y, enemy.width, enemy.height)) {
        p.dashHitEnemyIds.push(enemy.id);
        slot.totalDamageDealt += damageEnemy(next, enemy, rawDmg, skillBp.damageTag, slot.id, enemyBpMap, events);
      }
    }
    return;
  }

  if (skillBp.kind === "slow_nova") {
    const cx = p.x + p.width / 2;
    const cy = p.y + p.height / 2;
    p.novaRemainingMs = skillBp.durationMs;
    p.novaRadius = skillBp.range;
    for (const enemy of next.enemies) {
      if (enemy.hp <= 0) continue;
      const ex = enemy.x + enemy.width / 2;
      const ey = enemy.y + enemy.height / 2;
      if (Math.hypot(ex - cx, ey - cy) <= skillBp.range) {
        slot.totalDamageDealt += damageEnemy(next, enemy, rawDmg, skillBp.damageTag, slot.id, enemyBpMap, events);
        if (enemy.hp > 0) {
          enemy.slowFactor = Math.min(enemy.slowFactor, skillBp.slowFactor ?? 0.5);
          enemy.slowRemainingMs = Math.max(enemy.slowRemainingMs, skillBp.slowDurationMs ?? 2000);
        }
      }
    }
    return;
  }

  if (skillBp.kind === "pierce_beam") {
    const speed = 1200;
    spawnActionProjectile(next, {
      owner: "player",
      kind: "beam",
      skillId: slot.id,
      x: p.x + (p.facing > 0 ? p.width : -44),
      y: p.y + p.height * 0.35,
      vx: p.facing * speed,
      vy: 0,
      width: 44,
      height: 18,
      damage: rawDmg,
      damageTag: skillBp.damageTag,
      remainingMs: Math.max(120, Math.round((skillBp.range / speed) * 1000)),
      piercing: true,
      hitEnemyIds: []
    });
    return;
  }

  const volleyCount = slot.level + 1;
  const cx = p.x + p.width / 2;
  const cy = p.y + p.height / 2;
  const candidates = next.enemies
    .filter((e) => e.hp > 0 && Math.hypot(e.x + e.width / 2 - cx, e.y + e.height / 2 - cy) <= skillBp.range)
    .sort((a, b) => Math.hypot(a.x - cx, a.y - cy) - Math.hypot(b.x - cx, b.y - cy));

  for (let i = 0; i < volleyCount; i += 1) {
    const target = candidates[i % Math.max(1, candidates.length)];
    const angle = -Math.PI / 2 + (i - (volleyCount - 1) / 2) * 0.45 + (p.facing > 0 ? 0.35 : -0.35);
    spawnActionProjectile(next, {
      owner: "player",
      kind: "homing",
      skillId: slot.id,
      level: slot.level,
      ...(target ? { targetEnemyId: target.id } : {}),
      x: cx - 8,
      y: cy - 8,
      vx: Math.cos(angle) * 280,
      vy: Math.sin(angle) * 280,
      width: 16,
      height: 16,
      damage: rawDmg,
      damageTag: skillBp.damageTag,
      remainingMs: Math.max(skillBp.durationMs, 1600),
      piercing: false,
      hitEnemyIds: []
    });
  }
}

export function stepSkillsAndProjectiles(
  next: ActionState,
  subDt: number,
  skillBpMap: ReadonlyMap<string, SkillBlueprint>,
  enemyBpMap: ReadonlyMap<string, ActionEnemyBlueprint>,
  events: ActionEvent[]
): void {
  const dtSec = subDt / 1000;
  const p = next.player;

  for (const slot of next.skills) {
    slot.cooldownRemainingMs = Math.max(0, slot.cooldownRemainingMs - subDt);
    slot.activeRemainingMs = Math.max(0, slot.activeRemainingMs - subDt);
  }

  if (p.dashRemainingMs > 0 && p.dashSkillId) {
    const dashSlot = next.skills.find((s) => s.id === p.dashSkillId);
    const dashBp = dashSlot ? skillBpMap.get(dashSlot.id) : undefined;
    if (dashSlot && dashBp) {
      const rawDmg = getSkillDamage(dashBp, dashSlot.level);
      for (const enemy of next.enemies) {
        if (enemy.hp <= 0 || p.dashHitEnemyIds.includes(enemy.id)) continue;
        if (rectsOverlap(p.x - 10, p.y - 6, p.width + 20, p.height + 12, enemy.x, enemy.y, enemy.width, enemy.height)) {
          p.dashHitEnemyIds.push(enemy.id);
          dashSlot.totalDamageDealt += damageEnemy(next, enemy, rawDmg, dashBp.damageTag, dashSlot.id, enemyBpMap, events);
        }
      }
    }
  } else if (p.dashRemainingMs === 0) {
    p.dashSkillId = undefined;
  }

  const surviving: ActiveProjectile[] = [];
  for (const proj of next.projectiles) {
    proj.remainingMs -= subDt;
    if (proj.remainingMs <= 0) continue;

    if (proj.kind === "homing") {
      const skillRange = proj.skillId ? (skillBpMap.get(proj.skillId)?.range ?? 600) : 600;
      const px = proj.x + proj.width / 2;
      const py = proj.y + proj.height / 2;
      const target =
        next.enemies.find((e) => e.id === proj.targetEnemyId && e.hp > 0) ??
        next.enemies.find((e) => e.hp > 0 && Math.hypot(e.x + e.width / 2 - px, e.y + e.height / 2 - py) <= skillRange);
      if (target) {
        const dx = target.x + target.width / 2 - px;
        const dy = target.y + target.height / 2 - py;
        const dist = Math.hypot(dx, dy) || 1;
        proj.vx = (dx / dist) * 540;
        proj.vy = (dy / dist) * 540;
      }
    }

    proj.x += proj.vx * dtSec;
    proj.y += proj.vy * dtSec;
    if (proj.x < -80 || proj.x > next.blueprint.physics.worldWidth + 80 || proj.y < -80 || proj.y > next.blueprint.physics.worldHeight + 80) {
      continue;
    }

    if (proj.owner === "enemy") {
      if (rectsOverlap(proj.x, proj.y, proj.width, proj.height, p.x, p.y, p.width, p.height)) {
        damagePlayer(next, proj.damage, proj.x + proj.width / 2, proj.id, events);
        continue;
      }
      surviving.push(proj);
      continue;
    }

    let consumed = false;
    const slot = proj.skillId ? next.skills.find((s) => s.id === proj.skillId) : undefined;
    for (const enemy of next.enemies) {
      if (enemy.hp <= 0 || proj.hitEnemyIds.includes(enemy.id)) continue;
      if (rectsOverlap(proj.x, proj.y, proj.width, proj.height, enemy.x, enemy.y, enemy.width, enemy.height)) {
        proj.hitEnemyIds.push(enemy.id);
        const dealt = damageEnemy(next, enemy, proj.damage, proj.damageTag, proj.skillId ?? proj.id, enemyBpMap, events);
        if (slot) slot.totalDamageDealt += dealt;
        if (!proj.piercing) {
          consumed = true;
          break;
        }
      }
    }
    if (!consumed) surviving.push(proj);
  }
  next.projectiles = surviving;
}
