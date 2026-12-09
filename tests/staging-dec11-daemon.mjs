// Persistent Isolated Pre-Game Staging Environment & Automated 15-Min Scheduler for JST 2026-12-11 (ET 2026-12-10)
// Target staggered official games (verified via NBA.com scheduleLeagueV2_1.json & ESPN scoreboard):
//   - Game 1 (Early): NYK @ CHA (NBA 0022601216 / ESPN 401937107), 2026-12-11 09:00 JST (2026-12-11T00:00:00Z)
//   - Game 2 (Late):  OKC @ PHX (NBA 0022601222 / ESPN 401937113), 2026-12-11 11:00 JST (2026-12-11T02:00:00Z)
//   - Control (Unselected on same slate): all remaining 11 official games on ET 2026-12-10 incl. HOU @ LAC (12:30 JST)
// Strictly ISOLATED: persistent local PGlite (:5445) + Auth stub (:8908) + API/H5 server (:8907).
// ZERO production writes, ZERO real user accounts, ZERO deadline bypass, sanitized logs (no tokens/PII).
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
const STAGING_DIR = process.env.STAGING_DIR || '/home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/7e32d78f-a53f-4bab-bffc-ce31720cf2b7/staging_dec11';
const PG_DIR = path.join(STAGING_DIR, 'pgdata');
const MANIFEST_PATH = path.join(STAGING_DIR, 'pregame_manifest.json');
const TIMELINE_PATH = path.join(STAGING_DIR, 'settlement_timeline.jsonl');
const REPO_LOG_PATH = path.join(ROOT, 'docs/e2e/dec11-heartbeat-and-polls.jsonl');
const STATIC_DIR = path.join(ROOT, 'app/dist/h5');

const PG_PORT = 5445;
const AUTH_PORT = 8908;
const API_PORT = 8907;
const GAME_DATE_ET = '2026-12-10';
const TARGET_GAME1_TEAMS = new Set(['NYK', 'CHA']); // 09:00 JST
const TARGET_GAME2_TEAMS = new Set(['OKC', 'PHX']); // 11:00 JST

const USERS = {
  friendA: {
    id: 'aaaa1111-1210-4000-8000-000000000001',
    email: 'staging-dec11-a@isolated.local',
    password: 'StagingPassword123!',
    name: 'SynthFriendA',
    token: 'staging-dec11-token-a',
  },
  friendB: {
    id: 'bbbb2222-1210-4000-8000-000000000002',
    email: 'staging-dec11-b@isolated.local',
    password: 'StagingPassword123!',
    name: 'SynthFriendB',
    token: 'staging-dec11-token-b',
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

function appendTimeline(obj) {
  const line = JSON.stringify(obj) + '\n';
  fs.appendFileSync(TIMELINE_PATH, line);
  fs.mkdirSync(path.dirname(REPO_LOG_PATH), { recursive: true });
  fs.appendFileSync(REPO_LOG_PATH, line);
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

const ESPN_ABBR_NORM = { GS: 'GSW', NO: 'NOP', NY: 'NYK', SA: 'SAS', UTAH: 'UTA', WSH: 'WAS' };
function normAbbr(a) {
  const s = String(a || '').toUpperCase();
  return ESPN_ABBR_NORM[s] || s;
}

async function seedRealPreGameSlate(pglite) {
  const LOGO_ABBR = { GSW: 'GS', NOP: 'NO', NYK: 'NY', SAS: 'SA', UTA: 'UTAH', WAS: 'WSH' };
  for (const tm of NBA_TEAMS) {
    await pglite.query(
      `INSERT INTO public.teams (id, abbr, name, name_zh, short_name, short_name_zh, location, conference, division, division_zh, color, alt_color, logo_url)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) ON CONFLICT (id) DO NOTHING`,
      [tm.id, tm.abbr, tm.name, tm.name_zh, tm.short_name, tm.short_name_zh, tm.location, tm.conference, tm.division, tm.division_zh, tm.color, tm.alt_color, `/img/teams/${LOGO_ABBR[tm.abbr] || tm.abbr}.png`],
    );
  }

  // Fetch official ESPN scoreboard for ET 2026-12-10 to get all 13 games + ESPN team IDs for our 4 target teams
  const sbRes = await fetch(`https://site.api.espn.com/apis/site/v2/sports/basketball/nba/scoreboard?dates=20261210`, { headers: { 'User-Agent': 'Mozilla/5.0' } });
  const sbJson = await sbRes.json();
  const espnTeamIds = new Set();
  for (const ev of sbJson.events || []) {
    for (const c of ev.competitions?.[0]?.competitors || []) {
      const ab = normAbbr(c.team?.abbreviation);
      if (TARGET_GAME1_TEAMS.has(ab) || TARGET_GAME2_TEAMS.has(ab)) {
        if (c.team?.id) espnTeamIds.add(String(c.team.id));
      }
    }
  }

  const espn = new EspnProvider();
  const games = await espn.fetchGames(GAME_DATE_ET, GAME_DATE_ET);
  if (games.length < 2) throw new Error(`Expected >= 2 official games on ${GAME_DATE_ET}, got ${games.length}`);
  for (const g of games) {
    if (g.state !== 'pre') throw new Error(`Game ${g.awayAbbr}@${g.homeAbbr} is already ${g.state}; refusing to bypass tip-off deadline`);
  }

  const teamByAbbr = new Map(NBA_TEAMS.map((t) => [t.abbr, t]));
  const gameRecords = [];
  let nextGameId = 1;
  for (const g of games) {
    const home = teamByAbbr.get(g.homeAbbr);
    const away = teamByAbbr.get(g.awayAbbr);
    if (!home || !away) continue;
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
    const role = (TARGET_GAME1_TEAMS.has(g.homeAbbr) && TARGET_GAME1_TEAMS.has(g.awayAbbr))
      ? 'target_early_0900_jst'
      : (TARGET_GAME2_TEAMS.has(g.homeAbbr) && TARGET_GAME2_TEAMS.has(g.awayAbbr))
        ? 'target_late_1100_jst'
        : 'unselected_control';
    gameRecords.push({
      internal_id: gid,
      espn_id: g.externalId,
      matchup: `${g.awayAbbr} @ ${g.homeAbbr}`,
      role,
      game_date_et: g.gameDate,
      start_time_utc: g.startTime,
      start_time_jst: new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Tokyo', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false }).format(new Date(g.startTime)) + ' JST',
    });
  }

  // Fetch real ESPN rosters & salaries for the 4 target teams (NYK, CHA, OKC, PHX)
  const roster = await espn.fetchRosterForTeams(Array.from(espnTeamIds));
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

  let nextPid = 2001;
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

function fitsSlot(player, base) {
  const pos = String(player.position || '').toUpperCase();
  const grp = String(player.pos_group || '').toUpperCase();
  return pos.includes(base) || grp === base;
}

function pickCrossTwoGameLineup(pool, excludeIds, cap = 185_000_000) {
  // Strictly position-valid & under salary cap, spanning BOTH Game 1 (NYK/CHA 09:00 JST) & Game 2 (OKC/PHX 11:00 JST)
  const avail = pool.filter((p) => !p.isOut && !excludeIds.has(p.id) && p.salary > 0).sort((a, b) => b.salary - a.salary);
  const plan = [
    ['C', 'C', TARGET_GAME1_TEAMS],
    ['F1', 'F', TARGET_GAME1_TEAMS],
    ['F2', 'F', TARGET_GAME2_TEAMS],
    ['G1', 'G', TARGET_GAME1_TEAMS],
    ['G2', 'G', TARGET_GAME2_TEAMS],
  ];
  const taken = new Set();
  const slots = {};
  let remain = cap;
  for (let i = 0; i < plan.length; i++) {
    const [slotKey, base, teamSet] = plan[i];
    const reserve = (plan.length - 1 - i) * 6_000_000;
    const maxSal = Math.max(6_000_000, remain - reserve);
    const p = avail.find((x) => !taken.has(x.id) && fitsSlot(x, base) && teamSet.has(x.team) && x.salary <= maxSal)
      || avail.filter((x) => !taken.has(x.id) && fitsSlot(x, base) && teamSet.has(x.team)).sort((a, b) => a.salary - b.salary)[0];
    if (!p) throw new Error(`Could not fill slot ${slotKey} (${base}) from ${Array.from(teamSet).join('/')}`);
    slots[slotKey] = p;
    taken.add(p.id);
    remain -= p.salary;
  }
  const total = Object.values(slots).reduce((s, p) => s + p.salary, 0);
  if (total > cap) throw new Error(`Picked lineup exceeds cap: ${total} > ${cap}`);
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

  spawn('npx', ['tsx', 'local/server.ts'], {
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

  if (fresh && seedInfo) {
    const meA = await apiReq(baseUrl, '/api/v1/me', { token: USERS.friendA.token });
    const meB = await apiReq(baseUrl, '/api/v1/me', { token: USERS.friendB.token });

    // Full friend workflow: request -> accept -> list
    const frReq = await apiReq(baseUrl, '/api/v1/friends/request', { method: 'POST', token: USERS.friendA.token, body: { friend_code: meB.user.friend_code } });
    await apiReq(baseUrl, `/api/v1/friends/${frReq.friendship.id}/respond`, { method: 'POST', token: USERS.friendB.token, body: { action: 'accept' } });
    const frListA = await apiReq(baseUrl, '/api/v1/friends', { token: USERS.friendA.token });

    // Room creation & direct friend invite
    const roomRes = await apiReq(baseUrl, '/api/v1/groups', {
      method: 'POST',
      token: USERS.friendA.token,
      body: { name: '12/11 JST 双场错峰实测房 (NYK@CHA + OKC@PHX)', salary_cap: 185_000_000 },
    });
    const room = roomRes.group;
    await apiReq(baseUrl, `/api/v1/groups/${room.id}/invite-friend`, {
      method: 'POST',
      token: USERS.friendA.token,
      body: { friend_user_id: meB.user.id },
    });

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
      environment: 'ISOLATED_CLOUD_VM_STAGING (NOT production, synthetic users only, sanitized)',
      contest_date_et: GAME_DATE_ET,
      target_games: seedInfo.gameRecords.filter((g) => g.role !== 'unselected_control'),
      unselected_control_games_count: seedInfo.gameRecords.filter((g) => g.role === 'unselected_control').length,
      room: {
        id: room.id,
        name: room.name,
        invite_code: room.invite_code,
        salary_cap: Number(room.salary_cap),
      },
      friends: {
        accepted_friends_count: (frListA.friends || []).length,
        friendA: { nickname: meA.user.nickname, friend_code: meA.user.friend_code, locked_at: lockTimeA, total_salary: Object.values(slotsA).reduce((s, p) => s + p.salary, 0), lineup: fmtLineup(slotsA) },
        friendB: { nickname: meB.user.nickname, friend_code: meB.user.friend_code, locked_at: lockTimeB, total_salary: Object.values(slotsB).reduce((s, p) => s + p.salary, 0), lineup: fmtLineup(slotsB) },
      },
      pre_game_verification: {
        settlement_status: preMu.settlement_status,
        is_final: preMu.is_final,
        entries_count: preMu.entries.length,
        members_count: preMu.members.length,
      },
    };
    fs.writeFileSync(MANIFEST_PATH, JSON.stringify(manifest, null, 2));
    appendTimeline({
      ...nowFmt(),
      event: 'pregame_locked',
      source: 'espn_official_pregame',
      contest_date_et: GAME_DATE_ET,
      room_id: room.id,
      settlement_status: preMu.settlement_status,
      locked_entries: preMu.entries.length,
    });
    console.log('STAGING_DEC11_READY', JSON.stringify({ room_id: room.id, invite_code: room.invite_code, manifest: MANIFEST_PATH }));
  }

  // Automated scheduler:
  // - Before tip-off (2026-12-11 09:00 JST = 2026-12-11T00:00:00Z): emit automatic heartbeat every 15 min (plus initial 30s self-check heartbeat)
  // - During live window (2026-12-11 09:00 JST .. 17:00 JST): run automated 15-min real ESPN sync & log sanitized status
  const manifest = JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8'));
  const startUtcMs = Date.parse('2026-12-11T00:00:00Z');
  const stopUtcMs = Date.parse('2026-12-11T08:00:00Z');

  async function runTick(kind = 'scheduled_15m') {
    const now = Date.now();
    if (now > stopUtcMs) process.exit(0);

    if (now < startUtcMs - 60_000) {
      // Pre-game heartbeat: read-only check of official ESPN scoreboard + local server health
      const health = await fetch(`${baseUrl}/api/v1/health`).then((r) => r.json()).catch(() => ({ ok: false }));
      const sb = await fetch('https://site.api.espn.com/apis/site/v2/sports/basketball/nba/scoreboard?dates=20261210', { headers: { 'User-Agent': 'Mozilla/5.0' } })
        .then((r) => r.json())
        .catch(() => null);
      const targetStates = (sb?.events || [])
        .filter((e) => ['401937107', '401937113', '401937117'].includes(String(e.id)))
        .map((e) => ({ espn_id: String(e.id), name: e.shortName, state: e.status?.type?.state, detail: e.status?.type?.shortDetail }));
      appendTimeline({
        ...nowFmt(),
        event: 'pregame_heartbeat',
        kind,
        source: 'espn_scoreboard_readonly',
        isolated_api_ok: !!health.ok,
        target_games: targetStates,
      });
      return;
    }

    // Live window: wait briefly if needed so single-socket PGlite pool is idle, then run real sync.ts
    const syncRes = await runSyncOnce(databaseUrl);
    const games = await apiReq(baseUrl, `/api/v1/games?date=${GAME_DATE_ET}`);
    const mu = await apiReq(baseUrl, `/api/v1/matchups?date=${GAME_DATE_ET}&group_id=${manifest.room.id}`, { token: USERS.friendA.token });
    const histA = await apiReq(baseUrl, '/api/v1/history', { token: USERS.friendA.token });
    const histB = await apiReq(baseUrl, '/api/v1/history', { token: USERS.friendB.token });

    appendTimeline({
      ...nowFmt(),
      event: 'live_auto_poll',
      kind,
      source: 'espn_sync_ts',
      sync_exit: syncRes.code,
      sync_summary: syncRes.out.split('\n').pop() || '',
      target_games: (games.games || [])
        .filter((g) => TARGET_GAME1_TEAMS.has(g.home?.abbr) || TARGET_GAME2_TEAMS.has(g.home?.abbr) || g.home?.abbr === 'LAC')
        .map((g) => ({ id: g.id, matchup: `${g.away?.abbr}@${g.home?.abbr}`, score: `${g.away?.score}-${g.home?.score}`, state: g.state, box_status: g.box_status })),
      settlement_status: mu.settlement_status,
      is_final: mu.is_final,
      leaderboard: (mu.entries || []).map((e) => ({ nickname: e.nickname, score: e.score, provisional_rank: e.provisional_rank, rank: e.rank })),
      history_a: histA.records?.[0] ? { status: histA.records[0].status, score: histA.records[0].score, rank: histA.records[0].rank, settled_at: histA.records[0].settled_at } : null,
      history_b: histB.records?.[0] ? { status: histB.records[0].status, score: histB.records[0].score, rank: histB.records[0].rank, settled_at: histB.records[0].settled_at } : null,
    });
  }

  // Emit an initial automated self-check heartbeat 15s after boot to verify scheduler loop works
  setTimeout(() => { runTick('startup_heartbeat').catch((e) => appendTimeline({ ...nowFmt(), event: 'error', message: String(e?.message || e) })); }, 15_000);

  const scheduleNext = () => {
    const interval = 15 * 60 * 1000;
    const wait = Math.max(5000, Math.ceil((Date.now() + 2000) / interval) * interval - Date.now());
    setTimeout(async () => {
      try { await runTick('scheduled_15m'); } catch (e) { appendTimeline({ ...nowFmt(), event: 'error', message: String(e?.message || e) }); }
      scheduleNext();
    }, wait);
  };
  scheduleNext();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
