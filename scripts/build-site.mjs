import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const DEFAULT_ROOT = path.resolve(fileURLToPath(new URL("..", import.meta.url)));
const SHARE_IMAGE = "og-portal.png";
const SHARE_META = /(<meta\s+(?:property="og:image"|name="twitter:image")\s+content=")\.\/og-portal\.png(")/g;

/**
 * Resolves the absolute share-card URL for a publish base such as `https://example.com/kiroween/`.
 * Returns null for a missing or non-http(s) base so local previews keep the relative `./og-portal.png`.
 */
export function resolveShareImageUrl(siteOrigin) {
  if (typeof siteOrigin !== "string" || !/^https?:\/\/[^/\s]+/i.test(siteOrigin.trim())) return null;
  let base;
  try {
    base = new URL(siteOrigin.trim());
  } catch {
    return null;
  }
  // Never echo the raw URL here: it would leak the embedded credentials into build logs.
  if (base.username || base.password) throw new Error("siteOrigin must not contain embedded URL credentials.");
  if (!base.pathname.endsWith("/")) base.pathname += "/";
  base.search = "";
  base.hash = "";
  return new URL(SHARE_IMAGE, base).href;
}

/** Rewrites og:image / twitter:image to an absolute URL when a publish base is known. */
export function applyShareImageUrl(html, siteOrigin) {
  const absolute = resolveShareImageUrl(siteOrigin);
  return absolute ? html.replace(SHARE_META, (_m, head, tail) => `${head}${absolute}${tail}`) : html;
}

const PROTECTED_DIRS = ["apps", "packages", "portal", "power", "docs", "scripts", "tests", ".kiro", "node_modules"];
const SITE_ARTIFACTS = ["index.html", "portal.css", "portal.js", SHARE_IMAGE, "assets", "crypt-warden", "ddos-bastion", ".nojekyll"];

/** True when `target` equals `base` or lies anywhere beneath it. */
function isWithin(base, target) {
  const rel = path.relative(base, target);
  return rel === "" || (!rel.startsWith("..") && !path.isAbsolute(rel));
}

/**
 * Clears `outDir` for a fresh build without ever recursively deleting the repository, its ancestors,
 * the home directory, or a source directory. Only `dist-site`, a dedicated temp subdirectory, or an
 * empty directory is wiped; any other directory only loses the files this script itself produces.
 */
export function prepareOutDir(rootDir, outDir) {
  const resolvedRoot = path.resolve(rootDir);
  const resolvedOut = path.resolve(outDir);
  if (isWithin(resolvedOut, resolvedRoot) || isWithin(resolvedOut, path.resolve(homedir()))) {
    throw new Error("Refusing to use the repository root, its ancestors, or the home directory as outDir.");
  }
  for (const dir of PROTECTED_DIRS) {
    if (isWithin(path.join(resolvedRoot, dir), resolvedOut)) {
      throw new Error(`Refusing to write the site into the repository source directory "${dir}".`);
    }
  }
  const tmp = path.resolve(tmpdir());
  const disposable =
    path.basename(resolvedOut) === "dist-site" ||
    (resolvedOut !== tmp && isWithin(tmp, resolvedOut)) ||
    !existsSync(resolvedOut) ||
    (statSync(resolvedOut).isDirectory() && readdirSync(resolvedOut).length === 0);
  if (disposable) {
    rmSync(resolvedOut, { recursive: true, force: true });
  } else {
    if (!statSync(resolvedOut).isDirectory()) throw new Error("outDir exists and is not a directory.");
    for (const name of SITE_ARTIFACTS) rmSync(path.join(resolvedOut, name), { recursive: true, force: true });
  }
  return resolvedOut;
}

/**
 * Assembles the static Showcase Portal into `outDir`.
 * `siteOrigin` falls back to the SITE_ORIGIN / PUBLIC_BASE_URL environment variables; without one the
 * share image stays relative. `includeApps: false` skips the two app dist copies (used by tests).
 */
export function buildSite({
  rootDir = DEFAULT_ROOT,
  outDir = path.join(rootDir, "dist-site"),
  siteOrigin = process.env.SITE_ORIGIN || process.env.PUBLIC_BASE_URL,
  includeApps = true,
  log = console
} = {}) {
  const cryptDist = path.join(rootDir, "apps", "crypt-warden", "dist");
  const bastionDist = path.join(rootDir, "apps", "ddos-bastion", "dist");
  if (includeApps && (!existsSync(path.join(cryptDist, "index.html")) || !existsSync(path.join(bastionDist, "index.html")))) {
    throw new Error("Missing app dist builds. Run `pnpm build` first.");
  }

  // Validate the publish base before touching the filesystem so a rejected origin deletes nothing.
  const shareImageUrl = resolveShareImageUrl(siteOrigin);
  outDir = prepareOutDir(rootDir, outDir);
  mkdirSync(path.join(outDir, "assets"), { recursive: true });

  cpSync(path.join(rootDir, "portal"), outDir, { recursive: true });
  cpSync(
    path.join(rootDir, "apps", "crypt-warden", "src", "assets", "sprites", "brand-spirit.png"),
    path.join(outDir, "assets", "brand-spirit.png")
  );
  cpSync(
    path.join(rootDir, "apps", "ddos-bastion", "src", "assets", "sprites", "brand-noc-spirit.png"),
    path.join(outDir, "assets", "brand-noc-spirit.png")
  );

  // Game screenshots ship as lossless WebP; the share card and brand icons above/below stay PNG.
  for (const name of ["crypt-warden.webp", "ddos-bastion.webp"]) {
    const srcShot = path.join(rootDir, "docs", "screenshots", name);
    if (existsSync(srcShot)) cpSync(srcShot, path.join(outDir, "assets", name));
  }

  // Social share card (og:image / twitter:image) referenced by portal/index.html as ./og-portal.png.
  const portalShot = path.join(rootDir, "docs", "screenshots", "portal.png");
  if (existsSync(portalShot)) {
    cpSync(portalShot, path.join(outDir, SHARE_IMAGE));
  } else {
    log.warn("docs/screenshots/portal.png is missing; og-portal.png share image was not generated.");
  }

  const indexPath = path.join(outDir, "index.html");
  if (shareImageUrl) writeFileSync(indexPath, applyShareImageUrl(readFileSync(indexPath, "utf8"), siteOrigin), "utf8");

  if (includeApps) {
    cpSync(cryptDist, path.join(outDir, "crypt-warden"), { recursive: true });
    cpSync(bastionDist, path.join(outDir, "ddos-bastion"), { recursive: true });
  }
  writeFileSync(path.join(outDir, ".nojekyll"), "", "utf8");
  return { outDir, shareImageUrl: shareImageUrl ?? `./${SHARE_IMAGE}` };
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  try {
    const { outDir, shareImageUrl } = buildSite();
    console.log(`Built unified showcase portal at ${path.relative(DEFAULT_ROOT, outDir)}/ (share image: ${shareImageUrl})`);
  } catch (err) {
    console.error(err instanceof Error ? err.message : String(err));
    process.exit(1);
  }
}
