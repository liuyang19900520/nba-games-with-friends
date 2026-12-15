// Ephemeral isolated E2E test environment:
// - Real PostgreSQL (PGlite WASM) initialized with exact supabase/migrations/*.sql
// - Synthetic NBA seed data (30 teams, 60 players, pre/final games, box scores)
// - Local HTTP GoTrue-compatible auth server (synthetic users only, zero prod access)
// - Real API + static H5 server via local/server.ts (invokes api/handlers.ts directly)
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import http from 'node:http';
import { spawn } from 'node:child_process';
import pg from 'pg';
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import { PGLiteSocketServer } from '@electric-sql/pglite-socket';

const ROOT = path.resolve(import.meta.dirname, '..');

export const SYNTHETIC_USERS = {
  alice: {
    id: '11111111-1111-4111-8111-111111111111',
    email: 'alice@e2e.local',
    password: 'E2ePassword123!',
    name: 'Alice',
    token: 'e2e-token-alice',
  },
  bob: {
    id: '22222222-2222-4222-8222-222222222222',
    email: 'bob@e2e.local',
    password: 'E2ePassword123!',
    name: 'Bob',
    token: 'e2e-token-bob',
  },
  charlie: {
    id: '33333333-3333-4333-8333-333333333333',
    email: 'charlie@e2e.local',
    password: 'E2ePassword123!',
    name: 'Charlie',
    token: 'e2e-token-charlie',
  },
};

export function etDateOffset(days = 0) {
  const d = new Date(Date.now() + days * 86400000);
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(d);
}

async function freePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      srv.close(() => resolve(addr.port));
    });
    srv.on('error', reject);
  });
}

function startLocalAuthServer(port) {
  const byToken = new Map();
  const byEmail = new Map();
  for (const u of Object.values(SYNTHETIC_USERS)) {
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

  const server = http.createServer((req, res) => {
    if (req.method === 'OPTIONS') {
      res.writeHead(204, cors).end();
      return;
    }
    const u = new URL(req.url || '/', 'http://127.0.0.1');
    if (u.pathname === '/auth/v1/user' && req.method === 'GET') {
      const auth = String(req.headers.authorization || '');
      const tok = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
      const userObj = byToken.get(tok);
      if (!userObj) {
        res.writeHead(401, cors).end(JSON.stringify({ error: 'invalid_token' }));
        return;
      }
      res.writeHead(200, cors).end(JSON.stringify(userObj));
      return;
    }
    if (u.pathname === '/auth/v1/token' && req.method === 'POST') {
      const chunks = [];
      req.on('data', (c) => chunks.push(c));
      req.on('end', () => {
        let body = {};
        try { body = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch {}
        const rec = byEmail.get(String(body.email || '').trim().toLowerCase());
        if (!rec || rec.password !== body.password) {
          res.writeHead(400, cors).end(JSON.stringify({ error: 'invalid_grant', error_description: 'Invalid login credentials' }));
          return;
        }
        res.writeHead(200, cors).end(JSON.stringify({
          access_token: rec.token,
          token_type: 'bearer',
          user: rec.userObj,
        }));
      });
      return;
    }
    res.writeHead(404, cors).end(JSON.stringify({ error: 'not_found' }));
  });

  return new Promise((resolve, reject) => {
    server.listen(port, '127.0.0.1', () => resolve(server));
    server.on('error', reject);
  });
}

async function seedSyntheticNbaData(client) {
  const pastDate = etDateOffset(-1);
  const contestDate = etDateOffset(0);
  const futureDate = etDateOffset(1);

  // 30 NBA teams (15 East, 15 West)
  const east = [
    [1, 'ATL', 'Atlanta Hawks', '亚特兰大老鹰', 'Hawks', '老鹰', 'Southeast', '东南赛区'],
    [2, 'BOS', 'Boston Celtics', '波士顿凯尔特人', 'Celtics', '凯尔特人', 'Atlantic', '大西洋赛区'],
    [3, 'BKN', 'Brooklyn Nets', '布鲁克林篮网', 'Nets', '篮网', 'Atlantic', '大西洋赛区'],
    [4, 'CHA', 'Charlotte Hornets', '夏洛特黄蜂', 'Hornets', '黄蜂', 'Southeast', '东南赛区'],
    [5, 'CHI', 'Chicago Bulls', '芝加哥公牛', 'Bulls', '公牛', 'Central', '中部赛区'],
    [6, 'CLE', 'Cleveland Cavaliers', '克利夫兰骑士', 'Cavaliers', '骑士', 'Central', '中部赛区'],
    [9, 'DET', 'Detroit Pistons', '底特律活塞', 'Pistons', '活塞', 'Central', '中部赛区'],
    [12, 'IND', 'Indiana Pacers', '印第安纳步行者', 'Pacers', '步行者', 'Central', '中部赛区'],
    [16, 'MIA', 'Miami Heat', '迈阿密热火', 'Heat', '热火', 'Southeast', '东南赛区'],
    [17, 'MIL', 'Milwaukee Bucks', '密尔沃基雄鹿', 'Bucks', '雄鹿', 'Central', '中部赛区'],
    [20, 'NYK', 'New York Knicks', '纽约尼克斯', 'Knicks', '尼克斯', 'Atlantic', '大西洋赛区'],
    [22, 'ORL', 'Orlando Magic', '奥兰多魔术', 'Magic', '魔术', 'Southeast', '东南赛区'],
    [23, 'PHI', 'Philadelphia 76ers', '费城76人', '76ers', '76人', 'Atlantic', '大西洋赛区'],
    [28, 'TOR', 'Toronto Raptors', '多伦多猛龙', 'Raptors', '猛龙', 'Atlantic', '大西洋赛区'],
    [30, 'WAS', 'Washington Wizards', '华盛顿奇才', 'Wizards', '奇才', 'Southeast', '东南赛区'],
  ];
  const west = [
    [7, 'DAL', 'Dallas Mavericks', '达拉斯独行侠', 'Mavericks', '独行侠', 'Southwest', '西南赛区'],
    [8, 'DEN', 'Denver Nuggets', '丹佛掘金', 'Nuggets', '掘金', 'Northwest', '西北赛区'],
    [10, 'GSW', 'Golden State Warriors', '金州勇士', 'Warriors', '勇士', 'Pacific', '太平洋赛区'],
    [11, 'HOU', 'Houston Rockets', '休斯顿火箭', 'Rockets', '火箭', 'Southwest', '西南赛区'],
    [13, 'LAC', 'LA Clippers', '洛杉矶快船', 'Clippers', '快船', 'Pacific', '太平洋赛区'],
    [14, 'LAL', 'Los Angeles Lakers', '洛杉矶湖人', 'Lakers', '湖人', 'Pacific', '太平洋赛区'],
    [15, 'MEM', 'Memphis Grizzlies', '孟菲斯灰熊', 'Grizzlies', '灰熊', 'Southwest', '西南赛区'],
    [18, 'MIN', 'Minnesota Timberwolves', '明尼苏达森林狼', 'Timberwolves', '森林狼', 'Northwest', '西北赛区'],
    [19, 'NOP', 'New Orleans Pelicans', '新奥尔良鹈鹕', 'Pelicans', '鹈鹕', 'Southwest', '西南赛区'],
    [21, 'OKC', 'Oklahoma City Thunder', '俄克拉荷马城雷霆', 'Thunder', '雷霆', 'Northwest', '西北赛区'],
    [24, 'PHX', 'Phoenix Suns', '菲尼克斯太阳', 'Suns', '太阳', 'Pacific', '太平洋赛区'],
    [25, 'POR', 'Portland Trail Blazers', '波特兰开拓者', 'Trail Blazers', '开拓者', 'Northwest', '西北赛区'],
    [26, 'SAC', 'Sacramento Kings', '萨克拉门托国王', 'Kings', '国王', 'Pacific', '太平洋赛区'],
    [27, 'SAS', 'San Antonio Spurs', '圣安东尼奥马刺', 'Spurs', '马刺', 'Southwest', '西南赛区'],
    [29, 'UTA', 'Utah Jazz', '犹他爵士', 'Jazz', '爵士', 'Northwest', '西北赛区'],
  ];

  for (const [conf, list] of [['East', east], ['West', west]]) {
    for (let i = 0; i < list.length; i++) {
      const [id, abbr, name, nameZh, shortName, shortZh, div, divZh] = list[i];
      const standing = { conf_rank: i + 1, seed: i + 1, wins: 20 - i, losses: 5 + i, win_pct: Number(((20 - i) / 25).toFixed(3)), summary: `${20 - i}-${5 + i}` };
      await client.query(
        `INSERT INTO public.teams (id, abbr, name, name_zh, short_name, short_name_zh, conference, division, division_zh, standing)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::jsonb)`,
        [id, abbr, name, nameZh, shortName, shortZh, conf, div, divZh, JSON.stringify(standing)],
      );
    }
  }

  // 60 synthetic active players (10 each on Teams 1, 2, 3, 4 for Game 1 & Game 2, plus 20 spread on Teams 10, 14)
  // Carefully varied salaries so we have both over-cap ($250M+ top 5) and affordable (<$185M) combinations
  const posSpec = [
    ['C', '中锋', 'C'],
    ['PF', '大前锋', 'F'],
    ['SF', '小前锋', 'F'],
    ['SG', '得分后卫', 'G'],
    ['PG', '控球后卫', 'G'],
  ];
  const salaryTiers = [52_000_000, 44_000_000, 32_000_000, 22_000_000, 14_000_000, 9_000_000, 7_500_000, 6_000_000, 5_000_000, 4_000_000];
  const seedTeams = [1, 2, 3, 4, 10, 14];
  let pid = 1001;
  for (let ti = 0; ti < seedTeams.length; ti++) {
    const teamId = seedTeams[ti];
    for (let j = 0; j < 10; j++) {
      const [basePos, posZh, grp] = posSpec[j % 5];
      const pos = j === 5 ? 'F-C' : basePos;
      const sal = salaryTiers[j] + (ti === 0 && j < 5 ? 6_000_000 : 0);
      const ptsAvg = Number((28 - j * 2.1 + (ti % 3)).toFixed(1));
      const rebAvg = Number((grp === 'C' ? 11.2 : grp === 'F' ? 7.4 : 4.2).toFixed(1));
      const astAvg = Number((grp === 'G' ? 7.8 : grp === 'F' ? 4.1 : 3.0).toFixed(1));
      await client.query(
        `INSERT INTO public.players (id, name, name_zh, first_name, last_name, short_name, team_id, position, position_zh, pos_group, jersey, salary, is_active)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,true)`,
        [pid, `Player ${pid}`, `测试球员${pid}`, 'Player', String(pid), `P. ${pid}`, teamId, pos, posZh, grp, String(j + 1), sal],
      );
      await client.query(
        `INSERT INTO public.player_season_stats (player_id, season, season_type, team_id, gp, gs, min, pts, reb, ast, stl, blk, tov, qualified)
         VALUES ($1, 2027, 2, $2, 20, 15, 32.5, $3, $4, $5, 1.2, 0.9, 2.1, true)`,
        [pid, teamId, ptsAvg, rebAvg, astAvg],
      );
      pid++;
    }
  }

  // Games:
  // Past final game (90001): Team 1 (1001..1010) vs Team 2 (1011..1020)
  await client.query(
    `INSERT INTO public.games (id, season, season_type, game_date, start_time, home_team_id, away_team_id, state, status, status_zh, period, home_score, away_score)
     VALUES (90001, 2027, 2, $1::date, (now() - interval '24 hours'), 1, 2, 'final', 'final', '已结束', 4, 118, 110)`,
    [pastDate],
  );
  // Seed box scores for pastDate game 90001 (players 1001..1005 & 1011..1015)
  const pastStats = [
    [1001, 1, false, 36, 30, 12, 5, 1, 2, 3], // Double-double: 30 + 14.4 + 7.5 + 3 + 6 - 3 + 1.5 = 59.4
    [1002, 1, false, 34, 22, 10, 11, 2, 0, 2], // Triple-double
    [1003, 1, false, 28, 18, 5, 4, 1, 1, 1],
    [1004, 1, false, 30, 16, 4, 7, 2, 0, 2],
    [1005, 1, false, 26, 12, 3, 6, 1, 0, 1],
    [1011, 2, false, 35, 25, 9, 3, 0, 3, 2],
    [1012, 2, true, 0, 0, 0, 0, 0, 0, 0], // DNP
  ];
  for (const [playerId, teamId, dnp, min, pts, reb, ast, stl, blk, tov] of pastStats) {
    await client.query(
      `INSERT INTO public.player_game_stats (game_id, player_id, team_id, starter, dnp, dnp_reason, minutes, pts, reb, ast, stl, blk, tov, fgm, fga)
       VALUES (90001, $1, $2, true, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)`,
      [playerId, teamId, dnp, dnp ? 'Coach Decision' : null, min, pts, reb, ast, stl, blk, tov, Math.floor(pts / 2), pts],
    );
  }

  // Contest date (today ET): 2 PRE games so both users can draft & lock before tip-off
  // Game 90101: Team 1 (1001..1010) vs Team 2 (1011..1020)
  // Game 90102: Team 3 (1021..1030) vs Team 4 (1031..1040)
  await client.query(
    `INSERT INTO public.games (id, season, season_type, game_date, start_time, home_team_id, away_team_id, state, status, status_zh, period, home_score, away_score)
     VALUES
       (90101, 2027, 2, $1::date, (now() + interval '4 hours'), 1, 2, 'pre', 'scheduled', '未开始', 0, 0, 0),
       (90102, 2027, 2, $1::date, (now() + interval '6 hours'), 3, 4, 'pre', 'scheduled', '未开始', 0, 0, 0)`,
    [contestDate],
  );

  // Tomorrow ET: 1 PRE game
  await client.query(
    `INSERT INTO public.games (id, season, season_type, game_date, start_time, home_team_id, away_team_id, state, status, status_zh, period, home_score, away_score)
     VALUES (90201, 2027, 2, $1::date, (now() + interval '24 hours'), 10, 14, 'pre', 'scheduled', '未开始', 0, 0, 0)`,
    [futureDate],
  );

  await client.query(
    `INSERT INTO public.sync_runs (source, job_type, scope, status, items_synced, finished_at)
     VALUES ('synthetic', 'seed', $1, 'ok', 60, now())`,
    [`${pastDate}..${futureDate}`],
  );

  return { pastDate, contestDate, futureDate };
}

export async function startIsolatedEnv(opts = {}) {
  const pgDir = fs.mkdtempSync(path.join(os.tmpdir(), 'nba-e2e-pg-'));
  const pgPort = await freePort();
  const authPort = opts.authPort || await freePort();
  const apiPort = opts.apiPort || await freePort();

  const pglite = await PGlite.create(pgDir, { extensions: { pgcrypto } });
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

  const pgServer = new PGLiteSocketServer({ db: pglite, port: pgPort, host: '127.0.0.1' });
  await pgServer.start();
  const databaseUrl = `postgres://postgres@127.0.0.1:${pgPort}/postgres`;

  const dates = await seedSyntheticNbaData(pglite);
  const dbClient = pglite;

  const authServer = await startLocalAuthServer(authPort);
  const authUrl = `http://127.0.0.1:${authPort}`;

  const serverEnv = {
    ...process.env,
    DATABASE_URL: databaseUrl,
    TARO_APP_SUPABASE_URL: authUrl,
    TARO_APP_SUPABASE_ANON_KEY: 'e2e-local-anon-key',
    PORT: String(apiPort),
    ...(opts.staticDir ? { STATIC_DIR: opts.staticDir } : {}),
  };

  const serverLogs = [];
  const apiProc = spawn('npx', ['tsx', 'local/server.ts'], {
    cwd: ROOT,
    env: serverEnv,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  apiProc.stdout.on('data', (d) => serverLogs.push(d.toString()));
  apiProc.stderr.on('data', (d) => serverLogs.push(d.toString()));

  const baseUrl = `http://127.0.0.1:${apiPort}`;
  let ready = false;
  for (let i = 0; i < 60; i++) {
    try {
      const r = await fetch(`${baseUrl}/api/v1/health`);
      if (r.ok) { ready = true; break; }
    } catch {}
    await new Promise((r) => setTimeout(r, 250));
  }
  if (!ready) {
    apiProc.kill('SIGTERM');
    throw new Error(`Isolated API server failed to start:\n${serverLogs.join('')}`);
  }

  return {
    baseUrl,
    authUrl,
    databaseUrl,
    dates,
    dbClient,
    serverLogs,
    async stop() {
      apiProc.kill('SIGTERM');
      await new Promise((r) => setTimeout(r, 200));
      try { authServer.closeAllConnections?.(); } catch {}
      try { await new Promise((r) => authServer.close(() => r())); } catch {}
      try { await pgServer.stop(); } catch {}
      try { await pglite.close(); } catch {}
      try { fs.rmSync(pgDir, { recursive: true, force: true }); } catch {}
    },
  };
}
