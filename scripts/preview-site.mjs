import { createReadStream, existsSync, statSync } from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(fileURLToPath(new URL("..", import.meta.url)));
const siteRoot = path.join(root, "dist-site");
const port = Number(process.env.PORT ?? 4175);

export const MIME = Object.freeze({
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".mp3": "audio/mpeg"
});

/** Content-Type for a served file path, by lower-cased extension. */
export function contentTypeFor(file) {
  return MIME[path.extname(file).toLowerCase()] ?? "application/octet-stream";
}

const BAD_REQUEST = Symbol("bad-request");

function resolveSafeFile(urlPath) {
  let clean;
  try {
    clean = decodeURIComponent(urlPath.split("?")[0] ?? "/");
  } catch (err) {
    if (err instanceof URIError) return BAD_REQUEST;
    throw err;
  }
  const rel = clean.replace(/^\/+/, "");
  const abs = path.resolve(siteRoot, rel);
  if (abs !== siteRoot && !abs.startsWith(siteRoot + path.sep)) return null;
  if (existsSync(abs) && statSync(abs).isDirectory()) {
    const idx = path.join(abs, "index.html");
    return existsSync(idx) ? idx : null;
  }
  return existsSync(abs) && statSync(abs).isFile() ? abs : null;
}

const server = http.createServer((req, res) => {
  const rawUrl = req.url ?? "/";
  const pathname = rawUrl.split("?")[0] ?? "/";
  if (pathname === "/crypt-warden" || pathname === "/ddos-bastion") {
    res.writeHead(302, { Location: `${pathname}/` });
    res.end();
    return;
  }
  const file = resolveSafeFile(rawUrl);
  if (file === BAD_REQUEST) {
    res.writeHead(400, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("Bad Request");
    return;
  }
  if (!file) {
    res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("Not found");
    return;
  }
  res.writeHead(200, { "Content-Type": contentTypeFor(file) });
  createReadStream(file).pipe(res);
});

// Only listen when run directly, so tests can import the MIME table without opening a port.
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  server.listen(port, "127.0.0.1", () => {
    console.log(`Showcase portal ready at http://localhost:${port}/`);
  });
}
