import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { applyCommand, createSimulation, stepSimulation, validateBlueprint, type WorldBlueprint } from "@kiroween/flow-defense-core";
import { BOSS_DEMO_PLACEMENTS as CRYPT_PLACEMENTS, buildBossDemoBlueprint as buildCryptBoss } from "../../apps/crypt-warden/src/studio";
import { BOSS_DEMO_PLACEMENTS as BASTION_PLACEMENTS, buildBossDemoBlueprint as buildBastionBoss } from "../../apps/ddos-bastion/src/studio";
import { createGame as createBastionGame } from "../../apps/ddos-bastion/src/game";
import { buildPostmortem, formatDuration, formatPostmortemMarkdown } from "../../apps/ddos-bastion/src/postmortem";

function loadJson(relative: string): WorldBlueprint {
  const full = fileURLToPath(new URL(`../../${relative}`, import.meta.url));
  return JSON.parse(readFileSync(full, "utf8")) as WorldBlueprint;
}

describe("Boss Wave 5 Demo blueprints & placements", () => {
  it.each([
    {
      name: "crypt-warden",
      path: "apps/crypt-warden/src/blueprint.json",
      build: buildCryptBoss,
      placements: CRYPT_PLACEMENTS,
      bossThreatId: "necromancer_lich"
    },
    {
      name: "ddos-bastion",
      path: "apps/ddos-bastion/src/blueprint.json",
      build: buildBastionBoss,
      placements: BASTION_PLACEMENTS,
      bossThreatId: "syn_tsunami"
    }
  ])("$name boss demo validates, deploys all 4 towers cleanly, and spawns the boss", ({ path, build, placements, bossThreatId }) => {
    const base = loadJson(path);
    const demo = build(base);
    const check = validateBlueprint(demo);
    expect(check).toMatchObject({ valid: true, issues: [] });
    expect(placements).toHaveLength(4);

    let state = createSimulation(demo);
    for (const p of placements) {
      const placed = applyCommand(state, { type: "PLACE_NODE", blueprintId: p.blueprintId, x: p.x, y: p.y });
      expect(placed.accepted, `${p.blueprintId} at (${p.x},${p.y}): ${placed.reason}`).toBe(true);
      state = placed.state;
      if (p.upgrade) {
        const node = state.nodes.find((n) => n.x === p.x && n.y === p.y);
        expect(node).toBeDefined();
        const up = applyCommand(state, { type: "UPGRADE_NODE", nodeId: node!.id });
        expect(up.accepted, `upgrade ${p.blueprintId}: ${up.reason}`).toBe(true);
        state = up.state;
      }
    }
    expect(state.nodes).toHaveLength(4);
    expect(state.budget).toBeGreaterThanOrEqual(0);

    const start = applyCommand(state, { type: "START_WAVE" });
    expect(start.accepted).toBe(true);
    state = start.state;

    let sawBoss = false;
    for (let i = 0; i < 600 && state.phase === "running"; i += 1) {
      const step = stepSimulation(state, 100);
      state = step.state;
      if (step.events.some((e) => e.type === "threat_spawned" && e.blueprintId === bossThreatId)) {
        sawBoss = true;
      }
    }
    expect(sawBoss).toBe(true);
    expect(["victory", "defeat"]).toContain(state.phase);
  });
});

describe("DDoS Bastion 3 AM SRE Postmortem", () => {
  const base = loadJson("apps/ddos-bastion/src/blueprint.json");

  it("formats durations concisely", () => {
    expect(formatDuration(0)).toBe("0:00");
    expect(formatDuration(42_400)).toBe("0:42");
    expect(formatDuration(125_000)).toBe("2:05");
  });

  it("builds resolved postmortem with MVP appliance and Markdown export", () => {
    const demo = buildBastionBoss(base);
    const game = createBastionGame(demo);
    for (const p of BASTION_PLACEMENTS) {
      game.dispatch({ type: "PLACE_NODE", blueprintId: p.blueprintId, x: p.x, y: p.y });
      if (p.upgrade) {
        const node = game.view.sim.nodes.find((n) => n.x === p.x && n.y === p.y);
        if (node) game.dispatch({ type: "UPGRADE_NODE", nodeId: node.id });
      }
    }
    game.startWave();
    for (let i = 0; i < 300 && game.view.sim.phase === "running"; i += 1) game.tick(200);

    const summary = buildPostmortem(game.view, demo);
    expect(summary.incidentId).toMatch(/^INC-\d{4}$/);
    expect(summary.outcome).toBe("resolved");
    expect(summary.headline).toBe("99.99% SLA Preserved -- Go back to sleep.");
    expect(summary.computeInvested).toBeGreaterThan(0);
    expect(summary.mvpAppliance).toMatch(/dmg, \d+ kills\)$/);

    const md = formatPostmortemMarkdown(summary);
    expect(md).toContain(`# Incident Postmortem: ${summary.incidentId}`);
    expect(md).toContain(summary.headline);
    expect(md).toContain(summary.mvpAppliance);
    expect(md).toContain("Mean Time to Mitigate (MTTM)");
  });

  it("handles breached run with no deployed appliances", () => {
    const game = createBastionGame(base);
    game.view.sim = { ...game.view.sim, phase: "defeat", integrity: 0, totalElapsedMs: 18_000 };
    const summary = buildPostmortem(game.view, base);
    expect(summary.outcome).toBe("breached");
    expect(summary.headline).toBe("PagerDuty Sev-1 Escalation -- Origin SLA Exhausted.");
    expect(summary.mvpAppliance).toBe("None deployed");
    expect(summary.durationLabel).toBe("0:18");
  });
});
