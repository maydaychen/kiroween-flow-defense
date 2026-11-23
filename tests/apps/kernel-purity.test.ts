import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const srcDir = fileURLToPath(new URL("../../packages/flow-defense-core/src/", import.meta.url));
const files = readdirSync(srcDir).filter((f) => f.endsWith(".ts"));

const FORBIDDEN = [
  "document",
  "window",
  "canvas",
  "CanvasRenderingContext2D",
  "AudioContext",
  "WebAudio",
  "DOM",
  "Soul",
  "Crypt",
  "Lantern",
  "undead",
  "CDN",
  "WAF",
  "SLA",
  "DDoS",
  "cloud"
];

describe("kernel purity", () => {
  it("finds kernel source files", () => {
    expect(files.length).toBeGreaterThan(0);
  });

  it.each(files)("%s has at most 250 lines and no forbidden words", (file) => {
    const text = readFileSync(`${srcDir}${file}`, "utf8");
    const lines = text.endsWith("\n") ? text.split("\n").length - 1 : text.split("\n").length;
    expect(lines).toBeLessThanOrEqual(250);
    for (const word of FORBIDDEN) {
      expect(new RegExp(`\\b${word}\\b`, "i").test(text), `${file} contains "${word}"`).toBe(false);
    }
  });

  it("declares WorldBlueprint.domain as a plain string", () => {
    const types = readFileSync(`${srcDir}types.ts`, "utf8");
    expect(types).toMatch(/^\s*domain: string;\s*$/m);
    expect(types).not.toMatch(/gothic-td|cloud-sre/);
  });
});
