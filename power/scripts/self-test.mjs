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

  const validateResp = await sendRpc(3, "tools/call", {
    name: "validate_world_blueprint",
    arguments: { blueprintPath: templatePath }
  });
  assert.equal(validateResp.result?.isError, false);
  const validatePayload = JSON.parse(validateResp.result.content[0].text);
  assert.equal(validatePayload.valid, true);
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
  assert.ok(Array.isArray(contractPayload.missing));

  child.stdin.end();
  const exitCode = await new Promise((resolve) => child.on("close", resolve));
  assert.equal(exitCode, 0, `MCP server exited with code ${exitCode}; stderr=${stderr}`);
  assert.equal(stderr.trim(), "", `Unexpected MCP server stderr: ${stderr}`);

  console.log("[PASS] MCP stdio server initialize, tools/list, and 3 tools/call tests passed.");
}

assertManifestValid();
await testMcpServer();
