// Vercel Serverless Function adapter for /api/v1/*
import type { IncomingMessage, ServerResponse } from "node:http";
import { route } from "./handlers.ts";

function readBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on("data", (c) => chunks.push(Buffer.isBuffer(c) ? c : Buffer.from(c)));
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

export default async function handler(req: IncomingMessage & { query?: Record<string, string | string[]>; body?: unknown }, res: ServerResponse) {
  const url = new URL(req.url || "/", "http://localhost");
  const query: Record<string, string | undefined> = {};
  url.searchParams.forEach((v, k) => { query[k] = v; });
  const method = req.method || "GET";
  const body = method === "GET" || method === "HEAD" || method === "OPTIONS"
    ? undefined
    : (typeof req.body === "string" ? req.body : req.body ? JSON.stringify(req.body) : await readBody(req));
  const r = await route({ method, path: url.pathname, query, headers: req.headers, body });
  res.writeHead(r.status, r.headers);
  res.end(method === "HEAD" ? undefined : r.body);
}
