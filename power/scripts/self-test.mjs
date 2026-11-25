import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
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

const ACTION_BLUEPRINT_FIXTURE = {
  id: "self-test-platformer",
  title: "Self-Test 2D Action Stage",
  domain: "test-platformer",
  mode: "side-scroll-2d",
  resources: {
    budgetLabel: "Compute",
    integrityLabel: "SLA %",
    startingBudget: 120,
    maxIntegrity: 100
  },
  physics: {
    worldWidth: 1600,
    worldHeight: 600,
    gravity: 1450,
    moveSpeed: 310,
    jumpVelocity: -560,
    maxFallSpeed: 820,
    coyoteMs: 110,
    jumpBufferMs: 120,
    maxJumps: 2
  },
  spawn: { x: 80, y: 460 },
  goal: { x: 1460, y: 420, width: 64, height: 80 },
  platforms: [
    { x: 0, y: 500, width: 1600, height: 100 },
    { x: 320, y: 380, width: 240, height: 24 }
  ],
  skills: [
    {
      id: "edge_cdn",
      name: "Edge CDN Dash",
      kind: "dash_shield",
      cooldownMs: 1400,
      damage: 28,
      damageTag: "cache",
      range: 140,
      durationMs: 260,
      upgradeBaseCost: 60,
      upgradeCostScale: 1.5,
      upgradeDamageScale: 1.4,
      maxLevel: 3
    },
    {
      id: "rate_limiter",
      name: "Throttle Nova",
      kind: "slow_nova",
      cooldownMs: 2200,
      damage: 20,
      damageTag: "throttle",
      range: 180,
      durationMs: 400,
      slowFactor: 0.5,
      slowDurationMs: 1600,
      upgradeBaseCost: 70,
      upgradeCostScale: 1.5,
      upgradeDamageScale: 1.35,
      maxLevel: 3
    }
  ],
  enemyTypes: [
    {
      id: "bot_patrol",
      name: "Bot Patrol",
      behavior: "patrol",
      maxHp: 50,
      speed: 90,
      contactDamage: 10,
      reward: 20,
      armor: 0,
      weakTag: "cache",
      width: 36,
      height: 36
    },
    {
      id: "stage_boss",
      name: "Stage Boss",
      behavior: "boss",
      maxHp: 240,
      speed: 75,
      contactDamage: 20,
      reward: 100,
      armor: 2,
      weakTag: "throttle",
      width: 64,
      height: 64
    }
  ],
  enemies: [
    { enemyTypeId: "bot_patrol", x: 420, y: 464, patrolMinX: 300, patrolMaxX: 600 },
    { enemyTypeId: "stage_boss", x: 1260, y: 436, patrolMinX: 1120, patrolMaxX: 1420 }
  ],
  pickups: [
    { x: 380, y: 340, value: 40, heal: 10 }
  ]
};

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
  assert.ok(invalidActionPayload.issues.some((i) => i.code === "INVALID_PATROL_RANGE"));
  assert.ok(invalidActionPayload.issues.some((i) => i.code === "DUPLICATE_ENEMY_ID"));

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

  const bastionContractResp = await sendRpc(9, "tools/call", {
    name: "inspect_app_contract",
    arguments: { appSlug: "ddos-bastion" }
  });
  assert.equal(bastionContractResp.result?.isError, false);
  const bastionContract = JSON.parse(bastionContractResp.result.content[0].text);
  assert.equal(bastionContract.exists, true);
  assert.ok(Array.isArray(bastionContract.missing));

  child.stdin.end();
  const exitCode = await new Promise((resolve) => child.on("close", resolve));
  assert.equal(exitCode, 0, `MCP server exited with code ${exitCode}; stderr=${stderr}`);
  assert.equal(stderr.trim(), "", `Unexpected MCP server stderr: ${stderr}`);

  console.log("[PASS] MCP stdio server initialize, tools/list, and dual-mode tools/call tests passed.");
}

assertManifestValid();
await testMcpServer();
