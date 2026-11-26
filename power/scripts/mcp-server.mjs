import fs from "node:fs";
import path from "node:path";
import { analyzeWaveBalance, validateWorldBlueprint } from "./validate-blueprint.mjs";

const PROTOCOL_DEFAULT = "2024-11-05";

const TOOLS = [
  {
    name: "validate_world_blueprint",
    description:
      "Validate a WorldBlueprint (grid-flow tower defense) or ActionWorldBlueprint (mode='side-scroll-2d' action platformer) JSON file path or inline blueprint object for bounds, connectivity/platforms, references, and numeric invariants.",
    inputSchema: {
      type: "object",
      properties: {
        blueprintPath: {
          type: "string",
          description:
            "Path to a blueprint.json file. Prefer an absolute path because installed Power MCP servers default cwd to the Power installation directory rather than the project workspace."
        },
        blueprint: { type: "object", description: "Inline WorldBlueprint or ActionWorldBlueprint JSON object." }
      }
    }
  },
  {
    name: "analyze_wave_balance",
    description:
      "Analyze DPS/skill efficiency, wave or encounter HP escalation, breach pressure ratios, and economy pacing for a grid-flow or side-scroll-2d blueprint.",
    inputSchema: {
      type: "object",
      properties: {
        blueprintPath: {
          type: "string",
          description:
            "Path to a blueprint.json file. Prefer an absolute path because installed Power MCP servers default cwd to the Power installation directory rather than the project workspace."
        },
        blueprint: { type: "object", description: "Inline WorldBlueprint or ActionWorldBlueprint JSON object." }
      }
    }
  },
  {
    name: "inspect_app_contract",
    description:
      "Inspect a generated sub-app directory (e.g. apps/crypt-warden or apps/ddos-bastion) for required contract files: DESIGN.md, src/blueprint.json (grid-flow or side-scroll-2d), index.html, package.json, and implementation gaps.",
    inputSchema: {
      type: "object",
      properties: {
        appDir: {
          type: "string",
          description: "Absolute path to the target app directory (preferred when invoked from an installed Power), or path relative to workspaceRoot."
        },
        appSlug: { type: "string", description: "App folder name under apps/, e.g. crypt-warden (pair with workspaceRoot)." },
        workspaceRoot: {
          type: "string",
          description: "Absolute repository root path. Required when using appSlug from an installed Power whose cwd defaults to the plugin install directory."
        }
      }
    }
  }
];

function resolveBlueprintArg(args) {
  if (args && typeof args.blueprint === "object" && args.blueprint !== null) {
    return { blueprint: args.blueprint };
  }
  if (args && typeof args.blueprintPath === "string" && args.blueprintPath.trim().length > 0) {
    const resolved = path.resolve(process.cwd(), args.blueprintPath);
    const content = fs.readFileSync(resolved, "utf-8");
    return { blueprint: JSON.parse(content), resolvedPath: resolved };
  }
  throw new Error("Provide either 'blueprintPath' or 'blueprint'.");
}

/** Reports the declared blueprint mode; an omitted mode means grid-flow, anything unrecognized is "unknown". */
function detectMode(bp) {
  if (bp === null || typeof bp !== "object" || Array.isArray(bp)) return "unknown";
  if (bp.mode === undefined || bp.mode === "grid-flow") return "grid-flow";
  if (bp.mode === "side-scroll-2d") return "side-scroll-2d";
  return "unknown";
}

function inspectAppContract(args) {
  const root = args?.workspaceRoot ? path.resolve(args.workspaceRoot) : process.cwd();
  const appPath = args?.appDir
    ? path.resolve(root, args.appDir)
    : args?.appSlug
      ? path.join(root, "apps", args.appSlug)
      : null;

  if (!appPath) {
    throw new Error("Provide either 'appDir' or 'appSlug'.");
  }

  const requiredFiles = ["package.json", "tsconfig.json", "vite.config.ts", "index.html", "DESIGN.md", "src/blueprint.json", "src/main.ts"];
  const files = {};
  const missing = [];
  for (const rel of requiredFiles) {
    const full = path.join(appPath, rel);
    const exists = fs.existsSync(full);
    files[rel] = exists;
    if (!exists) missing.push(rel);
  }

  let blueprintValid = false;
  let blueprintIssues = [];
  let mode = null;
  if (files["src/blueprint.json"]) {
    const bp = JSON.parse(fs.readFileSync(path.join(appPath, "src/blueprint.json"), "utf-8"));
    mode = detectMode(bp);
    const check = validateWorldBlueprint(bp);
    blueprintValid = check.valid;
    blueprintIssues = check.issues;
  }

  const hasCanvasRenderer = fs.existsSync(path.join(appPath, "src/renderer.ts")) || fs.existsSync(path.join(appPath, "src/canvas.ts"));
  const hasAudioEngine = fs.existsSync(path.join(appPath, "src/audio.ts"));

  return {
    appPath: path.relative(root, appPath) || ".",
    exists: fs.existsSync(appPath),
    mode,
    files,
    missing,
    blueprintValid,
    blueprintIssues,
    readiness: {
      contractReady: missing.length === 0 && blueprintValid,
      hasCanvasRenderer,
      hasAudioEngine,
      nextBuildSteps: [
        ...(!hasCanvasRenderer ? ["Implement HTML5 Canvas 2D renderer and input controller in src/"] : []),
        ...(!hasAudioEngine ? ["Implement procedural WebAudio synthesizer in src/audio.ts"] : [])
      ]
    }
  };
}

function handleToolCall(name, args) {
  if (name === "validate_world_blueprint") {
    const { blueprint } = resolveBlueprintArg(args);
    return validateWorldBlueprint(blueprint);
  }
  if (name === "analyze_wave_balance") {
    const { blueprint } = resolveBlueprintArg(args);
    return analyzeWaveBalance(blueprint);
  }
  if (name === "inspect_app_contract") {
    return inspectAppContract(args);
  }
  throw new Error(`Unknown tool '${name}'.`);
}

function writeMessage(msg, useContentLength) {
  const json = JSON.stringify(msg);
  if (useContentLength) {
    const bytes = Buffer.byteLength(json, "utf8");
    process.stdout.write(`Content-Length: ${bytes}\r\n\r\n${json}`);
  } else {
    process.stdout.write(`${json}\n`);
  }
}

function handleRequest(req, useContentLength) {
  const id = req.id;
  if (req.method === "notifications/initialized" || id === undefined) {
    return;
  }

  try {
    if (req.method === "initialize") {
      writeMessage(
        {
          jsonrpc: "2.0",
          id,
          result: {
            protocolVersion: req.params?.protocolVersion || PROTOCOL_DEFAULT,
            capabilities: { tools: {} },
            serverInfo: { name: "flow-defense-tools", version: "1.0.0" }
          }
        },
        useContentLength
      );
      return;
    }

    if (req.method === "ping") {
      writeMessage({ jsonrpc: "2.0", id, result: {} }, useContentLength);
      return;
    }

    if (req.method === "tools/list") {
      writeMessage({ jsonrpc: "2.0", id, result: { tools: TOOLS } }, useContentLength);
      return;
    }

    if (req.method === "tools/call") {
      const toolName = req.params?.name;
      const toolArgs = req.params?.arguments ?? {};
      const data = handleToolCall(toolName, toolArgs);
      writeMessage(
        {
          jsonrpc: "2.0",
          id,
          result: {
            content: [{ type: "text", text: JSON.stringify(data, null, 2) }],
            isError: false
          }
        },
        useContentLength
      );
      return;
    }

    writeMessage(
      {
        jsonrpc: "2.0",
        id,
        error: { code: -32601, message: `Method not found: ${req.method}` }
      },
      useContentLength
    );
  } catch (err) {
    writeMessage(
      {
        jsonrpc: "2.0",
        id,
        result: {
          content: [{ type: "text", text: `Error: ${err.message}` }],
          isError: true
        }
      },
      useContentLength
    );
  }
}

let buffer = Buffer.alloc(0);

function processBuffer() {
  while (buffer.length > 0) {
    const preview = buffer.slice(0, Math.min(buffer.length, 64)).toString("utf8");
    if (preview.startsWith("Content-Length:")) {
      const headerEnd = buffer.indexOf("\r\n\r\n");
      if (headerEnd === -1) return;
      const header = buffer.slice(0, headerEnd).toString("utf8");
      const match = /Content-Length:\s*(\d+)/i.exec(header);
      if (!match) {
        buffer = buffer.slice(headerEnd + 4);
        continue;
      }
      const len = Number(match[1]);
      const frameEnd = headerEnd + 4 + len;
      if (buffer.length < frameEnd) return;
      const body = buffer.slice(headerEnd + 4, frameEnd).toString("utf8");
      buffer = buffer.slice(frameEnd);
      const parsed = JSON.parse(body);
      handleRequest(parsed, true);
    } else {
      const nl = buffer.indexOf("\n");
      if (nl === -1) return;
      const line = buffer.slice(0, nl).toString("utf8").trim();
      buffer = buffer.slice(nl + 1);
      if (!line) continue;
      const parsed = JSON.parse(line);
      handleRequest(parsed, false);
    }
  }
}

process.stdin.on("data", (chunk) => {
  buffer = Buffer.concat([buffer, chunk]);
  try {
    processBuffer();
  } catch (err) {
    process.stderr.write(`[flow-defense-tools] parse error: ${err.message}\n`);
  }
});
