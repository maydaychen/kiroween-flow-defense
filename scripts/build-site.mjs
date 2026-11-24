import { cpSync, existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(fileURLToPath(new URL("..", import.meta.url)));
const outDir = path.join(root, "dist-site");
const cryptDist = path.join(root, "apps", "crypt-warden", "dist");
const bastionDist = path.join(root, "apps", "ddos-bastion", "dist");

if (!existsSync(path.join(cryptDist, "index.html")) || !existsSync(path.join(bastionDist, "index.html"))) {
  console.error("Missing app dist builds. Run `pnpm build` first.");
  process.exit(1);
}

rmSync(outDir, { recursive: true, force: true });
mkdirSync(path.join(outDir, "assets"), { recursive: true });

cpSync(path.join(root, "portal"), outDir, { recursive: true });
cpSync(
  path.join(root, "apps", "crypt-warden", "src", "assets", "sprites", "brand-spirit.png"),
  path.join(outDir, "assets", "brand-spirit.png")
);
cpSync(
  path.join(root, "apps", "ddos-bastion", "src", "assets", "sprites", "brand-noc-spirit.png"),
  path.join(outDir, "assets", "brand-noc-spirit.png")
);

for (const name of ["crypt-warden.png", "ddos-bastion.png"]) {
  const srcShot = path.join(root, "docs", "screenshots", name);
  if (existsSync(srcShot)) {
    cpSync(srcShot, path.join(outDir, "assets", name));
  }
}

cpSync(cryptDist, path.join(outDir, "crypt-warden"), { recursive: true });
cpSync(bastionDist, path.join(outDir, "ddos-bastion"), { recursive: true });
writeFileSync(path.join(outDir, ".nojekyll"), "", "utf8");

console.log(`Built unified showcase portal at ${path.relative(root, outDir)}/`);
