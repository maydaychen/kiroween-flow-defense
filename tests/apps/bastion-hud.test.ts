import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ActionWorldBlueprint } from "@kiroween/flow-defense-core";
import { createGame } from "../../apps/ddos-bastion/src/game";
import { SPEEDS, createHud } from "../../apps/ddos-bastion/src/hud";
import { deployedBoss, deployedBosses } from "../../apps/ddos-bastion/src/intel-bar";
import { RECORDS_KEY } from "../../apps/ddos-bastion/src/records";
import { FakeElement, fakeDocument, fakeWindow, findAll, findOne, memoryStorage, textOf } from "./fake-dom";

function loadBp(): ActionWorldBlueprint {
  const full = fileURLToPath(new URL("../../apps/ddos-bastion/src/blueprint.json", import.meta.url));
  return JSON.parse(readFileSync(full, "utf8")) as ActionWorldBlueprint;
}

const noop = (): void => undefined;
const handlers = {
  castSkill: noop,
  upgradeSkill: noop,
  startRun: noop,
  jumpToBoss: noop,
  setSpeed: noop,
  openBlueprint: noop,
  toggleMute: noop,
  retry: noop
};

describe("DDoS Bastion HUD (fake DOM)", () => {
  const bp = loadBp();
  let store: ReturnType<typeof memoryStorage>;

  beforeEach(() => {
    store = memoryStorage();
    vi.stubGlobal("document", fakeDocument);
    vi.stubGlobal("window", fakeWindow);
    vi.stubGlobal("localStorage", store);
  });
  afterEach(() => vi.unstubAllGlobals());

  function mount(): { root: FakeElement; hud: ReturnType<typeof createHud> } {
    const root = new FakeElement("DIV");
    const hud = createHud(root as unknown as HTMLElement, bp, handlers);
    return { root, hud };
  }

  it("offers only 1x and HALT speed buttons", () => {
    expect(SPEEDS.map((s) => s.label)).toEqual(["1x", "HALT"]);
    const { root } = mount();
    const seg = findOne(root, "seg");
    expect(seg.children.map(textOf)).toEqual(["1x", "HALT"]);
  });

  it("renders the mute button's locked, on, and muted states", () => {
    const { root, hud } = mount();
    const mute = findOne(root, "mute");
    hud.setMuted(false, true);
    expect(mute.textContent).toBe("enable sound");
    expect(mute.classList.contains("locked")).toBe(true);
    expect(mute.getAttribute("aria-pressed")).toBe("false");
    hud.setMuted(false, false);
    expect(mute.textContent).toBe("sound on");
    expect(mute.classList.contains("locked")).toBe(false);
    expect(mute.getAttribute("aria-pressed")).toBe("false");
    hud.setMuted(true, false);
    expect(mute.textContent).toBe("muted");
    expect(mute.classList.contains("locked")).toBe(false);
    expect(mute.getAttribute("aria-pressed")).toBe("true");
  });

  it("keeps a fixed boss meter and corridor markers instead of rebuilding the intel DOM on boss damage", () => {
    const { root, hud } = mount();
    const intel = findOne(root, "intel-bar");
    expect(intel.replaceCount).toBe(1);
    const game = createGame(bp);
    game.jumpToBoss();
    const fill = findOne(root, "boss-fill");
    const phase = findOne(root, "boss-phase");
    const hp = findOne(root, "boss-hp");
    const player = findOne(root, "mk-player");
    const setBossHp = (value: number): void => {
      game.view.sim = {
        ...game.view.sim,
        enemies: game.view.sim.enemies.map((e) => (e.behavior === "boss" ? { ...e, hp: value, engaged: true } : e))
      };
      hud.update(game.view, game.skillSummaries());
    };
    setBossHp(1150);
    expect(fill.style.transform).toBe("scaleX(1.000)");
    expect(fill.style.width).toBeUndefined();
    expect(phase.textContent).toBe("ENGAGED");
    for (const v of [1100, 900, 700, 600]) setBossHp(v);
    expect(hp.textContent).toBe("600/1150");
    setBossHp(500);
    expect(phase.textContent).toBe("PHASE 2 // SURGE");
    expect(fill.style.transform).toBe(`scaleX(${(500 / 1150).toFixed(3)})`);
    expect(intel.replaceCount).toBe(1);
    expect(findOne(root, "intel-chips").replaceCount).toBe(1);
    expect(player.style.left).toMatch(/^\d+\.\d%$/);
    expect(player.style.transform).toBeUndefined();
    const corridor = findOne(root, "corridor-fill");
    expect(corridor.style.transform).toBe(`scaleX(${(Number.parseFloat(player.style.left ?? "0") / 100).toFixed(3)})`);
    expect(corridor.style.width).toBeUndefined();
    expect(findOne(root, "intel-tag").textContent).toBe("Z03");
    // Zone 03 threats (escort + boss) lead the chip list.
    expect(textOf(findOne(root, "intel-chips").children[1] as FakeElement)).toContain("SYN Flood Tsunami");
  });

  it("shakes the skill card on a cooldown tap and shows no Toast", () => {
    const { root, hud } = mount();
    const game = createGame(bp);
    game.jumpToBoss();
    game.castSkill(2);
    game.castSkill(2);
    hud.update(game.view, game.skillSummaries());
    const cards = findAll(root, "skill-card");
    expect(cards[1]?.classList.contains("cd-nudge")).toBe(true);
    expect(cards[0]?.classList.contains("cd-nudge")).toBe(false);
    expect(findOne(root, "toast").hidden).toBe(true);
    expect(findAll(root, "cd-fill")[1]?.style.transform).toBe("scaleX(0)");
    expect(findAll(root, "cd-fill")[1]?.style.width).toBeUndefined();
  });

  it("restarts the full cooldown shake on a second tap instead of letting the first timer cut it short", () => {
    vi.useFakeTimers();
    try {
      vi.stubGlobal("window", {
        setTimeout: (fn: () => void, ms?: number) => setTimeout(fn, ms),
        clearTimeout: (id?: ReturnType<typeof setTimeout>) => clearTimeout(id)
      });
      const { root, hud } = mount();
      const game = createGame(bp);
      game.jumpToBoss();
      const card = findAll(root, "skill-card")[1]!;
      game.castSkill(2);
      game.castSkill(2);
      hud.update(game.view, game.skillSummaries());
      expect(card.classList.contains("cd-nudge")).toBe(true);
      vi.advanceTimersByTime(200);
      game.castSkill(2);
      hud.update(game.view, game.skillSummaries());
      vi.advanceTimersByTime(100); // The first timer would have cleared the class at 260ms.
      expect(card.classList.contains("cd-nudge")).toBe(true);
      vi.advanceTimersByTime(200);
      expect(card.classList.contains("cd-nudge")).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });

  it("hides the boss meter when no boss is deployed in blueprint.enemies", () => {
    const noBoss = structuredClone(bp);
    const bossIds = new Set(noBoss.enemyTypes.filter((t) => t.behavior === "boss").map((t) => t.id));
    noBoss.enemies = noBoss.enemies.filter((e) => !bossIds.has(e.enemyTypeId));
    expect(deployedBoss(noBoss)).toBeNull();
    const root = new FakeElement("DIV");
    const hud = createHud(root as unknown as HTMLElement, noBoss, handlers);
    hud.update(createGame(noBoss).view, []);
    expect(findOne(root, "boss-meter").hidden).toBe(true);
    expect(findOne(root, "mk-boss").hidden).toBe(true);
  });

  it("names and meters the boss instance actually deployed when several boss types are defined", () => {
    const multi = structuredClone(bp);
    const syn = multi.enemyTypes.find((t) => t.behavior === "boss")!;
    multi.enemyTypes.unshift({ ...syn, id: "decoy_boss", name: "Decoy Boss", maxHp: 777 });
    const mk = (deployId: string): ActionWorldBlueprint => {
      const copy = structuredClone(multi);
      for (const e of copy.enemies) if (e.enemyTypeId === syn.id) e.enemyTypeId = deployId;
      return copy;
    };
    for (const [deployId, name, hp] of [[syn.id, syn.name, syn.maxHp], ["decoy_boss", "Decoy Boss", 777]] as const) {
      const level = mk(deployId);
      expect(deployedBoss(level)?.type.id).toBe(deployId);
      const root = new FakeElement("DIV");
      const hud = createHud(root as unknown as HTMLElement, level, handlers);
      const game = createGame(level);
      hud.update(game.view, game.skillSummaries());
      expect(findOne(root, "boss-meter").hidden).toBe(false);
      expect(findOne(root, "boss-name").textContent).toBe(name);
      expect(findOne(root, "boss-hp").textContent).toBe(`${hp}/${hp}`);
    }
  });

  it("keeps tracking the surviving boss after the first of several deployed bosses falls", () => {
    const level = structuredClone(bp);
    const bossSpec = level.enemies.find((e) => level.enemyTypes.find((t) => t.id === e.enemyTypeId)?.behavior === "boss")!;
    level.enemies.push({ ...bossSpec, id: "boss-2", x: bossSpec.x - 120 });
    const bosses = deployedBosses(level);
    expect(bosses).toHaveLength(2);
    const [first, second] = bosses as [(typeof bosses)[number], (typeof bosses)[number]];
    const name = first.type.name;
    const maxHp = first.type.maxHp;

    const root = new FakeElement("DIV");
    const hud = createHud(root as unknown as HTMLElement, level, handlers);
    const game = createGame(level);
    game.startRun();
    const render = (patch: (e: (typeof game.view.sim.enemies)[number]) => (typeof game.view.sim.enemies)[number] | null): void => {
      const enemies = game.view.sim.enemies.flatMap((e) => {
        const next = patch(e);
        return next ? [next] : [];
      });
      game.view.sim = { ...game.view.sim, enemies };
      hud.update(game.view, game.skillSummaries());
    };
    const meterText = () => [findOne(root, "boss-name").textContent, findOne(root, "boss-phase").textContent, findOne(root, "boss-hp").textContent];

    render((e) => (e.id === second.enemyId ? { ...e, hp: 1000, engaged: true } : e));
    expect(meterText()).toEqual([`${name} ×2`, "ENGAGED", `1000/${maxHp}`]);

    // The engaged boss is eliminated (the kernel drops it); the other one is still alive and stays tracked.
    render((e) => (e.id === second.enemyId ? null : e.id === first.enemyId ? { ...e, hp: 400, engaged: true } : e));
    expect(meterText()).toEqual([name, "PHASE 2 // SURGE", `400/${maxHp}`]);
    expect(findOne(root, "mk-boss").hidden).toBe(false);
    expect(findOne(root, "boss-meter").dataset.phase).not.toBe("mitigated");

    render((e) => (e.id === first.enemyId ? null : e));
    expect(meterText()).toEqual([name, "MITIGATED", `0/${maxHp}`]);
    expect(findOne(root, "mk-boss").hidden).toBe(true);
  });

  it("shows NEW BEST! on a record victory, persists it, and hides the badge when the record holds", () => {
    const { root, hud } = mount();
    const badge = findOne(root, "best-badge");
    const game = createGame(bp);
    game.startRun();
    const finish = (score: number, elapsedMs: number): void => {
      game.view.sim = { ...game.view.sim, phase: "victory", score, elapsedMs };
      hud.update(game.view, game.skillSummaries());
    };
    finish(12_000, 80_000);
    expect(badge.hidden).toBe(false);
    expect(JSON.parse(store.data.get(RECORDS_KEY)!).normal[bp.id]).toEqual({ score: 12_000, bestElapsedMs: 80_000 });
    const bestCell = findAll(root, "num").find((n) => n.textContent.startsWith("NEW BEST!"));
    expect(bestCell?.textContent).toBe("NEW BEST! 12000 pts · 1:20 (first clear)");

    game.view.sim = { ...game.view.sim, phase: "running" };
    hud.update(game.view, game.skillSummaries());
    finish(9_000, 95_000);
    expect(badge.hidden).toBe(true);
  });
});
