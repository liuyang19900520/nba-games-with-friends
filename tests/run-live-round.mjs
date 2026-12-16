// Isolated Real Live-Game Verification Runner for 2026-12-15 / 2026-12-16 slates
// Staggered target games on ET 2026-12-15:
//   - Game 1: SAS @ CLE (ESPN 401910115, 2026-12-16T01:00:00Z / 10:00 JST)
//   - Game 2: DEN @ POR (ESPN 401910116, 2026-12-16T04:00:00Z / 13:00 JST)
// Unselected control slate on ET 2026-12-16: 13 games starting 2026-12-17T00:00:00Z.
// STRICTLY ISOLATED: PGlite + Auth Stub + local API serving app/dist/h5.
// Zero production database writes, zero real user accounts.
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import net from 'node:net';
import { spawn } from 'node:child_process';
import { chromium } from 'playwright';
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import { PGLiteSocketServer } from '@electric-sql/pglite-socket';
import { NBA_TEAMS } from '../sync/src/i18n-teams.ts';

const ROOT = path.resolve(import.meta.dirname, '..');
const LIVE_DOCS_DIR = path.join(ROOT, 'docs/e2e/live-2026-12-16');
const STAGING_DIR = path.join(ROOT, 'tests/staging-live-2026-12-16');
const PG_DATA = path.join(STAGING_DIR, 'pgdata');
const MANIFEST_PATH = path.join(LIVE_DOCS_DIR, 'manifest.json');
const TIMELINE_PATH = path.join(LIVE_DOCS_DIR, 'timeline.jsonl');
const STATIC_DIR = path.join(ROOT, 'app/dist/h5');

const TARGET_DATE = '2026-12-15';
const CONTROL_DATE = '2026-12-16';

const SYNTH_USERS = {
  userA: {
    id: 'a1111111-1216-4000-8000-000000000001',
    email: 'staging-live-a@isolated.local',
    password: 'LivePassword123!',
    name: 'LiveTestUserA',
    token: 'live-test-token-a',
  },
  userB: {
    id: 'b2222222-1216-4000-8000-000000000002',
    email: 'staging-live-b@isolated.local',
    password: 'LivePassword123!',
    name: 'LiveTestUserB',
    token: 'live-test-token-b',
  },
};

function nowInfo() {
  const d = new Date();
  const jst = new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Asia/Tokyo',
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit',
    hour12: false,
  }).format(d);
  return { utc: d.toISOString(), jst: `${jst} JST`, timestamp_ms: d.getTime() };
}

async function getFreePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.listen(0, '127.0.0.1', () => {
      const port = srv.address().port;
      srv.close(() => resolve(port));
    });
    srv.on('error', reject);
  });
}

function startAuthStub(port) {
  const byToken = new Map();
  const byEmail = new Map();
  for (const u of Object.values(SYNTH_USERS)) {
    const userObj = {
      id: u.id,
      email: u.email,
      user_metadata: { full_name: u.name, name: u.name },
      app_metadata: { provider: 'email' },
    };
    byToken.set(u.token, userObj);
    byEmail.set(u.email.toLowerCase(), { ...u, userObj });
  }
  const cors = {
    'access-control-allow-origin': '*',
    'access-control-allow-methods': 'GET,POST,OPTIONS',
    'access-control-allow-headers': 'authorization,apikey,content-type',
    'content-type': 'application/json; charset=utf-8',
  };
  const srv = http.createServer((req, res) => {
    if (req.method === 'OPTIONS') return res.writeHead(204, cors).end();
    const u = new URL(req.url || '/', 'http://127.0.0.1');
    if (u.pathname === '/auth/v1/user' && req.method === 'GET') {
      const tok = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '').trim();
      const rec = byToken.get(tok);
      if (!rec) return res.writeHead(401, cors).end(JSON.stringify({ error: 'invalid_token' }));
      return res.writeHead(200, cors).end(JSON.stringify(rec));
    }
    if (u.pathname === '/auth/v1/token' && req.method === 'POST') {
      const chunks = [];
      req.on('data', (c) => chunks.push(c));
      req.on('end', () => {
        let b = {};
        try { b = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch {}
        const rec = byEmail.get(String(b.email || '').trim().toLowerCase());
        if (!rec || rec.password !== b.password) return res.writeHead(400, cors).end(JSON.stringify({ error: 'invalid_grant' }));
        res.writeHead(200, cors).end(JSON.stringify({ access_token: rec.token, token_type: 'bearer', user: rec.userObj }));
      });
      return;
    }
    res.writeHead(404, cors).end(JSON.stringify({ error: 'not_found' }));
  });
  return new Promise((resolve, reject) => {
    srv.listen(port, '127.0.0.1', () => resolve(srv));
    srv.on('error', reject);
  });
}

async function apiReq(baseUrl, p, opts = {}) {
  const res = await fetch(`${baseUrl}${p}`, {
    method: opts.method || 'GET',
    headers: {
      'content-type': 'application/json',
      'cache-control': 'no-cache',
      ...(opts.token ? { Authorization: `Bearer ${opts.token}` } : {}),
    },
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
  });
  const data = await res.json();
  if (!res.ok) throw new Error(`API ${opts.method || 'GET'} ${p} -> ${res.status}: ${JSON.stringify(data)}`);
  return data;
}

export async function runRound() {
  fs.mkdirSync(LIVE_DOCS_DIR, { recursive: true });
  fs.mkdirSync(STAGING_DIR, { recursive: true });

  console.log(`[1/6] Querying production API at https://nba-v2.vercel.app ...`);
  const [prodDate15, prodDate16] = await Promise.all([
    fetch(`https://nba-v2.vercel.app/api/v1/games?date=${TARGET_DATE}`).then((r) => r.json()),
    fetch(`https://nba-v2.vercel.app/api/v1/games?date=${CONTROL_DATE}`).then((r) => r.json()),
  ]);

  console.log(`[2/6] Querying live ESPN Scoreboard ...`);
  const espnSb = await fetch('https://site.api.espn.com/apis/site/v2/sports/basketball/nba/scoreboard?dates=20261215', {
    headers: { 'User-Agent': 'Mozilla/5.0' },
  }).then((r) => r.json()).catch(() => ({ events: [] }));

  const espnEvents = (espnSb.events || []).map((e) => ({
    id: String(e.id),
    name: e.name,
    date: e.date,
    state: e.status?.type?.state,
    detail: e.status?.type?.detail || e.status?.type?.shortDetail,
    competitors: (e.competitions?.[0]?.competitors || []).map((c) => ({
      abbr: c.team?.abbreviation,
      score: c.score,
      winner: c.winner,
    })),
  }));

  console.log(`[3/6] Initializing isolated staging environment (PGlite + Auth + Server) ...`);
  const isFresh = !fs.existsSync(PG_DATA);
  const pglite = await PGlite.create(PG_DATA, { extensions: { pgcrypto } });

  if (isFresh) {
    await pglite.exec(`
      CREATE SCHEMA IF NOT EXISTS auth;
      CREATE TABLE IF NOT EXISTS auth.users(id uuid primary key);
      CREATE OR REPLACE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS 'select null::uuid';
      DO $$BEGIN CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role; EXCEPTION WHEN others THEN NULL; END$$;
    `);
    const migDir = path.join(ROOT, 'supabase/migrations');
    for (const f of fs.readdirSync(migDir).filter((x) => x.endsWith('.sql')).sort()) {
      await pglite.exec(fs.readFileSync(path.join(migDir, f), 'utf8'));
    }

    // Seed teams from canonical list
    const LOGO_ABBR = { GSW: 'GS', NOP: 'NO', NYK: 'NY', SAS: 'SA', UTA: 'UTAH', WAS: 'WSH' };
    for (const tm of NBA_TEAMS) {
      await pglite.query(
        `INSERT INTO public.teams (id, abbr, name, name_zh, short_name, short_name_zh, location, conference, division, division_zh, color, alt_color, logo_url)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) ON CONFLICT (id) DO NOTHING`,
        [tm.id, tm.abbr, tm.name, tm.name_zh, tm.short_name, tm.short_name_zh, tm.location, tm.conference, tm.division, tm.division_zh, tm.color, tm.alt_color, `/img/teams/${LOGO_ABBR[tm.abbr] || tm.abbr}.png`],
      );
    }

    // Seed games from production API for 2026-12-15
    for (const g of prodDate15.games || []) {
      if (g.id === 281 || g.id === 282) continue;
      const startTime = g.id === 224 ? '2026-12-16T04:00:00.000Z' : g.start_time;
      await pglite.query(
        `INSERT INTO public.games (id, season, season_type, game_date, start_time, home_team_id, away_team_id, state, status, status_zh, status_detail, meta)
         VALUES ($1,$2,$3,$4::date,$5,$6,$7,$8,$9,$10,$11,$12::jsonb)
         ON CONFLICT (id) DO UPDATE SET start_time=EXCLUDED.start_time, state=EXCLUDED.state`,
        [g.id, g.season, g.season_type, g.date, startTime, g.home.id, g.away.id, g.state, g.status, g.status_zh, g.status_detail, JSON.stringify(g.meta || {})],
      );
    }

    // Seed external_id_map for games and teams
    await pglite.query(`
      INSERT INTO public.external_id_map (entity_type, internal_id, source, external_id) VALUES
        ('game', 225, 'espn', '401910115'),
        ('game', 224, 'espn', '401910116'),
        ('team', 27, 'espn', '24'),
        ('team', 6, 'espn', '5'),
        ('team', 8, 'espn', '7'),
        ('team', 25, 'espn', '22')
      ON CONFLICT DO NOTHING
    `);

    // Seed players from production API (SAS, CLE, DEN, POR + active)
    const prodPlayersRes = await fetch('https://nba-v2.vercel.app/api/v1/players?limit=500').then((r) => r.json());
    const prodByName = new Map();
    for (const pl of prodPlayersRes.players || []) {
      prodByName.set(pl.name.toLowerCase(), pl.id);
      await pglite.query(
        `INSERT INTO public.players (id, name, first_name, last_name, short_name, team_id, position, position_zh, pos_group, jersey, headshot_url, salary, is_active, injury_status)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,true,$13) ON CONFLICT (id) DO NOTHING`,
        [pl.id, pl.name, pl.first_name || null, pl.last_name || null, pl.short_name || null, pl.team?.id, pl.position, pl.position_zh, pl.pos_group, pl.jersey || null, pl.headshot_url || null, pl.salary || 3_000_000, pl.injury_status || null],
      );
    }

    // Seed player external_id_map from ESPN rosters for target teams
    for (const tid of ['5', '7', '22', '24']) {
      try {
        const res = await fetch(`https://site.api.espn.com/apis/site/v2/sports/basketball/nba/teams/${tid}/roster`).then((r) => r.json());
        for (const a of res.athletes || []) {
          const pid = prodByName.get(a.displayName?.toLowerCase());
          if (pid) {
            await pglite.query(
              `INSERT INTO public.external_id_map (entity_type, internal_id, source, external_id) VALUES ('player', $1, 'espn', $2) ON CONFLICT DO NOTHING`,
              [pid, String(a.id)],
            );
          }
        }
      } catch (err) {
        console.warn(`Could not seed ESPN roster for team ${tid}:`, err.message);
      }
    }
    console.log(`Seeded isolated DB: ${prodDate15.games?.length} games, ${(prodPlayersRes.players || []).length} players + ESPN external_id_map`);
  }

  async function runSyncOnce(dbUrl) {
    const tsxBin = path.join(ROOT, 'node_modules/.bin/tsx');
    return new Promise((resolve) => {
      const proc = spawn(tsxBin, ['sync/src/sync.ts', '--provider=espn', '--games-only', `--from=${TARGET_DATE}`, `--to=${TARGET_DATE}`, '--no-agg'], {
        cwd: ROOT,
        env: { ...process.env, DATABASE_URL: dbUrl },
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      let out = '';
      proc.stdout.on('data', (d) => { out += d.toString(); });
      proc.stderr.on('data', (d) => { out += d.toString(); });
      proc.on('close', (code) => resolve({ code, out: out.trim() }));
    });
  }

  const pgPort = await getFreePort();
  const authPort = await getFreePort();
  const apiPort = await getFreePort();

  const pgServer = new PGLiteSocketServer({ db: pglite, port: pgPort, host: '127.0.0.1' });
  await pgServer.start();
  const databaseUrl = `postgres://postgres@127.0.0.1:${pgPort}/postgres`;

  const authSrv = await startAuthStub(authPort);
  const authUrl = `http://127.0.0.1:${authPort}`;

  const serverProc = spawn('npx', ['tsx', 'local/server.ts'], {
    cwd: ROOT,
    env: {
      ...process.env,
      DATABASE_URL: databaseUrl,
      TARO_APP_SUPABASE_URL: authUrl,
      TARO_APP_SUPABASE_ANON_KEY: 'e2e-local-anon-key',
      PORT: String(apiPort),
      STATIC_DIR,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  const baseUrl = `http://127.0.0.1:${apiPort}`;
  for (let i = 0; i < 40; i++) {
    try {
      const r = await fetch(`${baseUrl}/api/v1/health`);
      if (r.ok) break;
    } catch {}
    await new Promise((r) => setTimeout(r, 200));
  }

  let manifest = null;
  if (fs.existsSync(MANIFEST_PATH)) {
    try {
      manifest = JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8'));
    } catch {}
  }

  // Pre-game setup: restore from manifest if available, or create via API if first run
  if (manifest) {
    console.log(`[4/6] Ensuring pre-game room and locked lineups are restored into staging DB ...`);
    for (const u of Object.values(SYNTH_USERS)) {
      await pglite.query(
        `INSERT INTO public.users (id, nickname, friend_code) VALUES ($1, $2, $3) ON CONFLICT (id) DO UPDATE SET nickname = EXCLUDED.nickname`,
        [u.id, u.name, u.id.replace(/-/g, '').slice(0, 8).toUpperCase()],
      );
      await pglite.query(
        `INSERT INTO public.user_identities (user_id, provider, provider_uid) VALUES ($1, 'email', $2) ON CONFLICT DO NOTHING`,
        [u.id, u.email],
      );
    }
    await pglite.query(
      `INSERT INTO public.friendships (requester_id, addressee_id, status) VALUES ($1, $2, 'accepted') ON CONFLICT DO NOTHING`,
      [SYNTH_USERS.userA.id, SYNTH_USERS.userB.id],
    );
    await pglite.query(
      `INSERT INTO public.groups (id, name, invite_code, owner_id, salary_cap) VALUES ($1, $2, $3, $4, $5) ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name`,
      [manifest.room.id, manifest.room.name, manifest.room.invite_code, SYNTH_USERS.userA.id, manifest.room.salary_cap],
    );
    await pglite.query(
      `INSERT INTO public.group_members (group_id, user_id, role) VALUES ($1, $2, 'owner') ON CONFLICT DO NOTHING`,
      [manifest.room.id, SYNTH_USERS.userA.id],
    );
    await pglite.query(
      `INSERT INTO public.group_members (group_id, user_id, role) VALUES ($1, $2, 'member') ON CONFLICT DO NOTHING`,
      [manifest.room.id, SYNTH_USERS.userB.id],
    );
    const makeStoredSlots = async (slots) => {
      const stored = {};
      for (const [k, pid] of Object.entries(slots)) {
        const res = await pglite.query(`SELECT salary FROM public.players WHERE id = $1`, [pid]);
        stored[k] = { player_id: Number(pid), salary: Number(res.rows[0]?.salary) || 0 };
      }
      return stored;
    };
    const storedA = await makeStoredSlots(manifest.lineups.userA.slots);
    const storedB = await makeStoredSlots(manifest.lineups.userB.slots);
    await pglite.query(
      `INSERT INTO public.lineups (id, user_id, game_date, group_id, slots, total_salary, locked, created_at, updated_at)
       VALUES (1, $1, $2::date, $3, $4::jsonb, $5, true, $6::timestamptz, $6::timestamptz)
       ON CONFLICT (id) DO UPDATE SET slots = EXCLUDED.slots, total_salary = EXCLUDED.total_salary, locked = EXCLUDED.locked`,
      [SYNTH_USERS.userA.id, TARGET_DATE, manifest.room.id, JSON.stringify(storedA), manifest.lineups.userA.total_salary, manifest.manifest_created_at.utc],
    );
    await pglite.query(
      `INSERT INTO public.lineups (id, user_id, game_date, group_id, slots, total_salary, locked, created_at, updated_at)
       VALUES (2, $1, $2::date, $3, $4::jsonb, $5, true, $6::timestamptz, $6::timestamptz)
       ON CONFLICT (id) DO UPDATE SET slots = EXCLUDED.slots, total_salary = EXCLUDED.total_salary, locked = EXCLUDED.locked`,
      [SYNTH_USERS.userB.id, TARGET_DATE, manifest.room.id, JSON.stringify(storedB), manifest.lineups.userB.total_salary, manifest.manifest_created_at.utc],
    );
    console.log(`Pre-game state restored from manifest for room #${manifest.room.id}`);
  } else {
    console.log(`[4/6] Creating dedicated room & locking pre-game lineups before tip-off ...`);
    const meA = await apiReq(baseUrl, '/api/v1/me', { token: SYNTH_USERS.userA.token });
    const meB = await apiReq(baseUrl, '/api/v1/me', { token: SYNTH_USERS.userB.token });

    // Friends workflow
    const frReq = await apiReq(baseUrl, '/api/v1/friends/request', {
      method: 'POST',
      token: SYNTH_USERS.userA.token,
      body: { friend_code: meB.user.friend_code },
    });
    await apiReq(baseUrl, `/api/v1/friends/${frReq.friendship.id}/respond`, {
      method: 'POST',
      token: SYNTH_USERS.userB.token,
      body: { action: 'accept' },
    });

    // Create room
    const roomRes = await apiReq(baseUrl, '/api/v1/groups', {
      method: 'POST',
      token: SYNTH_USERS.userA.token,
      body: { name: '12/16 实况真赛实测房 (SAS@CLE + DEN@POR)', salary_cap: 185_000_000 },
    });
    const room = roomRes.group;
    await apiReq(baseUrl, `/api/v1/groups/${room.id}/invite-friend`, {
      method: 'POST',
      token: SYNTH_USERS.userA.token,
      body: { friend_user_id: meB.user.id },
    });

    // Lineup A (User A: Victor Wembanyama C, Julian Champagnie F1, Aaron Gordon F2, Donovan Mitchell G1, Deni Avdija G2)
    // Total salary: $116,756,910 <= $185M
    const slotsA = {
      C: 191,   // Victor Wembanyama (SAS, Game 1)
      F1: 180,  // Julian Champagnie (SAS, Game 1)
      F2: 53,   // Aaron Gordon (DEN, Game 2)
      G1: 299,  // Donovan Mitchell (CLE, Game 1)
      G2: 265,  // Deni Avdija (POR, Game 2)
    };

    // Lineup B (User B: Jarrett Allen C, Evan Mobley F1, Cameron Johnson F2, Devin Vassell G1, Christian Braun G2)
    // Total salary: $149,719,902 <= $185M
    const slotsB = {
      C: 303,   // Jarrett Allen (CLE, Game 1)
      F1: 310,  // Evan Mobley (CLE, Game 1)
      F2: 39,   // Cameron Johnson (DEN, Game 2)
      G1: 179,  // Devin Vassell (SAS, Game 1)
      G2: 50,   // Christian Braun (DEN, Game 2)
    };

    const lockA = await apiReq(baseUrl, '/api/v1/lineups', {
      method: 'PUT',
      token: SYNTH_USERS.userA.token,
      body: { date: TARGET_DATE, group_id: room.id, slots: slotsA, locked: true },
    });
    const lockB = await apiReq(baseUrl, '/api/v1/lineups', {
      method: 'PUT',
      token: SYNTH_USERS.userB.token,
      body: { date: TARGET_DATE, group_id: room.id, slots: slotsB, locked: true },
    });

    const preMatchup = await apiReq(baseUrl, `/api/v1/matchups?date=${TARGET_DATE}&group_id=${room.id}`, {
      token: SYNTH_USERS.userA.token,
    });

    manifest = {
      manifest_created_at: nowInfo(),
      environment: 'ISOLATED_STAGING (PGlite : ' + pgPort + ', AuthStub, Local API, zero prod DB writes)',
      contest_date: TARGET_DATE,
      control_date: CONTROL_DATE,
      target_games: [
        { id: 225, matchup: 'SAS @ CLE', start_time_utc: '2026-12-16T01:00:00.000Z', role: 'early_target' },
        { id: 224, matchup: 'DEN @ POR', start_time_utc: '2026-12-16T04:00:00.000Z', role: 'late_target' },
      ],
      control_games_count: (prodDate16.games || []).length,
      room: {
        id: room.id,
        name: room.name,
        invite_code: room.invite_code,
        salary_cap: 185_000_000,
      },
      lineups: {
        userA: {
          nickname: SYNTH_USERS.userA.name,
          slots: slotsA,
          total_salary: 116756910,
          locked: lockA.ok,
          provisional_status: preMatchup.settlement_status,
        },
        userB: {
          nickname: SYNTH_USERS.userB.name,
          slots: slotsB,
          total_salary: 149719902,
          locked: lockB.ok,
          provisional_status: preMatchup.settlement_status,
        },
      },
      pre_game_verification: {
        settlement_status: preMatchup.settlement_status,
        is_final: preMatchup.is_final,
        entries_count: preMatchup.entries.length,
      },
    };
    fs.writeFileSync(MANIFEST_PATH, JSON.stringify(manifest, null, 2));
    console.log(`Manifest created: ${MANIFEST_PATH}`);
  }

  console.log(`[4.5/6] Checking live games & syncing ESPN box scores if in progress ...`);
  await pglite.query(`DELETE FROM public.games WHERE id IN (281, 282)`);
  const syncRes = await runSyncOnce(databaseUrl);
  console.log(`Sync status: code=${syncRes.code}\nOutput:\n${syncRes.out}`);

  console.log(`[5/6] Launching Playwright Chromium for H5 mobile verification ...`);
  const browser = await chromium.launch({
    executablePath: '/usr/bin/google-chrome',
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage', '--disable-gpu'],
  });
  const routeAuth = async (ctx) => {
    await ctx.route('https://mskiqxypbmgcgxhziqjh.supabase.co/**', async (route) => {
      if (route.request().method() === 'OPTIONS') {
        await route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'GET,POST,PUT,DELETE,OPTIONS' } });
        return;
      }
      const targetUrl = route.request().url().replace('https://mskiqxypbmgcgxhziqjh.supabase.co', authUrl);
      const res = await fetch(targetUrl, {
        method: route.request().method(),
        headers: route.request().headers(),
        body: route.request().postData() || undefined,
      });
      const body = await res.text();
      await route.fulfill({ status: res.status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body });
    });
  };

  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    locale: 'zh-CN',
    deviceScaleFactor: 2,
    userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148',
  });
  await routeAuth(context);
  const page = await context.newPage();

  // Authentic UI login via login page
  await page.goto(`${baseUrl}/#/pages/login/index`, { waitUntil: 'networkidle' });
  const emailInput = page.locator('input[placeholder*="邮箱"], input[placeholder*="Email"]').first();
  await emailInput.waitFor({ timeout: 10000 });
  await emailInput.fill(SYNTH_USERS.userA.email);
  const pwdInput = page.locator('input[placeholder*="密码"], input[placeholder*="Password"]').first();
  await pwdInput.fill(SYNTH_USERS.userA.password);
  await page.getByText(/邮箱登录|Sign in$/).last().click();
  await page.waitForTimeout(1500);

  // Set session key and active group id directly into localStorage as well
  await page.evaluate(({ user, token, roomId }) => {
    const session = {
      access_token: token,
      token_type: 'bearer',
      user: { id: user.id, email: user.email, name: user.name, full_name: user.name },
    };
    localStorage.setItem('supabase:session:v1', JSON.stringify({ data: session }));
    localStorage.setItem('nba_auth_token', JSON.stringify({ data: token }));
    localStorage.setItem('nba_active_group_id', JSON.stringify({ data: String(roomId) }));
  }, { user: SYNTH_USERS.userA, token: SYNTH_USERS.userA.token, roomId: manifest.room.id });

  // Navigate to Daily 5 lineup page
  const lineupUrl = `${baseUrl}/#/pages/lineup/index?roomId=${manifest.room.id}&gameDate=${TARGET_DATE}`;
  await page.goto(lineupUrl, { waitUntil: 'networkidle' });
  await page.waitForTimeout(1500);

  // Fetch current matchup & history state
  const mu = await apiReq(baseUrl, `/api/v1/matchups?date=${TARGET_DATE}&group_id=${manifest.room.id}`, {
    token: SYNTH_USERS.userA.token,
  });
  const histA = await apiReq(baseUrl, '/api/v1/history', { token: SYNTH_USERS.userA.token });
  const histB = await apiReq(baseUrl, '/api/v1/history', { token: SYNTH_USERS.userB.token });

  // Read current line counts in timeline to determine round number
  let roundNum = 1;
  if (fs.existsSync(TIMELINE_PATH)) {
    const lines = fs.readFileSync(TIMELINE_PATH, 'utf8').trim().split('\n').filter(Boolean);
    roundNum = lines.length + 1;
  }
  const roundStr = String(roundNum).padStart(2, '0');
  const phase = mu.is_final ? 'final' : (mu.settlement_status === 'live' ? 'live' : (mu.settlement_status === 'missing_stats' ? 'missing-stats' : 'pregame'));
  const screenshotFile = `round-${roundStr}-${phase}-daily5-390px.png`;
  const screenshotPath = path.join(LIVE_DOCS_DIR, screenshotFile);
  await page.screenshot({ path: screenshotPath, fullPage: true });
  console.log(`Captured screenshot (${phase} daily5): ${screenshotPath}`);

  // Also capture room leaderboard view
  const roomUrl = `${baseUrl}/#/pages/room/index?id=${manifest.room.id}&date=${TARGET_DATE}`;
  await page.goto(roomUrl, { waitUntil: 'networkidle' });
  await page.waitForTimeout(1000);
  const roomScreenshotFile = `round-${roundStr}-${phase}-room-390px.png`;
  const roomScreenshotPath = path.join(LIVE_DOCS_DIR, roomScreenshotFile);
  await page.screenshot({ path: roomScreenshotPath, fullPage: true });
  console.log(`Captured screenshot (${phase} room): ${roomScreenshotPath}`);

  await browser.close();

  console.log(`[6/6] Logging timeline record ...`);
  const timelineEntry = {
    round: roundNum,
    time: nowInfo(),
    target_date: TARGET_DATE,
    control_date: CONTROL_DATE,
    production_games: {
      date_2026_12_15: (prodDate15.games || []).map((g) => ({
        id: g.id,
        matchup: `${g.away.abbr} @ ${g.home.abbr}`,
        state: g.state,
        status: g.status,
        stats_count: g.stats_count,
        start_time: g.start_time,
      })),
      date_2026_12_16_count: (prodDate16.games || []).length,
      date_2026_12_16_sample: (prodDate16.games || []).slice(0, 3).map((g) => ({
        id: g.id,
        matchup: `${g.away.abbr} @ ${g.home.abbr}`,
        state: g.state,
        stats_count: g.stats_count,
      })),
    },
    espn_live_scoreboard: espnEvents,
    isolated_matchup_state: {
      room_id: manifest.room.id,
      settlement_status: mu.settlement_status,
      is_final: mu.is_final,
      entries: (mu.entries || []).map((e) => ({
        user_id: e.user_id,
        nickname: e.nickname,
        score: e.score,
        rank: e.rank,
        provisional_rank: e.provisional_rank,
      })),
    },
    isolated_history: {
      userA: histA.records?.[0] || null,
      userB: histB.records?.[0] || null,
    },
    screenshots: {
      daily5: `docs/e2e/live-2026-12-16/${screenshotFile}`,
      room: `docs/e2e/live-2026-12-16/${roomScreenshotFile}`,
    },
  };

  fs.appendFileSync(TIMELINE_PATH, JSON.stringify(timelineEntry) + '\n');
  console.log(`Appended to timeline: ${TIMELINE_PATH}`);

  // Cleanup servers
  serverProc.kill('SIGTERM');
  authSrv.close();
  await pgServer.stop();
  await pglite.close();

  return {
    roundNum,
    manifest,
    timelineEntry,
    isComplete: mu.is_final === true,
  };
}

runRound()
  .then((res) => {
    console.log(`ROUND COMPLETE: Round ${res.roundNum}, isComplete=${res.isComplete}`);
    process.exit(0);
  })
  .catch((err) => {
    console.error(`ROUND ERROR:`, err);
    process.exit(1);
  });
