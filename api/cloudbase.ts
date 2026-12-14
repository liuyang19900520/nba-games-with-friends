// WeChat CloudBase native function adapter for /api/v1/* (Scheme A: direct Postgres/Supabase, zero Vercel hop).
// Also retains lightweight HTTPS forwarding for Supabase email auth (target === "auth").
import https from "node:https";
import { URL } from "node:url";
import { route } from "./handlers.ts";

const DEFAULT_SUPABASE_URL = "https://mskiqxypbmgcgxhziqjh.supabase.co";
const ALLOWED_METHODS = new Set(["GET", "POST", "PUT", "DELETE", "HEAD", "OPTIONS"]);
const ALLOWED_AUTH_PATHS = ["/auth/v1/token", "/auth/v1/signup"];

interface CloudEvent {
  target?: string;
  method?: string;
  path?: string;
  headers?: Record<string, string | undefined>;
  body?: unknown;
}

function forwardHttps(fullUrl: string, method: string, headers: Record<string, string>, bodyObj: unknown) {
  return new Promise<{ status: number; body: unknown }>((resolve) => {
    let parsed: URL;
    try {
      parsed = new URL(fullUrl);
    } catch {
      return resolve({ status: 400, body: { error: { code: "bad_url", message: "invalid upstream url" } } });
    }

    const payload =
      bodyObj !== undefined && bodyObj !== null && method !== "GET"
        ? typeof bodyObj === "string"
          ? bodyObj
          : JSON.stringify(bodyObj)
        : null;

    const reqHeaders: Record<string, string | number> = { ...headers };
    if (payload && !reqHeaders["content-type"] && !reqHeaders["Content-Type"]) {
      reqHeaders["content-type"] = "application/json";
    }
    if (payload) {
      reqHeaders["content-length"] = Buffer.byteLength(payload);
    }

    const req = https.request(
      {
        hostname: parsed.hostname,
        port: parsed.port || 443,
        path: parsed.pathname + parsed.search,
        method,
        headers: reqHeaders,
        timeout: 15000,
      },
      (res) => {
        let raw = "";
        res.setEncoding("utf8");
        res.on("data", (c) => {
          raw += c;
        });
        res.on("end", () => {
          try {
            resolve({ status: res.statusCode || 200, body: raw ? JSON.parse(raw) : {} });
          } catch {
            resolve({
              status: res.statusCode || 502,
              body: { error: { code: "bad_upstream", message: raw.slice(0, 200) || "invalid JSON" } },
            });
          }
        });
      }
    );

    req.on("timeout", () => {
      req.destroy();
      resolve({ status: 504, body: { error: { code: "timeout", message: "upstream request timed out" } } });
    });
    req.on("error", (e: any) => {
      const msg = e?.message || e?.code || (Array.isArray(e?.errors) ? e.errors.map((x: any) => x?.message || x?.code).join("; ") : String(e));
      resolve({ status: 502, body: { error: { code: "upstream", message: msg } } });
    });

    if (payload) req.write(payload);
    req.end();
  });
}

export async function main(event: CloudEvent = {}) {
  const target = String(event.target || "api");
  const method = String(event.method || "GET").toUpperCase();
  const rawPath = String(event.path || "");

  if (!ALLOWED_METHODS.has(method)) {
    return { status: 405, body: { error: { code: "bad_method", message: "method not allowed" } } };
  }

  if (target === "auth") {
    if (method !== "POST" || !ALLOWED_AUTH_PATHS.some((p) => rawPath.startsWith(p))) {
      return { status: 400, body: { error: { code: "bad_auth_path", message: "unsupported auth path" } } };
    }
    const base = (process.env.SUPABASE_URL || process.env.TARO_APP_SUPABASE_URL || DEFAULT_SUPABASE_URL).replace(/\/$/, "");
    const headers: Record<string, string> = { "content-type": "application/json" };
    const apiKey = process.env.SUPABASE_ANON_KEY || process.env.TARO_APP_SUPABASE_ANON_KEY || event.headers?.apikey || "";
    if (apiKey) headers.apikey = apiKey;
    return forwardHttps(base + rawPath, "POST", headers, event.body);
  }

  if (!rawPath.startsWith("/api/v1/")) {
    return { status: 400, body: { error: { code: "bad_path", message: "path must start with /api/v1/" } } };
  }

  const parsed = new URL(rawPath, "http://localhost");
  const query: Record<string, string | undefined> = {};
  parsed.searchParams.forEach((v, k) => {
    query[k] = v;
  });

  const headers: Record<string, string | undefined> = {};
  for (const [k, v] of Object.entries(event.headers || {})) {
    if (v !== undefined) headers[k.toLowerCase()] = String(v);
  }

  const body =
    method === "GET" || method === "HEAD" || method === "OPTIONS" || event.body === undefined || event.body === null
      ? undefined
      : typeof event.body === "string"
        ? event.body
        : JSON.stringify(event.body);

  const res = await route({ method, path: parsed.pathname, query, headers, body });
  let parsedBody: unknown = {};
  if (res.body) {
    try {
      parsedBody = JSON.parse(res.body);
    } catch {
      parsedBody = res.body;
    }
  }
  return { status: res.status, body: parsedBody };
}
