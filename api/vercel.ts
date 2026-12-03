// Vercel Serverless Function adapter for /api/v1/*
import type { IncomingMessage, ServerResponse } from "node:http";
import { route } from "./handlers.ts";

export default async function handler(req: IncomingMessage & { query?: Record<string, string | string[]> }, res: ServerResponse) {
  const url = new URL(req.url || "/", "http://localhost");
  const query: Record<string, string | undefined> = {};
  url.searchParams.forEach((v, k) => { query[k] = v; });
  const r = await route({ method: req.method || "GET", path: url.pathname, query, headers: req.headers });
  res.writeHead(r.status, r.headers);
  res.end(req.method === "HEAD" ? undefined : r.body);
}
