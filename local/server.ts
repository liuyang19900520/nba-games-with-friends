// Local runner ONLY for testing (fixed port 8787, CORS on): invokes the SAME route() handlers per request (no extra logic).
// Also serves ./snapshot/** statically under /snapshot/, and optional STATIC_DIR (e.g. app/dist/h5) for full-stack H5 E2E.
import http from "node:http"; import fs from "node:fs"; import path from "node:path";
import { route } from "../api/handlers.ts";
const SNAP = path.resolve(import.meta.dirname, "../snapshot");
const STATIC_DIR = process.env.STATIC_DIR ? path.resolve(process.env.STATIC_DIR) : "";
const PORT = Number(process.env.PORT ?? 8787);

const MIME: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
};

function readBody(req: http.IncomingMessage): Promise<string | undefined> {
  if (req.method === "GET" || req.method === "HEAD" || req.method === "OPTIONS") return Promise.resolve(undefined);
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on("data", (c) => chunks.push(Buffer.isBuffer(c) ? c : Buffer.from(c)));
    req.on("end", () => resolve(chunks.length ? Buffer.concat(chunks).toString("utf8") : undefined));
    req.on("error", reject);
  });
}

http.createServer(async (req, res) => {
  const u = new URL(req.url!, "http://x");
  const t0 = Date.now();
  if (u.pathname.startsWith("/api/")) {
    const body = await readBody(req);
    const r = await route({
      method: req.method!,
      path: u.pathname,
      query: Object.fromEntries(u.searchParams),
      headers: req.headers,
      body,
    });
    res.writeHead(r.status, { ...r.headers, "x-runtime-ms": String(Date.now() - t0) }).end(req.method === "HEAD" ? undefined : r.body);
    return;
  }
  if (u.pathname.startsWith("/snapshot/")) {
    const f = path.join(SNAP, path.normalize(u.pathname.slice("/snapshot".length)));
    if (f.startsWith(SNAP) && fs.existsSync(f) && fs.statSync(f).isFile()) {
      res.writeHead(200, { "content-type": "application/json; charset=utf-8", "access-control-allow-origin": "*" }).end(fs.readFileSync(f)); return;
    }
  }
  if (STATIC_DIR) {
    const rel = u.pathname === "/" ? "/index.html" : path.normalize(u.pathname);
    let f = path.join(STATIC_DIR, rel);
    if (!f.startsWith(STATIC_DIR) || !fs.existsSync(f) || !fs.statSync(f).isFile()) {
      f = path.join(STATIC_DIR, "index.html");
    }
    if (fs.existsSync(f) && fs.statSync(f).isFile()) {
      const ext = path.extname(f).toLowerCase();
      res.writeHead(200, { "content-type": MIME[ext] || "application/octet-stream", "cache-control": "no-store" }).end(fs.readFileSync(f));
      return;
    }
  }
  if (u.pathname === "/") { res.writeHead(302, { location: "/api/v1" }).end(); return; }
  res.writeHead(404, { "access-control-allow-origin": "*" }).end();
}).listen(PORT, "127.0.0.1", () => console.log("local runner http://127.0.0.1:" + PORT));
