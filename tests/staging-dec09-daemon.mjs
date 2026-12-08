// Persistent Isolated Pre-Game Staging Environment & Tomorrow's 15-Min Auto-Sync Runner
// Target slate (verified against official ESPN & Hupu schedules):
//   - Game 1: BOS @ ATL (ESPN 401937079 / Hupu 170154), ET 2026-12-08 19:00 EST / JST 2026-12-09 09:00 JST (UTC 2026-12-09T00:00Z)
//   - Game 2: SAS @ MEM (ESPN 401937080 / Hupu 170155), ET 2026-12-08 21:30 EST / JST 2026-12-09 11:30 JST (UTC 2026-12-09T02:30Z)
//   - Contest game_date (US/Eastern): 2026-12-08
// Strictly ISOLATED: uses persistent local PGlite DB + local Auth stub + local API/H5 server on :8897/:8898.
// ZERO production writes, ZERO real user accounts, ZERO deadline bypass.
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { spawn } from 'node:child_process';
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import { PGLiteSocketServer } from '@electric-sql/pglite-socket';
import { NBA_TEAMS, POSITION_ZH, posGroup } from '../sync/src/i18n-teams.ts';
import { EspnProvider } from '../sync/src/providers/espn.ts';

const ROOT = path.resolve(import.meta.dirname, '..');
const STAGING_DIR = process.env.STAGING_DIR || '/home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/7e32d78f-a53f-4bab-bffc-ce31720cf2b7/staging_dec09';
const PG_DIR = path.join(STAGING_DIR, 'pgdata');
const MANIFEST_PATH = path.join(STAGING_DIR, 'pregame_manifest.json');
const TIMELINE_PATH = path.join(STAGING_DIR, 'settlement_timeline.jsonl');
const STATIC_DIR = path.join(ROOT, 'app/dist/h5');

const PG_PORT = 5444;
const AUTH_PORT = 8898;
const API_PORT = 8897;
const GAME_DATE_ET = '2026-12-08';

const USERS = {
  friendA: {
    id: 'aaaa1111-1208-4000-8000-000000000001',
    email: 'staging-friend-a@isolated.local',
    password: 'StagingPassword123!',
    name: 'TestFriendA',
    token: 'staging-token-friend-a',
  },
  friendB: {
    id: 'bbbb2222-1208-4000-8000-000000000002',
    email: 'staging-friend-b@isolated.local',
    password: 'StagingPassword123!',
    name: 'TestFriendB',
    token: 'staging-token-friend-b',
  },
};

function nowFmt() {
  const d = new Date();
  const jst = new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Asia/Tokyo',
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit',
    hour12: false,
  }).format(d);
  return { jst: `${jst} JST`, utc: d.toISOString() };
}

function startAuthStub(port) {
  const byToken = new Map();
  const byEmail = new Map();
  for (const u of Object.values(USERS)) {
    const userObj = { id: u.id, email: u.email, user_metadata: { full_name: u.name, name: u.name }, app_metadata: { provider: 'email' } };
    byToken.set(u.token, userObj);
    byEmail.set(u.email, { ...u, userObj });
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
        let body = {};
        try { body = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch {}
        const rec = byEmail.get(String(body.email || '').trim().toLowerCase());
        if (!rec || rec.password !== body.password) return res.writeHead(400, cors).end(JSON.stringify({ error: 'invalid_grant' }));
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
    headers: { 'content-type': 'application/json', ...(opts.token ? { Authorization: `Bearer ${opts.token}` } : {}) },
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
  });
  const data = await res.json();
  if (!res.ok) throw new Error(`API ${opts.method || 'GET'} ${p} -> ${res.status}: ${JSON.stringify(data)}`);
  return data;
}

async function seedRealPreGameSlate(pglite) {
  // 1. Seed 30 NBA teams
  const LOGO_ABBR = { GSW: 'GS', NOP: 'NO', NYK: 'NY', SAS: 'SA', UTA: 'UTAH', WAS: 'WSH' };
  for (const tm of NBA_TEAMS) {
    await pglite.query(
      `INSERT INTO public.teams (id, abbr, name, name_zh, short_name, short_name_zh, location, conference, division, division_zh, color, alt_color, logo_url)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) ON CONFLICT (id) DO NOTHING`,
      [tm.id, tm.abbr, tm.name, tm.name_zh, tm.short_name, tm.short_name_zh, tm.location, tm.conference, tm.division, tm.division_zh, tm.color, tm.alt_color, `/img/teams/${LOGO_ABBR[tm.abbr] || tm.abbr}.png`],
    );
  }

  // 2. Fetch official ESPN games for ET 2026-12-08 (BOS@ATL & SAS@MEM)
  const espn = new EspnProvider();
  const games = await espn.fetchGames(GAME_DATE_ET, GAME_DATE_ET);
  if (games.length < 2) throw new Error(`Expected 2 official games on ${GAME_DATE_ET}, got ${games.length}`);
  for (const g of games) {
    if (g.state !== 'pre') throw new Error(`Game ${g.awayAbbr}@${g.homeAbbr} is already ${g.state}; refusing to bypass tip-off deadline`);
  }

  const teamByAbbr = new Map(NBA_TEAMS.map((t) => [t.abbr, t]));
  const gameRecords = [];
  let nextGameId = 1;
  for (const g of games) {
    const home = teamByAbbr.get(g.homeAbbr);
    const away = teamByAbbr.get(g.awayAbbr);
    const gid = nextGameId++;
    await pglite.query(
      `INSERT INTO public.external_id_map (entity_type, internal_id, source, external_id) VALUES ('game', $1, 'espn', $2) ON CONFLICT DO NOTHING`,
      [gid, g.externalId],
    );
    await pglite.query(
      `INSERT INTO public.games (id, season, season_type, game_date, start_time, home_team_id, away_team_id, state, status, status_zh, status_detail, meta)
       VALUES ($1,$2,$3,$4::date,$5,$6,$7,'pre','scheduled','未开始',$8,$9::jsonb)
       ON CONFLICT (id) DO UPDATE SET start_time=EXCLUDED.start_time, state=EXCLUDED.state`,
      [gid, g.season, g.seasonType, g.gameDate, g.startTime, home.id, away.id, g.statusDetail || null, JSON.stringify({ espn_event_id: g.externalId, box_status: 'scheduled' })],
    );
    gameRecords.push({ internal_id: gid, espn_id: g.externalId, matchup: `${g.awayAbbr} @ ${g.homeAbbr}`, game_date_et: g.gameDate, start_time_utc: g.startTime });
  }

  // 3. Fetch real official ESPN rosters & salaries for the 4 playing teams (ATL=1, BOS=2, SAS=24, MEM=29 on ESPN)
  const roster = await espn.fetchRosterForTeams(['1', '2', '24', '29']);
  // Also fetch official ESPN injury list to avoid picking Out players!
  const outNames = new Set();
  try {
    const injRes = await fetch('https://site.api.espn.com/apis/site/v2/sports/basketball/nba/injuries', { headers: { 'User-Agent': 'Mozilla/5.0' } });
    if (injRes.ok) {
      const injJson = await injRes.json();
      for (const tb of injJson.injuries || []) {
        for (const it of tb.injuries || []) {
          if (/out/i.test(String(it.status || ''))) outNames.add(String(it.athlete?.displayName || '').toLowerCase());
        }
      }
    }
  } catch {}

  let nextPid = 1001;
  const seededPlayers = [];
  for (const pl of roster) {
    const tm = teamByAbbr.get(pl.teamAbbr || '');
    if (!tm || !pl.name) continue;
    const pid = nextPid++;
    const isOut = outNames.has(pl.name.toLowerCase());
    await pglite.query(
      `INSERT INTO public.external_id_map (entity_type, internal_id, source, external_id) VALUES ('player', $1, 'espn', $2) ON CONFLICT DO NOTHING`,
      [pid, pl.externalId],
    );
    await pglite.query(
      `INSERT INTO public.players (id, name, first_name, last_name, short_name, team_id, position, position_zh, pos_group, jersey, headshot_url, salary, is_active, injury_status)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,true,$13) ON CONFLICT (id) DO NOTHING`,
      [pid, pl.name, pl.firstName || null, pl.lastName || null, pl.shortName || null, tm.id, pl.position || null, pl.position ? (POSITION_ZH[pl.position] || null) : null, posGroup(pl.position), pl.jersey || null, pl.headshotUrl || null, pl.salary || 3_000_000, isOut ? 'Out' : null],
    );
    seededPlayers.push({ id: pid, espn_id: pl.externalId, name: pl.name, team: tm.abbr, position: pl.position || '', pos_group: posGroup(pl.position), salary: pl.salary || 3_000_000, isOut });
  }

  await pglite.query(`INSERT INTO public.sync_runs (source, job_type, scope, status, items_synced, finished_at) VALUES ('espn', 'pregame_seed', $1, 'ok', $2, now())`, [GAME_DATE_ET, seededPlayers.length + gameRecords.length]);
  return { gameRecords, seededPlayers };
}

function pickCrossTwoGameLineup(pool, excludeIds, cap = 185_000_000) {
  // Pick 5 healthy players (C, F1, F2, G1, G2) covering BOTH Game 1 (BOS/ATL) and Game 2 (SAS/MEM), under cap!
  const avail = pool.filter((p) => !p.isOut && !excludeIds.has(p.id) && p.salary > 0).sort((a, b) => b.salary - a.salary);
  const g1Teams = new Set(['BOS', 'ATL']);
  const g2Teams = new Set(['SAS', 'MEM']);
  const pickOne = (grp, teamSet, maxSal, taken) =>
    avail.find((p) => !taken.has(p.id) && p.pos_group === grp && teamSet.has(p.team) && p.salary <= maxSal)
    || avail.find((p) => !taken.has(p.id) && teamSet.has(p.team) && p.salary <= maxSal);

  const taken = new Set();
  const slots = {};
  let remain = cap;
  // Allocate: C from Game 2, F1 from Game 1, F2 from Game 2, G1 from Game 1, G2 from Game 2 (balanced across both games!)
  const plan = [
    ['C', 'C', g2Teams],
    ['F1', 'F', g1Teams],
    ['F2', 'F', g2Teams],
    ['G1', 'G', g1Teams],
    ['G2', 'G', g2Teams],
  ];
  for (let i = 0; i < plan.length; i++) {
    const [slotKey, grp, tSet] = plan[i];
    const reserve = (plan.length - 1 - i) * 5_000_000;
    const p = pickOne(grp, tSet, Math.max(5_000_000, remain - reserve), taken);
    if (!p) throw new Error(`Could not fill slot ${slotKey} under remaining cap $${(remain / 1e6).toFixed(1)}M`);
    slots[slotKey] = p;
    taken.add(p.id);
    remain -= p.salary;
  }
  return slots;
}

async function runSyncOnce(databaseUrl) {
  return new Promise((resolve) => {
    const proc = spawn('npx', ['tsx', 'sync/src/sync.ts', '--provider=espn', '--games-only', `--from=${GAME_DATE_ET}`, `--to=${GAME_DATE_ET}`, '--no-agg'], {
      cwd: ROOT,
      env: { ...process.env, DATABASE_URL: databaseUrl },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let out = '';
    proc.stdout.on('data', (d) => { out += d.toString(); });
    proc.stderr.on('data', (d) => { out += d.toString(); });
    proc.on('close', (code) => resolve({ code, out: out.trim() }));
  });
}

async function main() {
  fs.mkdirSync(STAGING_DIR, { recursive: true });
  const fresh = !fs.existsSync(PG_DIR);
  const pglite = await PGlite.create(PG_DIR, { extensions: { pgcrypto } });

  if (fresh) {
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
  }

  let seedInfo = null;
  if (fresh) {
    seedInfo = await seedRealPreGameSlate(pglite);
  }

  const pgServer = new PGLiteSocketServer({ db: pglite, port: PG_PORT, host: '127.0.0.1' });
  await pgServer.start();
  const databaseUrl = `postgres://postgres@127.0.0.1:${PG_PORT}/postgres`;

  await startAuthStub(AUTH_PORT);
  const authUrl = `http://127.0.0.1:${AUTH_PORT}`;

  const apiProc = spawn('npx', ['tsx', 'local/server.ts'], {
    cwd: ROOT,
    env: {
      ...process.env,
      DATABASE_URL: databaseUrl,
      TARO_APP_SUPABASE_URL: authUrl,
      TARO_APP_SUPABASE_ANON_KEY: 'e2e-local-anon-key',
      PORT: String(API_PORT),
      ...(fs.existsSync(path.join(STATIC_DIR, 'index.html')) ? { STATIC_DIR } : {}),
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  const baseUrl = `http://127.0.0.1:${API_PORT}`;
  for (let i = 0; i < 60; i++) {
    try { const r = await fetch(`${baseUrl}/api/v1/health`); if (r.ok) break; } catch {}
    await new Promise((r) => setTimeout(r, 250));
  }

  // If fresh, complete Friend A + Friend B friend-add -> room invite -> cross-2-game lineup lock BEFORE tip-off!
  if (fresh && seedInfo) {
    const meA = await apiReq(baseUrl, '/api/v1/me', { token: USERS.friendA.token });
    const meB = await apiReq(baseUrl, '/api/v1/me', { token: USERS.friendB.token });

    // Friend flow: A requests B -> B accepts
    const frReq = await apiReq(baseUrl, '/api/v1/friends/request', { method: 'POST', token: USERS.friendA.token, body: { friend_code: meB.user.friend_code } });
    await apiReq(baseUrl, `/api/v1/friends/${frReq.friendship.id}/respond`, { method: 'POST', token: USERS.friendB.token, body: { action: 'accept' } });

    // Room creation & direct friend invite
    const roomRes = await apiReq(baseUrl, '/api/v1/groups', {
      method: 'POST',
      token: USERS.friendA.token,
      body: { name: '12/09 JST 双场实测房 (BOS@ATL + SAS@MEM)', salary_cap: 185_000_000 },
    });
    const room = roomRes.group;
    await apiReq(baseUrl, `/api/v1/groups/${room.id}/invite-friend`, {
      method: 'POST',
      token: USERS.friendA.token,
      body: { friend_user_id: meB.user.id },
    });

    // Pick 2 distinct non-overlapping 5-player lineups covering BOTH BOS@ATL and SAS@MEM under $185M
    const slotsA = pickCrossTwoGameLineup(seedInfo.seededPlayers, new Set(), 185_000_000);
    const excludeA = new Set(Object.values(slotsA).map((p) => p.id));
    const slotsB = pickCrossTwoGameLineup(seedInfo.seededPlayers, excludeA, 185_000_000);

    const slotIdsOf = (s) => Object.fromEntries(Object.entries(s).map(([k, p]) => [k, p.id]));
    const lockTimeA = nowFmt();
    await apiReq(baseUrl, '/api/v1/lineups', {
      method: 'PUT',
      token: USERS.friendA.token,
      body: { date: GAME_DATE_ET, group_id: room.id, slots: slotIdsOf(slotsA), locked: true },
    });
    const lockTimeB = nowFmt();
    await apiReq(baseUrl, '/api/v1/lineups', {
      method: 'PUT',
      token: USERS.friendB.token,
      body: { date: GAME_DATE_ET, group_id: room.id, slots: slotIdsOf(slotsB), locked: true },
    });

    const preMu = await apiReq(baseUrl, `/api/v1/matchups?date=${GAME_DATE_ET}&group_id=${room.id}`, { token: USERS.friendA.token });

    const fmtLineup = (s) => Object.fromEntries(Object.entries(s).map(([k, p]) => [k, { id: p.id, espn_id: p.espn_id, name: p.name, team: p.team, position: p.position, salary: p.salary }]));
    const manifest = {
      created_at: nowFmt(),
      environment: 'ISOLATED_CLOUD_VM_STAGING (NOT production, synthetic users only)',
      contest_date_et: GAME_DATE_ET,
      target_games: seedInfo.gameRecords,
      room: {
        id: room.id,
        name: room.name,
        invite_code: room.invite_code,
        salary_cap: Number(room.salary_cap),
      },
      friends: {
        friendA: { nickname: meA.user.nickname, friend_code: meA.user.friend_code, locked_at: lockTimeA, total_salary: Object.values(slotsA).reduce((s, p) => s + p.salary, 0), lineup: fmtLineup(slotsA) },
        friendB: { nickname: meB.user.nickname, friend_code: meB.user.friend_code, locked_at: lockTimeB, total_salary: Object.values(slotsB).reduce((s, p) => s + p.salary, 0), lineup: fmtLineup(slotsB) },
      },
      pre_game_verification: {
        settlement_status: preMu.settlement_status,
        entries_count: preMu.entries.length,
        members_count: preMu.members.length,
      },
      isolated_review_endpoints: {
        h5_matchups: `${baseUrl}/#/pages/matchups/index`,
        api_games: `${baseUrl}/api/v1/games?date=${GAME_DATE_ET}`,
        api_matchups: `${baseUrl}/api/v1/matchups?date=${GAME_DATE_ET}&group_id=${room.id}`,
        api_history: `${baseUrl}/api/v1/history`,
      },
    };
    fs.writeFileSync(MANIFEST_PATH, JSON.stringify(manifest, null, 2));
    console.log('STAGING_DEC09_READY', JSON.stringify({ room_id: room.id, invite_code: room.invite_code, manifest: MANIFEST_PATH }));
  }

  // Keep daemon alive and run automated 15-min isolated sync starting from JST 2026-12-09 09:00 (= UTC 2026-12-09T00:00:00Z)
  const manifest = JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8'));
  const startUtcMs = Date.parse('2026-12-09T00:00:00Z');
  const stopUtcMs = Date.parse('2026-12-09T08:00:00Z'); // JST 17:00 safety stop

  async function pollOnce() {
    const now = Date.now();
    if (now < startUtcMs - 60_000) return; // before tip-off, stay idle
    if (now > stopUtcMs) process.exit(0);

    const syncRes = await runSyncOnce(databaseUrl);
    const games = await apiReq(baseUrl, `/api/v1/games?date=${GAME_DATE_ET}`);
    const mu = await apiReq(baseUrl, `/api/v1/matchups?date=${GAME_DATE_ET}&group_id=${manifest.room.id}`, { token: USERS.friendA.token });
    const histA = await apiReq(baseUrl, '/api/v1/history', { token: USERS.friendA.token });
    const histB = await apiReq(baseUrl, '/api/v1/history', { token: USERS.friendB.token });

    const entry = {
      ...nowFmt(),
      sync_exit: syncRes.code,
      sync_log: syncRes.out.slice(-240),
      games: (games.games || []).map((g) => ({ id: g.id, away: `${g.away.abbr} ${g.away.score}`, home: `${g.home.abbr} ${g.home.score}`, state: g.state, box_status: g.box_status })),
      settlement_status: mu.settlement_status,
      is_final: mu.is_final,
      leaderboard: mu.entries.map((e) => ({ nickname: e.nickname, score: e.score, rank: e.rank, provisional_rank: e.provisional_rank })),
      history_a: histA.records?.[0] ? { status: histA.records[0].status, score: histA.records[0].score, rank: histA.records[0].rank, settled_at: histA.records[0].settled_at } : null,
      history_b: histB.records?.[0] ? { status: histB.records[0].status, score: histB.records[0].score, rank: histB.records[0].rank, settled_at: histB.records[0].settled_at } : null,
    };
    fs.appendFileSync(TIMELINE_PATH, JSON.stringify(entry) + '\n');
  }

  // Schedule 15-min ticks aligned to :00/:15/:30/:45
  const scheduleNext = () => {
    const interval = 15 * 60 * 1000;
    const wait = Math.max(5000, Math.ceil((Date.now() + 2000) / interval) * interval - Date.now());
    setTimeout(async () => {
      try { await pollOnce(); } catch (e) { fs.appendFileSync(TIMELINE_PATH, JSON.stringify({ ...nowFmt(), error: String(e?.message || e) }) + '\n'); }
      scheduleNext();
    }, wait);
  };
  scheduleNext();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
