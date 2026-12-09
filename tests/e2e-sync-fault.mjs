// Isolated Sync Fault-Isolation & Retry Test (Real sync/src/sync.ts + Real PGlite Postgres)
// Proves:
//   1. Single-game fetchGameDetail timeout/failure does NOT abort the batch; records meta.box_status='missing' and partial error in sync_runs.
//   2. Other games in the same batch succeed and get meta.box_status='final_ready' + player_game_stats.
//   3. Next sync run automatically retries the 'missing' final game without duplicating stats for the already-ready game.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import { PGLiteSocketServer } from '@electric-sql/pglite-socket';
import { HupuProvider } from '../sync/src/providers/hupu.ts';

const ROOT = path.resolve(import.meta.dirname, '..');

function assert(cond, msg) { if (!cond) throw new Error(msg); }

async function freePort() {
  return new Promise((resolve, reject) => {
    const s = net.createServer();
    s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => resolve(p)); });
    s.on('error', reject);
  });
}

async function main() {
  console.log('\n🔄 Running Sync Fault-Isolation & Retry Test (Real sync.ts + PGlite)\n');
  const pgDir = fs.mkdtempSync(path.join(os.tmpdir(), 'nba-sync-fault-'));
  const pgPort = await freePort();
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
  // Seed minimal teams for BOS(2), ATL(1), SAS(27), MEM(15)
  for (const [id, abbr, name, nameZh, sn, snZh, conf, div, divZh] of [
    [1, 'ATL', 'Atlanta Hawks', '亚特兰大老鹰', 'Hawks', '老鹰', 'East', 'Southeast', '东南赛区'],
    [2, 'BOS', 'Boston Celtics', '波士顿凯尔特人', 'Celtics', '凯尔特人', 'East', 'Atlantic', '大西洋赛区'],
    [15, 'MEM', 'Memphis Grizzlies', '孟菲斯灰熊', 'Grizzlies', '灰熊', 'West', 'Southwest', '西南赛区'],
    [27, 'SAS', 'San Antonio Spurs', '圣安东尼奥马刺', 'Spurs', '马刺', 'West', 'Southwest', '西南赛区'],
  ]) {
    await pglite.query(`INSERT INTO public.teams(id,abbr,name,name_zh,short_name,short_name_zh,conference,division,division_zh) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)`, [id, abbr, name, nameZh, sn, snZh, conf, div, divZh]);
  }

  const pgServer = new PGLiteSocketServer({ db: pglite, port: pgPort, host: '127.0.0.1' });
  await pgServer.start();
  process.env.DATABASE_URL = `postgres://postgres@127.0.0.1:${pgPort}/postgres`;

  // Inject deterministic fault on HupuProvider prototype for Game 1 (first run fails with TimeoutError, second run succeeds!)
  let failGame1 = true;
  let game1Attempts = 0;
  let game2DetailCalls = 0;

  HupuProvider.prototype.fetchGames = async () => ([
    { externalId: 'ext-g1', season: 2027, seasonType: 2, gameDate: '2026-12-08', startTime: '2026-12-09T00:00:00Z', homeAbbr: 'ATL', awayAbbr: 'BOS', state: 'final', status: 'final', homeScore: 108, awayScore: 115 },
    { externalId: 'ext-g2', season: 2027, seasonType: 2, gameDate: '2026-12-08', startTime: '2026-12-09T02:30:00Z', homeAbbr: 'MEM', awayAbbr: 'SAS', state: 'final', status: 'final', homeScore: 102, awayScore: 110 },
  ]);
  HupuProvider.prototype.fetchPlayers = async () => ([
    { externalId: 'p1', teamAbbr: 'BOS', name: 'Test Celtic', position: 'SF', isActive: true },
    { externalId: 'p2', teamAbbr: 'SAS', name: 'Test Spur', position: 'C', isActive: true },
  ]);
  HupuProvider.prototype.fetchGameDetail = async (extId) => {
    if (extId === 'ext-g1') {
      game1Attempts++;
      if (failGame1) throw new Error('Simulated Hupu TimeoutError');
      return {
        box: [{ gameExternalId: 'ext-g1', playerExternalId: 'p1', teamAbbr: 'BOS', starter: true, dnp: false, minutes: 35, pts: 28, reb: 7, oreb: 1, dreb: 6, ast: 6, stl: 1, blk: 0, tov: 2, pf: 2, fgm: 10, fga: 19, fg3m: 3, fg3a: 7, ftm: 5, fta: 6, plusMinus: 8 }],
      };
    }
    game2DetailCalls++;
    return {
      box: [{ gameExternalId: 'ext-g2', playerExternalId: 'p2', teamAbbr: 'SAS', starter: true, dnp: false, minutes: 34, pts: 24, reb: 12, oreb: 3, dreb: 9, ast: 4, stl: 1, blk: 3, tov: 2, pf: 2, fgm: 9, fga: 17, fg3m: 2, fg3a: 5, ftm: 4, fta: 4, plusMinus: 10 }],
    };
  };

  const { run } = await import('../sync/src/sync.ts');
  const { pool } = await import('../sync/src/db.ts');

  try {
    // Run 1: Game 1 times out after bounded retries, Game 2 succeeds in same batch!
    const r1 = await run(['--provider=hupu', '--games-only', '--from=2026-12-08', '--to=2026-12-08', '--no-agg']);
    assert(game1Attempts === 2, `Expected 2 bounded retry attempts for Game 1, got ${game1Attempts}`);
    assert(game2DetailCalls === 1, `Expected Game 2 to still sync in same batch, got ${game2DetailCalls}`);

    const g1 = (await pglite.query(`SELECT g.state, g.meta->>'box_status' AS bs, (SELECT count(*)::int FROM public.player_game_stats s WHERE s.game_id=g.id) AS cnt FROM public.games g JOIN public.external_id_map m ON m.internal_id=g.id AND m.entity_type='game' WHERE m.external_id='ext-g1'`)).rows[0];
    const g2 = (await pglite.query(`SELECT g.state, g.meta->>'box_status' AS bs, (SELECT count(*)::int FROM public.player_game_stats s WHERE s.game_id=g.id) AS cnt FROM public.games g JOIN public.external_id_map m ON m.internal_id=g.id AND m.entity_type='game' WHERE m.external_id='ext-g2'`)).rows[0];
    const sr1 = (await pglite.query(`SELECT status, error, items_synced FROM public.sync_runs WHERE id=$1`, [r1.runId])).rows[0];

    assert(g1.bs === 'missing' && g1.cnt === 0, `Expected Game 1 box_status='missing' & 0 stats, got ${JSON.stringify(g1)}`);
    assert(g2.bs === 'final_ready' && g2.cnt === 1, `Expected Game 2 box_status='final_ready' & 1 stat, got ${JSON.stringify(g2)}`);
    assert(sr1.status === 'ok' && String(sr1.error || '').includes('partial'), `Expected partial error recorded in sync_runs, got ${JSON.stringify(sr1)}`);
    console.log('✅ PASS: Sync Run 1 isolated Game 1 timeout (2 retries -> box_status=missing), continued & completed Game 2 (final_ready)');

    // Run 2: Game 1 recovers -> retried automatically; Game 2 already final_ready -> skipped cleanly!
    failGame1 = false;
    await run(['--provider=hupu', '--games-only', '--from=2026-12-08', '--to=2026-12-08', '--no-agg']);
    const g1After = (await pglite.query(`SELECT g.meta->>'box_status' AS bs, (SELECT count(*)::int FROM public.player_game_stats s WHERE s.game_id=g.id) AS cnt FROM public.games g JOIN public.external_id_map m ON m.internal_id=g.id AND m.entity_type='game' WHERE m.external_id='ext-g1'`)).rows[0];
    assert(g1After.bs === 'final_ready' && g1After.cnt === 1, `Expected Game 1 auto-recovered to final_ready, got ${JSON.stringify(g1After)}`);
    assert(game2DetailCalls === 1, `Expected Game 2 NOT to be re-fetched once final_ready, got ${game2DetailCalls}`);
    console.log('✅ PASS: Sync Run 2 auto-retried missing Game 1 -> final_ready & skipped already-complete Game 2 (idempotent)');
    console.log('\n📊 Sync Resilience Summary: 2 passed, 0 failed, 0 skipped\n');
  } finally {
    await pool.end();
    await pgServer.stop();
    await pglite.close();
    fs.rmSync(pgDir, { recursive: true, force: true });
  }
}

main().catch((e) => {
  console.error('❌ FAIL:', e);
  process.exit(1);
});
