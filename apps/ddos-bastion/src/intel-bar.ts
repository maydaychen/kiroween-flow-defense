import { BOSS_PHASE_TWO_HP_RATIO, type ActionWorldBlueprint } from "@kiroween/flow-defense-core";
import { el, type CachedSetter } from "./dom";
import { zoneForX, type ActionGameView } from "./game";
import { getThreatSpriteUrl } from "./sprite-assets";

export const BOSS_PHASE_LABELS = {
  standby: "STANDBY",
  engaged: "ENGAGED",
  surge: "PHASE 2 // SURGE",
  mitigated: "MITIGATED"
} as const;

export type BossPhaseKey = keyof typeof BOSS_PHASE_LABELS;

/** Boss meter state from live kernel telemetry (`hp`, `engaged`, phase-two threshold). */
export function bossPhaseKey(boss: { hp: number; maxHp: number; engaged: boolean } | undefined): BossPhaseKey {
  if (!boss || boss.hp <= 0) return "mitigated";
  if (boss.hp <= boss.maxHp * BOSS_PHASE_TWO_HP_RATIO) return "surge";
  return boss.engaged ? "engaged" : "standby";
}

/** Corridor marker position as a percentage string with 0.1% resolution (stable cache keys). */
export function corridorPercent(x: number, worldWidth: number): string {
  const w = worldWidth > 0 ? worldWidth : 1;
  const pct = Math.min(100, Math.max(0, (Number.isFinite(x) ? x : 0) / w * 100));
  return `${pct.toFixed(1)}%`;
}

/**
 * Enemy type ids ordered for the intel chips: archetypes spawning in `zone` (including the boss) first,
 * then the rest of the level in blueprint order.
 */
export function threatOrderForZone(blueprint: ActionWorldBlueprint, zone: number): { here: string[]; later: string[] } {
  const w = blueprint.physics.worldWidth;
  const here = new Set<string>();
  for (const spec of blueprint.enemies) {
    if (zoneForX(spec.x, w).index === zone) here.add(spec.enemyTypeId);
  }
  const ids = blueprint.enemyTypes.map((t) => t.id);
  return { here: ids.filter((id) => here.has(id)), later: ids.filter((id) => !here.has(id)) };
}

export interface IntelBar {
  update(view: ActionGameView): void;
}

type DeployedBoss = { enemyId: string; type: ActionWorldBlueprint["enemyTypes"][number] };

/**
 * Every boss instance actually placed in `blueprint.enemies`, in placement order, with its enemy type.
 * Defining a boss type without placing it never shows the wrong name or HP.
 */
export function deployedBosses(blueprint: ActionWorldBlueprint): DeployedBoss[] {
  const out: DeployedBoss[] = [];
  for (const [idx, spec] of blueprint.enemies.entries()) {
    const type = blueprint.enemyTypes.find((t) => t.id === spec.enemyTypeId);
    // Same id fallback as the kernel's enemy factory so the live instance is found in sim.enemies.
    if (type?.behavior === "boss") out.push({ enemyId: spec.id ?? `enemy-${idx + 1}`, type });
  }
  return out;
}

/** The first deployed boss instance, or null when no boss is deployed. */
export function deployedBoss(blueprint: ActionWorldBlueprint): DeployedBoss | null {
  return deployedBosses(blueprint)[0] ?? null;
}

type LiveEnemy = ActionGameView["sim"]["enemies"][number];

/**
 * Picks the boss the meter should track: an engaged survivor first, then any survivor.
 * The kernel drops eliminated enemies from `sim.enemies`, so a missing instance counts as defeated.
 */
export function trackedBoss(
  deployed: DeployedBoss[],
  enemies: readonly LiveEnemy[]
): { boss: LiveEnemy | undefined; type: DeployedBoss["type"] | undefined; aliveCount: number } {
  const alive: { boss: LiveEnemy; type: DeployedBoss["type"] }[] = [];
  for (const d of deployed) {
    const boss = enemies.find((e) => e.id === d.enemyId);
    if (boss && boss.hp > 0) alive.push({ boss, type: d.type });
  }
  const pick = alive.find((a) => a.boss.engaged) ?? alive[0];
  return { boss: pick?.boss, type: pick?.type ?? deployed[deployed.length - 1]?.type, aliveCount: alive.length };
}

/** Meter label: the tracked boss name, suffixed with `×N` while several bosses are still alive. */
export function bossMeterName(name: string, aliveCount: number): string {
  return aliveCount > 1 ? `${name} ×${aliveCount}` : name;
}

/** Builds the fixed intel DOM once; per-frame updates only touch cached text, widths, and marker positions. */
export function createIntelBar(root: HTMLElement, blueprint: ActionWorldBlueprint, set: CachedSetter): IntelBar {
  const w = blueprint.physics.worldWidth;
  const deployed = deployedBosses(blueprint);
  const bossType = deployed[0]?.type;

  const corridor = el("div", "corridor", "", { role: "img", "aria-label": `Corridor progress across ${w}px` });
  const track = el("div", "corridor-track");
  const fill = el("span", "corridor-fill");
  const zoneTicks = [0.34, 0.68].map((r) => el("span", "corridor-tick", "", { style: `left:${r * 100}%` }));
  const mkGoal = el("span", "mk mk-goal", "", { title: "Origin Core" });
  mkGoal.style.left = corridorPercent(blueprint.goal.x + blueprint.goal.width / 2, w);
  const mkBoss = el("span", "mk mk-boss", "", { title: bossType?.name ?? "Boss" });
  const mkPlayer = el("span", "mk mk-player", "", { title: "SRE Guardian" });
  track.append(fill, ...zoneTicks, mkGoal, mkBoss, mkPlayer);
  corridor.append(track);

  const row = el("div", "intel-row");
  const head = el("span", "intel-head");
  const tag = el("span", "intel-tag");
  const title = el("span", "intel-title");
  head.append(tag, title);

  const meter = el("div", "boss-meter", "", { "aria-label": `${bossType?.name ?? "Boss"} integrity` });
  const bossName = el("span", "boss-name", bossMeterName(bossType?.name ?? "Boss", deployed.length));
  const bossPhase = el("span", "boss-phase", BOSS_PHASE_LABELS.standby);
  const bossTrack = el("div", "boss-track");
  const bossFill = el("div", "boss-fill");
  bossTrack.append(bossFill);
  const bossHp = el("output", "boss-hp num", "");
  meter.append(bossName, bossPhase, bossTrack, bossHp);
  meter.hidden = !bossType;

  const chips = el("div", "intel-chips");
  const chipById = new Map<string, HTMLElement>();
  for (const et of blueprint.enemyTypes) {
    const chip = el("span", "intel-chip");
    const iconUrl = getThreatSpriteUrl(et.id);
    if (iconUrl) chip.append(el("img", "intel-icon", "", { src: iconUrl, alt: "", width: "20", height: "20", decoding: "async" }));
    chip.append(el("span", "intel-name", et.name));
    if (et.weakTag) chip.append(el("span", "intel-weak", `Weak:${et.weakTag}`));
    if (et.resistTag) chip.append(el("span", "intel-res", `Res:${et.resistTag}`));
    chipById.set(et.id, chip);
  }
  row.append(head, meter, chips);
  root.replaceChildren(corridor, row);

  return {
    update(view: ActionGameView): void {
      const { sim } = view;
      const p = sim.player;
      const zone = zoneForX(p.x, w);
      set("intelZone", String(zone.index), () => {
        tag.textContent = `Z0${zone.index}`;
        tag.classList.toggle("active", zone.index === 3);
        title.textContent = zone.label.replace(/^ZONE 0\d \/\/ /, "");
        const order = threatOrderForZone(blueprint, zone.index);
        const nodes: HTMLElement[] = [];
        for (const id of [...order.here, ...order.later]) {
          const chip = chipById.get(id);
          if (!chip) continue;
          chip.classList.toggle("here", order.here.includes(id));
          nodes.push(chip);
        }
        chips.replaceChildren(...nodes);
      });

      const playerPct = corridorPercent(p.x + p.width / 2, w);
      set("mkPlayer", playerPct, (v) => {
        mkPlayer.style.left = v; // Markers keep `left: %` so their own translate(-50%) centering stays intact.
        fill.style.transform = `scaleX(${(Number.parseFloat(v) / 100).toFixed(3)})`;
      });

      const tracked = trackedBoss(deployed, sim.enemies);
      const { boss } = tracked;
      set("mkBossShow", String(boss !== undefined), (v) => (mkBoss.hidden = v !== "true"));
      if (boss) set("mkBoss", corridorPercent(boss.x + boss.width / 2, w), (v) => (mkBoss.style.left = v));

      if (!bossType) return;
      const name = bossMeterName(tracked.type?.name ?? bossType.name, tracked.aliveCount);
      set("bossName", name, (v) => {
        bossName.textContent = v;
        mkBoss.title = v;
      });
      const phase = bossPhaseKey(boss);
      set("bossPhase", phase, (v) => {
        bossPhase.textContent = BOSS_PHASE_LABELS[v as BossPhaseKey];
        meter.dataset.phase = v;
      });
      const hp = boss ? Math.max(0, Math.round(boss.hp)) : 0;
      const maxHp = boss?.maxHp ?? tracked.type?.maxHp ?? bossType.maxHp;
      const frac = maxHp > 0 ? hp / maxHp : 0;
      set("bossFill", `scaleX(${frac.toFixed(3)})`, (v) => (bossFill.style.transform = v));
      set("bossHp", `${hp}/${maxHp}`, (v) => (bossHp.textContent = v));
    }
  };
}
