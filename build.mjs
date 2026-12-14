import { build } from "esbuild";
const common = { bundle: true, platform: "node", target: "node22", format: "esm", outExtension: { ".js": ".mjs" }, external: ["pg-native"],
  banner: { js: "import{createRequire}from'module';const require=createRequire(import.meta.url);" } };
await build({ ...common, entryPoints: { index: "api/lambda.ts" }, outdir: "dist/api" });
await build({ ...common, entryPoints: { index: "api/vercel.ts" }, outdir: "app/api", external: ["pg", "pg-native"] });
await build({
  bundle: true, platform: "node", target: "node22", format: "cjs",
  entryPoints: { index: "api/cloudbase.ts" }, outdir: "app/cloudfunctions/api",
  external: ["pg-native"],
  define: { "import.meta.dirname": "__dirname", "import.meta.url": "\"file://cloudbase\"" },
});
try { await build({ ...common, entryPoints: { index: "sync/lambda.ts" }, outdir: "dist/sync" }); } catch { console.warn("sync bundle skipped (nba-sync not ready)"); }
console.log("built dist/api/index.mjs + app/api/index.mjs + app/cloudfunctions/api/index.js (+ dist/sync)");
