// Isolated Full-Loop Dual-User E2E Test (Real Postgres via PGlite + Real api/handlers.ts + Synthetic Users)
// Runs completely locally without touching production Supabase or real user accounts.
import { startIsolatedEnv, SYNTHETIC_USERS } from './e2e-isolated-env.mjs';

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

async function apiReq(baseUrl, path, opts = {}) {
  const res = await fetch(`${baseUrl}${path}`, {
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
  if (!res.ok || !data?.access_token) throw new Error(`Auth failed: ${res.status} ${JSON.stringify(data)}`);
  return data.access_token;
}

async function main() {
  console.log('\n🏀 Starting Isolated Full-Stack Dual-User E2E (PGlite + Real API + Synthetic Data)\n');
  const env = await startIsolatedEnv();
  const { baseUrl, authUrl, dates, dbClient } = env;

  try {
    const tokenAlice = await signIn(authUrl, SYNTHETIC_USERS.alice.email, SYNTHETIC_USERS.alice.password);
    const tokenBob = await signIn(authUrl, SYNTHETIC_USERS.bob.email, SYNTHETIC_USERS.bob.password);
    const tokenCharlie = await signIn(authUrl, SYNTHETIC_USERS.charlie.email, SYNTHETIC_USERS.charlie.password);

    let room = null;
    // Alice picks 5 players under $185M:
    // Team 1 (Game 90101): 1001 (C, $58M), 1006 (C/F, $9M), 1007 (F, $7.5M)
    // Team 3 (Game 90102): 1024 (G, $22M), 1025 (G, $14M)  -> total = $110.5M
    const aliceSlots = { C: 1001, F1: 1006, F2: 1007, G1: 1024, G2: 1025 };
    // Bob picks 5 players under $185M:
    // Team 2 (Game 90101): 1011 (C, $52M), 1012 (F, $44M)
    // Team 4 (Game 90102): 1033 (F, $32M), 1034 (G, $22M), 1035 (G, $14M) -> total = $164M
    const bobSlots = { C: 1011, F1: 1012, F2: 1033, G1: 1034, G2: 1035 };

    // === FLOW 1: Dual-User Room Creation -> Join -> Rules -> Lineup Lock -> Live/Final Scoring ===
    await test('Flow 1.1: Alice & Bob authenticate via GET /api/v1/me and persist to Postgres users', async () => {
      const a = await apiReq(baseUrl, '/api/v1/me', { token: tokenAlice });
      const b = await apiReq(baseUrl, '/api/v1/me', { token: tokenBob });
      assert(a.status === 200 && a.data.user.id === SYNTHETIC_USERS.alice.id, `Alice /me failed: ${a.status}`);
      assert(b.status === 200 && b.data.user.id === SYNTHETIC_USERS.bob.id, `Bob /me failed: ${b.status}`);
    });

    await test('Flow 1.2: Alice creates friends room and receives invite_code', async () => {
      const r = await apiReq(baseUrl, '/api/v1/groups', {
        method: 'POST',
        token: tokenAlice,
        body: { name: 'Dual-User PK Room', salary_cap: 185_000_000 },
      });
      assert(r.status === 200 && r.data?.group?.id && r.data?.group?.invite_code, `Create room failed: ${JSON.stringify(r.data)}`);
      assert(r.data.group.role === 'owner' && r.data.group.member_count === 1, `Expected owner & 1 member`);
      room = r.data.group;
    });

    await test('Flow 1.3: Bob joins room via invite_code and both appear in room members (pending)', async () => {
      const j = await apiReq(baseUrl, '/api/v1/groups/join', {
        method: 'POST',
        token: tokenBob,
        body: { code: room.invite_code },
      });
      assert(j.status === 200 && j.data.group.id === room.id && j.data.group.member_count === 2, `Bob join failed: ${JSON.stringify(j.data)}`);

      const m = await apiReq(baseUrl, `/api/v1/matchups?date=${dates.contestDate}&group_id=${room.id}`, { token: tokenAlice });
      assert(m.status === 200 && m.data.members.length === 2, `Expected 2 members, got ${m.data?.members?.length}`);
      assert(m.data.members.every((x) => x.has_lineup === false), `Expected both members pending before lineup submission`);
      assert(m.data.entries.length === 0, `Expected 0 lineup entries initially`);
    });

    await test('Flow 1.4: Owner Alice updates room rules; Member Bob is rejected (403 forbidden)', async () => {
      const customRules = {
        stats: [
          { key: 'pts', weight: 1 },
          { key: 'reb', weight: 1.2 },
          { key: 'ast', weight: 1.5 },
          { key: 'stl', weight: 3 },
          { key: 'blk', weight: 3 },
          { key: 'tov', weight: -1 },
        ],
        doubleDouble: 2,
        tripleDouble: 5,
      };
      const ok = await apiReq(baseUrl, `/api/v1/groups/${room.id}/rules`, {
        method: 'PUT',
        token: tokenAlice,
        body: { rules: customRules },
      });
      assert(ok.status === 200 && ok.data.group.rules.doubleDouble === 2 && ok.data.group.rules.tripleDouble === 5, `Alice rule update failed`);

      const deny = await apiReq(baseUrl, `/api/v1/groups/${room.id}/rules`, {
        method: 'PUT',
        token: tokenBob,
        body: { rules: { doubleDouble: 99 } },
      });
      assert(deny.status === 403 && deny.data?.error?.code === 'forbidden', `Expected 403 for non-owner, got ${deny.status}`);
    });

    await test('Flow 1.5: Lineup guards reject non-member (403), incomplete (400), duplicate (400), over-cap (400)', async () => {
      const nonMem = await apiReq(baseUrl, '/api/v1/lineups', {
        method: 'PUT',
        token: tokenCharlie,
        body: { date: dates.contestDate, group_id: room.id, slots: aliceSlots, locked: true },
      });
      assert(nonMem.status === 403 && nonMem.data?.error?.code === 'not_member', `Expected 403 not_member, got ${nonMem.status}`);

      const inc = await apiReq(baseUrl, '/api/v1/lineups', {
        method: 'PUT',
        token: tokenAlice,
        body: { date: dates.contestDate, group_id: room.id, slots: { C: 1001, F1: 1006 }, locked: true },
      });
      assert(inc.status === 400 && inc.data?.error?.code === 'incomplete_lineup', `Expected 400 incomplete_lineup, got ${inc.status}`);

      const dup = await apiReq(baseUrl, '/api/v1/lineups', {
        method: 'PUT',
        token: tokenAlice,
        body: { date: dates.contestDate, group_id: room.id, slots: { C: 1001, F1: 1001, F2: 1007, G1: 1024, G2: 1025 }, locked: true },
      });
      assert(dup.status === 400 && dup.data?.error?.code === 'duplicate_player', `Expected 400 duplicate_player, got ${dup.status}`);

      // 5 max-salary players (> $240M > $185M cap)
      const over = await apiReq(baseUrl, '/api/v1/lineups', {
        method: 'PUT',
        token: tokenAlice,
        body: { date: dates.contestDate, group_id: room.id, slots: { C: 1001, F1: 1002, F2: 1011, G1: 1021, G2: 1031 }, locked: true },
      });
      assert(over.status === 400 && over.data?.error?.code === 'over_cap', `Expected 400 over_cap, got ${over.status}`);
    });

    await test('Flow 1.6: Alice & Bob both submit and lock valid 5-player lineups under salary cap', async () => {
      const aSave = await apiReq(baseUrl, '/api/v1/lineups', {
        method: 'PUT',
        token: tokenAlice,
        body: { date: dates.contestDate, group_id: room.id, slots: aliceSlots, locked: true },
      });
      assert(aSave.status === 200 && aSave.data.ok && aSave.data.lineup.locked === true, `Alice lock failed: ${JSON.stringify(aSave.data)}`);

      const bSave = await apiReq(baseUrl, '/api/v1/lineups', {
        method: 'PUT',
        token: tokenBob,
        body: { date: dates.contestDate, group_id: room.id, slots: bobSlots, locked: true },
      });
      assert(bSave.status === 200 && bSave.data.ok && bSave.data.lineup.locked === true, `Bob lock failed: ${JSON.stringify(bSave.data)}`);

      const aGet = await apiReq(baseUrl, `/api/v1/lineups?date=${dates.contestDate}&group_id=${room.id}`, { token: tokenAlice });
      const bGet = await apiReq(baseUrl, `/api/v1/lineups?date=${dates.contestDate}&group_id=${room.id}`, { token: tokenBob });
      assert(aGet.status === 200 && aGet.data.locked === true && Object.keys(aGet.data.slots).length === 5, `Alice getLineup mismatch`);
      assert(bGet.status === 200 && bGet.data.locked === true && Object.keys(bGet.data.slots).length === 5, `Bob getLineup mismatch`);

      const preMu = await apiReq(baseUrl, `/api/v1/matchups?date=${dates.contestDate}&group_id=${room.id}`, { token: tokenAlice });
      assert(preMu.status === 200 && preMu.data.entries.length === 2, `Expected 2 entries pre-game`);
      assert(preMu.data.members.every((x) => x.has_lineup === true), `Expected all members has_lineup=true`);
      assert(preMu.data.entries.every((e) => e.locked === true && e.score === 0), `Expected both locked with 0 pre-game score`);
    });

    await test('Flow 1.7: Game 1 tips off (LIVE) -> real box-score scoring updates & leaderboard ranks Alice #1', async () => {
      // Transition Game 90101 (Team 1 vs Team 2) to LIVE Q2, while Game 90102 stays PRE
      await dbClient.query(
        `UPDATE public.games SET state='in', status='live', status_zh='进行中', period=2, clock='04:30', home_score=54, away_score=48 WHERE id=90101`,
      );
      // Alice's 1001 has a live double-double: 18pts, 10reb, 4ast, 1stl, 1blk, 1tov -> 18 + 12 + 6 + 3 + 3 - 1 + 2(DD) = 43.0
      // Bob's 1011 has 10pts, 5reb, 2ast, 0stl, 0blk, 2tov -> 10 + 6 + 3 - 2 = 17.0
      await dbClient.query(`
        INSERT INTO public.player_game_stats (game_id, player_id, team_id, starter, dnp, minutes, pts, reb, ast, stl, blk, tov, fgm, fga)
        VALUES
          (90101, 1001, 1, true, false, 18, 18, 10, 4, 1, 1, 1, 7, 12),
          (90101, 1006, 1, false, false, 12, 8, 2, 1, 0, 0, 0, 3, 5),
          (90101, 1011, 2, true, false, 17, 10, 5, 2, 0, 0, 2, 4, 9)
      `);

      const mu = await apiReq(baseUrl, `/api/v1/matchups?date=${dates.contestDate}&group_id=${room.id}`, { token: tokenAlice });
      assert(mu.status === 200 && mu.data.entries.length === 2, `Live matchups failed`);
      const [first, second] = mu.data.entries;
      assert(first.user_id === SYNTHETIC_USERS.alice.id, `Expected Alice #1 live, got ${first.nickname}`);
      assert(second.user_id === SYNTHETIC_USERS.bob.id, `Expected Bob #2 live`);
      // Alice total: 1001 (43.0) + 1006 (8 + 2.4 + 1.5 = 11.9) = 54.9
      assert(first.score === 54.9, `Expected Alice live score 54.9, got ${first.score}`);
      assert(first.live_count === 3, `Expected Alice live_count=3 (Team 1 players), got ${first.live_count}`);
      assert(second.score === 17.0, `Expected Bob live score 17.0, got ${second.score}`);
      assert(first.slot_items.C.score.bonusKey === 'doubleDouble' && first.slot_items.C.score.bonusPoints === 2, `Expected custom DD bonus +2`);
    });

    await test('Flow 1.8: Whole-lineup tip-off lock blocks modifying either started or unstarted slot once any locked player starts (400)', async () => {
      // Try swapping Alice's C (1001, Team 1, LIVE) -> MUST fail with 400 game_started
      const badSwap = await apiReq(baseUrl, '/api/v1/lineups', {
        method: 'PUT',
        token: tokenAlice,
        body: { date: dates.contestDate, group_id: room.id, slots: { ...aliceSlots, C: 1021 }, locked: true },
      });
      assert(badSwap.status === 400 && badSwap.data?.error?.code === 'game_started', `Expected 400 game_started, got ${badSwap.status} ${JSON.stringify(badSwap.data)}`);

      // Try swapping Alice's G2 (1025 -> 1029) while 1001 is LIVE -> MUST ALSO fail under unified whole-lineup tip-off lock!
      const wholeLockSwap = await apiReq(baseUrl, '/api/v1/lineups', {
        method: 'PUT',
        token: tokenAlice,
        body: { date: dates.contestDate, group_id: room.id, slots: { ...aliceSlots, G2: 1029 }, locked: true },
      });
      assert(wholeLockSwap.status === 400 && wholeLockSwap.data?.error?.code === 'game_started', `Expected 400 game_started under whole-lineup lock, got ${wholeLockSwap.status} ${JSON.stringify(wholeLockSwap.data)}`);
    });

    await test('Flow 1.9: Games finish (FINAL) with Triple-Double & DNP -> Bob overtakes Alice to #1', async () => {
      await dbClient.query(`UPDATE public.games SET state='final', status='final', status_zh='已结束', period=4, clock='0:00' WHERE id IN (90101, 90102)`);
      // Mark Alice's 1007 as DNP (must score 0); Bob's 1034 drops a huge Triple-Double (30p/10r/10a/2s/1b/1tov -> 30+12+15+6+3-1+5 = 70.0)
      await dbClient.query(`
        INSERT INTO public.player_game_stats (game_id, player_id, team_id, starter, dnp, dnp_reason, minutes, pts, reb, ast, stl, blk, tov, fgm, fga)
        VALUES
          (90101, 1007, 1, false, true, 'Rest', 0, 0, 0, 0, 0, 0, 0, 0, 0),
          (90102, 1034, 4, true, false, NULL, 38, 30, 10, 10, 2, 1, 1, 11, 19)
      `);

      const mu = await apiReq(baseUrl, `/api/v1/matchups?date=${dates.contestDate}&group_id=${room.id}`, { token: tokenBob });
      assert(mu.status === 200 && mu.data.entries.length === 2, `Final matchups failed`);
      const [first, second] = mu.data.entries;
      assert(first.user_id === SYNTHETIC_USERS.bob.id && first.is_me === true, `Expected Bob #1 after final TD, got ${first.nickname}`);
      // Bob total: 1011 (17.0) + 1034 (70.0) = 87.0
      assert(first.score === 87.0, `Expected Bob final score 87.0, got ${first.score}`);
      assert(first.slot_items.G1.score.bonusKey === 'tripleDouble' && first.slot_items.G1.score.bonusPoints === 5, `Expected custom TD bonus +5`);
      assert(second.slot_items.F2.box.dnp === true && second.slot_items.F2.score.total === 0, `Expected DNP player score 0`);
    });

    // === FLOW 2: Solo Mode (No Room) + Guest Mode + Date Isolation ===
    await test('Flow 2.1: Unauthenticated guest scores real final game via ?slots= without room or login', async () => {
      const qs = `C:1001,F1:1002,F2:1003,G1:1004,G2:1005`;
      const r = await apiReq(baseUrl, `/api/v1/matchups?date=${dates.pastDate}&slots=${encodeURIComponent(qs)}`);
      assert(r.status === 200 && r.data.entries.length === 1 && r.data.entries[0].is_me === true, `Guest mode failed`);
      assert(r.data.entries[0].score > 100, `Expected real past final score > 100, got ${r.data.entries[0].score}`);
      assert(r.data.entries[0].slot_items.C.box.game_state === 'final', `Expected final state on pastDate`);
    });

    await test('Flow 2.2: Logged-in solo lineup (group_id=null) persists independently of room lineup', async () => {
      const soloSlots = { C: 1041, F1: 1042, F2: 1043, G1: 1044, G2: 1045 };
      const save = await apiReq(baseUrl, '/api/v1/lineups', {
        method: 'PUT',
        token: tokenAlice,
        body: { date: dates.futureDate, group_id: null, slots: soloSlots, locked: true },
      });
      assert(save.status === 200 && save.data.ok === true && save.data.lineup.group_id === null, `Solo lineup save failed`);

      const muSolo = await apiReq(baseUrl, `/api/v1/matchups?date=${dates.futureDate}`, { token: tokenAlice });
      assert(muSolo.status === 200 && muSolo.data.group === null && muSolo.data.entries.length === 1, `Solo matchups failed`);
      assert(muSolo.data.entries[0].slot_items.C.player.id === 1041, `Solo lineup player mismatch`);
    });

    console.log(`\n📊 Isolated Dual-User E2E Summary: ${passed} passed, ${failed} failed, ${skipped} skipped\n`);
    if (failed > 0) process.exitCode = 1;
  } finally {
    await env.stop();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
