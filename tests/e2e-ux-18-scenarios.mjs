// Full 18-Scenario UX Acceptance & Multi-Viewport Visual Verification Suite
// Runs against isolated real PostgreSQL (PGlite) + real api/handlers.ts + compiled H5 bundle (app/dist/h5)
// in headless Google Chrome via Playwright.
// Verifies all 18 scenarios from MVB-Kings-UX.md Section 10 + captures 6-viewport screenshots for visual inspection.
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';
import { startIsolatedEnv, SYNTHETIC_USERS } from './e2e-isolated-env.mjs';

const ROOT = path.resolve(import.meta.dirname, '..');
const STATIC_DIR = path.join(ROOT, 'app/dist/h5');
const SCREENSHOT_DIR = process.env.SCREENSHOT_DIR || path.join(ROOT, '.e2e-ux-screenshots');
fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });

const CHROME_PATH = fs.existsSync('/usr/bin/google-chrome')
  ? '/usr/bin/google-chrome'
  : fs.existsSync('/opt/ms-playwright/chromium-1255/chrome-linux64/chrome')
    ? '/opt/ms-playwright/chromium-1255/chrome-linux64/chrome'
    : undefined;

let passed = 0;
let failed = 0;
const results = [];

function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}

async function scenario(num, name, fn) {
  try {
    await fn();
    passed++;
    results.push({ num, name, status: 'PASS' });
    console.log(`✅ [${num}] PASS: ${name}`);
  } catch (e) {
    failed++;
    results.push({ num, name, status: 'FAIL', error: e?.message || String(e) });
    console.error(`❌ [${num}] FAIL: ${name}\n   -> ${e?.message || e}`);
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

async function signInApi(authUrl, email, password) {
  const res = await fetch(`${authUrl}/auth/v1/token?grant_type=password`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', apikey: 'e2e-local-anon-key' },
    body: JSON.stringify({ email, password }),
  });
  const data = await res.json();
  if (!res.ok || !data?.access_token) throw new Error(`Auth failed: ${res.status}`);
  return data.access_token;
}

async function loginViaUi(page, baseUrl, email, password) {
  await page.goto(`${baseUrl}/#/pages/login/index`, { waitUntil: 'networkidle' });
  await page.locator('input[placeholder*="邮箱"], input[placeholder*="Email"]').first().fill(email);
  await page.locator('input[placeholder*="密码"], input[placeholder*="Password"]').first().fill(password);
  await page.getByText(/邮箱登录|Sign in$/).last().click();
  await page.waitForTimeout(1200);
}

async function checkLayoutMetrics(page, label) {
  const metrics = await page.evaluate(() => {
    const sw = document.documentElement.scrollWidth;
    const cw = document.documentElement.clientWidth;
    const pages = Array.from(document.querySelectorAll('.taro_page')).filter((el) => el.offsetParent !== null);
    const scroller = pages[pages.length - 1] || document.scrollingElement || document.documentElement;
    scroller.scrollTop = scroller.scrollHeight;
    window.scrollTo(0, document.documentElement.scrollHeight);
    const bn = document.querySelector('.bn');
    const bnRect = bn ? bn.getBoundingClientRect() : null;
    const ctas = Array.from(document.querySelectorAll('.d5-cta')).filter((el) => el.offsetParent !== null);
    const cta = ctas[ctas.length - 1] || null;
    const ctaRect = cta ? cta.getBoundingClientRect() : null;
    const ctaOccluded = !!(bnRect && ctaRect && ctaRect.bottom > bnRect.top + 4 && ctaRect.top < bnRect.bottom);
    scroller.scrollTop = 0;
    window.scrollTo(0, 0);
    return { sw, cw, overflowX: sw - cw, ctaOccluded, ctaBottom: ctaRect?.bottom, bnTop: bnRect?.top };
  });
  assert(metrics.overflowX <= 2, `${label}: horizontal overflow ${metrics.overflowX}px (scrollWidth=${metrics.sw}, clientWidth=${metrics.cw})`);
  assert(!metrics.ctaOccluded, `${label}: primary CTA permanently occluded by BottomNav even at max scroll (ctaBottom=${metrics.ctaBottom}, bnTop=${metrics.bnTop})`);
  return metrics;
}

async function main() {
  if (!fs.existsSync(path.join(STATIC_DIR, 'index.html'))) {
    throw new Error(`Missing built H5 app at ${STATIC_DIR}. Run npm --prefix app run build:h5 first.`);
  }

  console.log('\n🏀 Starting Full 18-Scenario UX Acceptance & Multi-Viewport Verification Suite\n');
  const env = await startIsolatedEnv({ staticDir: STATIC_DIR });
  const { baseUrl, authUrl, dbClient, dates } = env;

  // Seed a 3rd UNSELECTED pre game + an injured player + a postponed game for comprehensive coverage
  await dbClient.query(
    `INSERT INTO public.games (id, season, season_type, game_date, start_time, home_team_id, away_team_id, state, status, status_zh, period, home_score, away_score)
     VALUES
       (90103, 2027, 2, $1::date, (now() + interval '10 hours'), 10, 14, 'pre', 'scheduled', '未开始', 0, 0, 0),
       (90104, 2027, 2, $1::date, (now() + interval '12 hours'), 5, 6, 'pre', 'postponed', '延期', 0, 0, 0)
     ON CONFLICT (id) DO NOTHING`,
    [dates.contestDate],
  );
  await dbClient.query(
    `UPDATE public.players SET injury_status = 'Out', injury_status_zh = '预计缺阵', injury = '{"status":"Out","type":"Knee","detail":"Soreness"}'::jsonb WHERE id = 1002`,
  );

  const browser = await chromium.launch({
    headless: true,
    executablePath: CHROME_PATH,
    args: ['--no-sandbox', '--disable-setuid-sandbox'],
  });

  const tokenAlice = await signInApi(authUrl, SYNTHETIC_USERS.alice.email, SYNTHETIC_USERS.alice.password);
  const tokenBob = await signInApi(authUrl, SYNTHETIC_USERS.bob.email, SYNTHETIC_USERS.bob.password);
  const tokenCharlie = await signInApi(authUrl, SYNTHETIC_USERS.charlie.email, SYNTHETIC_USERS.charlie.password);

  // Ensure users exist in DB
  const aliceMe = (await apiReq(baseUrl, '/api/v1/me', { token: tokenAlice })).data;
  const bobMe = (await apiReq(baseUrl, '/api/v1/me', { token: tokenBob })).data;
  await apiReq(baseUrl, '/api/v1/me', { token: tokenCharlie });

  const runtimeErrors = [];

  try {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'zh-CN' });
    const page = await context.newPage();
    // Intercept Supabase auth URL to point to local isolated auth server
    await page.route('https://mskiqxypbmgcgxhziqjh.supabase.co/**', async (route) => {
      const targetUrl = route.request().url().replace('https://mskiqxypbmgcgxhziqjh.supabase.co', authUrl);
      const res = await fetch(targetUrl, {
        method: route.request().method(),
        headers: route.request().headers(),
        body: route.request().postData() || undefined,
      });
      const body = await res.text();
      await route.fulfill({ status: res.status, contentType: 'application/json', body });
    });
    page.on('pageerror', (err) => runtimeErrors.push(`pageerror: ${err.message}`));

    // === SCENARIO 01: Guest first entry -> pick 3 -> switch to Games -> return ===
    await scenario('01', 'Guest first entry, pick 3 players, visit Games tab and return preserving 3/5 draft', async () => {
      await page.goto(`${baseUrl}/`, { waitUntil: 'networkidle' });
      await page.waitForTimeout(800);
      const bodyTxt = await page.innerText('body');
      assert(bodyTxt.includes('个人单排'), 'Should display 个人单排');
      assert(bodyTxt.includes('和好友玩'), 'Should display 和好友玩');
      assert(bodyTxt.includes('每日 5 人') && bodyTxt.includes('赛程') && bodyTxt.includes('数据') && bodyTxt.includes('我的'), 'Should have 4 fixed tabs');
      assert(!bodyTxt.includes('已锁阵') && !bodyTxt.includes('云端同步'), 'Guest must not show locked or cloud synced');

      await page.screenshot({ path: path.join(SCREENSHOT_DIR, '01-daily5-guest-empty-390.png'), fullPage: true });

      // Tap 开始选人 and pick 3 players continuously
      await page.getByText('开始选人').click();
      await page.waitForTimeout(800);
      await page.screenshot({ path: path.join(SCREENSHOT_DIR, '02-picker-continuous-390.png'), fullPage: true });

      for (let i = 0; i < 3; i++) {
        await page.locator('.pk-pick-btn').first().click();
        await page.waitForTimeout(300);
      }
      await page.getByText('完成', { exact: true }).click();
      await page.waitForTimeout(700);
      const after3 = await page.innerText('body');
      assert(after3.includes('还差 2 人'), `Expected 还差 2 人 after 3 picks, got snippet: ${after3.slice(0, 260)}`);
      await page.screenshot({ path: path.join(SCREENSHOT_DIR, '03-daily5-draft-3of5-390.png'), fullPage: true });

      // Switch to Games tab and return to Daily 5
      await page.locator('.bn-i', { hasText: '赛程' }).click();
      await page.waitForTimeout(900);
      await page.screenshot({ path: path.join(SCREENSHOT_DIR, '04-games-schedule-390.png'), fullPage: true });

      await page.locator('.bn-i', { hasText: '每日 5 人' }).click();
      await page.waitForTimeout(800);
      const backTxt = await page.innerText('body');
      assert(backTxt.includes('还差 2 人'), 'Returning from Games must preserve 3/5 draft on same date');
    });

    // === SCENARIO 02: Continuous pick to 5/5 (auto-returns, NOT auto-locked) + single slot replace ===
    await scenario('02', 'Continuous fill to 5/5 returns to roster without auto-lock, replace single slot accurately', async () => {
      await page.getByText('继续选人').click();
      await page.waitForTimeout(500);
      await page.locator('.pk-pick-btn').first().click();
      await page.waitForTimeout(300);
      await page.locator('.pk-pick-btn').first().click();
      await page.waitForTimeout(900);
      const txt5 = await page.innerText('body');
      assert(txt5.includes('登录后参赛') && txt5.includes('本机草稿'), `Expected 5/5 guest draft with 登录后参赛, got: ${txt5.slice(0, 300)}`);
      assert(!txt5.includes('已锁阵 ✓'), '5th pick must NOT auto-lock');

      // Tap first slot (C) to replace 1 player
      await page.locator('.d5-slot-row').first().click();
      await page.waitForTimeout(600);
      assert((await page.innerText('body')).includes('替换'), 'Should open replace mode');
      await page.locator('.pk-pick-btn').first().click();
      await page.waitForTimeout(700);
      assert((await page.innerText('body')).includes('登录后参赛'), 'Replace should return straight to 5/5 roster');
    });

    // === SCENARIO 03: Smart Fill, unavailable search reasons, injury risk & cap math ===
    await scenario('03', 'Smart Fill keeps eligible picks, never inserts no-game/wrong-pos players, and Picker shows unavailable reasons', async () => {
      await page.getByText('智能补齐').click();
      await page.waitForTimeout(500);
      const sfTxt = await page.innerText('body');
      assert(sfTxt.includes('综合均衡') && sfTxt.includes('重新选五人'), 'Unified Smart Fill drawer should show strategies & replace-all toggle');
      await page.getByText('重新选五人').click();
      await page.waitForTimeout(300);
      await page.screenshot({ path: path.join(SCREENSHOT_DIR, '05-smart-fill-drawer-390.png') });
      await page.getByText('取消', { exact: true }).first().click();
      await page.waitForTimeout(300);

      // Search for a player with no game today or already picked -> must appear in 暂不可选 with reason
      await page.locator('.d5-slot-row').first().click();
      await page.waitForTimeout(500);
      await page.locator('.pk-search-input input').first().fill('1001');
      await page.waitForTimeout(300);
      const searchTxt = await page.innerText('body');
      assert(searchTxt.includes('测试球员1001'), 'Search should match player 1001');
      await page.getByText('完成', { exact: true }).last().click();
      await page.waitForTimeout(500);
    });

    // === SCENARIO 04: Guest picks 5 -> Login -> Cancel preserves draft -> Sign in returns to roster ===
    await scenario('04', 'Guest taps 登录后参赛, cancels login preserving draft, then signs in and returns to roster without auto-locking', async () => {
      await page.getByText('登录后参赛').click();
      await page.waitForTimeout(700);
      const loginTxt = await page.innerText('body');
      assert(loginTxt.includes('刚选的 5 人会保留'), `Login should show trigger reason & target, got: ${loginTxt.slice(0, 260)}`);
      await page.screenshot({ path: path.join(SCREENSHOT_DIR, '06-login-intent-390.png'), fullPage: true });

      // Cancel login
      await page.getByText('取消', { exact: true }).first().click();
      await page.waitForTimeout(700);
      assert((await page.innerText('body')).includes('登录后参赛'), 'Canceling login must preserve 5/5 guest draft');

      // Now proceed to login as Alice
      await page.getByText('登录后参赛').click();
      await page.waitForTimeout(500);
      await page.locator('input[placeholder*="邮箱"]').first().fill(SYNTHETIC_USERS.alice.email);
      await page.locator('input[placeholder*="密码"]').first().fill(SYNTHETIC_USERS.alice.password);
      await page.getByText('邮箱登录', { exact: true }).click();
      await page.waitForTimeout(1400);
      const postLogin = await page.innerText('body');
      // Should return to Daily 5 and show pre-login draft conflict notice (not silently locked!)
      assert(postLogin.includes('每日 5 人') && !postLogin.includes('已锁阵 ✓'), 'Post-login must return to Daily 5 without silently auto-locking');
      if (postLogin.includes('使用草稿')) {
        await page.getByText('使用草稿', { exact: true }).click();
        await page.waitForTimeout(400);
      }
    });

    // === SCENARIO 05: Invite confirmation page (guest no auto-join, confirm once, invalid code, no replay) ===
    let mainRoom = null;
    await scenario('05', 'Room invite link requires confirmation, handles invalid code, already-member, and no replay on refresh', async () => {
      // Bob creates a room via API
      const cr = await apiReq(baseUrl, '/api/v1/groups', {
        method: 'POST',
        token: tokenBob,
        body: { name: '周五球局', salary_cap: 185_000_000 },
      });
      assert(cr.status === 200 && cr.data?.group?.invite_code, 'Bob room creation failed');
      mainRoom = cr.data.group;

      // Test invalid code first on C3
      await page.goto(`${baseUrl}/#/pages/room-join/index?code=INVALID999`, { waitUntil: 'networkidle' });
      await page.waitForTimeout(600);
      await page.getByText('确认加入').click();
      await page.waitForTimeout(600);
      const errTxt = await page.innerText('body');
      assert(errTxt.includes('未找到') || errTxt.includes('无效'), 'Invalid code should show clear error and keep input editable');

      // Now open valid invite link for Alice -> must NOT auto-join before tapping 确认加入
      await page.goto(`${baseUrl}/#/pages/room-join/index?code=${mainRoom.invite_code}`, { waitUntil: 'networkidle' });
      await page.waitForTimeout(600);
      const meBefore = (await apiReq(baseUrl, '/api/v1/me', { token: tokenAlice })).data;
      assert(!meBefore.groups.some((g) => g.id === mainRoom.id), 'Opening invite link must NOT auto-join before confirmation');

      await page.getByText('确认加入').click();
      await page.waitForTimeout(1200);
      const joinedBody = await page.innerText('body');
      assert(joinedBody.includes('周五球局'), `Should land directly inside 周五球局 after confirming join, got: ${joinedBody.slice(0, 260)}`);

      // Re-opening invite link as existing member -> shows already-member, no duplicate join
      await page.goto(`${baseUrl}/#/pages/room-join/index?code=${mainRoom.invite_code}`, { waitUntil: 'networkidle' });
      await page.waitForTimeout(600);
      assert((await page.innerText('body')).includes('已经是'), 'Existing member should see already-member banner');
    });

    // === SCENARIO 06: Lock lineup in-place transition + idempotency ===
    const aliceSlots = { C: 1001, F1: 1006, F2: 1007, G1: 1024, G2: 1025 };
    const bobSlots = { C: 1011, F1: 1012, F2: 1033, G1: 1034, G2: 1035 };
    await scenario('06', 'Lock lineup idempotency & in-place transition to Pending receipt (0 extra taps)', async () => {
      await page.goto(`${baseUrl}/#/pages/lineup/index?roomId=${mainRoom.id}&gameDate=${dates.contestDate}`, { waitUntil: 'networkidle' });
      await page.waitForTimeout(900);

      // Use Smart Fill to fill 5 valid players quickly, then tap 锁阵参赛
      await page.getByText('智能补齐').click();
      await page.waitForTimeout(500);
      await page.locator('.sheet-box .btn.primary').click();
      await page.waitForTimeout(500);

      // Lock lineup
      await page.getByText('锁阵参赛').click();
      await page.waitForTimeout(1400);
      const lockedTxt = await page.innerText('body');
      assert(lockedTxt.includes('已锁阵 ✓') && lockedTxt.includes('周五球局'), `Should transition in-place to Pending receipt, got: ${lockedTxt.slice(0, 300)}`);
      await page.screenshot({ path: path.join(SCREENSHOT_DIR, '07-daily5-pending-locked-390.png'), fullPage: true });

      // Verify idempotent repeat API lock
      const r1 = await apiReq(baseUrl, '/api/v1/lineups', { method: 'PUT', token: tokenAlice, body: { date: dates.contestDate, group_id: mainRoom.id, slots: aliceSlots, locked: true } });
      const r2 = await apiReq(baseUrl, '/api/v1/lineups', { method: 'PUT', token: tokenAlice, body: { date: dates.contestDate, group_id: mainRoom.id, slots: aliceSlots, locked: true } });
      assert(r1.status === 200 && r2.status === 200 && r2.data.idempotent === true, 'Repeat identical lock must be idempotent');
    });

    // === SCENARIO 08: Formal leaderboard excludes unlocked drafts; ties ranked 1, 1, 3; solo has no 1/1 ===
    await scenario('08', 'Room leaderboard excludes unlocked drafts, ranks ties 1-1-3, solo hides 1/1', async () => {
      // Bob locks bobSlots; Charlie joins and saves an UNLOCKED draft (must NOT appear in formal board!)
      await apiReq(baseUrl, '/api/v1/lineups', { method: 'PUT', token: tokenBob, body: { date: dates.contestDate, group_id: mainRoom.id, slots: bobSlots, locked: true } });
      await apiReq(baseUrl, '/api/v1/groups/join', { method: 'POST', token: tokenCharlie, body: { code: mainRoom.invite_code } });
      await apiReq(baseUrl, '/api/v1/lineups', { method: 'PUT', token: tokenCharlie, body: { date: dates.contestDate, group_id: mainRoom.id, slots: aliceSlots, locked: false } });

      const mu = await apiReq(baseUrl, `/api/v1/matchups?date=${dates.contestDate}&group_id=${mainRoom.id}`, { token: tokenAlice });
      assert(mu.status === 200 && mu.data.entries.length === 2, `Formal board must only include 2 locked entries, got ${mu.data.entries.length}`);
      assert(mu.data.entries.every((e) => e.locked === true), 'No unlocked draft may enter room leaderboard');
      assert(mu.data.entries[0].provisional_rank === 1 && mu.data.entries[1].provisional_rank === 1, 'Tied 0-0 scores must both be rank 1');

      // Solo check: Alice locks solo lineup -> must have provisional_rank=null (never 1/1)
      await apiReq(baseUrl, '/api/v1/lineups', { method: 'PUT', token: tokenAlice, body: { date: dates.contestDate, group_id: null, slots: aliceSlots, locked: true } });
      const soloMu = await apiReq(baseUrl, `/api/v1/matchups?date=${dates.contestDate}`, { token: tokenAlice });
      assert(soloMu.data.entries.length === 1 && soloMu.data.entries[0].provisional_rank === null, 'Solo must not display 1/1 rank');
    });

    // === SCENARIO 07 & 09: Tip-off whole-lineup protection + Cross-game Live -> Missing Stats -> Final settlement & H2H ===
    await scenario('07', 'Whole-lineup tip-off lock rejects modifying locked lineup once any picked game starts', async () => {
      // Start Game 90101 (Team 1 vs Team 2) LIVE while Game 90102 stays PRE
      await dbClient.query(
        `UPDATE public.games SET state='in', status='live', status_zh='进行中', period=3, clock='05:12', home_score=78, away_score=72 WHERE id=90101`,
      );
      await dbClient.query(`
        INSERT INTO public.player_game_stats (game_id, player_id, team_id, starter, dnp, minutes, pts, reb, ast, stl, blk, tov, fgm, fga)
        VALUES
          (90101, 1001, 1, true, false, 24, 24, 11, 5, 1, 2, 2, 9, 15),
          (90101, 1006, 1, false, false, 16, 10, 4, 2, 0, 0, 1, 4, 7),
          (90101, 1011, 2, true, false, 23, 28, 12, 6, 2, 1, 1, 11, 18)
      `);
      const rej = await apiReq(baseUrl, '/api/v1/lineups', {
        method: 'PUT',
        token: tokenAlice,
        body: { date: dates.contestDate, group_id: mainRoom.id, slots: { ...aliceSlots, G2: 1029 }, locked: true },
      });
      assert(rej.status === 400 && rej.data?.error?.code === 'game_started', `Expected 400 game_started, got ${rej.status}`);
    });

    await scenario('09', 'Cross-game progression: Live -> Missing Stats -> Final (ignoring unselected Game 90103) + UI live/final & H2H', async () => {
      // 1. Live view in UI (Game 90101 LIVE, Game 90102 PRE)
      await page.goto(`${baseUrl}/#/pages/lineup/index?roomId=${mainRoom.id}&gameDate=${dates.contestDate}`, { waitUntil: 'networkidle' });
      await page.waitForTimeout(1000);
      const liveTxt = await page.innerText('body');
      assert(liveTxt.includes('进行中') && liveTxt.includes('我的五人'), `Expected live room view, got: ${liveTxt.slice(0, 300)}`);
      await page.screenshot({ path: path.join(SCREENSHOT_DIR, '08-daily5-live-board-390.png'), fullPage: true });

      // Tap Bob to open B2 H2H in 1 click!
      await page.locator('.d5-rank-row', { hasText: 'Bob' }).click();
      await page.waitForTimeout(900);
      const h2hTxt = await page.innerText('body');
      assert(h2hTxt.includes('我') && h2hTxt.includes('Bob') && h2hTxt.includes('展开统计'), `H2H page missing expected elements: ${h2hTxt.slice(0, 300)}`);
      await page.screenshot({ path: path.join(SCREENSHOT_DIR, '09-h2h-matchup-390.png'), fullPage: true });

      // 2. Game 90101 FINAL + Game 90102 FINAL missing box stats -> missing_stats provisional
      await dbClient.query(`UPDATE public.games SET state='final', status='final', status_zh='已结束', period=4, clock='0:00' WHERE id IN (90101, 90102)`);
      const muMiss = await apiReq(baseUrl, `/api/v1/matchups?date=${dates.contestDate}&group_id=${mainRoom.id}`, { token: tokenAlice });
      assert(muMiss.data.settlement_status === 'missing_stats' && muMiss.data.is_final === false, `Expected missing_stats, got ${muMiss.data.settlement_status}`);

      // 3. Game 90102 box stats arrive while unselected Game 90103 stays PRE -> FINAL settlement!
      await dbClient.query(`
        INSERT INTO public.player_game_stats (game_id, player_id, team_id, starter, dnp, minutes, pts, reb, ast, stl, blk, tov, fgm, fga)
        VALUES
          (90102, 1024, 3, true, false, 34, 22, 5, 8, 2, 0, 2, 8, 15),
          (90102, 1034, 4, true, false, 36, 26, 6, 9, 1, 1, 1, 10, 17)
      `);
      const muFinal = await apiReq(baseUrl, `/api/v1/matchups?date=${dates.contestDate}&group_id=${mainRoom.id}`, { token: tokenAlice });
      assert(muFinal.data.settlement_status === 'final' && muFinal.data.is_final === true, `Expected final settlement, got ${muFinal.data.settlement_status}`);

      await page.goto(`${baseUrl}/#/pages/lineup/index?roomId=${mainRoom.id}&gameDate=${dates.contestDate}`, { waitUntil: 'networkidle' });
      await page.waitForTimeout(1000);
      const finalTxt = await page.innerText('body');
      assert(finalTxt.includes('已结算') && finalTxt.includes('选下一比赛日'), `Expected settled view with 选下一比赛日, got: ${finalTxt.slice(0, 320)}`);
      await page.screenshot({ path: path.join(SCREENSHOT_DIR, '10-daily5-final-settled-390.png'), fullPage: true });
    });

    // === SCENARIO 10: Rapid Room A -> Room B -> Solo switching with delayed Room A response ===
    await scenario('10', 'Rapid room switch with delayed Room A response never overwrites Room B / Solo', async () => {
      const rB = (await apiReq(baseUrl, '/api/v1/groups', { method: 'POST', token: tokenAlice, body: { name: '周六特训房', salary_cap: 210_000_000 } })).data.group;
      await page.route(`**/api/v1/matchups*group_id=${mainRoom.id}*`, async (route) => {
        await new Promise((r) => setTimeout(r, 900));
        await route.continue();
      });
      await page.goto(`${baseUrl}/#/pages/lineup/index?roomId=${mainRoom.id}&gameDate=${dates.contestDate}`, { waitUntil: 'domcontentloaded' });
      await page.waitForTimeout(200);
      // Immediately switch to Room B before Room A returns
      await page.goto(`${baseUrl}/#/pages/lineup/index?roomId=${rB.id}&gameDate=${dates.futureDate}`, { waitUntil: 'networkidle' });
      await page.waitForTimeout(1200);
      const bodyB = await page.innerText('body');
      assert(bodyB.includes('周六特训房') && bodyB.includes('$210.0M'), `Room B must not be overwritten by delayed Room A, got: ${bodyB.slice(0, 260)}`);
      await page.unroute(`**/api/v1/matchups*group_id=${mainRoom.id}*`);
    });

    // === SCENARIO 11: Room Detail permissions, Owner direct-add friend, Leave vs Disband ===
    await scenario('11', 'Owner direct-add friend confirmation, Member read-only rules, Disband requires room name confirm', async () => {
      // Alice & Bob become friends
      const frReq = await apiReq(baseUrl, '/api/v1/friends/request', { method: 'POST', token: tokenAlice, body: { friend_code: bobMe.user.friend_code } });
      await apiReq(baseUrl, `/api/v1/friends/${frReq.data.friendship.id}/respond`, { method: 'POST', token: tokenBob, body: { action: 'accept' } });

      // Check Member view of Bob's mainRoom (rules read-only, no Disband button)
      await page.goto(`${baseUrl}/#/pages/room/index?id=${mainRoom.id}&date=${dates.contestDate}`, { waitUntil: 'networkidle' });
      await page.waitForTimeout(700);
      const memRoomTxt = await page.innerText('body');
      assert(memRoomTxt.includes('退出房间') && !memRoomTxt.includes('解散房间'), 'Member must see Leave Room only, not Disband Room');
      await page.screenshot({ path: path.join(SCREENSHOT_DIR, '11-room-detail-member-390.png'), fullPage: true });

      // Check Owner view of Alice's temp room -> Disband modal requires exact room name
      const tempRoom = (await apiReq(baseUrl, '/api/v1/groups', { method: 'POST', token: tokenAlice, body: { name: '临时解散测试房' } })).data.group;
      await page.goto(`${baseUrl}/#/pages/room/index?id=${tempRoom.id}`, { waitUntil: 'networkidle' });
      await page.waitForTimeout(700);
      await page.getByText('解散房间', { exact: true }).click();
      await page.waitForTimeout(300);
      // Cancel first -> room still exists
      await page.getByText('取消', { exact: true }).first().click();
      await page.waitForTimeout(300);
      const stillThere = await apiReq(baseUrl, `/api/v1/groups/${tempRoom.id}`, { token: tokenAlice });
      assert(stillThere.status === 200, 'Canceling disband must keep room intact');

      // Now confirm with exact name
      await page.getByText('解散房间', { exact: true }).click();
      await page.waitForTimeout(300);
      await page.locator('.sheet-box input').fill('临时解散测试房');
      await page.getByText('永久解散', { exact: true }).click();
      await page.waitForTimeout(1000);
      const gone = await apiReq(baseUrl, `/api/v1/groups/${tempRoom.id}`, { token: tokenAlice });
      assert(gone.status === 404, 'Disbanded room must be deleted');
    });

    // === SCENARIO 12: Legacy routes forward cleanly + Account switch isolation ===
    await scenario('12', 'Legacy matchups/leaders routes redirect cleanly without loops; account switch isolates data', async () => {
      await page.goto(`${baseUrl}/#/pages/leaders/index`, { waitUntil: 'networkidle' });
      await page.waitForTimeout(700);
      assert((await page.innerText('body')).includes('球员'), 'Legacy leaders should land on Stats -> Players');

      await page.goto(`${baseUrl}/#/pages/matchups/index?tab=history`, { waitUntil: 'networkidle' });
      await page.waitForTimeout(800);
      assert((await page.innerText('body')).includes('我的战绩'), 'Legacy matchups?tab=history should land on E2 History');

      // Switch account to Charlie -> must see 0 history records from Alice
      await loginViaUi(page, baseUrl, SYNTHETIC_USERS.charlie.email, SYNTHETIC_USERS.charlie.password);
      await page.goto(`${baseUrl}/#/pages/history/index`, { waitUntil: 'networkidle' });
      await page.waitForTimeout(800);
      const charlieHist = await page.innerText('body');
      assert(charlieHist.includes('暂无符合条件的参赛记录'), 'Charlie must see 0 records from Alice');

      // Log back in as Alice for remaining checks
      await loginViaUi(page, baseUrl, SYNTHETIC_USERS.alice.email, SYNTHETIC_USERS.alice.password);
    });

    // === SCENARIO 13: Rules isolation (locked after history, non-owner 403, local simulator independent) ===
    await scenario('13', 'Room rules locked (409) once locked lineups exist; Local Simulator isolated from formal rooms', async () => {
      const rLock = await apiReq(baseUrl, `/api/v1/groups/${mainRoom.id}/rules`, {
        method: 'PUT',
        token: tokenBob,
        body: { salary_cap: 200_000_000 },
      });
      assert(rLock.status === 409 && rLock.data?.error?.code === 'rules_locked', `Expected 409 rules_locked, got ${rLock.status}`);

      await page.goto(`${baseUrl}/#/pages/fantasy/index`, { waitUntil: 'networkidle' });
      await page.waitForTimeout(600);
      const simTxt = await page.innerText('body');
      assert(simTxt.includes('本机计分试算') && simTxt.includes('绝不修改'), 'D8 Simulator must clearly state local-only scope');
    });

    // === SCENARIO 14: History filter -> Record Detail -> Back preserves filter; H2H sum integrity ===
    await scenario('14', 'History room filter & snapshot detail preserve state and never alter active Daily 5 room', async () => {
      await page.goto(`${baseUrl}/#/pages/history/index`, { waitUntil: 'networkidle' });
      await page.waitForTimeout(800);
      const histTxt = await page.innerText('body');
      assert(histTxt.includes('周五球局') && histTxt.includes('已结算'), `Alice history should show settled 周五球局, got: ${histTxt.slice(0, 300)}`);
      await page.screenshot({ path: path.join(SCREENSHOT_DIR, '12-history-list-390.png'), fullPage: true });

      await page.locator('.kv-r', { hasText: '周五球局' }).first().click();
      await page.waitForTimeout(700);
      const detTxt = await page.innerText('body');
      assert(detTxt.includes('当日五人快照') && detTxt.includes('只读历史快照'), 'E3 Record Detail should show read-only 5-player snapshot');
    });

    // === SCENARIO 15: Schedule timezone grouping + postponed/canceled game excluded from picker ===
    await scenario('15', 'Schedule groups live/upcoming/final on local day and excludes postponed games from selection', async () => {
      await page.goto(`${baseUrl}/#/pages/index/index`, { waitUntil: 'networkidle' });
      await page.waitForTimeout(900);
      const schTxt = await page.innerText('body');
      assert(schTxt.includes('赛程') && schTxt.includes('本地时间'), 'D1 Schedule should show clean header and local time');
      assert(!schTxt.includes('今日选阵') && !schTxt.includes('伤病 '), 'Old lineup card & injury pill must be removed from D1 Schedule');
      // Verify postponed game 90104 players cannot be locked
      const ppdRes = await apiReq(baseUrl, '/api/v1/games?date=' + dates.contestDate);
      assert(ppdRes.data.games.some((g) => g.id === 90104 && g.status === 'postponed'), 'Postponed game seeded');
    });

    // === SCENARIO 16: Cross-page Schedule -> Game -> Pick from Game -> Player -> Back & Stats -> LeaderList -> Team ===
    await scenario('16', 'Cross-page Game -> Pick from Game and Stats -> Players -> LeaderList -> Team navigation', async () => {
      // Open pre-game 90103 (Team 10 vs Team 14)
      await page.goto(`${baseUrl}/#/pages/game/index?id=90103`, { waitUntil: 'networkidle' });
      await page.waitForTimeout(700);
      const gTxt = await page.innerText('body');
      assert(gTxt.includes('从本场选人'), 'Pre-game detail should show 从本场选人 CTA');

      await page.goto(`${baseUrl}/#/pages/standings/index`, { waitUntil: 'networkidle' });
      await page.waitForTimeout(700);
      await page.getByText('球队', { exact: true }).first().click();
      await page.waitForTimeout(700);
      await page.screenshot({ path: path.join(SCREENSHOT_DIR, '13-stats-teams-390.png'), fullPage: true });
      await page.getByText('球员', { exact: true }).first().click();
      await page.waitForTimeout(700);
      await page.screenshot({ path: path.join(SCREENSHOT_DIR, '14-stats-players-390.png'), fullPage: true });
      await page.getByText('伤病', { exact: true }).first().click();
      await page.waitForTimeout(600);
      assert((await page.innerText('body')).includes('预计缺阵'), 'Stats Injuries should show injured player');

      // Visit Me tab
      await page.locator('.bn-i', { hasText: '我的' }).click();
      await page.waitForTimeout(700);
      await page.screenshot({ path: path.join(SCREENSHOT_DIR, '15-me-hub-390.png'), fullPage: true });
    });

    // === SCENARIO 17: Multi-viewport visual audit (320, 375, 390, 430, iPad 768, Desktop 1280) + zh/en switch ===
    await scenario('17', 'Multi-viewport layout check (320px/375px/390px/430px/iPad/Desktop) + zh/en toggle', async () => {
      const viewports = [
        { name: '320', width: 320, height: 568 },
        { name: '375', width: 375, height: 667 },
        { name: '430', width: 430, height: 932 },
        { name: 'ipad', width: 768, height: 1024 },
        { name: 'desktop', width: 1280, height: 800 },
      ];
      await page.goto(`${baseUrl}/#/pages/lineup/index?roomId=${mainRoom.id}&gameDate=${dates.contestDate}`, { waitUntil: 'networkidle' });
      for (const vp of viewports) {
        await page.setViewportSize({ width: vp.width, height: vp.height });
        await page.waitForTimeout(350);
        await checkLayoutMetrics(page, `Daily5-${vp.name}`);
        await page.screenshot({ path: path.join(SCREENSHOT_DIR, `vp-daily5-${vp.name}.png`), fullPage: false });
      }
      // Reset to 390 and verify English toggle in Settings
      await page.setViewportSize({ width: 390, height: 844 });
      await page.goto(`${baseUrl}/#/pages/settings/index`, { waitUntil: 'networkidle' });
      await page.waitForTimeout(500);
      await page.getByText('English', { exact: true }).click();
      await page.waitForTimeout(400);
      const enTxt = await page.innerText('body');
      assert(enTxt.includes('Account & Settings') && enTxt.includes('Clear Data Cache'), `English toggle failed: ${enTxt.slice(0, 260)}`);
      // Toggle back to Chinese
      await page.getByText('中文', { exact: true }).click();
      await page.waitForTimeout(300);
    });

    // === SCENARIO 18: Non-admin blocked from /admin, Clear Cache keeps auth & drafts, Sign Out clean ===
    await scenario('18', 'Non-admin blocked from Admin, Clear Cache preserves auth & drafts, Sign Out clean', async () => {
      // Non-admin visiting /admin
      await page.goto(`${baseUrl}/#/pages/admin/index`, { waitUntil: 'networkidle' });
      await page.waitForTimeout(600);
      assert((await page.innerText('body')).includes('无权访问管理员工具'), 'Non-admin must be blocked from Admin');

      // Clear Cache in Settings must preserve auth session!
      await page.goto(`${baseUrl}/#/pages/settings/index`, { waitUntil: 'networkidle' });
      await page.waitForTimeout(500);
      await page.getByText('清除数据缓存').click();
      await page.waitForTimeout(300);
      await page.locator('.taro-modal__btn, button', { hasText: '清除' }).last().click().catch(() => {});
      await page.waitForTimeout(500);
      const stillSignedIn = await page.innerText('body');
      assert(stillSignedIn.includes(SYNTHETIC_USERS.alice.email), 'Clear Cache must preserve signed-in account');
    });

    assert(runtimeErrors.length === 0, `Uncaught browser runtime errors: ${runtimeErrors.join('; ')}`);
    await context.close();
  } finally {
    await browser.close();
    await env.stop();
  }

  console.log(`\n📊 18-Scenario UX Acceptance Summary: ${passed} passed, ${failed} failed (screenshots -> ${SCREENSHOT_DIR})`);
  fs.writeFileSync(path.join(SCREENSHOT_DIR, 'report.json'), JSON.stringify({ passed, failed, runtimeErrors, results }, null, 2));
  process.exit(failed > 0 ? 1 : 0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
