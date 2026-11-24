import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { applyCommand, createSimulation, stepSimulation, validateBlueprint, type PlacedNode, type SimulationEvent, type WorldBlueprint } from "@kiroween/flow-defense-core";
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
import { BASTION_AUDIO, cellToPan as bastionPan, createAudio as createBastionAudio, type Synth } from "../../apps/ddos-bastion/src/audio";
import { CRYPT_AUDIO, cellToPan as cryptPan, createAudio as createCryptAudio } from "../../apps/crypt-warden/src/audio";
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

/** One recorded voice layer: what the palette asked the engine to synthesize. */
interface Layer {
  kind: "tone" | "fm" | "noise";
  freq: number;
  wave: string;
  gain: number;
  send: number;
  /** Start offset plus duration plus the 25 ms release tail. */
  endMs: number;
}

function record(play: (s: Synth) => void): Layer[] {
  const out: Layer[] = [];
  const push = (kind: Layer["kind"], freq: number, wave: string, gain: number, send: number | undefined, durMs: number, delayMs: number | undefined): void => {
    out.push({ kind, freq, wave, gain, send: send ?? 0, endMs: (delayMs ?? 0) + durMs + 25 });
  };
  play({
    tone: (o) => push("tone", o.f0, o.type, o.gain, o.reverbSend, o.durMs, o.delayMs),
    fm: (o) => push("fm", o.carrierF0, o.carrierType ?? "sine", o.gain, o.reverbSend, o.durMs, o.delayMs),
    noise: (o) => push("noise", o.f0, o.color, o.gain, o.reverbSend, o.durMs, o.delayMs)
  });
  return out;
}

const spanMs = (layers: Layer[]): number => Math.max(...layers.map((l) => l.endMs));
const FIRED_IDS = { crypt: ["lantern", "frost_obelisk", "silver_ballista", "alchemical_mortar", "unknown_tower"], bastion: Object.keys(BASTION_AUDIO.fired) };

describe("cellToPan stereo mapping", () => {
  const PANS = [
    { name: "crypt-warden", pan: cryptPan },
    { name: "ddos-bastion", pan: bastionPan }
  ];

  it.each(PANS)("$name stays inside [-0.65, 0.65] and rises left to right", ({ pan }) => {
    const samples = Array.from({ length: 30 }, (_, i) => pan(i - 8, 14));
    for (const v of samples) expect(Math.abs(v)).toBeLessThanOrEqual(0.65);
    expect(pan(0, 14)).toBeLessThan(pan(6, 14));
    expect(pan(6, 14)).toBeLessThan(pan(13, 14));
    expect(pan(0, 14)).toBeLessThan(0);
    expect(pan(13, 14)).toBeGreaterThan(0);
    expect(pan(-100, 14)).toBeCloseTo(-0.65, 10);
    expect(pan(100, 14)).toBeCloseTo(0.65, 10);
  });

  it.each(PANS)("$name falls back to center for invalid input", ({ pan }) => {
    expect(pan(Number.NaN, 14)).toBe(0);
    expect(pan(Number.POSITIVE_INFINITY, 14)).toBe(0);
    expect(pan(3, Number.NaN)).toBe(0);
    expect(pan(3, Number.POSITIVE_INFINITY)).toBe(0);
    expect(pan(3, 1)).toBe(0);
    expect(pan(3, 0)).toBe(0);
    expect(pan(3, -5)).toBe(0);
  });
});

describe("Audio palettes follow the spec ranges", () => {
  const everyVoice = (): Array<[string, Layer[]]> => {
    const rows: Array<[string, Layer[]]> = [];
    for (const [app, p] of [["crypt", CRYPT_AUDIO], ["bastion", BASTION_AUDIO]] as const) {
      for (const k of ["placed", "leaked", "cleared", "waveStarted", "upgraded", "sold", "victory", "defeat"] as const) rows.push([`${app}.${k}`, record(p[k])]);
      for (let step = 0; step < 6; step += 1) rows.push([`${app}.eliminated#${step}`, record((s) => p.eliminated(s, step))]);
    }
    for (const id of FIRED_IDS.crypt) for (const chill of [false, true]) rows.push([`crypt.fired.${id}.${chill}`, record((s) => CRYPT_AUDIO.fired(s, id, chill))]);
    for (const id of FIRED_IDS.bastion) rows.push([`bastion.fired.${id}`, record(BASTION_AUDIO.fired[id]!)]);
    return rows;
  };

  it("every layer has finite audible parameters", () => {
    for (const [name, layers] of everyVoice()) {
      expect(layers.length, name).toBeGreaterThan(0);
      for (const l of layers) {
        expect(Number.isFinite(l.freq) && l.freq >= 20, `${name} freq`).toBe(true);
        expect(l.gain, `${name} gain`).toBeGreaterThan(0);
        expect(l.gain, `${name} gain`).toBeLessThanOrEqual(1);
        expect(l.send, `${name} send`).toBeGreaterThanOrEqual(0);
        expect(l.send, `${name} send`).toBeLessThanOrEqual(1);
      }
    }
  });

  it("crypt cues match Requirement 8.14", () => {
    const placed = record(CRYPT_AUDIO.placed);
    expect(spanMs(placed) >= 100 && spanMs(placed) <= 300).toBe(true);
    for (const l of placed.filter((x) => x.kind !== "noise")) expect(l.freq).toBeLessThanOrEqual(150);
    const leaked = spanMs(record(CRYPT_AUDIO.leaked));
    const cleared = spanMs(record(CRYPT_AUDIO.cleared));
    expect(leaked >= 300 && leaked <= 1000).toBe(true);
    expect(cleared >= 300 && cleared <= 1500).toBe(true);
    const lead = FIRED_IDS.crypt.map((id) => record((s) => CRYPT_AUDIO.fired(s, id, false))[0]!);
    const keys = new Set(lead.map((l) => `${l.wave}:${Math.round(l.freq)}`));
    expect(keys.size).toBe(lead.length);
    const calm = record((s) => CRYPT_AUDIO.fired(s, "frost_obelisk", false)).length;
    expect(record((s) => CRYPT_AUDIO.fired(s, "frost_obelisk", true)).length).toBeGreaterThan(calm);
  });

  it("bastion cues match Requirement 9.16", () => {
    const within = (layers: Layer[], lo: number, hi: number): void => {
      expect(spanMs(layers) >= lo && spanMs(layers) <= hi, `${spanMs(layers)} ms`).toBe(true);
    };
    within(record(BASTION_AUDIO.placed), 20, 80);
    within(record(BASTION_AUDIO.fired.edge_cdn!), 80, 250);
    within(record(BASTION_AUDIO.fired.waf_engine!), 30, 120);
    within(record(BASTION_AUDIO.fired.rate_limiter!), 100, 400);
    within(record(BASTION_AUDIO.fired.elastic_pool!), 100, 400);
    within(record(BASTION_AUDIO.leaked), 400, 1200);
    within(record(BASTION_AUDIO.cleared), 100, 600);
    const pool = record(BASTION_AUDIO.fired.elastic_pool!);
    expect(pool.every((l) => l.wave === "sawtooth")).toBe(true);
    for (const id of ["edge_cdn", "waf_engine", "rate_limiter"]) {
      expect(record(BASTION_AUDIO.fired[id]!).some((l) => l.wave === "sawtooth"), id).toBe(false);
    }
    expect(Object.hasOwn(BASTION_AUDIO.fired, "toString")).toBe(false);
  });
});

describe("createAudio without a browser AudioContext", () => {
  const events: SimulationEvent[] = [
    { type: "wave_started", waveNumber: 1, title: "Wave" },
    { type: "node_placed", nodeId: "n1", blueprintId: "edge_cdn", x: 3, y: 2, cost: 5 },
    { type: "node_upgraded", nodeId: "n1", level: 2, cost: 3 },
    { type: "node_fired", nodeId: "n1", targetId: "t1", targetX: 5.5, targetY: 2.5, damage: 1, damageTag: "x" },
    { type: "node_fired", nodeId: "ghost", targetId: "t1", targetX: Number.NaN, targetY: 0, damage: 1, damageTag: "x" },
    { type: "threat_spawned", threatId: "t1", blueprintId: "x", routeIndex: 0 },
    { type: "threat_eliminated", threatId: "t1", blueprintId: "x", reward: 3, byNodeId: "n1" },
    { type: "threat_leaked", threatId: "t2", blueprintId: "x", integrityLoss: 1 },
    { type: "wave_cleared", waveNumber: 1, bonus: 10 },
    { type: "node_sold", nodeId: "n1", refund: 4 },
    { type: "victory", totalWaves: 5 },
    { type: "defeat", waveNumber: 2 }
  ];
  const names = new Map([
    ["n1", { blueprintId: "edge_cdn", name: "Edge" }],
    ["ghost", { blueprintId: "no_such_device", name: "Ghost" }]
  ]);

  it.each([
    { name: "crypt-warden", make: () => createCryptAudio(CRYPT_AUDIO, loadJson("apps/crypt-warden/src/blueprint.json")) },
    { name: "crypt-warden without blueprint", make: () => createCryptAudio(CRYPT_AUDIO) },
    { name: "ddos-bastion", make: () => createBastionAudio(BASTION_AUDIO, loadJson("apps/ddos-bastion/src/blueprint.json")) },
    { name: "ddos-bastion without blueprint", make: () => createBastionAudio(BASTION_AUDIO) }
  ])("$name stays a silent no-op through the whole lifecycle", ({ make }) => {
    expect((globalThis as { AudioContext?: unknown }).AudioContext).toBeUndefined();
    const audio = make();
    expect(() => {
      audio.unlock();
      audio.beginFrame();
      audio.handle(events, names);
      audio.handle(events, names, [{ id: "n1", x: 3 }]);
      audio.handle([], names, []);
      audio.resetRun();
      audio.setMuted(true);
      audio.handle(events, names, []);
      audio.setMuted(false);
      audio.unlock();
      audio.close();
      audio.unlock();
      audio.handle(events, names);
      audio.resetRun();
      audio.close();
    }).not.toThrow();
    expect(audio.muted).toBe(true);
  });

  it("tracks the muted flag even when no context exists", () => {
    const audio = createBastionAudio(BASTION_AUDIO);
    expect(audio.muted).toBe(false);
    audio.setMuted(true);
    expect(audio.muted).toBe(true);
    audio.setMuted(false);
    expect(audio.muted).toBe(false);
  });
});
