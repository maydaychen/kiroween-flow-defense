import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { applyCommand, createSimulation, stepSimulation, validateBlueprint, type PlacedNode, type WorldBlueprint } from "@kiroween/flow-defense-core";
import {
  BOSS_DEMO_PLACEMENTS as CRYPT_PLACEMENTS,
  buildBossDemoBlueprint as buildCryptBoss,
  validateBlueprintJson as validateCryptJson
} from "../../apps/crypt-warden/src/studio";
import {
  BOSS_DEMO_PLACEMENTS as BASTION_PLACEMENTS,
  buildBossDemoBlueprint as buildBastionBoss,
  validateBlueprintJson as validateBastionJson
} from "../../apps/ddos-bastion/src/studio";
import { createGame as createBastionGame } from "../../apps/ddos-bastion/src/game";
import { buildPostmortem, escapeMdCell, formatDuration, formatPostmortemMarkdown } from "../../apps/ddos-bastion/src/postmortem";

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

describe("Blueprint Lab strict field validation", () => {
  const apps = [
    { name: "crypt-warden", path: "apps/crypt-warden/src/blueprint.json", validate: validateCryptJson },
    { name: "ddos-bastion", path: "apps/ddos-bastion/src/blueprint.json", validate: validateBastionJson }
  ];

  const errorOf = (res: ReturnType<typeof validateCryptJson>): string => (res.ok ? "" : res.error);

  it.each(apps)("$name accepts its shipped blueprint", ({ path, validate }) => {
    expect(validate(JSON.stringify(loadJson(path))).ok).toBe(true);
  });

  it.each(apps)("$name rejects empty, blank, and missing nodeTypes[0].role", ({ path, validate }) => {
    for (const mutate of [
      (bp: WorldBlueprint) => ((bp.nodeTypes[0] as { role: unknown }).role = ""),
      (bp: WorldBlueprint) => ((bp.nodeTypes[0] as { role: unknown }).role = "   "),
      (bp: WorldBlueprint) => delete (bp.nodeTypes[0] as { role?: unknown }).role
    ]) {
      const bp = loadJson(path);
      mutate(bp);
      const res = validate(JSON.stringify(bp));
      expect(res.ok).toBe(false);
      expect(errorOf(res)).toContain("nodeTypes[0].role");
    }
  });

  it.each(apps)("$name rejects numeric threatTypes[0].weakTag and resistTag", ({ path, validate }) => {
    const bp = loadJson(path);
    const threat = bp.threatTypes[0] as { weakTag?: unknown; resistTag?: unknown };
    threat.weakTag = 42;
    threat.resistTag = 7;
    const res = validate(JSON.stringify(bp));
    expect(res.ok).toBe(false);
    expect(errorOf(res)).toContain("threatTypes[0].weakTag");
    expect(errorOf(res)).toContain("threatTypes[0].resistTag");
  });

  it.each(apps)("$name accepts threats that omit weakTag and resistTag", ({ path, validate }) => {
    const bp = loadJson(path);
    const threat = bp.threatTypes[0] as { weakTag?: unknown; resistTag?: unknown };
    delete threat.weakTag;
    delete threat.resistTag;
    expect(validate(JSON.stringify(bp)).ok).toBe(true);
  });

  it.each(apps)("$name lists at most 3 issue paths", ({ path, validate }) => {
    const bp = loadJson(path);
    for (const nt of bp.nodeTypes) (nt as { role: unknown }).role = "";
    for (const tt of bp.threatTypes) (tt as { weakTag?: unknown }).weakTag = 1;
    const res = validate(JSON.stringify(bp));
    expect(res.ok).toBe(false);
    expect(errorOf(res).split(" | ")).toHaveLength(3);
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
    expect(md).toContain("Incident Duration");
    expect(md).not.toContain("MTTM");
  });

  const finishedView = (bp: WorldBlueprint, integrity: number, nodes: readonly PlacedNode[] = []) => {
    const game = createBastionGame(bp);
    game.view.sim = {
      ...game.view.sim,
      phase: "victory",
      integrity,
      totalElapsedMs: 65_000,
      nodes: [...nodes]
    };
    return game.view;
  };

  it("headline reports 99.99% only when SLA is fully preserved", () => {
    const max = base.resources.maxIntegrity;
    const full = buildPostmortem(finishedView(base, max), base);
    expect(full.headline).toBe("99.99% SLA Preserved -- Go back to sleep.");

    const partialIntegrity = Math.max(1, Math.floor(max * 0.4));
    const pct = Math.round((partialIntegrity / max) * 100);
    const partial = buildPostmortem(finishedView(base, partialIntegrity), base);
    expect(partial.outcome).toBe("resolved");
    expect(partial.headline).not.toContain("99.99%");
    expect(partial.headline).toContain(`${pct}%`);
    expect(partial.headline).toBe(`Incident Resolved (${pct}% SLA Remaining) -- Origin stabilized.`);
  });

  it("keeps invested compute and MVP for dismantled appliances via runNodes history", () => {
    const game = createBastionGame(base);
    const first = base.nodeTypes[0]!;
    game.dispatch({ type: "PLACE_NODE", blueprintId: first.id, x: 4, y: 2 });
    const placed = game.view.sim.nodes[0]!;
    const sold = { ...placed, totalInvested: 120, totalDamageDealt: 500, kills: 7 };
    const view = finishedView(base, base.resources.maxIntegrity, []);

    const withHistory = buildPostmortem(view, base, [sold]);
    expect(withHistory.computeInvested).toBe(120);
    expect(withHistory.mvpAppliance).toBe(`${first.name} (500 dmg, 7 kills)`);

    const withoutHistory = buildPostmortem(view, base);
    expect(withoutHistory.computeInvested).toBe(0);
    expect(withoutHistory.mvpAppliance).toBe("None deployed");
  });

  it("falls back to live sim nodes when runNodes is empty", () => {
    const game = createBastionGame(base);
    const first = base.nodeTypes[0]!;
    game.dispatch({ type: "PLACE_NODE", blueprintId: first.id, x: 4, y: 2 });
    const live = game.view.sim.nodes;
    const view = finishedView(base, base.resources.maxIntegrity, live);
    expect(buildPostmortem(view, base, []).computeInvested).toBe(Math.round(live[0]!.totalInvested));
  });

  it("escapes pipes and newlines in Markdown table cells and labels Incident Duration", () => {
    const bp = structuredClone(base);
    bp.nodeTypes[0]!.name = "Edge|CDN\nv2\r\nbeta";
    const game = createBastionGame(bp);
    game.dispatch({ type: "PLACE_NODE", blueprintId: bp.nodeTypes[0]!.id, x: 4, y: 2 });
    const node = { ...game.view.sim.nodes[0]!, totalDamageDealt: 90, kills: 3 };
    const pm = buildPostmortem(finishedView(bp, bp.resources.maxIntegrity), bp, [node]);
    const md = formatPostmortemMarkdown(pm);

    expect(md).toContain("| Incident Duration | 1:05 |");
    expect(md).not.toContain("Mean Time to Mitigate");
    expect(md).toContain("Edge\\|CDN v2 beta (90 dmg, 3 kills)");
    const row = md.split("\n").filter((line) => line.startsWith("| Top Shield Appliance"));
    expect(row).toHaveLength(1);
    expect(row[0]).toMatch(/ \|$/);
  });

  it("never rounds a lossy victory up to 100% SLA Remaining", () => {
    // The postmortem only reads blueprint.resources, so integrity beyond the validator cap is safe to test.
    const withMax = (maxIntegrity: number): WorldBlueprint => {
      const bp = structuredClone(base);
      bp.resources.maxIntegrity = maxIntegrity;
      return bp;
    };
    const bp1000 = withMax(1000);
    const high = buildPostmortem(finishedView(base, 995), bp1000);
    expect(high.headline).toBe("Incident Resolved (99.5% SLA Remaining) -- Origin stabilized.");
    expect(high.headline).not.toContain("(100%");

    const bp100k = withMax(100_000);
    const near = buildPostmortem(finishedView(base, 99_999), bp100k);
    expect(near.headline).toBe("Incident Resolved (<100% SLA Remaining) -- Origin stabilized.");
    expect(near.headline).not.toContain("(100%");

    const full = buildPostmortem(finishedView(base, 1000), bp1000);
    expect(full.headline).toBe("99.99% SLA Preserved -- Go back to sleep.");
  });

  /** Splits a GFM table row on unescaped pipes, tracking odd/even backslash parity. */
  const splitGfmRow = (line: string): string[] => {
    const cells: string[] = [];
    let cur = "";
    let slashes = 0;
    for (const ch of line) {
      if (ch === "|" && slashes % 2 === 0) {
        cells.push(cur);
        cur = "";
        slashes = 0;
        continue;
      }
      slashes = ch === "\\" ? slashes + 1 : 0;
      cur += ch;
    }
    cells.push(cur);
    return cells.slice(1, -1).map((c) => c.trim());
  };
  const gfmUnescape = (cell: string): string => cell.replace(/\\([\\|])/g, "$1");

  it("escapes backslashes before pipes so every table row keeps exactly two GFM cells", () => {
    const cases: { input: string; escaped: string; decoded: string }[] = [
      { input: "Edge\\|CDN", escaped: "Edge\\\\\\|CDN", decoded: "Edge\\|CDN" },
      { input: "Edge\\\\|CDN", escaped: "Edge\\\\\\\\\\|CDN", decoded: "Edge\\\\|CDN" },
      { input: "CDN | Edge\nLine2", escaped: "CDN \\| Edge Line2", decoded: "CDN | Edge Line2" },
      { input: "Trailing\\", escaped: "Trailing\\\\", decoded: "Trailing\\" }
    ];
    const base0 = buildPostmortem(finishedView(base, base.resources.maxIntegrity), base);
    for (const { input, escaped, decoded } of cases) {
      expect(escapeMdCell(input)).toBe(escaped);
      const md = formatPostmortemMarkdown({ ...base0, durationLabel: input, mvpAppliance: input });
      const rows = md.split("\n").filter((line) => /^\| (Incident Duration|Top Shield Appliance) \|/.test(line));
      expect(rows).toHaveLength(2);
      for (const row of rows) {
        const cells = splitGfmRow(row);
        expect(cells, row).toHaveLength(2);
        expect(gfmUnescape(cells[1]!)).toBe(decoded);
      }
    }
  });

  it("round-trips an appliance name containing a backslash and pipe through the Markdown export", () => {
    const bp = structuredClone(base);
    bp.nodeTypes[0]!.name = "Edge\\|CDN";
    const game = createBastionGame(bp);
    game.dispatch({ type: "PLACE_NODE", blueprintId: bp.nodeTypes[0]!.id, x: 4, y: 2 });
    const node = { ...game.view.sim.nodes[0]!, totalDamageDealt: 90, kills: 3 };
    const pm = buildPostmortem(finishedView(bp, bp.resources.maxIntegrity), bp, [node]);
    const row = formatPostmortemMarkdown(pm).split("\n").find((line) => line.startsWith("| Top Shield Appliance"));
    const cells = splitGfmRow(row ?? "");
    expect(cells).toHaveLength(2);
    expect(gfmUnescape(cells[1]!)).toBe("Edge\\|CDN (90 dmg, 3 kills)");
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
