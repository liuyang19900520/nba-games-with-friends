// Shared Fantasy Scoring & Idempotent Settlement Engine (used by both api/handlers.ts and sync/src/sync.ts).
// Settlement rule:
// - Never waits for unselected league games: only checks games on `game_date` involving players picked in locked lineups.
// - Distinguishes: 'pending' (not started), 'live' (in-progress or mixed final+pre), 'missing_stats' (final but missing box score), 'final' (all picked games final with box stats).
// - Only assigns final rank and writes settled_at when status === 'final'. Handles ties with standard competition ranking (1, 1, 3) and DNP = 0.
// - Fully idempotent: repeated syncs or reads upsert lineup_results by lineup_id without double-counting.

export const LINEUP_SLOT_KEYS = ["C", "F1", "F2", "G1", "G2"] as const;
export type SlotKey = typeof LINEUP_SLOT_KEYS[number];

export type SettlementStatus = "pending" | "live" | "missing_stats" | "final";

export const DEFAULT_FANTASY_WEIGHTS: Record<string, number> = {
  min: 0, pts: 1, reb: 1.2, oreb: 0, dreb: 0, ast: 1.5, stl: 3, blk: 3, tov: -1,
  pf: 0, fgm: 0, fga: 0, fg3m: 0, fg3a: 0, ftm: 0, fta: 0, plus_minus: 0,
};

export function normalizeFantasyRules(input: any) {
  const weights: Record<string, number> = { ...DEFAULT_FANTASY_WEIGHTS };
  if (input && Array.isArray(input.stats)) {
    for (const s of input.stats) {
      if (s?.key && typeof s.weight === "number" && Number.isFinite(s.weight) && s.key in weights) {
        weights[s.key] = s.weight;
      }
    }
  }
  const doubleDouble = typeof input?.doubleDouble === "number" && Number.isFinite(input.doubleDouble) ? input.doubleDouble : 1.5;
  const tripleDouble = typeof input?.tripleDouble === "number" && Number.isFinite(input.tripleDouble) ? input.tripleDouble : 3;
  return { weights, doubleDouble, tripleDouble, raw: input && Array.isArray(input.stats) ? input : null };
}

export function calcPlayerFantasy(box: any, ruleInput: any) {
  const norm = normalizeFantasyRules(ruleInput);
  if (!box || box.dnp === true) {
    return {
      total: 0,
      bonusPoints: 0,
      bonusKey: undefined as string | undefined,
      breakdown: { pts: 0, reb: 0, ast: 0, def: 0, fg3m: 0, tov: 0 },
      dnp: !!box?.dnp,
    };
  }
  const ptsOf = (k: string) => (Number(box[k]) || 0) * (norm.weights[k] || 0);
  let sum = 0;
  for (const k of Object.keys(norm.weights)) sum += ptsOf(k);

  const pos10 = ["pts", "reb", "ast", "stl", "blk"].filter((k) => (Number(box[k]) || 0) >= 10).length;
  const bonusKey = pos10 >= 3 ? "tripleDouble" : pos10 >= 2 ? "doubleDouble" : undefined;
  const bonusPoints = bonusKey === "tripleDouble" ? norm.tripleDouble : bonusKey === "doubleDouble" ? norm.doubleDouble : 0;
  const round1 = (n: number) => Math.round(n * 10) / 10;

  return {
    total: round1(sum + bonusPoints),
    bonusPoints: round1(bonusPoints),
    bonusKey,
    breakdown: {
      pts: round1(ptsOf("pts")),
      reb: round1(ptsOf("reb")),
      ast: round1(ptsOf("ast")),
      def: round1(ptsOf("stl") + ptsOf("blk")),
      fg3m: round1(ptsOf("fg3m")),
      tov: round1(ptsOf("tov")),
    },
    dnp: false,
  };
}

export function extractSlotIds(rawSlots: any): Partial<Record<SlotKey, number>> {
  const out: Partial<Record<SlotKey, number>> = {};
  if (!rawSlots || typeof rawSlots !== "object") return out;
  for (const k of LINEUP_SLOT_KEYS) {
    const v = rawSlots[k];
    const pid = typeof v === "object" && v !== null ? Number(v.player_id ?? v.id) : Number(v);
    if (Number.isInteger(pid) && pid > 0) out[k] = pid;
  }
  return out;
}

/** Standard competition ranking with ties: scores [50, 50, 40] -> ranks [1, 1, 3]. */
export function assignCompetitionRanks<T extends { score: number }>(sortedDesc: T[]): Array<T & { rank: number }> {
  let prevScore: number | null = null;
  let prevRank = 0;
  return sortedDesc.map((item, idx) => {
    const rank = prevScore !== null && item.score === prevScore ? prevRank : idx + 1;
    prevScore = item.score;
    prevRank = rank;
    return { ...item, rank };
  });
}

export type GameBoxReadiness = "none" | "pending" | "live" | "missing_stats" | "final_ready";

export function classifyGameReadiness(row: { game_id?: any; game_state?: string | null; game_box_status?: string | null; game_stats_count?: number | null }): GameBoxReadiness {
  if (!row.game_id) return "none";
  const st = row.game_state || "pre";
  if (st === "in") return "live";
  if (st === "pre") return "pending";
  if (st === "final") {
    const cnt = Number(row.game_stats_count || 0);
    if (cnt <= 0 || row.game_box_status === "missing") return "missing_stats";
    return "final_ready";
  }
  return "pending";
}

export function computeSettlementStatus(gameStates: GameBoxReadiness[], date: string, todayEt: string): SettlementStatus {
  const relevant = gameStates.filter((s) => s !== "none");
  if (relevant.length === 0) {
    return date < todayEt ? "final" : "pending";
  }
  if (relevant.some((s) => s === "live")) return "live";
  if (relevant.some((s) => s === "missing_stats")) return "missing_stats";
  const hasFinal = relevant.some((s) => s === "final_ready");
  const hasPending = relevant.some((s) => s === "pending");
  // First game finished while another picked game hasn't tipped off yet -> provisional only!
  if (hasFinal && hasPending) return "live";
  if (hasPending) return "pending";
  return "final";
}

export type QueryFn = <T = any>(sql: string, params?: unknown[]) => Promise<T[]>;

/**
 * Reconciles and persists lineup_results for all locked lineups on `date` (optionally scoped to one group or solo user).
 * Safe to call repeatedly from both sync runs and API reads.
 */
export async function settleLineups(
  queryFn: QueryFn,
  opts: { date: string; groupId?: number | null; soloUserId?: string | null },
): Promise<{ scopes: number; settled: number }> {
  const todayEt = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York" }).format(new Date());
  const scopes: Array<{ groupId: number | null; groupName: string | null; rules: any; soloUserId: string | null }> = [];

  if (opts.groupId !== undefined && opts.groupId !== null) {
    const [g] = await queryFn(`SELECT id, name, rules FROM public.groups WHERE id = $1`, [opts.groupId]);
    if (g) scopes.push({ groupId: Number(g.id), groupName: g.name, rules: g.rules || {}, soloUserId: null });
  } else if (opts.soloUserId) {
    scopes.push({ groupId: null, groupName: null, rules: {}, soloUserId: opts.soloUserId });
  } else {
    // Discover all locked room scopes & solo scopes on `date`
    const roomRows = await queryFn(
      `SELECT DISTINCT g.id, g.name, g.rules
       FROM public.lineups l
       JOIN public.groups g ON g.id = l.group_id
       WHERE l.game_date = $1::date AND l.locked = true AND l.group_id IS NOT NULL`,
      [opts.date],
    );
    for (const g of roomRows) {
      scopes.push({ groupId: Number(g.id), groupName: g.name, rules: g.rules || {}, soloUserId: null });
    }
    const soloRows = await queryFn(
      `SELECT DISTINCT l.user_id
       FROM public.lineups l
       WHERE l.game_date = $1::date AND l.locked = true AND l.group_id IS NULL`,
      [opts.date],
    );
    for (const u of soloRows) {
      scopes.push({ groupId: null, groupName: null, rules: {}, soloUserId: String(u.user_id) });
    }
  }

  let settledCount = 0;

  for (const sc of scopes) {
    const lineups = sc.groupId !== null
      ? await queryFn(
          `SELECT l.id, l.user_id, l.slots, l.total_salary, l.locked
           FROM public.lineups l
           WHERE l.game_date = $1::date AND l.group_id = $2 AND l.locked = true`,
          [opts.date, sc.groupId],
        )
      : await queryFn(
          `SELECT l.id, l.user_id, l.slots, l.total_salary, l.locked
           FROM public.lineups l
           WHERE l.game_date = $1::date AND l.group_id IS NULL AND l.user_id = $2::uuid AND l.locked = true`,
          [opts.date, sc.soloUserId],
        );

    if (!lineups.length) continue;

    const allPids = new Set<number>();
    const parsed = lineups.map((l) => {
      const slotIds = extractSlotIds(l.slots);
      Object.values(slotIds).forEach((pid) => pid && allPids.add(pid));
      return { ...l, id: Number(l.id), slotIds };
    });

    const pidArr = Array.from(allPids);
    const statRows = pidArr.length
      ? await queryFn(
          `SELECT p.id AS player_id, p.name, p.name_zh, p.position, t.abbr AS team_abbr,
             g.id AS game_id, g.state AS game_state, g.meta->>'box_status' AS game_box_status,
             (SELECT count(*)::int FROM public.player_game_stats x WHERE x.game_id = g.id) AS game_stats_count,
             s.dnp, s.minutes, s.pts, s.reb, s.oreb, s.dreb, s.ast, s.stl, s.blk, s.tov, s.pf,
             s.fgm, s.fga, s.fg3m, s.fg3a, s.ftm, s.fta, s.plus_minus
           FROM public.players p
           LEFT JOIN public.teams t ON t.id = p.team_id
           LEFT JOIN public.games g ON g.game_date = $2::date AND (g.home_team_id = p.team_id OR g.away_team_id = p.team_id)
           LEFT JOIN public.player_game_stats s ON s.game_id = g.id AND s.player_id = p.id
           WHERE p.id = ANY($1::bigint[])
           ORDER BY (CASE g.state WHEN 'in' THEN 1 WHEN 'final' THEN 2 WHEN 'pre' THEN 3 ELSE 4 END) ASC, s.pts IS NOT NULL DESC, g.id ASC`,
          [pidArr, opts.date],
        )
      : [];

    const rowByPid = new Map<number, any>();
    const gameReadinessByGameId = new Map<number, GameBoxReadiness>();
    for (const r of statRows) {
      const pid = Number(r.player_id);
      if (rowByPid.has(pid)) continue;
      rowByPid.set(pid, r);
      if (r.game_id) {
        gameReadinessByGameId.set(Number(r.game_id), classifyGameReadiness(r));
      }
    }

    // Scope settlement depends ONLY on games referenced by locked lineups in this scope!
    const scopeStatus = computeSettlementStatus(Array.from(gameReadinessByGameId.values()), opts.date, todayEt);

    const scored = parsed.map((l) => {
      let total = 0;
      const snapshot: Record<string, any> = {};
      for (const k of LINEUP_SLOT_KEYS) {
        const pid = l.slotIds[k];
        if (!pid) continue;
        const r = rowByPid.get(pid);
        const box = r && (r.pts !== null || r.minutes !== null || r.dnp === true)
          ? {
              dnp: !!r.dnp,
              min: Number(r.minutes) || 0,
              pts: Number(r.pts) || 0,
              reb: Number(r.reb) || 0,
              oreb: Number(r.oreb) || 0,
              dreb: Number(r.dreb) || 0,
              ast: Number(r.ast) || 0,
              stl: Number(r.stl) || 0,
              blk: Number(r.blk) || 0,
              tov: Number(r.tov) || 0,
              pf: Number(r.pf) || 0,
              fgm: Number(r.fgm) || 0,
              fga: Number(r.fga) || 0,
              fg3m: Number(r.fg3m) || 0,
              fg3a: Number(r.fg3a) || 0,
              ftm: Number(r.ftm) || 0,
              fta: Number(r.fta) || 0,
              plus_minus: Number(r.plus_minus) || 0,
            }
          : { dnp: false, min: 0, pts: 0, reb: 0, ast: 0, stl: 0, blk: 0, tov: 0 };
        const calc = calcPlayerFantasy(box, sc.rules);
        total += calc.total;
        snapshot[k] = {
          player_id: pid,
          name: r?.name || "",
          name_zh: r?.name_zh || null,
          team_abbr: r?.team_abbr || null,
          pts: box.pts,
          reb: box.reb,
          ast: box.ast,
          dnp: !!box.dnp,
          score: calc.total,
        };
      }
      return { ...l, score: Math.round(total * 10) / 10, snapshot };
    }).sort((a, b) => b.score - a.score);

    const ranked = assignCompetitionRanks(scored);
    const isFinal = scopeStatus === "final";

    for (const item of ranked) {
      await queryFn(
        `INSERT INTO public.lineup_results
           (lineup_id, user_id, game_date, group_id, group_name, status, score, rank, total_entries, slots_snapshot, settled_at)
         VALUES ($1, $2::uuid, $3::date, $4, $5, $6, $7, $8, $9, $10::jsonb, CASE WHEN $6 = 'final' THEN now() ELSE NULL END)
         ON CONFLICT (lineup_id) DO UPDATE SET
           group_name = EXCLUDED.group_name,
           status = EXCLUDED.status,
           score = EXCLUDED.score,
           rank = EXCLUDED.rank,
           total_entries = EXCLUDED.total_entries,
           slots_snapshot = EXCLUDED.slots_snapshot,
           settled_at = CASE
             WHEN EXCLUDED.status = 'final' THEN COALESCE(public.lineup_results.settled_at, now())
             ELSE NULL
           END`,
        [
          item.id,
          item.user_id,
          opts.date,
          sc.groupId,
          sc.groupName,
          scopeStatus,
          item.score,
          isFinal ? item.rank : null,
          ranked.length,
          JSON.stringify(item.snapshot),
        ],
      );
      if (isFinal) settledCount++;
    }
  }

  return { scopes: scopes.length, settled: settledCount };
}
