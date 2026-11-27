import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

interface PreviewModule {
  MIME: Readonly<Record<string, string>>;
  contentTypeFor(file: string): string;
}

const scriptPath = fileURLToPath(new URL("../../scripts/preview-site.mjs", import.meta.url));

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
