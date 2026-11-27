import { spawn } from "node:child_process";
import { mkdtempSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, describe, expect, it } from "vitest";

interface PreviewModule {
  MIME: Readonly<Record<string, string>>;
  contentTypeFor(file: string): string;
  isDirectRun(entry: string | undefined, moduleUrl?: string): boolean;
}

const scriptPath = fileURLToPath(new URL("../../scripts/preview-site.mjs", import.meta.url));
const linkDir = mkdtempSync(path.join(tmpdir(), "preview-link-"));
const linkPath = path.join(linkDir, "preview-site.mjs");
symlinkSync(scriptPath, linkPath);
afterAll(() => rmSync(linkDir, { recursive: true, force: true }));

describe("showcase preview server MIME map", () => {
  it("serves audio and every bundled image format with a real Content-Type, without listening on import", async () => {
    const mod = (await import(/* @vite-ignore */ scriptPath)) as PreviewModule;
    expect(mod.contentTypeFor("crypt-warden/assets/bgm-vigil.mp3")).toBe("audio/mpeg");
    expect(mod.contentTypeFor("ddos-bastion/assets/floor.webp")).toBe("image/webp");
    expect(mod.contentTypeFor("a/B.JPG")).toBe("image/jpeg");
    expect(mod.contentTypeFor("a/b.jpeg")).toBe("image/jpeg");
    expect(mod.contentTypeFor("index.html")).toBe("text/html; charset=utf-8");
    expect(mod.contentTypeFor("blob.bin")).toBe("application/octet-stream");
    expect(Object.isFrozen(mod.MIME)).toBe(true);
  });
});

describe("showcase preview server entry detection", () => {
  it("treats a symlinked script path as a direct run and rejects other entries", async () => {
    const mod = (await import(/* @vite-ignore */ scriptPath)) as PreviewModule;
    expect(mod.isDirectRun(scriptPath)).toBe(true);
    expect(mod.isDirectRun(linkPath)).toBe(true);
    expect(mod.isDirectRun(path.join(linkDir, "missing.mjs"))).toBe(false);
    expect(mod.isDirectRun(fileURLToPath(import.meta.url))).toBe(false);
    expect(mod.isDirectRun(undefined)).toBe(false);
  });

  it("starts listening when launched through a symlink in the temp directory", async () => {
    const child = spawn(process.execPath, [linkPath], { env: { ...process.env, PORT: "0" }, stdio: ["ignore", "pipe", "pipe"] });
    try {
      const line = await new Promise<string>((resolve, reject) => {
        let out = "";
        const timer = setTimeout(() => reject(new Error(`no listen banner: ${out}`)), 10_000);
        child.stdout.on("data", (d: Buffer) => {
          out += d.toString();
          if (out.includes("Showcase portal ready")) {
            clearTimeout(timer);
            resolve(out);
          }
        });
        child.once("exit", (code) => {
          clearTimeout(timer);
          reject(new Error(`exited early with ${code}: ${out}`));
        });
      });
      const port = Number(/localhost:(\d+)\//.exec(line)?.[1]);
      expect(port).toBeGreaterThan(0);
      const res = await fetch(`http://127.0.0.1:${port}/crypt-warden`, { redirect: "manual" });
      expect(res.status).toBe(302);
    } finally {
      child.kill();
    }
  });
});
