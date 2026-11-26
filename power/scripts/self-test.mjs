import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const powerRoot = path.resolve(__dirname, "..");

const PLUGIN_SCHEMA_RE = /^https:\/\/agent-plugins\.org\/schemas\/1\.\d+\.\d+\/plugin\.schema\.json$/;
const MCP_SCHEMA_RE = /^https:\/\/agent-plugins\.org\/schemas\/1\.\d+\.\d+\/mcp\.schema\.json$/;
const PLUGIN_NAME_RE = /^[a-z0-9]([a-z0-9.-]*[a-z0-9])?$/;
const SKILL_NAME_RE = /^[a-z0-9]([a-z0-9-]*[a-z0-9])?$/;
const PLUGIN_ALLOWED_KEYS = new Set([
  "$schema",
  "name",
  "displayName",
  "version",
  "description",
  "author",
  "homepage",
  "repository",
  "license",
  "keywords",
  "extensions"
]);

const ACTION_TEMPLATE_PATH = path.join(powerRoot, "skills", "summon-defense-app", "templates", "action-blueprint.template.json");
const ACTION_BLUEPRINT_FIXTURE = JSON.parse(fs.readFileSync(ACTION_TEMPLATE_PATH, "utf-8"));
const GRID_TEMPLATE_PATH = path.join(powerRoot, "skills", "summon-defense-app", "templates", "blueprint.template.json");
const GRID_BLUEPRINT_FIXTURE = JSON.parse(fs.readFileSync(GRID_TEMPLATE_PATH, "utf-8"));

function assertManifestValid() {
  const pluginPath = path.join(powerRoot, "plugin.json");
  const plugin = JSON.parse(fs.readFileSync(pluginPath, "utf-8"));
  assert.match(plugin.$schema, PLUGIN_SCHEMA_RE, "plugin.json $schema must match Kiro Agent Plugins 1.x schema");
  assert.match(plugin.name, PLUGIN_NAME_RE, "plugin.json name invalid");
  assert.ok(!plugin.name.includes("--") && !plugin.name.includes(".."), "plugin.json name contains forbidden sequence");
  for (const key of Object.keys(plugin)) {
    assert.ok(PLUGIN_ALLOWED_KEYS.has(key), `Unexpected field '${key}' in plugin.json`);
  }

  const mcpPath = path.join(powerRoot, "mcp.json");
  const mcp = JSON.parse(fs.readFileSync(mcpPath, "utf-8"));
  assert.match(mcp.$schema, MCP_SCHEMA_RE, "mcp.json $schema must match Agent Plugins 1.x schema");
  assert.deepEqual(Object.keys(mcp).sort(), ["$schema", "mcpServers"], "mcp.json contains unsupported root keys");
  const server = mcp.mcpServers?.["flow-defense-tools"];
  assert.ok(server, "mcp.json missing flow-defense-tools");
  assert.equal(server.type, "stdio", "stdio server must explicitly declare type: 'stdio'");
  assert.equal(server.command, "node");
  assert.ok(Array.isArray(server.args) && server.args[0]?.startsWith("${PLUGIN_ROOT}/"));

  const pluginVer = /\/schemas\/([\d.]+)\//.exec(plugin.$schema)?.[1];
  const mcpVer = /\/schemas\/([\d.]+)\//.exec(mcp.$schema)?.[1];
  assert.equal(pluginVer, mcpVer, "plugin.json and mcp.json schema versions must match");

  const skillDir = path.join(powerRoot, "skills", "summon-defense-app");
  const skillMd = fs.readFileSync(path.join(skillDir, "SKILL.md"), "utf-8");
  const fmMatch = /^---\r?\n([\s\S]*?)\r?\n---/.exec(skillMd);
  assert.ok(fmMatch, "SKILL.md missing YAML frontmatter");
  const fm = fmMatch[1];
  const nameMatch = /^name:\s*(.+)$/m.exec(fm);
  const descMatch = /^description:\s*(.+)$/m.exec(fm);
  assert.ok(nameMatch && descMatch, "SKILL.md frontmatter missing name or description");
  const skillName = nameMatch[1].trim().replace(/^["']|["']$/g, "");
  const skillDesc = descMatch[1].trim().replace(/^["']|["']$/g, "");
  assert.equal(skillName, "summon-defense-app", "SKILL.md name must match directory name");
  assert.match(skillName, SKILL_NAME_RE);
  assert.ok(skillDesc.length >= 1 && skillDesc.length <= 1024, "SKILL.md description length out of range");

  console.log("[PASS] Kiro AgentPluginLoader manifest, mcp.json, and SKILL.md validation passed.");
}

async function testMcpServer() {
  const serverScript = path.join(powerRoot, "scripts", "mcp-server.mjs");
  const templatePath = path.join(powerRoot, "skills", "summon-defense-app", "templates", "blueprint.template.json");

  const child = spawn("node", [serverScript], {
    cwd: path.resolve(powerRoot, ".."),
    stdio: ["pipe", "pipe", "pipe"]
  });

  let stderr = "";
  child.stderr.on("data", (d) => {
    stderr += d.toString("utf8");
  });

  const pending = new Map();
  let stdoutBuf = "";
  child.stdout.on("data", (chunk) => {
    stdoutBuf += chunk.toString("utf8");
    let nl;
    while ((nl = stdoutBuf.indexOf("\n")) !== -1) {
      const line = stdoutBuf.slice(0, nl).trim();
      stdoutBuf = stdoutBuf.slice(nl + 1);
      if (!line) continue;
      const msg = JSON.parse(line);
      const resolver = pending.get(msg.id);
      if (resolver) {
        pending.delete(msg.id);
        resolver(msg);
      }
    }
  });

  function sendRpc(id, method, params) {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`Timeout waiting for ${method}`)), 4000);
      pending.set(id, (msg) => {
        clearTimeout(timer);
        resolve(msg);
      });
      child.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", id, method, params })}\n`);
    });
  }

  const init = await sendRpc(1, "initialize", {
    protocolVersion: "2024-11-05",
    capabilities: {},
    clientInfo: { name: "self-test", version: "1.0.0" }
  });
  assert.equal(init.result?.serverInfo?.name, "flow-defense-tools");

  child.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" })}\n`);

  const listed = await sendRpc(2, "tools/list", {});
  const toolNames = listed.result?.tools?.map((t) => t.name) ?? [];
  assert.deepEqual(toolNames, ["validate_world_blueprint", "analyze_wave_balance", "inspect_app_contract"]);

  // Grid-flow mode checks
  const validateResp = await sendRpc(3, "tools/call", {
    name: "validate_world_blueprint",
    arguments: { blueprintPath: templatePath }
  });
  assert.equal(validateResp.result?.isError, false);
  const validatePayload = JSON.parse(validateResp.result.content[0].text);
  assert.equal(validatePayload.valid, true);
  assert.equal(validatePayload.metrics.mode, "grid-flow");
  assert.ok(validatePayload.metrics.buildableCells > 0);

  const balanceResp = await sendRpc(4, "tools/call", {
    name: "analyze_wave_balance",
    arguments: { blueprintPath: templatePath }
  });
  assert.equal(balanceResp.result?.isError, false);
  const balancePayload = JSON.parse(balanceResp.result.content[0].text);
  assert.equal(balancePayload.valid, true);
  assert.equal(balancePayload.waves.length, 2);

  const contractResp = await sendRpc(5, "tools/call", {
    name: "inspect_app_contract",
    arguments: { appSlug: "crypt-warden" }
  });
  assert.equal(contractResp.result?.isError, false);
  const contractPayload = JSON.parse(contractResp.result.content[0].text);
  assert.equal(typeof contractPayload.exists, "boolean");
  assert.equal(contractPayload.mode, "grid-flow");
  assert.ok(Array.isArray(contractPayload.missing));

  // Side-scroll-2d action mode checks
  const validateActionResp = await sendRpc(6, "tools/call", {
    name: "validate_world_blueprint",
    arguments: { blueprint: ACTION_BLUEPRINT_FIXTURE }
  });
  assert.equal(validateActionResp.result?.isError, false);
  const validateActionPayload = JSON.parse(validateActionResp.result.content[0].text);
  assert.equal(validateActionPayload.valid, true);
  assert.equal(validateActionPayload.metrics.mode, "side-scroll-2d");
  assert.equal(validateActionPayload.metrics.platformCount, 2);
  assert.equal(validateActionPayload.metrics.bossCount, 1);

  const invalidActionResp = await sendRpc(7, "tools/call", {
    name: "validate_world_blueprint",
    arguments: {
      blueprint: {
        ...ACTION_BLUEPRINT_FIXTURE,
        platforms: [],
        enemies: [
          { enemyTypeId: "bot_patrol", x: 420, y: 464, patrolMinX: "bad" },
          { id: "enemy-1", enemyTypeId: "stage_boss", x: 1260, y: 436 }
        ]
      }
    }
  });
  assert.equal(invalidActionResp.result?.isError, false);
  const invalidActionPayload = JSON.parse(invalidActionResp.result.content[0].text);
  assert.equal(invalidActionPayload.valid, false);
  assert.ok(invalidActionPayload.issues.some((i) => i.code === "EMPTY_PLATFORMS"));
  assert.ok(invalidActionPayload.issues.some((i) => i.code === "INVALID_PATROL_MIN"));
  assert.ok(invalidActionPayload.issues.some((i) => i.code === "DUPLICATE_ENEMY_ID"));

  const badWeakTag = structuredClone(ACTION_BLUEPRINT_FIXTURE);
  badWeakTag.enemyTypes[0].weakTag = 99;
  const badEnemyX = structuredClone(ACTION_BLUEPRINT_FIXTURE);
  badEnemyX.enemies[0].x = 99999;
  const badFallScale = structuredClone(ACTION_BLUEPRINT_FIXTURE);
  badFallScale.physics.fallGravityScale = 0;
  const spawnCycle = structuredClone(GRID_BLUEPRINT_FIXTURE);
  spawnCycle.threatTypes[0].spawnOnDeath = { threatTypeId: spawnCycle.threatTypes[0].id, count: 2 };
  const badIntervalScale = structuredClone(GRID_BLUEPRINT_FIXTURE);
  badIntervalScale.nodeTypes[0].upgradeIntervalScale = 1.5;
  const semanticCases = [
    [badWeakTag, "INVALID_WEAK_TAG", "enemyTypes[0].weakTag"],
    [badEnemyX, "ENEMY_OUT_OF_BOUNDS", "enemies[0]"],
    [badFallScale, "INVALID_PHYSICS_TUNING", "physics.fallGravityScale"],
    [spawnCycle, "SPAWN_ON_DEATH_CYCLE", "threatTypes[0].spawnOnDeath"],
    [badIntervalScale, "INVALID_UPGRADE_INTERVAL_SCALE", "nodeTypes[0].upgradeIntervalScale"]
  ];
  let rpcId = 100;
  for (const [blueprint, code, issuePath] of semanticCases) {
    rpcId += 1;
    const resp = await sendRpc(rpcId, "tools/call", { name: "validate_world_blueprint", arguments: { blueprint } });
    assert.equal(resp.result?.isError, false);
    const payload = JSON.parse(resp.result.content[0].text);
    assert.equal(payload.valid, false, `${code} blueprint must be rejected`);
    assert.ok(
      payload.issues.some((i) => i.code === code && i.path === issuePath),
      `expected ${code} at ${issuePath}, got ${JSON.stringify(payload.issues)}`
    );
  }

  const templateActionResp = await sendRpc(120, "tools/call", {
    name: "validate_world_blueprint",
    arguments: { blueprintPath: ACTION_TEMPLATE_PATH }
  });
  assert.equal(JSON.parse(templateActionResp.result.content[0].text).valid, true, "action template must validate");

  const balanceActionResp = await sendRpc(8, "tools/call", {
    name: "analyze_wave_balance",
    arguments: { blueprint: ACTION_BLUEPRINT_FIXTURE }
  });
  assert.equal(balanceActionResp.result?.isError, false);
  const balanceActionPayload = JSON.parse(balanceActionResp.result.content[0].text);
  assert.equal(balanceActionPayload.valid, true);
  assert.equal(balanceActionPayload.mode, "side-scroll-2d");
  assert.equal(balanceActionPayload.skillEfficiency.length, 2);
  assert.equal(balanceActionPayload.stageSummary.bossCount, 1);
  assert.equal(balanceActionPayload.stageSummary.embeddedPickupCount, 0);
  assert.equal(
    balanceActionPayload.stageSummary.totalAvailableBudget,
    balanceActionPayload.stageSummary.theoreticalBudgetCeiling,
    "with no embedded pickups the reachable budget equals the theoretical ceiling"
  );

  // A platform below worldHeight (inside the pit-death zone) must not count as spawn ground.
  const pitGround = structuredClone(ACTION_BLUEPRINT_FIXTURE);
  pitGround.platforms = [
    { x: 0, y: pitGround.physics.worldHeight + 10, width: 400, height: 40 },
    { x: 600, y: 500, width: 1000, height: 100 }
  ];
  const pitGroundResp = await sendRpc(140, "tools/call", { name: "validate_world_blueprint", arguments: { blueprint: pitGround } });
  const pitGroundPayload = JSON.parse(pitGroundResp.result.content[0].text);
  assert.ok(pitGroundPayload.issues.some((i) => i.code === "SPAWN_NO_GROUND"), "below-world platform must not support spawn");

  // A huge platform array must validate without a Math.min spread RangeError.
  const hugePlatforms = structuredClone(ACTION_BLUEPRINT_FIXTURE);
  for (let i = 0; i < 200000; i += 1) hugePlatforms.platforms.push({ x: 1500, y: 60, width: 10, height: 24 });
  const hugeResp = await sendRpc(141, "tools/call", { name: "validate_world_blueprint", arguments: { blueprint: hugePlatforms } });
  assert.equal(hugeResp.result?.isError, false, "large platform arrays must not throw");
  assert.equal(JSON.parse(hugeResp.result.content[0].text).valid, true);

  // Pickups sealed inside solid platforms are excluded from the reachable budget and flagged.
  const embedded = structuredClone(ACTION_BLUEPRINT_FIXTURE);
  embedded.pickups.push({ x: 800, y: 550, value: 500 });
  const embeddedResp = await sendRpc(142, "tools/call", { name: "analyze_wave_balance", arguments: { blueprint: embedded } });
  const embeddedSummary = JSON.parse(embeddedResp.result.content[0].text);
  assert.equal(embeddedSummary.stageSummary.embeddedPickupCount, 1);
  assert.equal(embeddedSummary.stageSummary.reachablePickupBudget, embeddedSummary.stageSummary.pickupBudgetTotal - 500);
  assert.equal(embeddedSummary.stageSummary.theoreticalBudgetCeiling - embeddedSummary.stageSummary.totalAvailableBudget, 500);
  assert.ok(embeddedSummary.warnings.some((w) => w.includes("inside solid platforms")));

  // maxLevel 1 everywhere: nothing to buy, so the ratio is 0 and no tight-budget warning fires.
  const noUpgrades = structuredClone(ACTION_BLUEPRINT_FIXTURE);
  for (const s of noUpgrades.skills) s.maxLevel = 1;
  noUpgrades.resources.startingBudget = 0;
  noUpgrades.pickups = [];
  for (const et of noUpgrades.enemyTypes) et.reward = 0;
  const noUpgradesResp = await sendRpc(143, "tools/call", { name: "analyze_wave_balance", arguments: { blueprint: noUpgrades } });
  const noUpgradesPayload = JSON.parse(noUpgradesResp.result.content[0].text);
  assert.equal(noUpgradesPayload.stageSummary.totalUpgradeCostAllSkills, 0);
  assert.equal(noUpgradesPayload.stageSummary.upgradeBudgetRatio, 0);
  assert.ok(!noUpgradesPayload.warnings.some((w) => w.includes("upgrade")), JSON.stringify(noUpgradesPayload.warnings));

  const bastionContractResp = await sendRpc(9, "tools/call", {
    name: "inspect_app_contract",
    arguments: { appSlug: "ddos-bastion" }
  });
  assert.equal(bastionContractResp.result?.isError, false);
  const bastionContract = JSON.parse(bastionContractResp.result.content[0].text);
  assert.equal(bastionContract.exists, true);
  assert.equal(bastionContract.mode, "side-scroll-2d");
  assert.equal(bastionContract.blueprintValid, true);
  assert.ok(Array.isArray(bastionContract.missing));

  const unknownAppDir = fs.mkdtempSync(path.join(os.tmpdir(), "flow-defense-unknown-mode-"));
  try {
    fs.mkdirSync(path.join(unknownAppDir, "src"));
    fs.writeFileSync(path.join(unknownAppDir, "src", "blueprint.json"), JSON.stringify({ id: "x", mode: "hex-grid" }));
    const unknownResp = await sendRpc(130, "tools/call", { name: "inspect_app_contract", arguments: { appDir: unknownAppDir } });
    const unknownPayload = JSON.parse(unknownResp.result.content[0].text);
    assert.equal(unknownPayload.mode, "unknown", "unrecognized blueprint mode must not be reported as grid-flow");
    assert.equal(unknownPayload.blueprintValid, false);
  } finally {
    fs.rmSync(unknownAppDir, { recursive: true, force: true });
  }

  child.stdin.end();
  const exitCode = await new Promise((resolve) => child.on("close", resolve));
  assert.equal(exitCode, 0, `MCP server exited with code ${exitCode}; stderr=${stderr}`);
  assert.equal(stderr.trim(), "", `Unexpected MCP server stderr: ${stderr}`);

  console.log("[PASS] MCP stdio server initialize, tools/list, and dual-mode tools/call tests passed.");
}

assertManifestValid();
await testMcpServer();
