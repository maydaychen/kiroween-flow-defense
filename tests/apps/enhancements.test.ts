import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { describe, expect, it } from "vitest";
import {
  applyActionCommand,
  applyCommand,
  createActionSimulation,
  createSimulation,
  stepActionSimulation,
  stepSimulation,
  validateActionBlueprint,
  validateBlueprint,
  type ActionWorldBlueprint,
  type WorldBlueprint
} from "@kiroween/flow-defense-core";
import {
  BOSS_DEMO_PLACEMENTS as CRYPT_PLACEMENTS,
  buildBossDemoBlueprint as buildCryptBoss,
  validateBlueprintJson as validateCryptJson
} from "../../apps/crypt-warden/src/studio";
import { validateBlueprintJson as validateBastionJson } from "../../apps/ddos-bastion/src/studio";
import { BASTION_AUDIO, cellToPan as bastionPan, createAudio as createBastionAudio, type Synth } from "../../apps/ddos-bastion/src/audio";
import { CRYPT_AUDIO, cellToPan as cryptPan, createAudio as createCryptAudio } from "../../apps/crypt-warden/src/audio";
import { createGame as createBastionGame } from "../../apps/ddos-bastion/src/game";
import { buildPostmortem, escapeMdCell, formatDuration, formatPostmortemMarkdown } from "../../apps/ddos-bastion/src/postmortem";

function loadJson<T>(relative: string): T {
  const full = fileURLToPath(new URL(`../../${relative}`, import.meta.url));
  return JSON.parse(readFileSync(full, "utf8")) as T;
}

describe("Crypt Warden Boss Wave 5 Demo blueprint & placements", () => {
  it("validates, deploys all 4 towers cleanly, and spawns the boss", () => {
    const base = loadJson<WorldBlueprint>("apps/crypt-warden/src/blueprint.json");
    const demo = buildCryptBoss(base);
    const check = validateBlueprint(demo);
    expect(check).toMatchObject({ valid: true, issues: [] });
    expect(CRYPT_PLACEMENTS).toHaveLength(4);

    let state = createSimulation(demo);
    for (const p of CRYPT_PLACEMENTS) {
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
      if (step.events.some((e) => e.type === "threat_spawned" && e.blueprintId === "necromancer_lich")) {
        sawBoss = true;
      }
    }
    expect(sawBoss).toBe(true);
    expect(["victory", "defeat"]).toContain(state.phase);
  });
});

describe("DDoS Bastion Boss Arena Demo (JUMP_TO_BOSS)", () => {
  it("repositions hero near Boss arena with upgraded skills and engages SYN Flood Tsunami", () => {
    const bp = loadJson<ActionWorldBlueprint>("apps/ddos-bastion/src/blueprint.json");
    const check = validateActionBlueprint(bp);
    expect(check).toMatchObject({ valid: true, issues: [] });

    let state = createActionSimulation(bp);
    const jumped = applyActionCommand(state, { type: "JUMP_TO_BOSS" });
    expect(jumped.accepted).toBe(true);
    state = jumped.state;
    expect(state.phase).toBe("running");
    expect(state.skills.some((s) => s.level >= 2)).toBe(true);
    expect(state.enemies.some((e) => e.behavior === "boss" && e.hp > 0)).toBe(true);

    let sawBossEngaged = false;
    for (let i = 0; i < 30 && state.phase === "running"; i += 1) {
      const step = stepActionSimulation(state, 50);
      state = step.state;
      if (step.events.some((e) => e.type === "boss_engaged")) sawBossEngaged = true;
    }
    expect(sawBossEngaged || state.bossEngaged).toBe(true);
  });
});

describe("Blueprint Lab strict field validation", () => {
  const errorOf = (res: { ok: boolean; error?: string }): string => (res.ok ? "" : (res.error ?? ""));

  it("crypt-warden accepts its shipped blueprint and rejects invalid nodeTypes/threatTypes", () => {
    const path = "apps/crypt-warden/src/blueprint.json";
    expect(validateCryptJson(JSON.stringify(loadJson<WorldBlueprint>(path))).ok).toBe(true);

    for (const mutate of [
      (bp: WorldBlueprint) => ((bp.nodeTypes[0] as { role: unknown }).role = ""),
      (bp: WorldBlueprint) => ((bp.nodeTypes[0] as { role: unknown }).role = "   "),
      (bp: WorldBlueprint) => delete (bp.nodeTypes[0] as { role?: unknown }).role
    ]) {
      const bp = loadJson<WorldBlueprint>(path);
      mutate(bp);
      const res = validateCryptJson(JSON.stringify(bp));
      expect(res.ok).toBe(false);
      expect(errorOf(res)).toContain("nodeTypes[0].role");
    }

    const bpTags = loadJson<WorldBlueprint>(path);
    const threat = bpTags.threatTypes[0] as { weakTag?: unknown; resistTag?: unknown };
    threat.weakTag = 42;
    threat.resistTag = 7;
    const tagRes = validateCryptJson(JSON.stringify(bpTags));
    expect(tagRes.ok).toBe(false);
    expect(errorOf(tagRes)).toContain("threatTypes[0].weakTag");
    expect(errorOf(tagRes)).toContain("threatTypes[0].resistTag");
  });

  it("ddos-bastion accepts its shipped action blueprint and rejects invalid skills/enemyTypes", () => {
    const path = "apps/ddos-bastion/src/blueprint.json";
    expect(validateBastionJson(JSON.stringify(loadJson<ActionWorldBlueprint>(path))).ok).toBe(true);

    const badSkill = loadJson<ActionWorldBlueprint>(path);
    badSkill.skills[0]!.name = "   ";
    const res1 = validateBastionJson(JSON.stringify(badSkill));
    expect(res1.ok).toBe(false);
    expect(errorOf(res1)).toContain("skills[0]");

    const badEnemy = loadJson<ActionWorldBlueprint>(path);
    (badEnemy.enemyTypes[0] as { weakTag?: unknown }).weakTag = 99;
    const res2 = validateBastionJson(JSON.stringify(badEnemy));
    expect(res2.ok).toBe(false);
    expect(errorOf(res2)).toContain("enemyTypes[0].weakTag");
    // The Blueprint Lab relies on the kernel validator for tag rules (no studio-only checks).
    expect(validateActionBlueprint(badEnemy).issues).toContainEqual(
      expect.objectContaining({ code: "INVALID_WEAK_TAG", path: "enemyTypes[0].weakTag" })
    );

    const badMode = loadJson<ActionWorldBlueprint>(path);
    (badMode as { mode: string }).mode = "grid-td";
    const res3 = validateBastionJson(JSON.stringify(badMode));
    expect(res3.ok).toBe(false);
    expect(errorOf(res3)).toContain("mode");
  });
});

describe("DDoS Bastion 3 AM SRE Postmortem", () => {
  const base = loadJson<ActionWorldBlueprint>("apps/ddos-bastion/src/blueprint.json");

  it("formats durations concisely", () => {
    expect(formatDuration(0)).toBe("0:00");
    expect(formatDuration(42_400)).toBe("0:42");
    expect(formatDuration(125_000)).toBe("2:05");
  });

  it("builds resolved postmortem with MVP skill and Markdown export", () => {
    const game = createBastionGame(base);
    game.jumpToBoss();
    game.castSkill("elastic_pool");
    game.castSkill("waf_engine");
    for (let i = 0; i < 40; i += 1) game.tick(50);

    game.view.sim = { ...game.view.sim, phase: "victory", integrity: base.resources.maxIntegrity };
    game.view.bossDefeated = true;

    const summary = buildPostmortem(game.view, base);
    expect(summary.incidentId).toMatch(/^INC-\d{4}$/);
    expect(summary.outcome).toBe("resolved");
    expect(summary.headline).toBe("99.99% SLA Preserved -- Go back to sleep.");
    expect(summary.bossStatus).toBe("Mitigated");
    expect(summary.mvpSkill).toMatch(/dmg, \d+ casts\)$/);

    const md = formatPostmortemMarkdown(summary);
    expect(md).toContain(`# Incident Postmortem: ${summary.incidentId}`);
    expect(md).toContain(summary.headline);
    expect(md).toContain(summary.mvpSkill);
    expect(md).toContain("Incident Duration");
  });

  it("headline reports 99.99% only when SLA is fully preserved", () => {
    const game = createBastionGame(base);
    const max = base.resources.maxIntegrity;
    game.view.sim = { ...game.view.sim, phase: "victory", integrity: max, elapsedMs: 65_000 };
    expect(buildPostmortem(game.view, base).headline).toBe("99.99% SLA Preserved -- Go back to sleep.");

    const partial = Math.max(1, Math.floor(max * 0.4));
    const pct = Math.round((partial / max) * 100);
    game.view.sim = { ...game.view.sim, phase: "victory", integrity: partial, elapsedMs: 65_000 };
    const pm = buildPostmortem(game.view, base);
    expect(pm.outcome).toBe("resolved");
    expect(pm.headline).toBe(`Incident Resolved (${pct}% SLA Remaining) -- Origin stabilized.`);
  });

  it("escapes pipes and newlines in Markdown table cells", () => {
    const bp = structuredClone(base);
    bp.skills[0]!.name = "Edge|CDN\nv2\r\nbeta";
    const game = createBastionGame(bp);
    game.startRun();
    game.castSkill("edge_cdn");
    game.view.sim = { ...game.view.sim, phase: "victory", elapsedMs: 65_000 };
    const pm = buildPostmortem(game.view, bp);
    const md = formatPostmortemMarkdown(pm);
    expect(md).toContain("| Incident Duration | 1:05 |");
    expect(md).toContain("Edge\\|CDN v2 beta");
    expect(escapeMdCell("A\\|B")).toBe("A\\\\\\|B");
  });

  it("handles breached run with no cast skills", () => {
    const game = createBastionGame(base);
    game.view.sim = { ...game.view.sim, phase: "defeat", integrity: 0, elapsedMs: 18_000 };
    const summary = buildPostmortem(game.view, base);
    expect(summary.outcome).toBe("breached");
    expect(summary.headline).toBe("PagerDuty Sev-1 Escalation -- Perimeter Breach.");
    expect(summary.mvpSkill).toBe("None cast");
    expect(summary.durationLabel).toBe("0:18");
  });
});

interface Layer {
  kind: "tone" | "fm" | "noise";
  freq: number;
  wave: string;
  gain: number;
  send: number;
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
const FIRED_IDS = {
  crypt: ["lantern", "frost_obelisk", "silver_ballista", "alchemical_mortar", "unknown_tower"],
  bastion: Object.keys(BASTION_AUDIO.fired)
};

describe("cellToPan stereo mapping", () => {
  it("crypt-warden stays inside [-0.65, 0.65] and rises left to right", () => {
    for (let i = -8; i < 22; i += 1) expect(Math.abs(cryptPan(i, 14))).toBeLessThanOrEqual(0.65);
    expect(cryptPan(0, 14)).toBeLessThan(cryptPan(6, 14));
    expect(cryptPan(6, 14)).toBeLessThan(cryptPan(13, 14));
    expect(cryptPan(Number.NaN, 14)).toBe(0);
    expect(cryptPan(3, 1)).toBe(0);
  });

  it("ddos-bastion world-X panning stays inside [-0.65, 0.65] and rises left to right", () => {
    for (let x = -200; x <= 4000; x += 250) expect(Math.abs(bastionPan(x, 3600))).toBeLessThanOrEqual(0.65);
    expect(bastionPan(0, 3600)).toBeCloseTo(-0.65, 10);
    expect(bastionPan(1800, 3600)).toBeCloseTo(0, 10);
    expect(bastionPan(3600, 3600)).toBeCloseTo(0.65, 10);
    expect(bastionPan(Number.NaN, 3600)).toBe(0);
    expect(bastionPan(100, 0)).toBe(0);
  });
});

describe("Audio palettes follow the spec ranges", () => {
  const everyVoice = (): Array<[string, Layer[]]> => {
    const rows: Array<[string, Layer[]]> = [];
    for (const [app, p] of [["crypt", CRYPT_AUDIO], ["bastion", BASTION_AUDIO]] as const) {
      for (const k of ["placed", "leaked", "cleared", "waveStarted", "upgraded", "sold", "victory", "defeat"] as const) {
        rows.push([`${app}.${k}`, record(p[k])]);
      }
      for (let step = 0; step < 6; step += 1) rows.push([`${app}.eliminated#${step}`, record((s) => p.eliminated(s, step))]);
    }
    rows.push(["bastion.jumped", record(BASTION_AUDIO.jumped)]);
    rows.push(["bastion.hit", record(BASTION_AUDIO.hit)]);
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
  });

  it("bastion cues match spec ranges", () => {
    const within = (layers: Layer[], lo: number, hi: number): void => {
      expect(spanMs(layers) >= lo && spanMs(layers) <= hi, `${spanMs(layers)} ms`).toBe(true);
    };
    within(record(BASTION_AUDIO.placed), 20, 90);
    within(record(BASTION_AUDIO.fired.edge_cdn!), 80, 250);
    within(record(BASTION_AUDIO.fired.waf_engine!), 30, 120);
    within(record(BASTION_AUDIO.fired.rate_limiter!), 100, 400);
    within(record(BASTION_AUDIO.fired.elastic_pool!), 100, 400);
    within(record(BASTION_AUDIO.leaked), 400, 1200);
    within(record(BASTION_AUDIO.cleared), 100, 600);
    expect(Object.hasOwn(BASTION_AUDIO.fired, "toString")).toBe(false);
  });
});

describe("createAudio without a browser AudioContext", () => {
  it("keeps both crypt-warden and ddos-bastion silent no-ops", () => {
    expect((globalThis as { AudioContext?: unknown }).AudioContext).toBeUndefined();
    const crypt = createCryptAudio(CRYPT_AUDIO, loadJson<WorldBlueprint>("apps/crypt-warden/src/blueprint.json"));
    const bastion = createBastionAudio(BASTION_AUDIO, loadJson<ActionWorldBlueprint>("apps/ddos-bastion/src/blueprint.json"));
    expect(() => {
      crypt.unlock();
      crypt.beginFrame();
      crypt.handle([], new Map());
      crypt.close();
      bastion.unlock();
      bastion.beginFrame();
      bastion.handle([{ type: "run_started" }, { type: "victory", elapsedMs: 1000, score: 100 }], 0, 960);
      bastion.close();
    }).not.toThrow();
    expect(crypt.muted).toBe(true);
    expect(bastion.muted).toBe(true);
  });
});

describe("Showcase Portal: Boss Demo deep links, Skeleton Crew reuse panel, and share card", () => {
  const html = readFileSync(fileURLToPath(new URL("../../portal/index.html", import.meta.url)), "utf8");
  const css = readFileSync(fileURLToPath(new URL("../../portal/portal.css", import.meta.url)), "utf8");
  const buildScript = readFileSync(fileURLToPath(new URL("../../scripts/build-site.mjs", import.meta.url)), "utf8");

  it("links both cards straight to ?demo=boss and swaps asset counts for player-facing highlights", () => {
    expect(html).toContain('href="./crypt-warden/?demo=boss"');
    expect(html).toContain('href="./ddos-bastion/?demo=boss"');
    expect(html.match(/⚡ Jump to Boss Demo/g)).toHaveLength(2);
    const lists = [...html.matchAll(/<ul class="feature-list">([\s\S]*?)<\/ul>/g)].map((m) => m[1] ?? "");
    expect(lists).toHaveLength(2);
    for (const list of lists) {
      expect(list.match(/<li>/g)).toHaveLength(3);
      expect(list).not.toMatch(/bespoke art assets/);
    }
    const footer = html.slice(html.indexOf("<footer"));
    expect(footer).toContain("54 bespoke art files");
    expect(footer).toContain("41 audio files");
  });

  it("compares both genres' real kernel calls, blueprint fields, balance JSON, and the .kiro chain", async () => {
    const reuse = html.slice(html.indexOf('<section class="reuse"'), html.indexOf("</section>", html.indexOf('<section class="reuse"')));
    for (const path of [".kiro/specs/", ".kiro/hooks/", ".kiro/steering/", "analyze_wave_balance"]) expect(reuse).toContain(path);
    expect(css).toContain(".reuse-grid");
    expect(css).toContain(".kiro-chain");

    // JSON snippets must match the Power's real analyzer output for the shipped blueprints.
    const modUrl = pathToFileURL(fileURLToPath(new URL("../../power/scripts/validate-blueprint.mjs", import.meta.url))).href;
    const power = (await import(modUrl)) as { analyzeWaveBalance(bp: unknown): Record<string, unknown> };
    const crypt = power.analyzeWaveBalance(loadJson("apps/crypt-warden/src/blueprint.json")) as { waves: Array<Record<string, unknown>> };
    const action = power.analyzeWaveBalance(loadJson("apps/ddos-bastion/src/blueprint.json")) as { stageSummary: Record<string, unknown> };
    const wave5 = crypt.waves[4]!;
    for (const k of ["waveNumber", "threatCount", "totalHp", "maxBreachDamage", "budgetEnteringWave", "pressureRatio"]) {
      expect(reuse).toContain(`"${k}": ${JSON.stringify(wave5[k])}`);
    }
    for (const k of ["enemyCount", "bossCount", "totalEnemyHp", "totalBossHp", "reachablePickupBudget", "totalAvailableBudget", "upgradeBudgetRatio"]) {
      expect(reuse).toContain(`"${k}": ${JSON.stringify(action.stageSummary[k])}`);
    }
  });

  it("kernel snippets include START_WAVE / START_RUN and really advance both simulations into running", () => {
    const reuse = html.slice(html.indexOf('<section class="reuse"'), html.indexOf("</section>", html.indexOf('<section class="reuse"')));
    for (const api of ["createSimulation(", "applyCommand(", "stepSimulation(", "createActionSimulation(", "applyActionCommand(", "stepActionSimulation("]) {
      expect(reuse).toContain(api);
    }
    expect(reuse).toContain('{ type: "START_WAVE" }');
    expect(reuse).toContain('{ type: "START_RUN" }');

    const grid = loadJson<WorldBlueprint>("apps/crypt-warden/src/blueprint.json");
    const placed = applyCommand(createSimulation(grid), { type: "PLACE_NODE", blueprintId: "lantern", x: 3, y: 4 });
    expect(placed.accepted).toBe(true);
    const wave = applyCommand(placed.state, { type: "START_WAVE" });
    expect(wave.accepted).toBe(true);
    expect(stepSimulation(wave.state, 16).state.phase).toBe("running");

    const action = loadJson<ActionWorldBlueprint>("apps/ddos-bastion/src/blueprint.json");
    const run = applyActionCommand(createActionSimulation(action), { type: "START_RUN" });
    expect(run.accepted).toBe(true);
    const cast = applyActionCommand(run.state, { type: "CAST_SKILL", skillId: "elastic_pool" });
    expect(cast.accepted).toBe(true);
    expect(stepActionSimulation(cast.state, 16).state.phase).toBe("running");
  });

  it("has share-card metadata and contains no machine paths or invented repository URLs", () => {
    for (const tag of [
      'property="og:title"',
      'property="og:description"',
      'property="og:type" content="website"',
      'property="og:image" content="./og-portal.png"',
      'name="twitter:card" content="summary_large_image"'
    ]) {
      expect(html).toContain(tag);
    }
    expect(html).not.toMatch(/\/Users\//);
    // The only GitHub URLs allowed are the real public repository and its subpaths.
    const repo = "https://github.com/maydaychen/kiroween-flow-defense";
    const githubUrls = html.match(/[a-z]*:?\/?\/?[\w.-]*github\.com[^\s"'<>]*/gi) ?? [];
    expect(githubUrls.length).toBeGreaterThan(0);
    for (const url of githubUrls) {
      if (url.startsWith("https://")) expect(url === repo || url.startsWith(`${repo}/`), url).toBe(true);
      else expect(url, url).toBe("github.com/maydaychen/kiroween-flow-defense");
    }
  });

  it("buildSite() copies docs/screenshots/portal.png byte-for-byte to og-portal.png in a fresh temp dir", async () => {
    expect(buildScript).toContain('"docs", "screenshots", "portal.png"');
    const shot = fileURLToPath(new URL("../../docs/screenshots/portal.png", import.meta.url));
    expect(existsSync(shot)).toBe(true);
    const site = (await import(pathToFileURL(fileURLToPath(new URL("../../scripts/build-site.mjs", import.meta.url))).href)) as {
      buildSite(o: { outDir: string; siteOrigin?: string; includeApps?: boolean }): { outDir: string; shareImageUrl: string };
      resolveShareImageUrl(origin: unknown): string | null;
    };
    const metaOf = (dir: string, attr: string): string | undefined =>
      readFileSync(join(dir, "index.html"), "utf8").match(new RegExp(`<meta\\s+${attr}\\s+content="([^"]*)"`))?.[1];

    const tmp = mkdtempSync(join(tmpdir(), "kiroween-site-"));
    try {
      const local = site.buildSite({ outDir: join(tmp, "local"), siteOrigin: "", includeApps: false });
      expect(local.shareImageUrl).toBe("./og-portal.png");
      expect(readFileSync(join(local.outDir, "og-portal.png")).equals(readFileSync(shot))).toBe(true);
      expect(metaOf(local.outDir, 'property="og:image"')).toBe("./og-portal.png");
      expect(metaOf(local.outDir, 'name="twitter:image"')).toBe("./og-portal.png");
      for (const name of ["crypt-warden.webp", "ddos-bastion.webp"]) {
        const src = readFileSync(fileURLToPath(new URL(`../../docs/screenshots/${name}`, import.meta.url)));
        expect(src.subarray(8, 16).toString("ascii")).toBe("WEBPVP8L");
        expect(readFileSync(join(local.outDir, "assets", name)).equals(src)).toBe(true);
        expect(html).toContain(`src="./assets/${name}"`);
      }

      const published = site.buildSite({ outDir: join(tmp, "pub"), siteOrigin: "https://example.com/kiroween", includeApps: false });
      expect(published.shareImageUrl).toBe("https://example.com/kiroween/og-portal.png");
      expect(metaOf(published.outDir, 'property="og:image"')).toBe("https://example.com/kiroween/og-portal.png");
      expect(metaOf(published.outDir, 'name="twitter:image"')).toBe("https://example.com/kiroween/og-portal.png");
      expect(readFileSync(join(published.outDir, "og-portal.png")).equals(readFileSync(shot))).toBe(true);
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
    expect(site.resolveShareImageUrl("https://example.com/kiroween/")).toBe("https://example.com/kiroween/og-portal.png");
    expect(site.resolveShareImageUrl("https://example.com")).toBe("https://example.com/og-portal.png");
    for (const bad of [undefined, "", "example.com", "ftp://example.com/", "javascript:alert(1)"]) {
      expect(site.resolveShareImageUrl(bad)).toBeNull();
    }
  });

  const loadSite = async () =>
    (await import(pathToFileURL(fileURLToPath(new URL("../../scripts/build-site.mjs", import.meta.url))).href)) as {
      buildSite(o: { rootDir?: string; outDir: string; siteOrigin?: string; includeApps?: boolean }): { outDir: string };
      resolveShareImageUrl(origin: unknown): string | null;
      prepareOutDir(rootDir: string, outDir: string): string;
    };
  const repoRoot = fileURLToPath(new URL("../..", import.meta.url));

  it("rejects a siteOrigin / PUBLIC_BASE_URL with embedded credentials without echoing them", async () => {
    const site = await loadSite();
    for (const origin of ["https://user:pass@example.com", "https://user@example.com/kiroween/"]) {
      let message = "";
      try {
        site.resolveShareImageUrl(origin);
      } catch (err) {
        message = err instanceof Error ? err.message : String(err);
      }
      expect(message).toBe("siteOrigin must not contain embedded URL credentials.");
      expect(message).not.toContain("user");
      expect(message).not.toContain("pass");
    }
    const tmp = mkdtempSync(join(tmpdir(), "kiroween-site-"));
    try {
      expect(() => site.buildSite({ outDir: join(tmp, "out"), siteOrigin: "https://user:pass@example.com", includeApps: false })).toThrow(
        /embedded URL credentials/
      );
      expect(existsSync(join(tmp, "out"))).toBe(false);
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  });

  it("buildSite() refuses dangerous outDir targets and only removes its own artifacts elsewhere", async () => {
    const site = await loadSite();
    const dangerous = [repoRoot, join(repoRoot, ".."), "/", homedir(), join(repoRoot, "portal"), join(repoRoot, "apps", "crypt-warden"), join(repoRoot, ".kiro"), join(repoRoot, "node_modules", "x")];
    for (const outDir of dangerous) {
      expect(() => site.prepareOutDir(repoRoot, outDir)).toThrow(/Refusing/);
      expect(() => site.buildSite({ rootDir: repoRoot, outDir, siteOrigin: "", includeApps: false })).toThrow(/Refusing/);
    }
    expect(existsSync(join(repoRoot, "portal", "index.html"))).toBe(true);

    // A non-empty directory outside dist-site and the temp dir keeps unrelated files.
    const shared = join(repoRoot, ".site-out-guard-test");
    rmSync(shared, { recursive: true, force: true });
    try {
      mkdirSync(join(shared, "assets"), { recursive: true });
      writeFileSync(join(shared, "keep.txt"), "user data", "utf8");
      writeFileSync(join(shared, "index.html"), "stale", "utf8");
      writeFileSync(join(shared, "assets", "stale.png"), "stale", "utf8");
      site.buildSite({ rootDir: repoRoot, outDir: shared, siteOrigin: "", includeApps: false });
      expect(readFileSync(join(shared, "keep.txt"), "utf8")).toBe("user data");
      expect(existsSync(join(shared, "assets", "stale.png"))).toBe(false);
      expect(readFileSync(join(shared, "index.html"), "utf8")).not.toBe("stale");
    } finally {
      rmSync(shared, { recursive: true, force: true });
    }

    // A dedicated temp subdirectory is wiped wholesale.
    const tmp = mkdtempSync(join(tmpdir(), "kiroween-site-"));
    try {
      writeFileSync(join(tmp, "old.txt"), "old", "utf8");
      expect(site.prepareOutDir(repoRoot, tmp)).toBe(tmp);
      expect(existsSync(tmp)).toBe(false);
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  });
});
