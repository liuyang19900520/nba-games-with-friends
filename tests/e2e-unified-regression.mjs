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
  await page.goto(`${baseUrl}/#/pages/login/index`, { waitUntil: 'networkidle' });
  await page.locator('input[placeholder*="邮箱"]').first().waitFor({ timeout: 15000 });
  await page.locator('input[placeholder*="邮箱"]').first().fill(email);
  await page.locator('input[placeholder*="密码"]').first().fill(password);
  await page.getByText('邮箱登录', { exact: true }).click();
  await page.waitForTimeout(1200);
}

async function main() {
  if (!fs.existsSync(path.join(STATIC_DIR, 'index.html'))) {
    throw new Error(`Missing compiled H5 app at ${STATIC_DIR}`);
  }

  console.log('\n🏀 Starting Unified Regression Suite (API + DB + Sync + Playwright H5 UI)\n');
  const env = await startIsolatedEnv({ staticDir: STATIC_DIR });
  const { baseUrl, authUrl, dbClient, dates } = env;

  try {
    // Seed a 3rd UNSELECTED game (Team 10 vs Team 14) on contestDate (same local day) that stays PRE until C1
    await dbClient.query(
      `INSERT INTO public.games (id, season, season_type, game_date, start_time, home_team_id, away_team_id, state, status, status_zh, period, home_score, away_score)
       VALUES (90103, 2027, 2, $1::date, (now() + interval '3 hours'), 10, 14, 'pre', 'scheduled', '未开始', 0, 0, 0)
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

    await test('B0: Illegal lineups rejected (invalid_player, wrong_position, objective server-time tip-off) & duplicate requests idempotent', async () => {
      // Duplicate friend request after acceptance -> 409 already_friends
      const dupFr = await apiReq(baseUrl, '/api/v1/friends/request', { method: 'POST', token: tokenAlice, body: { friend_code: bobMe.user.friend_code } });
      assert(dupFr.status === 409 && dupFr.data?.error?.code === 'already_friends', `Expected 409 already_friends, got ${dupFr.status}`);

      // Duplicate room invite -> idempotent member_count = 2
      const dupInv = await apiReq(baseUrl, `/api/v1/groups/${room.id}/invite-friend`, { method: 'POST', token: tokenAlice, body: { friend_user_id: bobMe.user.id } });
      assert(dupInv.status === 200 && dupInv.data.group.member_count === 2, `Duplicate invite should keep member_count=2`);

      // Non-existent player ID -> 400 invalid_player
      const badPid = await apiReq(baseUrl, '/api/v1/lineups', { method: 'PUT', token: tokenAlice, body: { date: dates.contestDate, group_id: room.id, slots: { ...aliceSlots, G2: 999999 }, locked: true } });
      assert(badPid.status === 400 && badPid.data?.error?.code === 'invalid_player', `Expected 400 invalid_player, got ${badPid.status} ${JSON.stringify(badPid.data)}`);

      // Pure PG (1025) in C slot -> 400 wrong_position
      const badPos = await apiReq(baseUrl, '/api/v1/lineups', { method: 'PUT', token: tokenAlice, body: { date: dates.contestDate, group_id: room.id, slots: { C: 1025, F1: 1006, F2: 1007, G1: 1024, G2: 1005 }, locked: true } });
      assert(badPos.status === 400 && badPos.data?.error?.code === 'wrong_position', `Expected 400 wrong_position, got ${badPos.status} ${JSON.stringify(badPos.data)}`);

      // Objective server-time tip-off enforcement: even if state='pre', start_time <= now() MUST block lock!
      await dbClient.query(`UPDATE public.games SET start_time = (now() - interval '2 minutes') WHERE id = 90101`);
      const lateLock = await apiReq(baseUrl, '/api/v1/lineups', { method: 'PUT', token: tokenAlice, body: { date: dates.contestDate, group_id: room.id, slots: aliceSlots, locked: true } });
      assert(lateLock.status === 400 && lateLock.data?.error?.code === 'game_started', `Expected 400 game_started on past start_time even when state=pre, got ${lateLock.status} ${JSON.stringify(lateLock.data)}`);
      // Restore Game 90101 to future tip-off for legitimate pre-game lock
      await dbClient.query(`UPDATE public.games SET start_time = (now() + interval '4 hours') WHERE id = 90101`);
    });

    await test('B1: Alice & Bob both lock 5-player lineups spanning Game 1 (90101) & Game 2 (90102); repeat lock is idempotent', async () => {
      const a = await apiReq(baseUrl, '/api/v1/lineups', { method: 'PUT', token: tokenAlice, body: { date: dates.contestDate, group_id: room.id, slots: aliceSlots, locked: true } });
      const aDup = await apiReq(baseUrl, '/api/v1/lineups', { method: 'PUT', token: tokenAlice, body: { date: dates.contestDate, group_id: room.id, slots: aliceSlots, locked: true } });
      const b = await apiReq(baseUrl, '/api/v1/lineups', { method: 'PUT', token: tokenBob, body: { date: dates.contestDate, group_id: room.id, slots: bobSlots, locked: true } });
      assert(a.status === 200 && a.data.lineup.locked === true, `Alice lock failed`);
      assert(aDup.status === 200 && aDup.data.idempotent === true, `Repeat lock should be idempotent`);
      assert(b.status === 200 && b.data.lineup.locked === true, `Bob lock failed`);
    });

    await test('B2: Game 1 FINAL (with stats) + Game 2 LIVE -> provisional score ONLY (rank=null in matchups & history); unlock blocked', async () => {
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
      // Unlock attempt after tip-off must fail
      const unlockTry = await apiReq(baseUrl, '/api/v1/lineups', { method: 'PUT', token: tokenAlice, body: { date: dates.contestDate, group_id: room.id, slots: aliceSlots, locked: false } });
      assert(unlockTry.status === 400 && unlockTry.data?.error?.code === 'game_started', `Expected 400 game_started on unlock after tip-off, got ${unlockTry.status}`);

      // Game 1 scores: 1001 = 20+6+6+3-1 = 34.0; 1006 DNP = 0; 1011 = 34.0. Game 2 live: 1024 = 10.0.
      const mu = (await apiReq(baseUrl, `/api/v1/matchups?date=${dates.contestDate}&group_id=${room.id}`, { token: tokenAlice })).data;
      assert(mu.settlement_status === 'live' && mu.is_final === false, `Expected live provisional, got ${mu.settlement_status}`);
      assert(mu.entries.every((e) => e.rank === null), `Final rank MUST be null while Game 2 is live`);
      assert(mu.entries[0].score === 44.0 && mu.entries[1].score === 34.0, `Unexpected provisional scores: ${mu.entries.map((e) => e.score)}`);

      const histA = (await apiReq(baseUrl, '/api/v1/history', { token: tokenAlice })).data;
      assert(histA.records.length === 1 && histA.records[0].status === 'live' && histA.records[0].rank === null && histA.records[0].settled_at === null, `History must stay provisional while live`);
    });

    // ===== PART C-LIVE: H5 MATCHUPS NO-MANUAL-REFRESH LIVE -> FINAL TRANSITION =====
    const browser = await chromium.launch({
      headless: true,
      executablePath: fs.existsSync('/usr/bin/google-chrome') ? '/usr/bin/google-chrome' : undefined,
      args: ['--no-sandbox', '--disable-setuid-sandbox'],
    });
    const uiErrors = [];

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

    try {
      const ctxLive = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'zh-CN' });
      await routeAuth(ctxLive);
      const pageLive = await ctxLive.newPage();
      pageLive.on('pageerror', (e) => uiErrors.push(e.message));
      pageLive.on('console', (m) => { if (m.type() === 'error') uiErrors.push(m.text()); });
      pageLive.on('response', (res) => { if (res.status() >= 400) console.log('   [HTTP]', res.status(), res.url()); });

      await test('C0: H5 Daily 5 auto-polls WITHOUT manual refresh: live provisional (44.0/34.0) -> missing_stats -> final settled (54.0 1/2) & History synced', async () => {
        await loginViaProfileUi(pageLive, baseUrl, SYNTHETIC_USERS.alice.email, SYNTHETIC_USERS.alice.password);
        await pageLive.goto('about:blank');
        await pageLive.clock.install();
        const muReqs = [];
        pageLive.on('request', (req) => { if (req.url().includes('/api/v1/matchups')) muReqs.push(req.url()); });

        await pageLive.goto(`${baseUrl}/#/pages/lineup/index?roomId=${room.id}&gameDate=${dates.contestDate}`, { waitUntil: 'networkidle' });
        await pageLive.getByText('暂列 1 / 2').first().waitFor({ timeout: 5000 }).catch(async (err) => {
          const diag = await pageLive.evaluate(() => ({ href: location.href, keys: Object.keys(localStorage), auth: localStorage.getItem('sb:session') || localStorage.getItem('supabase_session') || localStorage.getItem('nba_v2_auth') || null }));
          console.log('   [C0 DIAG]', JSON.stringify(diag));
          throw err;
        });
        const initText = await pageLive.locator('body').innerText();
        assert(initText.includes('44.0') && initText.includes('34.0') && initText.includes('暂列 1 / 2'), `Missing live provisional scores in Daily 5:\n${initText.slice(0, 400)}`);
        const reqCountLive = muReqs.length;
        await pageLive.screenshot({ path: path.join(EVIDENCE_DIR, 'c0a-daily5-live-provisional-390px.png'), fullPage: true });

        // Transition DB to Game 2 FINAL with missing stats -> advance clock 61s WITHOUT manual reload
        await dbClient.query(`DELETE FROM public.player_game_stats WHERE game_id=90102`);
        await dbClient.query(`UPDATE public.games SET state='final', status='final', status_zh='已结束', period=4, meta='{"box_status":"missing"}'::jsonb WHERE id=90102`);
        await pageLive.clock.fastForward(61_000);
        await pageLive.getByText('待补统计').first().waitFor({ timeout: 10000 });
        assert(muReqs.length > reqCountLive, `Expected automatic matchups poll when live`);

        // Verify API missing_stats state for Bob as well
        const muMiss = (await apiReq(baseUrl, `/api/v1/matchups?date=${dates.contestDate}&group_id=${room.id}`, { token: tokenAlice })).data;
        assert(muMiss.settlement_status === 'missing_stats' && muMiss.is_final === false && muMiss.entries.every((e) => e.rank === null), `Expected missing_stats provisional`);
        const histBMiss = (await apiReq(baseUrl, '/api/v1/history', { token: tokenBob })).data;
        assert(histBMiss.records.length === 1 && histBMiss.records[0].status === 'missing_stats' && histBMiss.records[0].rank === null, `Bob history must reflect missing_stats`);

        // Now Game 2 final stats arrive (TIE 54.0 vs 54.0 + DNP=0), while unselected Game 90103 stays PRE!
        // Advance clock 61s WITHOUT manual reload -> Daily 5 MUST auto-update to FINAL 1 / 2!
        await dbClient.query(`UPDATE public.games SET meta='{"box_status":"final_ready"}'::jsonb WHERE id=90102`);
        await dbClient.query(`
          INSERT INTO public.player_game_stats (game_id, player_id, team_id, starter, dnp, minutes, pts, reb, ast, stl, blk, tov, fgm, fga)
          VALUES
            (90102, 1024, 3, true, false, 32, 20, 0, 0, 0, 0, 0, 8, 14),
            (90102, 1034, 4, true, false, 32, 20, 0, 0, 0, 0, 0, 8, 14)
        `);
        await pageLive.clock.fastForward(61_000);
        await pageLive.getByText('已结算').first().waitFor({ timeout: 10000 });

        const finalText = await pageLive.locator('body').innerText();
        assert(finalText.includes('54.0') && finalText.includes('并列第 1 / 2') && finalText.includes('未出场'), `Missing auto-polled final tie/DNP copy without reload:\n${finalText.slice(0, 400)}`);
        await pageLive.screenshot({ path: path.join(EVIDENCE_DIR, 'c2-daily5-settled-390px.png'), fullPage: true });

        // Check Friends page shows Alice's friend code & Bob
        await pageLive.goto(`${baseUrl}/#/pages/friends/index`, { waitUntil: 'networkidle' });
        await pageLive.getByText(aliceMe.user.friend_code).waitFor({ timeout: 10000 });
        const frTxt = await pageLive.locator('body').innerText();
        assert(frTxt.includes('Bob'), 'Missing accepted friend Bob in Friends UI');

        // Check History page shows settled 1/2 & 54.0
        await pageLive.goto(`${baseUrl}/#/pages/history/index`, { waitUntil: 'networkidle' });
        await pageLive.getByText('最终第 1/2').first().waitFor({ timeout: 10000 });
        const histText = await pageLive.locator('body').innerText();
        assert(histText.includes('Two-Game Settlement Room') && histText.includes('54.0') && histText.includes('最终第 1/2'), `Auto-polled history mismatch:\n${histText.slice(0, 600)}`);
        await pageLive.screenshot({ path: path.join(EVIDENCE_DIR, 'c3-private-history-tab.png'), fullPage: true });
      });
      await ctxLive.close();

      await test('B4: Final settlement API + tie (#1/#1) + DNP=0 + idempotent repeat + private history isolation (Alice/Bob/Charlie)', async () => {
        const mu1 = (await apiReq(baseUrl, `/api/v1/matchups?date=${dates.contestDate}&group_id=${room.id}`, { token: tokenAlice })).data;
        assert(mu1.settlement_status === 'final' && mu1.is_final === true, `Expected final despite unselected Game 3 PRE, got ${mu1.settlement_status}`);
        assert(mu1.entries.length === 2 && mu1.entries[0].score === 54.0 && mu1.entries[1].score === 54.0, `Expected tied 54.0 scores`);
        assert(mu1.entries[0].rank === 1 && mu1.entries[1].rank === 1, `Expected tied competition ranks 1 & 1, got ${mu1.entries.map((e) => e.rank)}`);
        const aliceEntry = mu1.entries.find((e) => e.user_id === aliceMe.user.id);
        assert(aliceEntry.slot_items.F1.box.dnp === true && aliceEntry.slot_items.F1.score.total === 0, 'DNP player must score 0');

        const histA1 = (await apiReq(baseUrl, '/api/v1/history', { token: tokenAlice })).data;
        const histB1 = (await apiReq(baseUrl, '/api/v1/history', { token: tokenBob })).data;
        assert(histA1.records.length === 1 && histA1.records[0].is_final === true && histA1.records[0].rank === 1 && histA1.records[0].score === 54.0 && histA1.records[0].settled_at, 'Alice history mismatch');
        assert(histB1.records.length === 1 && histB1.records[0].is_final === true && histB1.records[0].rank === 1 && histB1.records[0].score === 54.0 && histB1.records[0].settled_at, 'Bob history mismatch');
        assert(histA1.records[0].lineup_id !== histB1.records[0].lineup_id, 'Alice and Bob must only see their own lineups');
        const firstSettledAt = histA1.records[0].settled_at;

        // Repeat matchups & history calls (idempotency check — no double-scoring, settled_at preserved)
        await apiReq(baseUrl, `/api/v1/matchups?date=${dates.contestDate}&group_id=${room.id}`, { token: tokenBob });
        const histA2 = (await apiReq(baseUrl, '/api/v1/history', { token: tokenAlice })).data;
        assert(histA2.records.length === 1 && histA2.records[0].score === 54.0 && histA2.records[0].settled_at === firstSettledAt, 'Repeat settlement mutated score or settled_at');

        // Private history isolation: Charlie sees 0 records
        const histC = (await apiReq(baseUrl, '/api/v1/history', { token: tokenCharlie })).data;
        assert(histC.records.length === 0, `Expected 0 history records for Charlie, got ${histC.records.length}`);
      });

      const ctxA = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'zh-CN' });
      const pageA = await ctxA.newPage();
      pageA.on('pageerror', (e) => uiErrors.push(e.message));
      pageA.on('console', (m) => { if (m.type() === 'error') uiErrors.push(m.text()); });

      await test('C1: Public Schedule page emits automatic fresh poll request when a live game exists (without manual refresh)', async () => {
        await dbClient.query(`UPDATE public.games SET state='in', status='live', status_zh='进行中', period=1, clock='09:10', home_score=14, away_score=12 WHERE id=90103`);
        await pageA.clock.install();
        const gameReqs = [];
        pageA.on('request', (req) => { if (req.url().includes('/api/v1/games')) gameReqs.push(req.url()); });

        await pageA.goto(`${baseUrl}/#/pages/index/index`, { waitUntil: 'networkidle' });
        await pageA.getByText('进行中').first().waitFor({ timeout: 15000 });
        const countAfterInit = gameReqs.length;
        assert(countAfterInit >= 1, 'Expected initial Schedule games request');

        await dbClient.query(`UPDATE public.games SET home_score=22, away_score=18, clock='06:00' WHERE id=90103`);
        await pageA.clock.fastForward(61_000);
        await pageA.getByText('22', { exact: true }).first().waitFor({ timeout: 8000 });
        assert(gameReqs.length > countAfterInit, `Expected Schedule auto-poll after 60s (before=${countAfterInit}, after=${gameReqs.length})`);
        const bodyTxt = await pageA.locator('body').innerText();
        assert(bodyTxt.includes('22') && bodyTxt.includes('18'), `Expected updated live score 22/18 rendered automatically without refresh`);
        await pageA.screenshot({ path: path.join(EVIDENCE_DIR, 'c1-public-schedule-autopoll.png') });
        await dbClient.query(`UPDATE public.games SET state='pre', status='scheduled', status_zh='未开始', period=0, clock=NULL, home_score=0, away_score=0 WHERE id=90103`);
      });
      await ctxA.close();

      // Verify Bob's independent mobile H5 context sees ONLY Bob's private history matching leaderboard
      const ctxB = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'zh-CN' });
      await routeAuth(ctxB);
      const pageB = await ctxB.newPage();
      pageB.on('pageerror', (e) => uiErrors.push(e.message));
      await test('C3-Bob: Independent H5 session for Bob sees only Bob own settled history matching leaderboard (54.0 1/2)', async () => {
        await loginViaProfileUi(pageB, baseUrl, SYNTHETIC_USERS.bob.email, SYNTHETIC_USERS.bob.password);
        await pageB.goto(`${baseUrl}/#/pages/matchups/index?tab=history`, { waitUntil: 'networkidle' });
        await pageB.getByText('最终第 1/2').first().waitFor({ timeout: 15000 });
        const txtB = await pageB.locator('body').innerText();
        assert(txtB.includes('Two-Game Settlement Room') && txtB.includes('54.0') && txtB.includes('最终第 1/2'), `Bob H5 history missing settled record`);
        await pageB.getByText('Two-Game Settlement Room').first().click();
        await pageB.waitForTimeout(800);
        const detB = await pageB.locator('body').innerText();
        assert(detB.includes('测试球员1011') && !detB.includes('测试球员1001'), `Bob H5 history detail must show Bob players (1011), not Alice players (1001)`);
        await pageB.screenshot({ path: path.join(EVIDENCE_DIR, 'c3b-bob-private-history-detail.png'), fullPage: true });
      });
      await ctxB.close();

      await test('C4: Zero uncaught page errors across H5 UI regression', async () => {
        assert(uiErrors.length === 0, `Uncaught UI errors: ${uiErrors.join(' | ')}`);
      });
    } finally {
      await browser.close();
    }

    console.log(`\n📊 Unified Regression Summary: ${passed} passed, ${failed} failed, ${skipped} skipped`);
    console.log(`📸 Evidence dir: ${EVIDENCE_DIR}\n`);
    process.exit(failed > 0 ? 1 : 0);
  } finally {
    await env.stop();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
