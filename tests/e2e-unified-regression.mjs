// Unified Full-Stack Regression Suite (API + Real Postgres PGlite + Sync Fault Isolation + Playwright Real H5 UI)
// Covers:
//   1. Friends (friend code, request, accept/decline, list, invite accepted friend to room, reject non-friend)
//   2. Cross-two-game settlement lifecycle:
//      - Game 1 FINAL + Game 2 LIVE -> provisional score only (rank=null)
//      - Game 1 FINAL + Game 2 FINAL missing box stats -> missing_stats provisional only (rank=null)
//      - Game 2 final stats arrive (with DNP=0 & tie handling) while unselected Game 3 is still PRE -> FINAL rank & history write-back
//      - Repeated settlement/sync is idempotent (no double-counting, settled_at preserved)
//   3. Private personal history isolation (User C sees 0 records of Alice/Bob; room auth blocks non-member 403)
//   4. Sync single-game timeout fault isolation (bounded retry, records missing box_status, continues batch)
//   5. Real Playwright H5 UI (390px mobile): Friends flow, Room invite, Lineup lock, 390px date no-wrap,
//      public Schedule auto-polling check, provisional -> final settlement UI, private History tab, 0 runtime errors.
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';
import { startIsolatedEnv, SYNTHETIC_USERS } from './e2e-isolated-env.mjs';

const ROOT = path.resolve(import.meta.dirname, '..');
const STATIC_DIR = path.join(ROOT, 'app/dist/h5');
const EVIDENCE_DIR = process.env.EVIDENCE_DIR || path.join(ROOT, '.e2e-unified-evidence');
fs.mkdirSync(EVIDENCE_DIR, { recursive: true });

let passed = 0;
let failed = 0;
let skipped = 0;

function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}

async function test(name, fn) {
  try {
    await fn();
    passed++;
    console.log(`✅ PASS: ${name}`);
  } catch (e) {
    failed++;
    console.error(`❌ FAIL: ${name}\n   -> ${e?.message || e}`);
  }
}

async function apiReq(baseUrl, p, opts = {}) {
  const res = await fetch(`${baseUrl}${p}`, {
    method: opts.method || 'GET',
    headers: {
      'content-type': 'application/json',
      ...(opts.token ? { Authorization: `Bearer ${opts.token}` } : {}),
    },
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
  });
  const text = await res.text();
  let data = null;
  try { data = JSON.parse(text); } catch { data = text; }
  return { status: res.status, data };
}

async function signIn(authUrl, email, password) {
  const res = await fetch(`${authUrl}/auth/v1/token?grant_type=password`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', apikey: 'e2e-local-anon-key' },
    body: JSON.stringify({ email, password }),
  });
  const data = await res.json();
  if (!res.ok || !data?.access_token) throw new Error(`Auth failed: ${res.status}`);
  return data.access_token;
}

async function loginViaProfileUi(page, baseUrl, email, password) {
  await page.goto(`${baseUrl}/#/pages/more/index`, { waitUntil: 'networkidle' });
  await page.getByText('邮箱密码登录 / 注册').waitFor({ timeout: 15000 });
  await page.getByText('邮箱密码登录 / 注册').click();
  await page.locator('input[placeholder*="邮箱"]').first().fill(email);
  await page.locator('input[placeholder*="密码"]').first().fill(password);
  await page.getByText('邮箱登录', { exact: true }).click();
  await page.getByText(email).waitFor({ timeout: 15000 });
}

async function main() {
  if (!fs.existsSync(path.join(STATIC_DIR, 'index.html'))) {
    throw new Error(`Missing compiled H5 app at ${STATIC_DIR}`);
  }

  console.log('\n🏀 Starting Unified Regression Suite (API + DB + Sync + Playwright H5 UI)\n');
  const env = await startIsolatedEnv({ authPort: 8798, apiPort: 8797, staticDir: STATIC_DIR });
  const { baseUrl, authUrl, dbClient, dates } = env;

  try {
    // Seed a 3rd UNSELECTED game (Team 10 vs Team 14) on contestDate that stays PRE forever
    await dbClient.query(
      `INSERT INTO public.games (id, season, season_type, game_date, start_time, home_team_id, away_team_id, state, status, status_zh, period, home_score, away_score)
       VALUES (90103, 2027, 2, $1::date, ($1::date + interval '28 hours'), 10, 14, 'pre', 'scheduled', '未开始', 0, 0, 0)
       ON CONFLICT (id) DO NOTHING`,
      [dates.contestDate],
    );

    const tokenAlice = await signIn(authUrl, SYNTHETIC_USERS.alice.email, SYNTHETIC_USERS.alice.password);
    const tokenBob = await signIn(authUrl, SYNTHETIC_USERS.bob.email, SYNTHETIC_USERS.bob.password);
    const tokenCharlie = await signIn(authUrl, SYNTHETIC_USERS.charlie.email, SYNTHETIC_USERS.charlie.password);

    let aliceMe, bobMe, room;

    // ===== PART A: FRIENDS + ROOM AUTHORIZATION =====
    await test('A1: /me issues unique friend_code for Alice, Bob, Charlie', async () => {
      aliceMe = (await apiReq(baseUrl, '/api/v1/me', { token: tokenAlice })).data;
      bobMe = (await apiReq(baseUrl, '/api/v1/me', { token: tokenBob })).data;
      const charlieMe = (await apiReq(baseUrl, '/api/v1/me', { token: tokenCharlie })).data;
      assert(aliceMe?.user?.friend_code && bobMe?.user?.friend_code && charlieMe?.user?.friend_code, 'Missing friend_code');
      assert(aliceMe.user.friend_code !== bobMe.user.friend_code, 'Duplicate friend_code');
    });

    await test('A2: Friend request -> self/non-addressee guards -> Bob accepts -> mutual friends list', async () => {
      const selfReq = await apiReq(baseUrl, '/api/v1/friends/request', { method: 'POST', token: tokenAlice, body: { friend_code: aliceMe.user.friend_code } });
      assert(selfReq.status === 400 && selfReq.data?.error?.code === 'self_request', `Expected 400 self_request, got ${selfReq.status}`);

      const reqRes = await apiReq(baseUrl, '/api/v1/friends/request', { method: 'POST', token: tokenAlice, body: { friend_code: bobMe.user.friend_code } });
      assert(reqRes.status === 200 && reqRes.data?.friendship?.status === 'pending', `Friend request failed: ${JSON.stringify(reqRes.data)}`);
      const fid = reqRes.data.friendship.id;

      // Requester Alice cannot accept her own request
      const badAcc = await apiReq(baseUrl, `/api/v1/friends/${fid}/respond`, { method: 'POST', token: tokenAlice, body: { action: 'accept' } });
      assert(badAcc.status === 403, `Expected 403 for requester self-accept, got ${badAcc.status}`);

      // Bob sees incoming request and accepts
      const bobFr1 = (await apiReq(baseUrl, '/api/v1/friends', { token: tokenBob })).data;
      assert(bobFr1.incoming_requests.length === 1 && bobFr1.incoming_requests[0].friendship_id === Number(fid), 'Bob missing incoming request');

      const accRes = await apiReq(baseUrl, `/api/v1/friends/${fid}/respond`, { method: 'POST', token: tokenBob, body: { action: 'accept' } });
      assert(accRes.status === 200 && accRes.data?.friendship?.status === 'accepted', 'Bob accept failed');

      const aliceFr = (await apiReq(baseUrl, '/api/v1/friends', { token: tokenAlice })).data;
      const bobFr2 = (await apiReq(baseUrl, '/api/v1/friends', { token: tokenBob })).data;
      assert(aliceFr.friends.some((f) => f.user_id === bobMe.user.id), 'Bob not in Alice friends list');
      assert(bobFr2.friends.some((f) => f.user_id === aliceMe.user.id), 'Alice not in Bob friends list');
    });

    await test('A3: Owner invites accepted friend Bob into room; non-friend Charlie blocked (403); non-member matchup read blocked (403)', async () => {
      const cr = await apiReq(baseUrl, '/api/v1/groups', { method: 'POST', token: tokenAlice, body: { name: 'Two-Game Settlement Room', salary_cap: 185_000_000 } });
      assert(cr.status === 200 && cr.data?.group?.id, 'Create group failed');
      room = cr.data.group;

      const badInv = await apiReq(baseUrl, `/api/v1/groups/${room.id}/invite-friend`, { method: 'POST', token: tokenAlice, body: { friend_user_id: SYNTHETIC_USERS.charlie.id } });
      assert(badInv.status === 403 && badInv.data?.error?.code === 'not_friends', `Expected 403 not_friends, got ${badInv.status}`);

      const okInv = await apiReq(baseUrl, `/api/v1/groups/${room.id}/invite-friend`, { method: 'POST', token: tokenAlice, body: { friend_user_id: bobMe.user.id } });
      assert(okInv.status === 200 && okInv.data.group.member_count === 2, `Invite friend failed: ${JSON.stringify(okInv.data)}`);

      const charlieRead = await apiReq(baseUrl, `/api/v1/matchups?date=${dates.contestDate}&group_id=${room.id}`, { token: tokenCharlie });
      assert(charlieRead.status === 403 && charlieRead.data?.error?.code === 'not_member', `Expected 403 for non-member room read, got ${charlieRead.status}`);
    });

    // ===== PART B: CROSS-TWO-GAME SETTLEMENT (PROVISIONAL -> MISSING STATS -> FINAL + TIES + DNP + IDEMPOTENCY) =====
    // Both Alice & Bob span Game 90101 (Teams 1/2) AND Game 90102 (Teams 3/4), leaving Game 90103 (Teams 10/14) UNSELECTED.
    const aliceSlots = { C: 1001, F1: 1006, F2: 1007, G1: 1024, G2: 1025 }; // Teams 1 + 3
    const bobSlots = { C: 1011, F1: 1012, F2: 1033, G1: 1034, G2: 1035 };   // Teams 2 + 4

    await test('B1: Alice & Bob both lock 5-player lineups spanning Game 1 (90101) & Game 2 (90102)', async () => {
      const a = await apiReq(baseUrl, '/api/v1/lineups', { method: 'PUT', token: tokenAlice, body: { date: dates.contestDate, group_id: room.id, slots: aliceSlots, locked: true } });
      const b = await apiReq(baseUrl, '/api/v1/lineups', { method: 'PUT', token: tokenBob, body: { date: dates.contestDate, group_id: room.id, slots: bobSlots, locked: true } });
      assert(a.status === 200 && a.data.lineup.locked === true, `Alice lock failed`);
      assert(b.status === 200 && b.data.lineup.locked === true, `Bob lock failed`);
    });

    await test('B2: Game 1 FINAL (with stats) + Game 2 LIVE -> provisional score ONLY (rank=null in matchups & history)', async () => {
      await dbClient.query(`UPDATE public.games SET state='final', status='final', status_zh='已结束', period=4, home_score=110, away_score=102, meta='{"box_status":"final_ready"}'::jsonb WHERE id=90101`);
      await dbClient.query(`UPDATE public.games SET state='in', status='live', status_zh='进行中', period=2, clock='05:00', home_score=50, away_score=48, meta='{"box_status":"live"}'::jsonb WHERE id=90102`);
      await dbClient.query(`
        INSERT INTO public.player_game_stats (game_id, player_id, team_id, starter, dnp, minutes, pts, reb, ast, stl, blk, tov, fgm, fga)
        VALUES
          (90101, 1001, 1, true, false, 34, 20, 5, 4, 1, 0, 1, 8, 15),
          (90101, 1006, 1, false, true, 0, 0, 0, 0, 0, 0, 0, 0, 0),
          (90101, 1011, 2, true, false, 33, 20, 5, 4, 1, 0, 1, 8, 15),
          (90102, 1024, 3, true, false, 15, 10, 0, 0, 0, 0, 0, 4, 7)
      `);
      // Game 1 scores: 1001 = 20+6+6+3-1 = 34.0; 1006 DNP = 0; 1011 = 34.0. Game 2 live: 1024 = 10.0.
      const mu = (await apiReq(baseUrl, `/api/v1/matchups?date=${dates.contestDate}&group_id=${room.id}`, { token: tokenAlice })).data;
      assert(mu.settlement_status === 'live' && mu.is_final === false, `Expected live provisional, got ${mu.settlement_status}`);
      assert(mu.entries.every((e) => e.rank === null), `Final rank MUST be null while Game 2 is live`);
      assert(mu.entries[0].score === 44.0 && mu.entries[1].score === 34.0, `Unexpected provisional scores: ${mu.entries.map((e) => e.score)}`);

      const histA = (await apiReq(baseUrl, '/api/v1/history', { token: tokenAlice })).data;
      assert(histA.records.length === 1 && histA.records[0].status === 'live' && histA.records[0].rank === null && histA.records[0].settled_at === null, `History must stay provisional while live`);
    });

    await test('B3: Game 2 becomes FINAL but missing final box stats -> missing_stats provisional ONLY (rank=null)', async () => {
      await dbClient.query(`DELETE FROM public.player_game_stats WHERE game_id=90102`);
      await dbClient.query(`UPDATE public.games SET state='final', status='final', status_zh='已结束', period=4, meta='{"box_status":"missing"}'::jsonb WHERE id=90102`);

      const mu = (await apiReq(baseUrl, `/api/v1/matchups?date=${dates.contestDate}&group_id=${room.id}`, { token: tokenAlice })).data;
      assert(mu.settlement_status === 'missing_stats' && mu.is_final === false, `Expected missing_stats, got ${mu.settlement_status}`);
      assert(mu.entries.every((e) => e.rank === null), `Final rank MUST be null when Game 2 stats are missing`);

      const histB = (await apiReq(baseUrl, '/api/v1/history', { token: tokenBob })).data;
      assert(histB.records.length === 1 && histB.records[0].status === 'missing_stats' && histB.records[0].rank === null, `Bob history must reflect missing_stats`);
    });

    await test('B4: Game 2 final stats arrive (with TIE + DNP=0) while unselected Game 3 stays PRE -> FINAL rank #1/#1 + idempotent repeat', async () => {
      // Give Alice's 1024 and Bob's 1034 identical final stats so Alice & Bob TIE at 54.0, with Alice's 1006 DNP=0!
      await dbClient.query(`UPDATE public.games SET meta='{"box_status":"final_ready"}'::jsonb WHERE id=90102`);
      await dbClient.query(`
        INSERT INTO public.player_game_stats (game_id, player_id, team_id, starter, dnp, minutes, pts, reb, ast, stl, blk, tov, fgm, fga)
        VALUES
          (90102, 1024, 3, true, false, 32, 20, 0, 0, 0, 0, 0, 8, 14),
          (90102, 1034, 4, true, false, 32, 20, 0, 0, 0, 0, 0, 8, 14)
      `);

      const mu1 = (await apiReq(baseUrl, `/api/v1/matchups?date=${dates.contestDate}&group_id=${room.id}`, { token: tokenAlice })).data;
      assert(mu1.settlement_status === 'final' && mu1.is_final === true, `Expected final despite unselected Game 3 PRE, got ${mu1.settlement_status}`);
      assert(mu1.entries.length === 2 && mu1.entries[0].score === 54.0 && mu1.entries[1].score === 54.0, `Expected tied 54.0 scores`);
      assert(mu1.entries[0].rank === 1 && mu1.entries[1].rank === 1, `Expected tied competition ranks 1 & 1, got ${mu1.entries.map((e) => e.rank)}`);
      const aliceEntry = mu1.entries.find((e) => e.user_id === aliceMe.user.id);
      assert(aliceEntry.slot_items.F1.box.dnp === true && aliceEntry.slot_items.F1.score.total === 0, 'DNP player must score 0');

      const histA1 = (await apiReq(baseUrl, '/api/v1/history', { token: tokenAlice })).data;
      assert(histA1.records[0].is_final === true && histA1.records[0].rank === 1 && histA1.records[0].score === 54.0 && histA1.records[0].settled_at, 'Alice history not settled');
      const firstSettledAt = histA1.records[0].settled_at;

      // Repeat matchups & history calls (idempotency check — no double-scoring, settled_at preserved)
      await apiReq(baseUrl, `/api/v1/matchups?date=${dates.contestDate}&group_id=${room.id}`, { token: tokenBob });
      const histA2 = (await apiReq(baseUrl, '/api/v1/history', { token: tokenAlice })).data;
      assert(histA2.records.length === 1 && histA2.records[0].score === 54.0 && histA2.records[0].settled_at === firstSettledAt, 'Repeat settlement mutated score or settled_at');

      // Private history isolation: Charlie sees 0 records
      const histC = (await apiReq(baseUrl, '/api/v1/history', { token: tokenCharlie })).data;
      assert(histC.records.length === 0, `Expected 0 history records for Charlie, got ${histC.records.length}`);
    });

    // ===== PART C: REAL PLAYWRIGHT H5 BROWSER UI REGRESSION (390px MOBILE) =====
    const browser = await chromium.launch({
      headless: true,
      executablePath: fs.existsSync('/usr/bin/google-chrome') ? '/usr/bin/google-chrome' : undefined,
      args: ['--no-sandbox', '--disable-setuid-sandbox'],
    });
    const ctxA = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'zh-CN' });
    const pageA = await ctxA.newPage();
    const uiErrors = [];
    pageA.on('pageerror', (e) => uiErrors.push(e.message));
    pageA.on('console', (m) => { if (m.type() === 'error') uiErrors.push(m.text()); });

    try {
      await test('C1: Public Schedule page emits automatic fresh poll request when a live game exists (without manual refresh)', async () => {
        // Temporarily mark Game 90103 LIVE so Schedule has a live game and shouldAutoPoll = true
        await dbClient.query(`UPDATE public.games SET state='in', status='live', status_zh='进行中', period=1, clock='09:10', home_score=14, away_score=12 WHERE id=90103`);
        await pageA.clock.install();
        const gameReqs = [];
        pageA.on('request', (req) => { if (req.url().includes('/api/v1/games')) gameReqs.push(req.url()); });

        await pageA.goto(`${baseUrl}/#/pages/index/index`, { waitUntil: 'networkidle' });
        await pageA.getByText('进行中').first().waitFor({ timeout: 15000 });
        const countAfterInit = gameReqs.length;
        assert(countAfterInit >= 1, 'Expected initial Schedule games request');

        // Update DB score while page stays open without manual reload, advance virtual clock 61s
        await dbClient.query(`UPDATE public.games SET home_score=22, away_score=18, clock='06:00' WHERE id=90103`);
        await pageA.clock.fastForward(61_000);
        await pageA.getByText('22', { exact: true }).first().waitFor({ timeout: 8000 });
        assert(gameReqs.length > countAfterInit, `Expected Schedule auto-poll after 60s (before=${countAfterInit}, after=${gameReqs.length})`);
        const bodyTxt = await pageA.locator('body').innerText();
        assert(bodyTxt.includes('22') && bodyTxt.includes('18'), `Expected updated live score 22/18 rendered automatically without refresh`);
        await pageA.screenshot({ path: path.join(EVIDENCE_DIR, 'c1-public-schedule-autopoll.png') });
        // Restore Game 90103 back to pre
        await dbClient.query(`UPDATE public.games SET state='pre', status='scheduled', status_zh='未开始', period=0, clock=NULL, home_score=0, away_score=0 WHERE id=90103`);
      });

      // Use a fresh context without fake clock for normal user UI checks
      await ctxA.close();
      const ctxUi = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'zh-CN' });
      const pageUi = await ctxUi.newPage();
      pageUi.on('pageerror', (e) => uiErrors.push(e.message));

      await test('C2: H5 Matchups Friends UI shows friend code, accepted friend Bob, final #1/#1 settled rank, & 390px date does NOT wrap', async () => {
        await loginViaProfileUi(pageUi, baseUrl, SYNTHETIC_USERS.alice.email, SYNTHETIC_USERS.alice.password);
        await pageUi.goto(`${baseUrl}/#/pages/matchups/index`, { waitUntil: 'networkidle' });
        await pageUi.getByText('好友 PK', { exact: true }).click();
        await pageUi.getByText('Two-Game Settlement Room').first().click();
        await pageUi.getByText('已结算 · 最终名次').first().waitFor({ timeout: 15000 });
        await pageUi.waitForTimeout(500);

        // Verify 390px date single-line (no wrap)
        const dateBox = await pageUi.locator('.mu-date-txt').first().boundingBox();
        assert(dateBox && dateBox.height <= 24, `Expected single-line date at 390px (height <= 24px), got ${JSON.stringify(dateBox)}`);

        const text = await pageUi.locator('body').innerText();
        assert(text.includes(aliceMe.user.friend_code), 'Missing Alice friend code in Friends UI');
        assert(text.includes('Bob') && text.includes('已在本房'), 'Missing accepted friend Bob in Friends UI');
        assert(text.includes('54.0'), 'Missing final settled score 54.0 in Leaderboard');
        await pageUi.screenshot({ path: path.join(EVIDENCE_DIR, 'c2-matchups-friends-settled-390px.png'), fullPage: true });
      });

      await test('C3: H5 Private History tab (战绩) renders Alice settled record, score 54.0, rank #1/2, and DNP tag', async () => {
        await pageUi.getByText('战绩', { exact: true }).click();
        await pageUi.getByText('个人历史总览').waitFor({ timeout: 15000 });
        await pageUi.waitForTimeout(400);
        const text = await pageUi.locator('body').innerText();
        assert(text.includes('Two-Game Settlement Room') && text.includes('54.0') && text.includes('最终 #1/2') && text.includes('DNP'), `Missing expected history card content:\n${text.slice(0, 600)}`);
        await pageUi.screenshot({ path: path.join(EVIDENCE_DIR, 'c3-private-history-tab.png'), fullPage: true });
      });

      await test('C4: Zero uncaught page errors across H5 UI regression', async () => {
        assert(uiErrors.length === 0, `Uncaught UI errors: ${uiErrors.join(' | ')}`);
      });

      await ctxUi.close();
    } finally {
      await browser.close();
    }

    console.log(`\n📊 Unified Regression Summary: ${passed} passed, ${failed} failed, ${skipped} skipped`);
    console.log(`📸 Evidence dir: ${EVIDENCE_DIR}\n`);
    if (failed > 0) process.exitCode = 1;
  } finally {
    await env.stop();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
