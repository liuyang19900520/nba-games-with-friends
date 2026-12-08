// Runs the existing tests/e2e-v2.mjs suite against our ephemeral isolated PGlite + local server + local auth stub.
import { spawn } from 'node:child_process';
import path from 'node:path';
import { startIsolatedEnv, SYNTHETIC_USERS } from './e2e-isolated-env.mjs';

const ROOT = path.resolve(import.meta.dirname, '..');

async function main() {
  const env = await startIsolatedEnv();
  try {
    const code = await new Promise((resolve) => {
      const p = spawn(process.execPath, ['tests/e2e-v2.mjs'], {
        cwd: ROOT,
        stdio: 'inherit',
        env: {
          ...process.env,
          BASE_URL: env.baseUrl,
          TARO_APP_SUPABASE_URL: env.authUrl,
          TARO_APP_SUPABASE_ANON_KEY: 'e2e-local-anon-key',
          TEST_EMAIL: SYNTHETIC_USERS.alice.email,
          TEST_PASSWORD: SYNTHETIC_USERS.alice.password,
        },
      });
      p.on('close', (c) => resolve(c ?? 1));
    });
    if (code !== 0) process.exitCode = code;
  } finally {
    await env.stop();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
