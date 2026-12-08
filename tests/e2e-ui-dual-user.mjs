// Real Browser Dual-User UI E2E (Playwright Chromium + Compiled Taro H5 + Real API + Real PGlite Postgres)
// Runs completely in isolation using synthetic users and synthetic NBA seed data.
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';
import { startIsolatedEnv, SYNTHETIC_USERS } from './e2e-isolated-env.mjs';

const ROOT = path.resolve(import.meta.dirname, '..');
const STATIC_DIR = path.join(ROOT, 'app/dist/h5');
const EVIDENCE_DIR = process.env.EVIDENCE_DIR || path.join(ROOT, '.e2e-evidence');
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
    throw new Error(`Missing built H5 app at ${STATIC_DIR}. Run H5 build first.`);
  }

  console.log('\n🌐 Starting Real Browser Dual-User UI E2E (Playwright + Taro H5 + Real API + PGlite)\n');
  const env = await startIsolatedEnv({ authPort: 8798, apiPort: 8797, staticDir: STATIC_DIR });
  const { baseUrl, dbClient, dates } = env;

  const browser = await chromium.launch({
    headless: true,
    executablePath: fs.existsSync('/usr/bin/google-chrome') ? '/usr/bin/google-chrome' : undefined,
    args: ['--no-sandbox', '--disable-setuid-sandbox'],
  });

  const ctxAlice = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'zh-CN' });
  const ctxBob = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'zh-CN' });
  const pageAlice = await ctxAlice.newPage();
  const pageBob = await ctxBob.newPage();

  const consoleErrors = [];
  for (const [label, p] of [['Alice', pageAlice], ['Bob', pageBob]]) {
    p.on('pageerror', (e) => consoleErrors.push(`[${label} pageerror] ${e.message}`));
    p.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(`[${label} console.error] ${m.text()}`); });
  }

  let inviteCode = '';

  try {
    await test('UI-1: Alice signs in via Profile email form', async () => {
      await loginViaProfileUi(pageAlice, baseUrl, SYNTHETIC_USERS.alice.email, SYNTHETIC_USERS.alice.password);
      await pageAlice.screenshot({ path: path.join(EVIDENCE_DIR, '01-alice-profile-signed-in.png') });
    });

    await test('UI-2: Alice creates friends room in Matchups -> Friends tab and gets invite code', async () => {
      await pageAlice.goto(`${baseUrl}/#/pages/matchups/index`, { waitUntil: 'networkidle' });
      await pageAlice.getByText('好友 PK', { exact: true }).click();
      const roomInput = pageAlice.locator('input[placeholder*="新房间名称"]').first();
      await roomInput.waitFor({ timeout: 15000 });
      await roomInput.fill('UI Dual PK Room');
      await pageAlice.getByText('创建房间', { exact: true }).click();
      await pageAlice.getByText('UI Dual PK Room').first().waitFor({ timeout: 15000 });
      await pageAlice.waitForTimeout(600);
      const bodyText = await pageAlice.locator('body').innerText();
      const m = bodyText.match(/房间口令\s+#([a-f0-9]{6,12})/i);
      assert(m && m[1], `Could not find invite code in Alice Matchups UI:\n${bodyText.slice(0, 600)}`);
      inviteCode = m[1];
      console.log(`   -> Created UI room with invite code #${inviteCode}`);
      await pageAlice.screenshot({ path: path.join(EVIDENCE_DIR, '02-alice-room-created.png') });
    });

    await test('UI-3: Alice goes to Lineup, auto-fills 5 players under cap, and locks lineup to cloud', async () => {
      await pageAlice.goto(`${baseUrl}/#/pages/lineup/index`, { waitUntil: 'networkidle' });
      await pageAlice.getByText('⚡ 凑满').waitFor({ timeout: 15000 });
      await pageAlice.waitForTimeout(800);
      await pageAlice.getByText('⚡ 凑满').click();
      await pageAlice.getByText('✓ 锁阵 (5/5)').waitFor({ timeout: 15000 });
      await pageAlice.getByText('✓ 锁阵 (5/5)').click();
      await pageAlice.getByText('解锁修改').waitFor({ timeout: 15000 });
      const text = await pageAlice.locator('body').innerText();
      assert(text.includes('已锁阵参与今日计分'), `Expected locked status text in Alice Lineup UI`);
      await pageAlice.screenshot({ path: path.join(EVIDENCE_DIR, '03-alice-lineup-locked.png') });
    });

    await test('UI-4: Bob signs in via Profile and joins Alice room using invite code', async () => {
      await loginViaProfileUi(pageBob, baseUrl, SYNTHETIC_USERS.bob.email, SYNTHETIC_USERS.bob.password);
      await pageBob.goto(`${baseUrl}/#/pages/matchups/index`, { waitUntil: 'networkidle' });
      await pageBob.getByText('好友 PK', { exact: true }).click();
      const joinInput = pageBob.locator('input[placeholder*="房间口令"]').first();
      await joinInput.waitFor({ timeout: 15000 });
      await joinInput.fill(inviteCode);
      await pageBob.getByText('加入房间', { exact: true }).click();
      await pageBob.getByText('UI Dual PK Room').first().waitFor({ timeout: 15000 });
      await pageBob.waitForTimeout(600);
      const bodyText = await pageBob.locator('body').innerText();
      assert(bodyText.includes('成员 2 人'), `Expected "成员 2 人" in Bob Matchups UI, got:\n${bodyText.slice(0, 500)}`);
      assert(bodyText.includes('Alice') && bodyText.includes('待选阵'), `Expected Alice submitted & Bob pending before Bob picks`);
      await pageBob.screenshot({ path: path.join(EVIDENCE_DIR, '04-bob-joined-room.png') });
    });

    await test('UI-5: Bob picks & locks 5-player lineup in Lineup UI', async () => {
      await pageBob.goto(`${baseUrl}/#/pages/lineup/index`, { waitUntil: 'networkidle' });
      await pageBob.getByText('⚡ 凑满').waitFor({ timeout: 15000 });
      await pageBob.waitForTimeout(800);
      await pageBob.getByText('⚡ 凑满').click();
      await pageBob.getByText('✓ 锁阵 (5/5)').waitFor({ timeout: 15000 });
      await pageBob.getByText('✓ 锁阵 (5/5)').click();
      await pageBob.getByText('解锁修改').waitFor({ timeout: 15000 });
      await pageBob.screenshot({ path: path.join(EVIDENCE_DIR, '05-bob-lineup-locked.png') });
    });

    await test('UI-6: Bob views Matchups Friends PK leaderboard with both Alice & Bob + live score refresh', async () => {
      const luRows = (await dbClient.query(`SELECT user_id, slots FROM public.lineups WHERE game_date = $1::date`, [dates.contestDate])).rows;
      assert(luRows.length === 2, `Expected 2 persisted lineups in Postgres, got ${luRows.length}`);

      // Transition both tonight games (90101 Team 1v2, 90102 Team 3v4) to LIVE and insert real box-score stats
      await dbClient.query(
        `UPDATE public.games SET state='in', status='live', status_zh='进行中', period=3, clock='06:15', home_score=78, away_score=72 WHERE id IN (90101, 90102)`,
      );
      const tonightPlayers = (await dbClient.query(`SELECT id, team_id FROM public.players WHERE team_id IN (1, 2, 3, 4)`)).rows;
      for (const p of tonightPlayers) {
        const gameId = p.team_id <= 2 ? 90101 : 90102;
        await dbClient.query(
          `INSERT INTO public.player_game_stats (game_id, player_id, team_id, starter, dnp, minutes, pts, reb, ast, stl, blk, tov, fgm, fga)
           VALUES ($1, $2, $3, true, false, 24, 20, 10, 5, 1, 1, 1, 8, 14)
           ON CONFLICT (game_id, player_id) DO UPDATE SET pts=EXCLUDED.pts`,
          [gameId, p.id, p.team_id],
        );
      }

      await pageBob.goto(`${baseUrl}/#/pages/matchups/index`, { waitUntil: 'networkidle' });
      await pageBob.getByText('↻ 刷新赛况').click();
      await pageBob.getByText('● LIVE').waitFor({ timeout: 15000 });
      await pageBob.getByText('好友 PK', { exact: true }).click();
      await pageBob.getByText('已出阵 2 人').waitFor({ timeout: 15000 });
      await pageBob.waitForTimeout(600);
      const bodyText = await pageBob.locator('body').innerText();
      assert(bodyText.includes('Alice') && bodyText.includes('Bob'), `Expected both Alice and Bob on leaderboard`);
      assert(bodyText.includes('PK') && bodyText.includes('LIVE'), `Expected 5v5 PK card and LIVE status`);
      assert(!bodyText.includes('0.0\n0.0'), `Expected non-zero live fantasy scores`);
      await pageBob.screenshot({ path: path.join(EVIDENCE_DIR, '06-bob-matchups-dual-pk-live.png'), fullPage: true });
    });

    await test('UI-7: No uncaught runtime page errors across both browser sessions', async () => {
      assert(consoleErrors.length === 0, `Browser runtime errors:\n${consoleErrors.join('\n')}`);
    });

    console.log(`\n📊 Real Browser Dual-User UI E2E Summary: ${passed} passed, ${failed} failed, ${skipped} skipped`);
    console.log(`📸 Screenshots saved to: ${EVIDENCE_DIR}\n`);
    if (failed > 0) process.exitCode = 1;
  } finally {
    await browser.close();
    await env.stop();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
