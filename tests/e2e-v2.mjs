// End-to-end API & gameplay verification script for NBA v2 (Vercel + Supabase).
// Usage:
//   BASE_URL=https://nba-v2.vercel.app node tests/e2e-v2.mjs
//   BASE_URL=https://nba-v2.vercel.app TEST_EMAIL=... TEST_PASSWORD=... node tests/e2e-v2.mjs

const BASE_URL = (process.env.BASE_URL || 'https://nba-v2.vercel.app').replace(/\/$/, '');
const SUPABASE_URL = process.env.TARO_APP_SUPABASE_URL || 'https://mskiqxypbmgcgxhziqjh.supabase.co';
const SUPABASE_ANON_KEY =
  process.env.TARO_APP_SUPABASE_ANON_KEY ||
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im1za2lxeHlwYm1nY2d4aHppcWpoIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTYyNzc0OTUsImV4cCI6MjExMTg1MzQ5NX0.Tm6VedgutFpZ3JKmQJgyaYZpLfMTjNN54Rx50c4PRiY';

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

function skip(name, reason) {
  skipped++;
  console.log(`⏭️  SKIP: ${name} (${reason})`);
}

async function req(path, opts = {}) {
  const res = await fetch(`${BASE_URL}${path}`, {
    method: opts.method || 'GET',
    headers: {
      'content-type': 'application/json',
      ...(opts.token ? { Authorization: `Bearer ${opts.token}` } : {}),
      ...(opts.headers || {}),
    },
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
  });
  const text = await res.text();
  let data = null;
  try { data = JSON.parse(text); } catch { data = text; }
  return { status: res.status, data };
}

async function signInWithPassword(email, password) {
  const res = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=password`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      apikey: SUPABASE_ANON_KEY,
    },
    body: JSON.stringify({ email, password }),
  });
  const data = await res.json();
  if (!res.ok || !data?.access_token) {
    throw new Error(`Supabase password login failed (${res.status}): ${data?.error_description || data?.msg || JSON.stringify(data)}`);
  }
  return data.access_token;
}

async function main() {
  console.log(`\n🏀 Running NBA v2 E2E tests against ${BASE_URL}\n`);

  let metaData = null;
  let allPlayers = [];
  let upcomingDate = null;

  // 1. Public NBA Data APIs
  await test('GET /api/v1/health returns ok', async () => {
    const { status, data } = await req('/api/v1/health');
    assert(status === 200 && data?.ok === true, `Expected 200 ok, got ${status}: ${JSON.stringify(data)}`);
  });

  await test('GET /api/v1/meta returns season & today_et', async () => {
    const { status, data } = await req('/api/v1/meta');
    assert(status === 200 && data?.today_et && data?.current_season, `Invalid meta: ${status}`);
    metaData = data;
  });

  await test('GET /api/v1/teams returns 30 NBA teams', async () => {
    const { status, data } = await req('/api/v1/teams');
    assert(status === 200 && Array.isArray(data?.teams) && data.teams.length === 30, `Expected 30 teams, got ${data?.teams?.length}`);
  });

  await test('GET /api/v1/standings returns East & West conferences', async () => {
    const { status, data } = await req('/api/v1/standings');
    assert(status === 200 && data?.conferences?.length === 2, `Expected 2 conferences, got ${status}`);
  });

  await test('GET /api/v1/players?limit=600 returns players with salary & position', async () => {
    const { status, data } = await req('/api/v1/players?limit=600');
    assert(status === 200 && Array.isArray(data?.players) && data.players.length > 50, `Expected >50 players, got ${data?.players?.length}`);
    allPlayers = data.players;
  });

  await test('GET /api/v1/games?from=...&to=... returns games list', async () => {
    const today = metaData?.today_et || new Date().toISOString().slice(0, 10);
    const to = new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10);
    const { status, data } = await req(`/api/v1/games?from=${today}&to=${to}`);
    assert(status === 200 && Array.isArray(data?.games), `Expected games array, got ${status}`);
    const pre = data.games.find((g) => g.state === 'pre' || g.status === 'scheduled');
    upcomingDate = pre?.date || today;
  });

  await test('GET /api/v1/matchups?slots=... works without room or login (solo guest mode)', async () => {
    const sample = allPlayers.slice(0, 5);
    assert(sample.length === 5, 'Need 5 players');
    const slotsQs = `C:${sample[0].id},F1:${sample[1].id},F2:${sample[2].id},G1:${sample[3].id},G2:${sample[4].id}`;
    const { status, data } = await req(`/api/v1/matchups?date=${upcomingDate}&slots=${encodeURIComponent(slotsQs)}`);
    assert(status === 200 && data?.entries?.length === 1 && data.entries[0].is_me === true, `Solo guest matchups failed: ${status} ${JSON.stringify(data)}`);
  });

  // 2. Auth Guard Tests (unauthenticated must be 401)
  for (const [method, path] of [
    ['GET', '/api/v1/me'],
    ['POST', '/api/v1/groups'],
    ['GET', '/api/v1/lineups'],
    ['PUT', '/api/v1/lineups'],
    ['GET', '/api/v1/admin/sync-status'],
  ]) {
    await test(`Auth guard: ${method} ${path} rejects unauthenticated (401)`, async () => {
      const { status } = await req(path, { method, body: method === 'GET' ? undefined : {} });
      assert(status === 401, `Expected 401, got ${status}`);
    });
  }

  // 3. Authenticated Gameplay Loop
  let token = process.env.TEST_BEARER_TOKEN || '';
  const email = process.env.TEST_EMAIL || '';
  const password = process.env.TEST_PASSWORD || '';

  if (!token && email && password) {
    try {
      token = await signInWithPassword(email, password);
      console.log(`🔑 Signed in as ${email}`);
    } catch (e) {
      skip('Authenticated Gameplay Flow', e.message);
    }
  } else if (!token) {
    skip('Authenticated Gameplay Flow', 'No TEST_EMAIL/TEST_PASSWORD or TEST_BEARER_TOKEN provided');
  }

  if (token) {
    let testGroup = null;
    const testDate = '2099-01-01'; // Future date so no games have started

    await test('GET /api/v1/me upserts user and returns profile + groups', async () => {
      const { status, data } = await req('/api/v1/me', { token });
      assert(status === 200 && data?.user?.id && Array.isArray(data?.groups), `Expected user & groups, got ${status}: ${JSON.stringify(data)}`);
    });

    await test('POST /api/v1/groups creates a friends room with invite_code', async () => {
      const { status, data } = await req('/api/v1/groups', {
        method: 'POST',
        token,
        body: { name: `E2E Test Room ${Date.now().toString().slice(-4)}`, salary_cap: 185000000 },
      });
      assert(status === 200 && data?.group?.id && data?.group?.invite_code, `Create group failed (${status}): ${JSON.stringify(data)}`);
      testGroup = data.group;
    });

    await test('POST /api/v1/groups/join joins room by invite_code', async () => {
      assert(testGroup?.invite_code, 'No testGroup');
      const { status, data } = await req('/api/v1/groups/join', {
        method: 'POST',
        token,
        body: { code: testGroup.invite_code },
      });
      assert(status === 200 && data?.group?.id === testGroup.id, `Join group failed (${status}): ${JSON.stringify(data)}`);
    });

    await test('PUT /api/v1/groups/:id/rules updates room scoring rules', async () => {
      assert(testGroup?.id, 'No testGroup');
      const { status, data } = await req(`/api/v1/groups/${testGroup.id}/rules`, {
        method: 'PUT',
        token,
        body: {
          rules: {
            stats: [
              { key: 'pts', weight: 1.5 },
              { key: 'reb', weight: 1.2 },
              { key: 'ast', weight: 1.5 },
            ],
            doubleDouble: 2,
            tripleDouble: 5,
          },
        },
      });
      assert(status === 200 && data?.group?.rules?.doubleDouble === 2, `Update rules failed (${status}): ${JSON.stringify(data)}`);
    });

    await test('PUT /api/v1/lineups rejects incomplete lineup when locked=true (400)', async () => {
      const p1 = allPlayers[0]?.id;
      assert(p1, 'Need at least 1 player');
      const { status } = await req('/api/v1/lineups', {
        method: 'PUT',
        token,
        body: { date: testDate, group_id: testGroup.id, slots: { C: p1 }, locked: true },
      });
      assert(status === 400, `Expected 400 incomplete_lineup, got ${status}`);
    });

    await test('PUT /api/v1/lineups rejects over-cap lineup when locked=true (400)', async () => {
      const expensive = [...allPlayers].filter((p) => Number(p.salary) > 0).sort((a, b) => Number(b.salary) - Number(a.salary)).slice(0, 5);
      assert(expensive.length === 5, 'Need 5 players with salary');
      const slots = { C: expensive[0].id, F1: expensive[1].id, F2: expensive[2].id, G1: expensive[3].id, G2: expensive[4].id };
      const totalSal = expensive.reduce((s, p) => s + Number(p.salary), 0);
      if (totalSal <= 185000000) return; // skip edge case if top 5 under cap
      const { status } = await req('/api/v1/lineups', {
        method: 'PUT',
        token,
        body: { date: testDate, group_id: testGroup.id, slots, locked: true },
      });
      assert(status === 400, `Expected 400 over_cap, got ${status}`);
    });

    await test('PUT /api/v1/lineups saves & locks valid 5-player lineup under cap', async () => {
      const bySal = [...allPlayers].filter((p) => Number(p.salary) > 0).sort((a, b) => Number(a.salary) - Number(b.salary));
      const fits = (p, base) => String(p.position || '').toUpperCase().includes(base) || String(p.pos_group || '').toUpperCase() === base;
      const used = new Set();
      const pick = (base) => {
        const hit = bySal.find((p) => !used.has(p.id) && fits(p, base));
        assert(hit, `Need player for ${base}`);
        used.add(hit.id);
        return hit.id;
      };
      const slots = { C: pick('C'), F1: pick('F'), F2: pick('F'), G1: pick('G'), G2: pick('G') };
      const { status, data } = await req('/api/v1/lineups', {
        method: 'PUT',
        token,
        body: { date: testDate, group_id: testGroup.id, slots, locked: true },
      });
      assert(status === 200 && data?.ok === true && data?.lineup?.locked === true, `Save lineup failed (${status}): ${JSON.stringify(data)}`);
    });

    await test('GET /api/v1/lineups returns hydrated 5-player lineup', async () => {
      const { status, data } = await req(`/api/v1/lineups?date=${testDate}&group_id=${testGroup.id}`, { token });
      assert(status === 200 && data?.locked === true && Object.keys(data?.slots || {}).length === 5, `Get lineup failed (${status}): ${JSON.stringify(data)}`);
    });

    await test('GET /api/v1/matchups returns room leaderboard, members & slot_items', async () => {
      const { status, data } = await req(`/api/v1/matchups?date=${testDate}&group_id=${testGroup.id}`, { token });
      assert(status === 200 && Array.isArray(data?.entries) && data.entries.length >= 1, `Matchups failed (${status}): ${JSON.stringify(data)}`);
      assert(Array.isArray(data?.members) && data.members.length >= 1, `Missing members array in matchups`);
      const me = data.entries.find((e) => e.is_me);
      assert(me && Object.keys(me.slot_items || {}).length === 5, `Missing my slot_items in matchups`);
    });

    await test('PUT /api/v1/lineups rejects swapping a player whose game already started/finished (400 game_started)', async () => {
      const today = metaData?.today_et || new Date().toISOString().slice(0, 10);
      const from = new Date(Date.now() - 10 * 86400000).toISOString().slice(0, 10);
      const { data: gData } = await req(`/api/v1/games?from=${from}&to=${today}`);
      const finalGame = (gData?.games || []).find((g) => g.state === 'final');
      if (!finalGame) return;
      const { data: gd } = await req(`/api/v1/games/${finalGame.id}`);
      const played = (gd?.box || []).flatMap((b) => b.players || []).find((p) => !p.dnp && p.pts > 0);
      if (!played) return;
      const pInfo = allPlayers.find((p) => Number(p.id) === Number(played.player_id));
      const pos = String(pInfo?.position || 'G').toUpperCase();
      const slotKey = pos.includes('C') ? 'C' : pos.includes('F') ? 'F1' : 'G1';
      const { status, data } = await req('/api/v1/lineups', {
        method: 'PUT',
        token,
        body: { date: finalGame.date, group_id: testGroup.id, slots: { [slotKey]: played.player_id }, locked: false },
      });
      assert(status === 400 && data?.error?.code === 'game_started', `Expected 400 game_started, got ${status}: ${JSON.stringify(data)}`);
    });

    await test('DELETE /api/v1/groups/:id disbands the test room cleanly', async () => {
      assert(testGroup?.id, 'No testGroup');
      const { status, data } = await req(`/api/v1/groups/${testGroup.id}`, {
        method: 'DELETE',
        token,
      });
      assert(status === 200 && data?.ok === true && data?.deleted === true, `Delete group failed (${status}): ${JSON.stringify(data)}`);
    });
  }

  // 4. Real Box-Score Fantasy Scoring Math Verification (on latest final game date)
  await test('GET /api/v1/matchups computes real box-score fantasy points accurately', async () => {
    const today = metaData?.today_et || new Date().toISOString().slice(0, 10);
    const from = new Date(Date.now() - 10 * 86400000).toISOString().slice(0, 10);
    const { data: gData } = await req(`/api/v1/games?from=${from}&to=${today}`);
    const finalGame = (gData?.games || []).find((g) => g.state === 'final');
    assert(finalGame, 'Need at least 1 final game in last 10 days');
    const { data: gd } = await req(`/api/v1/games/${finalGame.id}`);
    const scorers = (gd?.box || []).flatMap((b) => b.players || []).filter((p) => !p.dnp && (p.pts || 0) > 0).slice(0, 5);
    assert(scorers.length === 5, `Need 5 non-DNP scorers in game ${finalGame.id}`);
    const slotsQs = `C:${scorers[0].player_id},F1:${scorers[1].player_id},F2:${scorers[2].player_id},G1:${scorers[3].player_id},G2:${scorers[4].player_id}`;
    const { status, data } = await req(`/api/v1/matchups?date=${finalGame.date}&slots=${encodeURIComponent(slotsQs)}`);
    assert(status === 200 && data?.entries?.length === 1, `Real box matchups failed: ${status}`);
    const entry = data.entries[0];
    assert(entry.score > 0, `Expected positive fantasy score on final game, got ${entry.score}`);
    const cItem = entry.slot_items?.C;
    assert(cItem?.box?.game_state === 'final' && cItem?.box?.pts === scorers[0].pts, `Box score mismatch for C`);
  });

  console.log(`\n📊 Summary: ${passed} passed, ${failed} failed, ${skipped} skipped\n`);
  if (failed > 0) process.exit(1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
