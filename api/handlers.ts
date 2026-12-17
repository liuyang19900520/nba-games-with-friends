// Framework-agnostic API: plain (req) => res against the new minimal NBA schema.
import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { q } from "./db.ts";
import { SEASON_TYPES, INJURY_ZH, STATUS_ZH, STAT_LABELS, LEADER_CATS, BASIC_AVG, ADV } from "./i18n.ts";
import { run as runSync } from "../sync/src/sync.ts";
import {
  LINEUP_SLOT_KEYS, type SlotKey, type GameBoxReadiness,
  calcPlayerFantasy, extractSlotIds, assignCompetitionRanks,
  classifyGameReadiness, computeSettlementStatus, settleLineups,
} from "./settlement.ts";

export interface Req { method: string; path: string; query: Record<string, string | undefined>; headers?: Record<string, string | string[] | undefined>; body?: string }
export interface Res { status: number; headers: Record<string, string>; body: string }

const etToday = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York" }).format(new Date());
const isDate = (s?: string) => !!s && /^\d{4}-\d{2}-\d{2}$/.test(s);
const isId = (s?: string) => !!s && /^\d{1,12}$/.test(s);
const CORS = { "access-control-allow-origin": "*", "access-control-allow-methods": "GET,POST,PUT,DELETE,OPTIONS", "access-control-allow-headers": "*" };
const json = (status: number, data: unknown, cache: string): Res => ({
  status,
  body: JSON.stringify(data),
  headers: { "content-type": "application/json; charset=utf-8", "cache-control": cache, ...CORS },
});
const err = (status: number, code: string, message: string) => json(status, { error: { code, message } }, "no-store");
const SHORT = "public, max-age=15, s-maxage=30, stale-while-revalidate=120";
const MID = "public, max-age=60, s-maxage=300, stale-while-revalidate=3600";
const LONG = "public, max-age=300, s-maxage=3600, stale-while-revalidate=86400";
const seasonLabel = (s: number) => `${s - 1}-${String(s).slice(2)}`;

const TEAM_BRIEF = (a: string) =>
  `json_build_object('id',${a}.id,'abbr',${a}.abbr,'name',${a}.name,'name_zh',${a}.name_zh,'short_name',${a}.short_name,'short_name_zh',${a}.short_name_zh,'logo_url',${a}.logo_url,'color',${a}.color)`;

const TEAM_FULL = `t.id, t.abbr, t.name, t.name_zh, t.short_name, t.short_name_zh, t.location, t.color, t.alt_color, t.logo_url,
  t.conference, CASE t.conference WHEN 'East' THEN '东部' ELSE '西部' END AS conference_zh, t.division, t.division_zh,
  t.standing, t.standing->>'summary' AS standing_summary`;

const POSITIONS_ZH: Record<string, string> = {
  PG: "控球后卫", SG: "得分后卫", SF: "小前锋", PF: "大前锋", C: "中锋",
  G: "后卫", F: "前锋", "G-F": "锋卫摇摆", "F-C": "锋线/中锋",
};

let curSeasonCache: { v: number; at: number } | undefined;
async function currentSeason(): Promise<number> {
  if (curSeasonCache && Date.now() - curSeasonCache.at < 600_000) return curSeasonCache.v;
  const [r] = await q(`SELECT coalesce((SELECT max(season) FROM games), 2027) AS s`);
  curSeasonCache = { v: Number(r.s), at: Date.now() };
  return curSeasonCache.v;
}
const seasonOf = async (r: Req) => (Number(r.query.season) > 1990 ? Number(r.query.season) : await currentSeason());
const typeOf = (r: Req) => ([1, 2, 3, 5].includes(Number(r.query.season_type)) ? Number(r.query.season_type) : 2);

// ---- 1. meta ----
async function meta() {
  const season = await currentSeason();
  const seasons = await q(`SELECT season, array_agg(DISTINCT season_type ORDER BY season_type) AS types FROM (
    SELECT season, season_type FROM games UNION SELECT season, season_type FROM player_season_stats
  ) x GROUP BY season ORDER BY season DESC`);
  const teamsRows = await q(`SELECT id AS team_id, abbr, name_zh, short_name_zh, conference, division, division_zh FROM teams ORDER BY id`);
  const cats = (t: string) => LEADER_CATS.filter((c) => c.type === t && c.key !== "per" && c.key !== "nba_rating" && c.key !== "usage_rate" && c.key !== "vorp" && c.key !== "reb_rate" && c.key !== "pts_per_poss")
    .map((c) => ({ key: c.key, kind: c.kind, ...STAT_LABELS[c.key] }));
  const advCats = LEADER_CATS.filter((c) => c.type === "advanced").map((c) => ({ key: c.key, kind: c.kind, ...STAT_LABELS[c.key] }));
  const [sync] = await q(`SELECT source, job_type AS job, finished_at, status FROM sync_runs WHERE status='ok' ORDER BY finished_at DESC LIMIT 1`);
  return json(200, {
    current_season: season,
    current_season_label: seasonLabel(season),
    today_et: etToday(),
    seasons: seasons.length ? seasons.map((s) => ({ season: s.season, label: seasonLabel(s.season), types: s.types })) : [{ season, label: seasonLabel(season), types: [2] }],
    season_types: SEASON_TYPES,
    leader_categories: { basic: cats("basic"), advanced: advCats },
    positions_zh: POSITIONS_ZH,
    injury_status_zh: INJURY_ZH,
    game_status_zh: STATUS_ZH,
    conferences_zh: { East: "东部", West: "西部" },
    stat_labels: STAT_LABELS,
    teams_zh: Object.fromEntries(teamsRows.map((t) => [t.team_id, t])),
    last_sync: sync ?? null,
  }, MID);
}

// ---- 2. teams & team detail ----
async function teams(r: Req) {
  const season = await seasonOf(r);
  const rows = await q(`SELECT ${TEAM_FULL} FROM teams t ORDER BY t.conference, (t.standing->>'conf_rank')::int NULLS LAST, t.abbr`);
  return json(200, { season, teams: rows }, MID);
}

async function teamDetail(r: Req, id: string) {
  if (!isId(id)) return err(400, "bad_id", "invalid team id");
  const season = await seasonOf(r);
  const stype = typeOf(r);
  const [t] = await q(`SELECT ${TEAM_FULL}, t.venue, t.coaches, t.executives, t.record_splits AS record FROM teams t WHERE t.id=$1`, [id]);
  if (!t) return err(404, "not_found", "team not found");

  const roster = await q(`
    SELECT p.id, p.name, p.name_zh, p.first_name, p.last_name, p.short_name, p.jersey, p.position, p.position_zh,
      (p.bio->>'age')::int AS age, p.bio->>'height' AS height, p.bio->>'weight' AS weight,
      (p.bio->>'experience')::int AS experience, p.bio->>'college' AS college,
      p.salary, p.headshot_url, p.injury,
      CASE WHEN s.player_id IS NULL THEN NULL ELSE json_build_object(
        'gp', s.gp, 'gs', s.gs, 'min', s.min, 'pts', s.pts, 'reb', s.reb, 'oreb', s.oreb, 'dreb', s.dreb,
        'ast', s.ast, 'stl', s.stl, 'blk', s.blk, 'tov', s.tov, 'pf', s.pf,
        'fg_pct', s.fg_pct, 'fg3_pct', s.fg3_pct, 'ft_pct', s.ft_pct
      ) END AS averages
    FROM players p
    LEFT JOIN player_season_stats s ON s.player_id=p.id AND s.season=$2 AND s.season_type=$3
    WHERE p.team_id=$1 AND p.is_active
    ORDER BY s.pts DESC NULLS LAST, p.name
  `, [id, season, stype]);

  const schedule = await q(`
    SELECT g.id, g.game_date AS date, g.start_time, g.state, g.status, g.status_zh, g.status_detail,
      CASE WHEN g.home_team_id=$1 THEN 'home' ELSE 'away' END AS home_away,
      CASE WHEN g.home_team_id=$1 THEN ${TEAM_BRIEF("a")} ELSE ${TEAM_BRIEF("h")} END AS opponent,
      CASE WHEN g.home_team_id=$1 THEN g.home_score ELSE g.away_score END AS team_score,
      CASE WHEN g.home_team_id=$1 THEN g.away_score ELSE g.home_score END AS opp_score,
      CASE WHEN g.state='final' THEN (CASE WHEN (g.home_team_id=$1 AND g.home_score > g.away_score) OR (g.away_team_id=$1 AND g.away_score > g.home_score) THEN 'W' ELSE 'L' END) END AS result
    FROM games g
    JOIN teams h ON h.id=g.home_team_id
    JOIN teams a ON a.id=g.away_team_id
    WHERE g.season=$2 AND (g.home_team_id=$1 OR g.away_team_id=$1)
    ORDER BY g.start_time ASC
  `, [id, season]);

  const [ts] = await q(`SELECT * FROM team_season_stats WHERE team_id=$1 AND season=$2 AND season_type=$3`, [id, season, stype]);
  const team_stats = ts
    ? {
        season, season_type: stype, gp: ts.gp,
        stats: ts.ranks || {},
        from_box_scores: { gp: ts.gp, pts: ts.pts, reb: ts.reb, ast: ts.ast, stl: ts.stl, blk: ts.blk, tov: ts.tov, fg_pct: ts.fg_pct, fg3_pct: ts.fg3_pct, ft_pct: ts.ft_pct, oreb: ts.oreb, opp_pts: ts.opp_pts },
      }
    : null;

  return json(200, { team: t, executives: t.executives, roster, schedule, team_stats }, MID);
}

// ---- 3. standings & team stats ----
async function standings(r: Req) {
  const season = await seasonOf(r);
  const rows = await q(`
    SELECT t.id, t.abbr, t.name, t.name_zh, t.short_name, t.short_name_zh, t.logo_url, t.color, t.conference, t.standing
    FROM teams t
    ORDER BY t.conference, (t.standing->>'conf_rank')::int NULLS LAST, t.abbr
  `);
  const mapConf = (conf: "East" | "West", name: string, name_zh: string) => ({
    name,
    abbr: conf,
    name_zh,
    teams: rows
      .filter((x) => x.conference === conf)
      .map((x, idx) => {
        const s = x.standing || {};
        return {
          rank: s.conf_rank ?? idx + 1,
          team: { id: x.id, abbr: x.abbr, name: x.name, name_zh: x.name_zh, short_name: x.short_name, short_name_zh: x.short_name_zh, logo_url: x.logo_url, color: x.color },
          wins: s.wins ?? 0, losses: s.losses ?? 0, win_pct: s.win_pct ?? 0, games_behind: s.games_behind ?? 0,
          home: s.home ?? "0-0", away: s.away ?? "0-0", conf: s.conf ?? "0-0", div: s.div ?? "0-0",
          last10: s.last10 ?? "0-0", streak: s.streak ?? "-", ppg: s.ppg ?? null, opp_ppg: s.opp_ppg ?? null,
          diff: s.diff ?? null, seed: s.seed ?? idx + 1, clincher: s.clincher ?? null,
        };
      }),
  });
  return json(200, {
    season,
    conferences: [mapConf("East", "Eastern Conference", "东部"), mapConf("West", "Western Conference", "西部")],
  }, MID);
}

async function teamStats(r: Req) {
  const season = await seasonOf(r);
  const stype = typeOf(r);
  const rows = await q(`
    SELECT s.*, ${TEAM_BRIEF("t")} AS team
    FROM team_season_stats s
    JOIN teams t ON t.id=s.team_id
    WHERE s.season=$1 AND s.season_type=$2
  `, [season, stype]);

  const defs: Array<{ key: string; zh: string; en: string; order: "desc" | "asc" }> = [
    { key: "pts", zh: "得分", en: "Points", order: "desc" },
    { key: "reb", zh: "篮板", en: "Rebounds", order: "desc" },
    { key: "ast", zh: "助攻", en: "Assists", order: "desc" },
    { key: "stl", zh: "抢断", en: "Steals", order: "desc" },
    { key: "blk", zh: "盖帽", en: "Blocks", order: "desc" },
    { key: "tov", zh: "失误", en: "Turnovers", order: "asc" },
    { key: "fg_pct", zh: "投篮命中率", en: "FG%", order: "desc" },
    { key: "fg3_pct", zh: "三分命中率", en: "3P%", order: "desc" },
    { key: "ft_pct", zh: "罚球命中率", en: "FT%", order: "desc" },
    { key: "oreb", zh: "前场篮板", en: "OREB", order: "desc" },
    { key: "opp_pts", zh: "失分", en: "Opp Points", order: "asc" },
  ];

  const categories = defs.map((d) => {
    const valid = rows.filter((x) => x[d.key] != null);
    valid.sort((a, b) => (d.order === "asc" ? a[d.key] - b[d.key] : b[d.key] - a[d.key]));
    return {
      ...d,
      teams: valid.map((x, idx) => ({ rank: idx + 1, team: x.team, value: x[d.key], gp: x.gp })),
    };
  });

  return json(200, { season, season_type: stype, source: "box", categories }, MID);
}

// ---- 4. players & player detail ----
async function players(r: Req) {
  const season = await seasonOf(r);
  const stype = typeOf(r);
  const limit = Math.min(600, Math.max(1, Number(r.query.limit) || 50));
  const offset = Math.max(0, Number(r.query.offset) || 0);
  const qStr = (r.query.q || "").trim().toLowerCase();
  const teamId = isId(r.query.team) ? Number(r.query.team) : null;
  const pos = (r.query.position || "").trim().toUpperCase();

  const where: string[] = ["p.is_active"];
  const params: any[] = [season, stype];
  if (qStr) { params.push(`%${qStr}%`); where.push(`(lower(p.name) LIKE $${params.length} OR lower(coalesce(p.name_zh,'')) LIKE $${params.length})`); }
  if (teamId) { params.push(teamId); where.push(`p.team_id = $${params.length}`); }
  if (pos) { params.push(pos); where.push(`(p.pos_group = $${params.length} OR p.position = $${params.length})`); }

  const sqlWhere = where.join(" AND ");
  const [{ total }] = await q(`SELECT count(*)::int AS total FROM players p WHERE ${sqlWhere}`, params.slice(2).length ? params.slice(2) : []);
  // Use clean positional query for list
  const listParams: any[] = [season, stype, limit, offset];
  let idx = 4;
  const w2: string[] = ["p.is_active"];
  if (qStr) { listParams.push(`%${qStr}%`); w2.push(`(lower(p.name) LIKE $${++idx} OR lower(coalesce(p.name_zh,'')) LIKE $${idx})`); }
  if (teamId) { listParams.push(teamId); w2.push(`p.team_id = $${++idx}`); }
  if (pos) { listParams.push(pos); w2.push(`(p.pos_group = $${++idx} OR p.position = $${idx})`); }

  const rows = await q(`
    SELECT p.id, p.name, p.name_zh, p.last_name, p.short_name, p.position, p.pos_group, p.position_zh, p.jersey,
      p.headshot_url, p.salary, p.injury_status, p.injury_status_zh, p.injury,
      (p.bio->>'age')::int AS age, p.bio->>'height' AS height,
      CASE WHEN t.id IS NULL THEN NULL ELSE ${TEAM_BRIEF("t")} END AS team,
      s.pts, s.reb, s.ast, s.stl, s.blk, s.min, s.gp
    FROM players p
    LEFT JOIN teams t ON t.id=p.team_id
    LEFT JOIN player_season_stats s ON s.player_id=p.id AND s.season=$1 AND s.season_type=$2
    WHERE ${w2.join(" AND ")}
    ORDER BY s.pts DESC NULLS LAST, p.name
    LIMIT $3 OFFSET $4
  `, listParams);

  return json(200, { total, players: rows }, MID);
}

async function playerDetail(r: Req, id: string) {
  if (!isId(id)) return err(400, "bad_id", "invalid player id");
  const season = await seasonOf(r);
  const stype = typeOf(r);

  const [p] = await q(`
    SELECT p.id, p.name, p.name_zh, p.first_name, p.last_name, p.short_name,
      p.position, p.position_zh, p.jersey, p.headshot_url, p.salary, p.status, p.injury, p.bio, p.contracts,
      CASE WHEN t.id IS NULL THEN NULL ELSE ${TEAM_BRIEF("t")} END AS team
    FROM players p
    LEFT JOIN teams t ON t.id=p.team_id
    WHERE p.id=$1
  `, [id]);
  if (!p) return err(404, "not_found", "player not found");

  const bio = p.bio || {};
  const playerObj = {
    id: p.id, name: p.name, name_zh: p.name_zh, first_name: p.first_name, last_name: p.last_name, short_name: p.short_name,
    team: p.team, position: p.position, position_zh: p.position_zh, jersey: p.jersey, headshot_url: p.headshot_url,
    height_in: bio.height_in ?? null, height: bio.height ?? null, weight_lb: bio.weight_lb ?? null, weight: bio.weight ?? null,
    birth_date: bio.birth_date ?? null, age: bio.age ?? null, birth_place: bio.birth_place ?? null, college: bio.college ?? null,
    draft: bio.draft ?? null, experience: bio.experience ?? null, debut_year: bio.debut_year ?? null,
    status: p.status, salary: p.salary, injury: p.injury, contracts: p.contracts || [],
  };

  const [st] = await q(`SELECT * FROM player_season_stats WHERE player_id=$1 AND season=$2 AND season_type=$3`, [id, season, stype]);
  const ranks = st?.ranks || {};
  const pack = (keys: string[]) => {
    if (!st) return {};
    const out: Record<string, any> = {};
    for (const k of keys) {
      if (st[k] != null) out[k] = { value: st[k], rank: ranks[k] ?? null };
    }
    return out;
  };

  const [{ total_qualified }] = await q(`SELECT count(*)::int AS total_qualified FROM player_season_stats WHERE season=$1 AND season_type=$2 AND qualified`, [season, stype]);

  const seasons = await q(`
    SELECT s.season, s.season_type, t.abbr AS team_abbr, s.gp, s.gs, s.min, s.pts, s.reb, s.ast, s.stl, s.blk, s.tov,
      s.fg_pct, s.fg3_pct, s.ft_pct, s.ts_pct, s.efg_pct
    FROM player_season_stats s
    LEFT JOIN teams t ON t.id=s.team_id
    WHERE s.player_id=$1
    ORDER BY s.season DESC, s.season_type ASC
  `, [id]);

  const game_log = await loadGameLog(id, season, stype);

  return json(200, {
    player: playerObj,
    season,
    season_type: stype,
    averages: pack(BASIC_AVG),
    advanced: pack(ADV),
    rank_pool: { qualified: Boolean(st?.qualified), players: total_qualified },
    seasons: seasons.map((s) => ({ ...s, label: seasonLabel(s.season) })),
    game_log,
  }, MID);
}

async function loadGameLog(id: string, season: number, stype: number) {
  return q(`
    SELECT g.id AS game_id, g.game_date AS date, g.start_time,
      CASE WHEN g.home_team_id=s.team_id THEN 'home' ELSE 'away' END AS home_away,
      CASE WHEN g.home_team_id=s.team_id THEN ${TEAM_BRIEF("a")} ELSE ${TEAM_BRIEF("h")} END AS opponent,
      CASE WHEN g.state='final' THEN (CASE WHEN (g.home_team_id=s.team_id AND g.home_score > g.away_score) OR (g.away_team_id=s.team_id AND g.away_score > g.home_score) THEN 'W' ELSE 'L' END) END AS result,
      CASE WHEN g.home_team_id=s.team_id THEN g.home_score || '-' || g.away_score ELSE g.away_score || '-' || g.home_score END AS score,
      s.starter, s.minutes AS min, s.pts, s.reb, s.oreb, s.dreb, s.ast, s.stl, s.blk, s.tov, s.pf,
      s.fgm, s.fga, s.fg3m, s.fg3a, s.ftm, s.fta, s.plus_minus
    FROM player_game_stats s
    JOIN games g ON g.id=s.game_id
    JOIN teams h ON h.id=g.home_team_id
    JOIN teams a ON a.id=g.away_team_id
    WHERE s.player_id=$1 AND g.season=$2 AND g.season_type=$3 AND NOT s.dnp
    ORDER BY g.start_time DESC
  `, [id, season, stype]);
}

async function playerGamelog(r: Req, id: string) {
  if (!isId(id)) return err(400, "bad_id", "invalid player id");
  const season = await seasonOf(r);
  const stype = typeOf(r);
  const game_log = await loadGameLog(id, season, stype);
  return json(200, { player_id: Number(id), season, season_type: stype, game_log }, MID);
}

// ---- 5. leaders ----
async function leaders(r: Req) {
  const season = await seasonOf(r);
  const stype = typeOf(r);
  const cat = r.query.category;
  const kind = r.query.type === "advanced" ? "advanced" : "basic";
  const limit = Math.min(100, Math.max(1, Number(r.query.limit) || (cat ? 30 : 5)));

  const buildCat = async (c: typeof LEADER_CATS[number]) => {
    const rows = await q(`
      SELECT s.${c.col} AS value, s.gp, s.pts, s.reb, s.ast, s.stl, s.blk, s.min, s.fg_pct, s.fg3_pct, s.ft_pct,
        json_build_object('id',p.id,'name',p.name,'name_zh',p.name_zh,'last_name',p.last_name,'short_name',p.short_name,'headshot_url',p.headshot_url,'position',p.position) AS player,
        ${TEAM_BRIEF("t")} AS team
      FROM player_season_stats s
      JOIN players p ON p.id=s.player_id
      LEFT JOIN teams t ON t.id=s.team_id
      WHERE s.season=$1 AND s.season_type=$2 AND s.${c.col} IS NOT NULL
      ORDER BY s.${c.col} DESC
      LIMIT $3
    `, [season, stype, limit]);
    return rows.map((row, idx) => ({
      rank: idx + 1,
      value: row.value,
      gp: row.gp,
      player: row.player,
      team: row.team,
      stats: { pts: row.pts, reb: row.reb, ast: row.ast, stl: row.stl, blk: row.blk, min: row.min, fg_pct: row.fg_pct, fg3_pct: row.fg3_pct, ft_pct: row.ft_pct },
    }));
  };

  if (cat) {
    const c = LEADER_CATS.find((x) => x.key === cat);
    if (!c) return err(400, "bad_category", `unknown category: ${cat}`);
    return json(200, {
      season, season_type: stype,
      category: { key: c.key, ...STAT_LABELS[c.key], type: c.type },
      leaders: await buildCat(c),
    }, MID);
  }

  const allRows = await q(`
    SELECT s.*,
      json_build_object('id',p.id,'name',p.name,'name_zh',p.name_zh,'last_name',p.last_name,'short_name',p.short_name,'headshot_url',p.headshot_url,'position',p.position) AS player,
      ${TEAM_BRIEF("t")} AS team
    FROM player_season_stats s
    JOIN players p ON p.id=s.player_id
    LEFT JOIN teams t ON t.id=s.team_id
    WHERE s.season=$1 AND s.season_type=$2
  `, [season, stype]);

  const targetCats = LEADER_CATS.filter((c) => c.type === kind);
  const categories = targetCats.map((c) => {
    const sorted = allRows
      .filter((row) => row[c.col] != null)
      .sort((a, b) => Number(b[c.col]) - Number(a[c.col]))
      .slice(0, limit)
      .map((row, idx) => ({
        rank: idx + 1,
        value: row[c.col],
        gp: row.gp,
        player: row.player,
        team: row.team,
        stats: { pts: row.pts, reb: row.reb, ast: row.ast, stl: row.stl, blk: row.blk, min: row.min, fg_pct: row.fg_pct, fg3_pct: row.fg3_pct, ft_pct: row.ft_pct },
      }));
    return { key: c.key, ...STAT_LABELS[c.key], leaders: sorted };
  });
  return json(200, { season, season_type: stype, type: kind, categories: categories.filter((c) => c.leaders.length > 0) }, MID);
}

// ---- 6. games & game detail ----
async function games(r: Req) {
  const { date, from, to, team } = r.query;
  let sqlWhere = "";
  const params: any[] = [];
  if (isDate(from) && isDate(to)) {
    params.push(from, to);
    sqlWhere = "g.game_date BETWEEN $1 AND $2";
  } else if (isId(team)) {
    const season = await seasonOf(r);
    params.push(team, season);
    sqlWhere = "(g.home_team_id=$1 OR g.away_team_id=$1) AND g.season=$2";
  } else {
    const d = isDate(date) ? date! : etToday();
    params.push(d);
    sqlWhere = "g.game_date = $1";
  }

  const rows = await q(`
    SELECT g.id, g.game_date AS date, g.start_time, g.state, g.status, g.status_zh, g.status_detail,
      g.period, g.clock, g.season, g.season_type, g.leaders, g.meta,
      (SELECT count(*)::int FROM public.player_game_stats s WHERE s.game_id = g.id) AS stats_count,
      json_build_object('id',h.id,'abbr',h.abbr,'name',h.name,'name_zh',h.name_zh,'short_name',h.short_name,'short_name_zh',h.short_name_zh,'logo_url',h.logo_url,'color',h.color,'score',g.home_score,'record',g.home_record,'linescores',g.linescores->'home','winner',g.state='final' AND g.home_score>g.away_score) AS home,
      json_build_object('id',a.id,'abbr',a.abbr,'name',a.name,'name_zh',a.name_zh,'short_name',a.short_name,'short_name_zh',a.short_name_zh,'logo_url',a.logo_url,'color',a.color,'score',g.away_score,'record',g.away_record,'linescores',g.linescores->'away','winner',g.state='final' AND g.away_score>g.home_score) AS away
    FROM games g
    JOIN teams h ON h.id=g.home_team_id
    JOIN teams a ON a.id=g.away_team_id
    WHERE ${sqlWhere}
    ORDER BY g.start_time ASC
  `, params);

  const list = rows.map((g) => ({
    ...g,
    box_status: classifyGameReadiness({ game_id: g.id, game_state: g.state, game_box_status: g.meta?.box_status, game_stats_count: g.stats_count }),
    venue: g.meta?.venue ?? null,
    odds: g.meta?.odds?.[0] ?? null,
  }));
  return json(200, { date: date || null, games: list }, SHORT);
}

async function gameDetail(r: Req, id: string) {
  if (!isId(id)) return err(400, "bad_id", "invalid game id");
  const [g] = await q(`
    SELECT g.*,
      json_build_object('id',h.id,'abbr',h.abbr,'name',h.name,'name_zh',h.name_zh,'short_name',h.short_name,'short_name_zh',h.short_name_zh,'logo_url',h.logo_url,'color',h.color,'score',g.home_score,'record',g.home_record,'linescores',g.linescores->'home') AS home,
      json_build_object('id',a.id,'abbr',a.abbr,'name',a.name,'name_zh',a.name_zh,'short_name',a.short_name,'short_name_zh',a.short_name_zh,'logo_url',a.logo_url,'color',a.color,'score',g.away_score,'record',g.away_record,'linescores',g.linescores->'away') AS away
    FROM games g
    JOIN teams h ON h.id=g.home_team_id
    JOIN teams a ON a.id=g.away_team_id
    WHERE g.id=$1
  `, [id]);
  if (!g) return err(404, "not_found", "game not found");

  const boxRows = await q(`
    SELECT s.*, p.name, p.name_zh, p.last_name, p.short_name, p.jersey, p.position, p.headshot_url
    FROM player_game_stats s
    JOIN players p ON p.id=s.player_id
    WHERE s.game_id=$1
    ORDER BY s.starter DESC, s.minutes DESC NULLS LAST, s.pts DESC NULLS LAST
  `, [id]);

  const groupBox = (tid: number) => {
    const players = boxRows.filter((x) => x.team_id === tid);
    const played = players.filter((x) => !x.dnp);
    const sum = (k: string) => played.reduce((acc, row) => acc + (Number(row[k]) || 0), 0);
    return {
      team_id: tid,
      players: players.map(({ minutes, ...x }) => ({ ...x, min: minutes })),
      totals: played.length ? { pts: sum("pts"), reb: sum("reb"), ast: sum("ast"), stl: sum("stl"), blk: sum("blk"), tov: sum("tov"), fgm: sum("fgm"), fga: sum("fga"), fg3m: sum("fg3m"), fg3a: sum("fg3a"), ftm: sum("ftm"), fta: sum("fta") } : null,
    };
  };

  const team_stats = (g.team_stats || []).map((ts: any) => ({
    ...ts,
    team_id: ts.team_id ?? (ts.home_away === "home" ? g.home_team_id : g.away_team_id),
  }));

  const m = g.meta || {};
  return json(200, {
    game: {
      id: g.id, date: g.game_date, start_time: g.start_time, state: g.state, status: g.status, status_zh: g.status_zh,
      status_detail: g.status_detail, period: g.period, clock: g.clock, season: g.season, season_type: g.season_type,
      home: g.home, away: g.away,
      venue: m.venue ?? null, attendance: m.attendance ?? null, neutral_site: m.neutral_site ?? false,
      officials: m.officials ?? [], broadcasts: m.broadcasts ?? [], odds: m.odds ?? [], season_series: m.season_series ?? [],
    },
    team_stats,
    box: [groupBox(g.away_team_id), groupBox(g.home_team_id)],
    leaders: g.leaders?.detail ?? [],
    injuries: m.injuries ?? [],
    win_probability: g.win_probability ?? [],
    plays: r.query.plays === "0" ? undefined : g.plays ?? [],
  }, g.state === "final" ? LONG : SHORT);
}

async function gamePlays(r: Req, id: string) {
  if (!isId(id)) return err(400, "bad_id", "invalid game id");
  const [g] = await q(`SELECT state, plays FROM games WHERE id=$1`, [id]);
  if (!g) return err(404, "not_found", "game not found");
  const since = Number(r.query.since) || 0;
  const plays = (g.plays || []).filter((p: any) => (p.seq || 0) > since);
  return json(200, { game_id: Number(id), plays }, g.state === "final" ? LONG : SHORT);
}

// ---- 7. injuries ----
async function injuries() {
  const rows = await q(`
    SELECT p.id, p.name, p.name_zh, p.position, p.headshot_url, p.injury_status, p.injury_status_zh, p.injury,
      ${TEAM_BRIEF("t")} AS team
    FROM players p
    JOIN teams t ON t.id=p.team_id
    WHERE p.injury_status IS NOT NULL
    ORDER BY t.id, p.name
  `);
  const byTeam = new Map<number, { team: any; injuries: any[] }>();
  for (const r of rows) {
    if (!byTeam.has(r.team.id)) byTeam.set(r.team.id, { team: r.team, injuries: [] });
    const inj = r.injury || {};
    byTeam.get(r.team.id)!.injuries.push({
      player: { id: r.id, name: r.name, name_zh: r.name_zh, position: r.position, headshot_url: r.headshot_url },
      status: r.injury_status,
      status_zh: r.injury_status_zh || INJURY_ZH[r.injury_status] || r.injury_status,
      date: inj.date ?? null,
      type: inj.type ?? null,
      detail: inj.detail ?? null,
      side: inj.side ?? null,
      return_date: inj.return_date ?? null,
      short_comment: inj.short_comment ?? null,
    });
  }
  return json(200, { updated_at: new Date().toISOString(), teams: Array.from(byTeam.values()) }, MID);
}

const SUPER_ADMIN_EMAIL = (process.env.SUPER_ADMIN_EMAIL || "liuyang19900520@gmail.com").toLowerCase();
const SUPABASE_URL = process.env.TARO_APP_SUPABASE_URL || "https://mskiqxypbmgcgxhziqjh.supabase.co";
const SUPABASE_ANON_KEY = process.env.TARO_APP_SUPABASE_ANON_KEY || "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im1za2lxeHlwYm1nY2d4aHppcWpoIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTYyNzc0OTUsImV4cCI6MjExMTg1MzQ5NX0.Tm6VedgutFpZ3JKmQJgyaYZpLfMTjNN54Rx50c4PRiY";
const WECHAT_APPID = (process.env.WECHAT_APPID || "wxd1f487978b59e764").trim();
const WECHAT_APPSECRET = (process.env.WECHAT_APPSECRET || "").trim();
const DEFAULT_SALARY_CAP = 185_000_000;
const WX_TOKEN_TTL_SEC = 30 * 24 * 3600;

function wxSigningKey(): Buffer | null {
  const secret = (process.env.APP_JWT_SECRET || WECHAT_APPSECRET || "").trim();
  if (!secret) return null;
  return createHash("sha256").update(`nba-v2-wx-jwt:${secret}`).digest();
}

function signWxToken(userId: string, openid: string): string {
  const key = wxSigningKey();
  if (!key) throw new Error("Missing WECHAT_APPSECRET / APP_JWT_SECRET");
  const payload = Buffer.from(
    JSON.stringify({ sub: userId, openid, prv: "wechat_mp", exp: Math.floor(Date.now() / 1000) + WX_TOKEN_TTL_SEC }),
  ).toString("base64url");
  const sig = createHmac("sha256", key).update(payload).digest("base64url");
  return `wx.${payload}.${sig}`;
}

function verifyWxToken(token: string): { sub: string; openid: string } | null {
  if (!token.startsWith("wx.")) return null;
  const key = wxSigningKey();
  if (!key) return null;
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  const [, payload, sig] = parts;
  const expected = createHmac("sha256", key).update(payload).digest();
  let got: Buffer;
  try { got = Buffer.from(sig, "base64url"); } catch { return null; }
  if (got.length !== expected.length || !timingSafeEqual(got, expected)) return null;
  try {
    const obj = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    if (!obj?.sub || !obj?.exp || obj.exp < Math.floor(Date.now() / 1000)) return null;
    return { sub: String(obj.sub), openid: String(obj.openid || "") };
  } catch {
    return null;
  }
}

function parseBody(req: Req): any {
  if (!req.body) return {};
  try { return JSON.parse(req.body); } catch { return {}; }
}

function bearerToken(req: Req): string {
  const raw = req.headers?.authorization || req.headers?.Authorization;
  const authHeader = Array.isArray(raw) ? raw[0] : raw;
  return authHeader?.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
}

interface AuthUserRow { id: string; email: string; nickname: string; avatar_url: string | null; friend_code: string | null; openid?: string | null }

async function getAuthUser(req: Req): Promise<AuthUserRow | null> {
  const token = bearerToken(req);
  if (!token) return null;

  // 1. Native WeChat Mini Program signed session token (wx.<payload>.<sig>)
  if (token.startsWith("wx.")) {
    const verified = verifyWxToken(token);
    if (!verified) return null;
    const [row] = await q(
      `SELECT u.id, u.nickname, u.avatar_url, u.friend_code,
         (SELECT ui.provider_uid FROM public.user_identities ui WHERE ui.user_id = u.id AND ui.provider = 'email' LIMIT 1) AS email
       FROM public.users u WHERE u.id = $1::uuid AND u.deleted_at IS NULL`,
      [verified.sub],
    );
    if (!row) return null;
    return {
      id: row.id,
      email: String(row.email || "").toLowerCase(),
      nickname: row.nickname || "微信球迷",
      avatar_url: row.avatar_url ?? null,
      friend_code: row.friend_code ?? null,
      openid: verified.openid || null,
    };
  }

  // 2. Supabase Auth JWT (Google OAuth / Email & Password)
  const r = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
    headers: {
      Authorization: `Bearer ${token}`,
      ...(SUPABASE_ANON_KEY ? { apikey: SUPABASE_ANON_KEY } : {}),
    },
  });
  if (!r.ok) return null;
  const u: any = await r.json();
  if (!u?.id) return null;
  const email = String(u.email || "").toLowerCase();
  const meta = u.user_metadata || {};
  const nickname = String(meta.full_name || meta.name || (email ? email.split("@")[0] : "NBA 球迷")).slice(0, 60);
  const avatarUrl = meta.avatar_url || meta.picture || null;

  const [existing] = await q(
    `SELECT id, deleted_at FROM public.users WHERE id = $1::uuid`,
    [u.id],
  );
  if (existing?.deleted_at) return null;

  const [savedUser] = await q(
    `INSERT INTO public.users (id, nickname, avatar_url) VALUES ($1::uuid, $2, $3)
     ON CONFLICT (id) DO UPDATE SET nickname = COALESCE(NULLIF(public.users.nickname, 'NBA Fan'), EXCLUDED.nickname),
       avatar_url = COALESCE(EXCLUDED.avatar_url, public.users.avatar_url)
     RETURNING id, nickname, avatar_url, friend_code`,
    [u.id, nickname, avatarUrl],
  );
  if (email) {
    await q(
      `INSERT INTO public.user_identities (user_id, provider, provider_uid, meta)
       VALUES ($1::uuid, 'email', $2, $3::jsonb)
       ON CONFLICT (provider, provider_uid) DO UPDATE SET last_login_at = now(), meta = EXCLUDED.meta`,
      [u.id, email, JSON.stringify({ auth_provider: u.app_metadata?.provider || "google" })],
    );
  }
  return {
    id: u.id,
    email,
    nickname: savedUser?.nickname || nickname,
    avatar_url: savedUser?.avatar_url ?? avatarUrl,
    friend_code: savedUser?.friend_code ?? null,
  };
}

async function wechatLogin(req: Req): Promise<Res> {
  if (!WECHAT_APPSECRET) {
    return err(503, "wechat_not_configured", "服务端尚未配置 WECHAT_APPSECRET，请先在 Vercel 环境变量中配置后再使用微信登录");
  }
  const body = parseBody(req);
  const code = String(body.code || "").trim();
  if (!code) return err(400, "bad_code", "缺少微信登录 code");
  const reqNickname = typeof body.nickname === "string" ? body.nickname.trim().slice(0, 40) : "";
  const reqAvatar = typeof body.avatar_url === "string" ? body.avatar_url.trim().slice(0, 500) : "";

  const wxUrl = `https://api.weixin.qq.com/sns/jscode2session?appid=${encodeURIComponent(WECHAT_APPID)}&secret=${encodeURIComponent(WECHAT_APPSECRET)}&js_code=${encodeURIComponent(code)}&grant_type=authorization_code`;
  const wxRes = await fetch(wxUrl);
  const wxData: any = await wxRes.json().catch(() => ({}));
  if (!wxRes.ok || wxData.errcode || !wxData.openid) {
    return err(400, "wechat_auth_failed", `微信登录校验失败: ${wxData.errmsg || wxData.errcode || wxRes.status}`);
  }
  const openid = String(wxData.openid);
  const unionid = wxData.unionid ? String(wxData.unionid) : null;

  // Check if already bound to a user
  const [existingIdentity] = await q(
    `SELECT user_id FROM public.user_identities WHERE provider = 'wechat_mp' AND provider_uid = $1`,
    [openid],
  );

  // Support binding WeChat ID to an already-signed-in Email/Google account
  const currentAuthed = await getAuthUser(req);
  let userId: string;
  let bound = false;

  if (currentAuthed) {
    if (existingIdentity && existingIdentity.user_id !== currentAuthed.id) {
      return err(409, "wechat_already_bound", "该微信已绑定其他账号，请直接退出后使用微信一键登录");
    }
    userId = currentAuthed.id;
    await q(
      `INSERT INTO public.user_identities (user_id, provider, provider_uid, unionid, app_id, meta)
       VALUES ($1::uuid, 'wechat_mp', $2, $3, $4, $5::jsonb)
       ON CONFLICT (provider, provider_uid) DO UPDATE SET last_login_at = now(), unionid = COALESCE(EXCLUDED.unionid, public.user_identities.unionid)`,
      [userId, openid, unionid, WECHAT_APPID, JSON.stringify({ app_id: WECHAT_APPID })],
    );
    bound = true;
  } else if (existingIdentity?.user_id) {
    userId = existingIdentity.user_id;
    await q(
      `UPDATE public.user_identities SET last_login_at = now(), unionid = COALESCE($2, unionid)
       WHERE provider = 'wechat_mp' AND provider_uid = $1`,
      [openid, unionid],
    );
  } else {
    const defaultNick = reqNickname || `微信球迷_${openid.slice(-4)}`;
    const [created] = await q(
      `INSERT INTO public.users (nickname, avatar_url) VALUES ($1, $2) RETURNING id`,
      [defaultNick, reqAvatar || null],
    );
    userId = created.id;
    await q(
      `INSERT INTO public.user_identities (user_id, provider, provider_uid, unionid, app_id, meta)
       VALUES ($1::uuid, 'wechat_mp', $2, $3, $4, $5::jsonb)`,
      [userId, openid, unionid, WECHAT_APPID, JSON.stringify({ app_id: WECHAT_APPID })],
    );
  }

  if (reqNickname || reqAvatar) {
    await q(
      `UPDATE public.users SET
         nickname = COALESCE(NULLIF($2, ''), nickname),
         avatar_url = COALESCE(NULLIF($3, ''), avatar_url)
       WHERE id = $1::uuid`,
      [userId, reqNickname, reqAvatar],
    );
  }

  const [userRow] = await q(
    `SELECT u.id, u.nickname, u.avatar_url, u.friend_code,
       (SELECT ui.provider_uid FROM public.user_identities ui WHERE ui.user_id = u.id AND ui.provider = 'email' LIMIT 1) AS email
     FROM public.users u WHERE u.id = $1::uuid`,
    [userId],
  );

  const accessToken = signWxToken(userId, openid);
  return json(200, {
    access_token: accessToken,
    bound,
    user: {
      id: userRow.id,
      email: userRow.email || undefined,
      name: userRow.nickname,
      avatar_url: userRow.avatar_url || undefined,
      friend_code: userRow.friend_code || undefined,
      openid,
      provider: "wechat_mp",
    },
  }, "no-store");
}

async function updateMe(req: Req): Promise<Res> {
  const user = await requireUser(req);
  if ("status" in user) return user;
  const body = parseBody(req);
  const nickname = typeof body.nickname === "string" ? body.nickname.trim().slice(0, 40) : "";
  const avatarUrl = typeof body.avatar_url === "string" ? body.avatar_url.trim().slice(0, 500) : "";
  if (!nickname && !avatarUrl) return err(400, "bad_body", "请输入要更新的昵称或头像");
  const [saved] = await q(
    `UPDATE public.users SET
       nickname = COALESCE(NULLIF($2, ''), nickname),
       avatar_url = COALESCE(NULLIF($3, ''), avatar_url)
     WHERE id = $1::uuid
     RETURNING id, nickname, avatar_url, friend_code`,
    [user.id, nickname, avatarUrl],
  );
  return json(200, { user: { ...user, nickname: saved.nickname, avatar_url: saved.avatar_url, friend_code: saved.friend_code } }, "no-store");
}

async function deleteMe(req: Req): Promise<Res> {
  const user = await requireUser(req);
  if ("status" in user) return user;
  await q(`DELETE FROM public.user_identities WHERE user_id = $1::uuid`, [user.id]);
  await q(`DELETE FROM public.group_members WHERE user_id = $1::uuid`, [user.id]);
  await q(`DELETE FROM public.friendships WHERE requester_id = $1::uuid OR addressee_id = $1::uuid`, [user.id]).catch(() => {});
  await q(`DELETE FROM public.lineups WHERE user_id = $1::uuid`, [user.id]);
  await q(
    `UPDATE public.users SET deleted_at = now(), nickname = 'Deleted User', avatar_url = NULL WHERE id = $1::uuid`,
    [user.id],
  );
  return json(200, { ok: true, deleted: true }, "no-store");
}

async function requireUser(req: Req): Promise<AuthUserRow | Res> {
  const token = bearerToken(req);
  if (!token) return err(401, "unauthorized", "请先登录后再操作");
  const u = await getAuthUser(req);
  if (!u) return err(401, "unauthorized", "登录凭证已过期或无效");
  return u;
}

async function requireSuperAdmin(req: Req): Promise<AuthUserRow | Res> {
  const u = await requireUser(req);
  if ("status" in u) return u;
  if (!u.email || u.email !== SUPER_ADMIN_EMAIL) {
    return err(403, "forbidden", "仅超级管理员可访问");
  }
  return u;
}

// ---- 8. Admin & Cron Sync ----
async function adminSyncStatus(req: Req): Promise<Res> {
  const auth = await requireSuperAdmin(req);
  if ("status" in auth) return auth;

  const today = etToday();
  const [counts] = await q(`
    SELECT
      (SELECT count(*)::int FROM public.teams) AS teams,
      (SELECT count(*)::int FROM public.players) AS players,
      (SELECT count(*)::int FROM public.players WHERE salary IS NOT NULL AND salary > 0) AS players_with_salary,
      (SELECT count(*)::int FROM public.player_season_stats WHERE pts IS NOT NULL) AS players_with_stats,
      (SELECT count(*)::int FROM public.games) AS games,
      (SELECT count(*)::int FROM public.games WHERE status = 'scheduled') AS games_scheduled,
      (SELECT count(*)::int FROM public.games WHERE status = 'final') AS games_final,
      (SELECT count(*)::int FROM public.player_game_stats) AS player_game_stats,
      (SELECT count(*)::int FROM public.players WHERE injury_status IS NOT NULL) AS injuries
  `);
  const upcoming = await q(`
    SELECT game_date::text AS date,
           MIN(start_time) AS first_tipoff,
           count(*)::int AS total,
           count(*) FILTER (WHERE status = 'scheduled')::int AS scheduled,
           count(*) FILTER (WHERE status = 'final')::int AS final
    FROM public.games
    WHERE game_date >= $1::date AND game_date <= ($1::date + interval '7 days')
    GROUP BY game_date
    ORDER BY game_date ASC
  `, [today]);
  const runs = await q(`
    SELECT id, source, job_type, scope, status, items_synced, error, started_at, finished_at
    FROM public.sync_runs
    ORDER BY started_at DESC
    LIMIT 30
  `);
  const [dbSize] = await q(`
    SELECT pg_database_size(current_database())::bigint AS db_bytes,
           pg_total_relation_size('public.games')::bigint AS games_bytes,
           pg_total_relation_size('public.player_game_stats')::bigint AS pgs_bytes,
           pg_total_relation_size('public.players')::bigint AS players_bytes
  `);
  const toMb = (b: number) => Math.round((Number(b || 0) / (1024 * 1024)) * 10) / 10;
  const dbMb = toMb(dbSize?.db_bytes || 0);

  return json(200, {
    admin_email: auth.email,
    today_et: today,
    counts,
    db_usage: {
      db_mb: dbMb,
      limit_mb: 500,
      pct: Math.round((dbMb / 500) * 1000) / 10,
      games_mb: toMb(dbSize?.games_bytes || 0),
      player_game_stats_mb: toMb(dbSize?.pgs_bytes || 0),
      players_mb: toMb(dbSize?.players_bytes || 0),
    },
    upcoming_by_date: upcoming,
    recent_runs: runs,
  }, "no-store");
}

async function adminSync(req: Req): Promise<Res> {
  const auth = await requireSuperAdmin(req);
  if ("status" in auth) return auth;
  const body = parseBody(req);
  const mode = body.mode === "schedule" ? "schedule" : body.mode === "full" ? "full" : "live";
  const argv = mode === "schedule"
    ? ["--provider=hupu", "--days-back=1", "--ahead=7", "--enrich=0", "--no-agg"]
    : mode === "full"
      ? ["--provider=hupu", "--days-back=1", "--ahead=3"]
      : ["--provider=hupu", "--games-only", "--days-back=1", "--ahead=1"];
  const result = await runSync(argv);
  return json(200, { ok: true, mode, ...result }, "no-store");
}

async function cronSync(req: Req): Promise<Res> {
  const cronSecret = process.env.CRON_SECRET;
  const token = bearerToken(req);
  const isVercelCron = !!req.headers?.["x-vercel-cron"];
  if (cronSecret) {
    if (token !== cronSecret) return err(401, "unauthorized", "invalid cron secret");
  } else if (!isVercelCron) {
    const auth = await requireSuperAdmin(req);
    if ("status" in auth) return auth;
  }
  const result = await runSync(["--provider=hupu", "--games-only", "--days-back=1", "--ahead=2"]);
  return json(200, { ok: true, ...result }, "no-store");
}

// ---- 9. Me, Groups (Rooms), Lineups & Matchups ----
async function hydratePlayersByIds(ids: number[], season: number) {
  if (!ids.length) return new Map<number, any>();
  const rows = await q(`
    SELECT p.id, p.name, p.name_zh, p.first_name, p.last_name, p.short_name, p.position, p.pos_group, p.position_zh,
      p.jersey, p.headshot_url, p.salary, p.injury_status, p.injury_status_zh, p.injury,
      ${TEAM_BRIEF("t")} AS team,
      s.pts, s.reb, s.ast, s.stl, s.blk, s.min, s.gp
    FROM public.players p
    LEFT JOIN public.teams t ON t.id = p.team_id
    LEFT JOIN public.player_season_stats s ON s.player_id = p.id AND s.season = $2 AND s.season_type = 2
    WHERE p.id = ANY($1::bigint[])
  `, [ids, season]);
  return new Map<number, any>(rows.map((r) => [Number(r.id), r]));
}

async function getMe(req: Req): Promise<Res> {
  const user = await requireUser(req);
  if ("status" in user) return user;
  const groups = await q(`
    SELECT g.id, g.name, g.invite_code, g.owner_id, g.salary_cap, g.rules, g.created_at,
      gm.role,
      (SELECT count(*)::int FROM public.group_members x WHERE x.group_id = g.id) AS member_count,
      EXISTS (SELECT 1 FROM public.lineups l WHERE l.group_id = g.id AND l.locked = true) AS has_locked_history
    FROM public.groups g
    JOIN public.group_members gm ON gm.group_id = g.id
    WHERE gm.user_id = $1::uuid
    ORDER BY gm.joined_at DESC
  `, [user.id]);
  return json(200, { user, groups }, "no-store");
}

async function getGroupDetail(req: Req, id: string): Promise<Res> {
  if (!isId(id)) return err(400, "bad_id", "invalid group id");
  const user = await requireUser(req);
  if ("status" in user) return user;
  const date = isDate(req.query.date) ? req.query.date! : etToday();
  const [g] = await q(
    `SELECT g.id, g.name, g.invite_code, g.owner_id, g.salary_cap, g.rules, g.created_at,
       gm.role,
       EXISTS (SELECT 1 FROM public.lineups l WHERE l.group_id = g.id AND l.locked = true) AS has_locked_history
     FROM public.groups g
     LEFT JOIN public.group_members gm ON gm.group_id = g.id AND gm.user_id = $2::uuid
     WHERE g.id = $1`,
    [id, user.id],
  );
  if (!g) return err(404, "not_found", "房间不存在");
  if (!g.role) return err(403, "not_member", "你已不再是该房间成员");

  const members = await q(
    `SELECT gm.user_id, gm.role, gm.joined_at, u.nickname, u.avatar_url,
       EXISTS (
         SELECT 1 FROM public.lineups l
         WHERE l.group_id = $1 AND l.user_id = gm.user_id AND l.game_date = $2::date AND l.locked = true
       ) AS has_lineup
     FROM public.group_members gm
     JOIN public.users u ON u.id = gm.user_id
     WHERE gm.group_id = $1
     ORDER BY gm.joined_at ASC`,
    [id, date],
  );

  const [slateMeta] = await q<{ first_tipoff: string | null }>(
    `SELECT MIN(start_time) AS first_tipoff FROM public.games WHERE game_date = $1::date`,
    [date],
  );

  return json(200, {
    date,
    first_tipoff: slateMeta?.first_tipoff ?? null,
    group: {
      id: g.id,
      name: g.name,
      invite_code: g.invite_code,
      owner_id: g.owner_id,
      salary_cap: Number(g.salary_cap) || DEFAULT_SALARY_CAP,
      rules: g.rules || {},
      created_at: g.created_at,
      role: g.role,
      member_count: members.length,
      has_locked_history: !!g.has_locked_history,
    },
    members,
  }, "no-store");
}

async function createGroup(req: Req): Promise<Res> {
  const user = await requireUser(req);
  if ("status" in user) return user;
  const body = parseBody(req);
  const name = String(body.name || "").trim().slice(0, 40) || `${user.nickname} 的老友局`;
  const cap = Math.min(300_000_000, Math.max(100_000_000, Number(body.salary_cap) || DEFAULT_SALARY_CAP));
  const rules = body.rules && typeof body.rules === "object" ? body.rules : {};
  const [group] = await q(
    `INSERT INTO public.groups (name, owner_id, salary_cap, rules)
     VALUES ($1, $2::uuid, $3, $4::jsonb)
     RETURNING id, name, invite_code, owner_id, salary_cap, rules, created_at`,
    [name, user.id, cap, JSON.stringify(rules)],
  );
  await q(
    `INSERT INTO public.group_members (group_id, user_id, role) VALUES ($1, $2::uuid, 'owner') ON CONFLICT DO NOTHING`,
    [group.id, user.id],
  );
  return json(200, { group: { ...group, role: "owner", member_count: 1, has_locked_history: false } }, "no-store");
}

async function joinGroup(req: Req): Promise<Res> {
  const user = await requireUser(req);
  if ("status" in user) return user;
  const body = parseBody(req);
  const code = String(body.code || "").trim().replace(/^#/, "");
  if (!code) return err(400, "bad_code", "请输入房间邀请码");
  const [group] = await q(
    `SELECT id, name, invite_code, owner_id, salary_cap, rules, created_at,
       EXISTS (SELECT 1 FROM public.lineups l WHERE l.group_id = public.groups.id AND l.locked = true) AS has_locked_history
     FROM public.groups WHERE lower(invite_code) = lower($1)`,
    [code],
  );
  if (!group) return err(404, "not_found", `未找到邀请码为 #${code} 的房间`);
  const [existingMem] = await q(
    `SELECT role FROM public.group_members WHERE group_id = $1 AND user_id = $2::uuid`,
    [group.id, user.id],
  );
  const alreadyMember = !!existingMem;
  if (!alreadyMember) {
    await q(
      `INSERT INTO public.group_members (group_id, user_id, role) VALUES ($1, $2::uuid, 'member') ON CONFLICT DO NOTHING`,
      [group.id, user.id],
    );
  }
  const [{ cnt }] = await q<{ cnt: number }>(`SELECT count(*)::int AS cnt FROM public.group_members WHERE group_id = $1`, [group.id]);
  const role = group.owner_id === user.id ? "owner" : "member";
  return json(200, { already_member: alreadyMember, group: { ...group, role, member_count: cnt, has_locked_history: !!group.has_locked_history } }, "no-store");
}

async function updateGroupRules(req: Req, id: string): Promise<Res> {
  if (!isId(id)) return err(400, "bad_id", "invalid group id");
  const user = await requireUser(req);
  if ("status" in user) return user;
  const [g] = await q(`SELECT id, owner_id, name, salary_cap, rules FROM public.groups WHERE id = $1`, [id]);
  if (!g) return err(404, "not_found", "房间不存在");
  if (g.owner_id !== user.id) return err(403, "forbidden", "仅房主可以修改房间规则");
  const [{ has_history }] = await q<{ has_history: boolean }>(
    `SELECT EXISTS (SELECT 1 FROM public.lineups WHERE group_id = $1 AND locked = true) AS has_history`,
    [id],
  );
  const body = parseBody(req);
  const changingScoringOrCap =
    (body.salary_cap !== undefined && Number(body.salary_cap) !== Number(g.salary_cap)) ||
    (body.rules !== undefined && JSON.stringify(body.rules) !== JSON.stringify(g.rules || {}));
  if (has_history && changingScoringOrCap) {
    return err(409, "rules_locked", "该房间已有参赛记录，无法修改规则或薪资帽，请使用新规则创建房间");
  }
  const nextName = body.name ? String(body.name).trim().slice(0, 40) : g.name;
  const nextCap = body.salary_cap ? Math.min(300_000_000, Math.max(100_000_000, Number(body.salary_cap))) : g.salary_cap;
  const nextRules = body.rules && typeof body.rules === "object" ? body.rules : g.rules;
  const [updated] = await q(
    `UPDATE public.groups SET name = $2, salary_cap = $3, rules = $4::jsonb WHERE id = $1
     RETURNING id, name, invite_code, owner_id, salary_cap, rules, created_at`,
    [id, nextName, nextCap, JSON.stringify(nextRules)],
  );
  return json(200, { group: { ...updated, role: "owner", has_locked_history: !!has_history } }, "no-store");
}

async function leaveGroup(req: Req, id: string): Promise<Res> {
  if (!isId(id)) return err(400, "bad_id", "invalid group id");
  const user = await requireUser(req);
  if ("status" in user) return user;
  const [g] = await q(`SELECT id, owner_id FROM public.groups WHERE id = $1`, [id]);
  if (!g) return err(404, "not_found", "房间不存在");

  if (g.owner_id === user.id) {
    const others = await q<{ user_id: string }>(
      `SELECT user_id FROM public.group_members WHERE group_id = $1 AND user_id <> $2::uuid ORDER BY joined_at ASC LIMIT 1`,
      [id, user.id],
    );
    if (others.length > 0) {
      const nextOwnerId = others[0].user_id;
      await q(`UPDATE public.groups SET owner_id = $2::uuid WHERE id = $1`, [id, nextOwnerId]);
      await q(`UPDATE public.group_members SET role = 'owner' WHERE group_id = $1 AND user_id = $2::uuid`, [id, nextOwnerId]);
      await q(`DELETE FROM public.group_members WHERE group_id = $1 AND user_id = $2::uuid`, [id, user.id]);
      return json(200, { ok: true, transferred_to: nextOwnerId, deleted: false }, "no-store");
    }
    await q(`DELETE FROM public.groups WHERE id = $1`, [id]);
    return json(200, { ok: true, deleted: true }, "no-store");
  }

  await q(`DELETE FROM public.group_members WHERE group_id = $1 AND user_id = $2::uuid`, [id, user.id]);
  return json(200, { ok: true, deleted: false }, "no-store");
}

async function deleteGroup(req: Req, id: string): Promise<Res> {
  if (!isId(id)) return err(400, "bad_id", "invalid group id");
  const user = await requireUser(req);
  if ("status" in user) return user;
  const [g] = await q(`SELECT id, owner_id FROM public.groups WHERE id = $1`, [id]);
  if (!g) return err(404, "not_found", "房间不存在");
  if (g.owner_id !== user.id) return err(403, "forbidden", "仅房主可以解散房间");
  await q(`DELETE FROM public.groups WHERE id = $1`, [id]);
  return json(200, { ok: true, deleted: true }, "no-store");
}

async function inviteFriendToGroup(req: Req, id: string): Promise<Res> {
  if (!isId(id)) return err(400, "bad_id", "invalid group id");
  const user = await requireUser(req);
  if ("status" in user) return user;
  const [g] = await q(`SELECT id, name, invite_code, owner_id, salary_cap, rules FROM public.groups WHERE id = $1`, [id]);
  if (!g) return err(404, "not_found", "房间不存在");
  if (g.owner_id !== user.id) return err(403, "forbidden", "仅房主可直接邀请好友进房");
  const body = parseBody(req);
  const friendUserId = String(body.friend_user_id || "").trim();
  if (!/^[0-9a-f-]{36}$/i.test(friendUserId)) return err(400, "bad_friend_id", "无效的好友 ID");

  const [rel] = await q(
    `SELECT id FROM public.friendships
     WHERE status = 'accepted'
       AND ((requester_id = $1::uuid AND addressee_id = $2::uuid)
         OR (requester_id = $2::uuid AND addressee_id = $1::uuid))`,
    [user.id, friendUserId],
  );
  if (!rel) return err(403, "not_friends", "双方尚未成为好友，请先通过好友码添加并接受好友");

  await q(
    `INSERT INTO public.group_members (group_id, user_id, role) VALUES ($1, $2::uuid, 'member') ON CONFLICT DO NOTHING`,
    [g.id, friendUserId],
  );
  const [{ cnt }] = await q<{ cnt: number }>(`SELECT count(*)::int AS cnt FROM public.group_members WHERE group_id = $1`, [g.id]);
  return json(200, { ok: true, group: { ...g, role: "owner", member_count: cnt } }, "no-store");
}

async function getFriends(req: Req): Promise<Res> {
  const user = await requireUser(req);
  if ("status" in user) return user;

  const rows = await q(`
    SELECT f.id, f.requester_id, f.addressee_id, f.status, f.created_at, f.updated_at,
      ru.nickname AS req_nickname, ru.avatar_url AS req_avatar, ru.friend_code AS req_code,
      au.nickname AS addr_nickname, au.avatar_url AS addr_avatar, au.friend_code AS addr_code
    FROM public.friendships f
    JOIN public.users ru ON ru.id = f.requester_id
    JOIN public.users au ON au.id = f.addressee_id
    WHERE f.requester_id = $1::uuid OR f.addressee_id = $1::uuid
    ORDER BY f.updated_at DESC
  `, [user.id]);

  const friends: any[] = [];
  const incoming_requests: any[] = [];
  const outgoing_requests: any[] = [];

  for (const r of rows) {
    const isReq = r.requester_id === user.id;
    const other = isReq
      ? { user_id: r.addressee_id, nickname: r.addr_nickname, avatar_url: r.addr_avatar, friend_code: r.addr_code }
      : { user_id: r.requester_id, nickname: r.req_nickname, avatar_url: r.req_avatar, friend_code: r.req_code };
    if (r.status === "accepted") {
      friends.push({ friendship_id: Number(r.id), ...other, since: r.updated_at });
    } else if (r.status === "pending") {
      if (isReq) outgoing_requests.push({ friendship_id: Number(r.id), ...other, created_at: r.created_at });
      else incoming_requests.push({ friendship_id: Number(r.id), ...other, created_at: r.created_at });
    }
  }

  return json(200, {
    my_friend_code: user.friend_code,
    friends,
    incoming_requests,
    outgoing_requests,
  }, "no-store");
}

async function requestFriend(req: Req): Promise<Res> {
  const user = await requireUser(req);
  if ("status" in user) return user;
  const body = parseBody(req);
  const code = String(body.friend_code || "").trim().replace(/^#/, "").toUpperCase();
  if (!code) return err(400, "bad_code", "请输入好友码");

  const [target] = await q(`SELECT id, nickname, avatar_url, friend_code FROM public.users WHERE upper(friend_code) = $1`, [code]);
  if (!target) return err(404, "not_found", `未找到好友码为 ${code} 的用户`);
  if (target.id === user.id) return err(400, "self_request", "不能添加自己为好友");

  const [existing] = await q(
    `SELECT id, requester_id, addressee_id, status FROM public.friendships
     WHERE (requester_id = $1::uuid AND addressee_id = $2::uuid)
        OR (requester_id = $2::uuid AND addressee_id = $1::uuid)`,
    [user.id, target.id],
  );
  if (existing) {
    if (existing.status === "accepted") return err(409, "already_friends", "你们已经是好友了");
    if (existing.status === "pending") {
      // If the other user already requested us, auto-accept for smooth UX!
      if (existing.addressee_id === user.id) {
        const [acc] = await q(`UPDATE public.friendships SET status = 'accepted' WHERE id = $1 RETURNING id, status`, [existing.id]);
        return json(200, { ok: true, friendship: acc, auto_accepted: true, target }, "no-store");
      }
      return err(409, "already_pending", "已发送过好友请求，等待对方确认");
    }
    const [reopened] = await q(
      `UPDATE public.friendships SET requester_id = $2::uuid, addressee_id = $3::uuid, status = 'pending' WHERE id = $1 RETURNING id, status`,
      [existing.id, user.id, target.id],
    );
    return json(200, { ok: true, friendship: reopened, target }, "no-store");
  }

  const [created] = await q(
    `INSERT INTO public.friendships (requester_id, addressee_id, status) VALUES ($1::uuid, $2::uuid, 'pending') RETURNING id, status`,
    [user.id, target.id],
  );
  return json(200, { ok: true, friendship: created, target }, "no-store");
}

async function respondFriend(req: Req, id: string): Promise<Res> {
  if (!isId(id)) return err(400, "bad_id", "invalid friendship id");
  const user = await requireUser(req);
  if ("status" in user) return user;
  const body = parseBody(req);
  const action = body.action === "accept" ? "accepted" : body.action === "decline" ? "declined" : "";
  if (!action) return err(400, "bad_action", "action 必须为 accept 或 decline");

  const [f] = await q(`SELECT id, requester_id, addressee_id, status FROM public.friendships WHERE id = $1`, [id]);
  if (!f) return err(404, "not_found", "好友请求不存在");
  if (f.addressee_id !== user.id) return err(403, "forbidden", "仅被请求人可处理该好友请求");
  if (f.status !== "pending") return err(400, "not_pending", "该好友请求已处理");

  const [updated] = await q(`UPDATE public.friendships SET status = $2 WHERE id = $1 RETURNING id, requester_id, addressee_id, status, updated_at`, [id, action]);
  return json(200, { ok: true, friendship: updated }, "no-store");
}

async function getHistory(req: Req): Promise<Res> {
  const user = await requireUser(req);
  if ("status" in user) return user;

  // Reconcile any locked lineups for this user that haven't settled yet (idempotent, selected games only)
  const unsettled = await q<{ game_date: string; group_id: number | null }>(
    `SELECT DISTINCT l.game_date::text AS game_date, l.group_id
     FROM public.lineups l
     LEFT JOIN public.lineup_results r ON r.lineup_id = l.id
     WHERE l.user_id = $1::uuid AND l.locked = true AND (r.id IS NULL OR r.status <> 'final')
     ORDER BY l.game_date::text DESC
     LIMIT 20`,
    [user.id],
  );
  for (const row of unsettled) {
    await settleLineups(q, {
      date: row.game_date,
      groupId: row.group_id != null ? Number(row.group_id) : null,
      soloUserId: row.group_id == null ? user.id : null,
    });
  }

  const rows = await q(`
    SELECT r.id, r.lineup_id, r.game_date::text AS date, r.group_id,
      COALESCE(g.name, r.group_name) AS group_name,
      r.status, r.score, r.rank, r.total_entries, r.slots_snapshot, r.settled_at, r.updated_at,
      l.total_salary, l.locked,
      (SELECT MIN(gm.start_time) FROM public.games gm WHERE gm.game_date = r.game_date) AS first_tipoff
    FROM public.lineup_results r
    JOIN public.lineups l ON l.id = r.lineup_id
    LEFT JOIN public.groups g ON g.id = r.group_id
    WHERE r.user_id = $1::uuid
    ORDER BY r.game_date DESC, r.id DESC
    LIMIT 60
  `, [user.id]);

  const records = rows.map((r) => ({
    id: Number(r.id),
    lineup_id: Number(r.lineup_id),
    date: r.date,
    first_tipoff: r.first_tipoff ?? null,
    mode: r.group_id ? "room" : "solo",
    group_id: r.group_id ? Number(r.group_id) : null,
    group_name: r.group_id ? (r.group_name || "好友房间") : "个人单排",
    status: r.status,
    is_final: r.status === "final",
    score: Number(r.score) || 0,
    rank: r.status === "final" && r.rank != null ? Number(r.rank) : null,
    total_entries: Number(r.total_entries) || 1,
    total_salary: Number(r.total_salary) || 0,
    locked: !!r.locked,
    settled_at: r.settled_at ?? null,
    slots: r.slots_snapshot || {},
  }));

  const settled = records.filter((x) => x.is_final);
  const avgScore = settled.length ? Math.round((settled.reduce((s, x) => s + x.score, 0) / settled.length) * 10) / 10 : 0;
  const bestScore = settled.length ? Math.max(...settled.map((x) => x.score)) : 0;
  const wins = settled.filter((x) => x.mode === "room" && x.rank === 1).length;

  return json(200, {
    summary: {
      total_games: records.length,
      settled_games: settled.length,
      avg_score: avgScore,
      best_score: bestScore,
      wins,
    },
    records,
  }, "no-store");
}

async function getLineup(req: Req): Promise<Res> {
  const user = await requireUser(req);
  if ("status" in user) return user;
  const date = isDate(req.query.date) ? req.query.date! : etToday();
  const groupId = isId(req.query.group_id) ? Number(req.query.group_id) : null;

  if (groupId) {
    const [mem] = await q(
      `SELECT role FROM public.group_members WHERE group_id = $1 AND user_id = $2::uuid`,
      [groupId, user.id],
    );
    if (!mem) return err(403, "not_member", "你已不再是该房间成员");
  }

  const [row] = groupId
    ? await q(`SELECT * FROM public.lineups WHERE user_id = $1::uuid AND game_date = $2::date AND group_id = $3`, [user.id, date, groupId])
    : await q(`SELECT * FROM public.lineups WHERE user_id = $1::uuid AND game_date = $2::date AND group_id IS NULL`, [user.id, date]);

  if (!row) return json(200, { date, group_id: groupId, locked: false, total_salary: 0, slots: {} }, "no-store");

  const slotIds = extractSlotIds(row.slots);
  const pMap = await hydratePlayersByIds(Object.values(slotIds), await currentSeason());
  const hydrated: Partial<Record<SlotKey, any>> = {};
  for (const k of LINEUP_SLOT_KEYS) {
    if (slotIds[k] && pMap.has(slotIds[k]!)) hydrated[k] = pMap.get(slotIds[k]!);
  }
  return json(200, {
    id: row.id,
    date: row.game_date,
    group_id: row.group_id,
    locked: row.locked,
    total_salary: Number(row.total_salary) || 0,
    version: Number(row.version) || 1,
    updated_at: row.updated_at ?? null,
    slots: hydrated,
  }, "no-store");
}

async function saveLineup(req: Req): Promise<Res> {
  const user = await requireUser(req);
  if ("status" in user) return user;
  const body = parseBody(req);
  const date = isDate(body.date) ? body.date : etToday();
  const groupId = isId(String(body.group_id || "")) ? Number(body.group_id) : null;
  const locked = !!body.locked;

  let salaryCap = DEFAULT_SALARY_CAP;
  if (groupId) {
    const [gm] = await q(
      `SELECT g.salary_cap FROM public.groups g JOIN public.group_members m ON m.group_id = g.id WHERE g.id = $1 AND m.user_id = $2::uuid`,
      [groupId, user.id],
    );
    if (!gm) return err(403, "not_member", "你还不是该房间成员");
    salaryCap = Number(gm.salary_cap) || DEFAULT_SALARY_CAP;
  }

  const slotIds = extractSlotIds(body.slots);
  const pidList = Object.values(slotIds);
  if (new Set(pidList).size !== pidList.length) return err(400, "duplicate_player", "同一名球员不能重复上阵");
  if (locked && pidList.length < 5) return err(400, "incomplete_lineup", `请先选满 5 名球员 (${pidList.length}/5)`);

  const pRows = pidList.length
    ? await q(`SELECT id, salary, team_id, position, pos_group, name, name_zh FROM public.players WHERE id = ANY($1::bigint[])`, [pidList])
    : [];
  if (pRows.length !== pidList.length) return err(400, "invalid_player", "阵容包含不存在的球员");
  const pById = new Map<number, any>(pRows.map((p) => [Number(p.id), p]));
  const totalSalary = pidList.reduce((sum, pid) => sum + (Number(pById.get(pid)?.salary) || 0), 0);

  if (locked && totalSalary > salaryCap) {
    const diffM = ((totalSalary - salaryCap) / 1e6).toFixed(2);
    return err(400, "over_cap", `阵容总薪资超出上限 $${diffM}M（上限 $${(salaryCap / 1e6).toFixed(1)}M）`);
  }

  // Enforce slot position eligibility (C -> C, F1/F2 -> F, G1/G2 -> G) when player has position metadata
  const slotBase: Record<SlotKey, "C" | "F" | "G"> = { C: "C", F1: "F", F2: "F", G1: "G", G2: "G" };
  for (const k of LINEUP_SLOT_KEYS) {
    const pid = slotIds[k];
    if (!pid) continue;
    const pl = pById.get(pid);
    const posStr = String(pl?.position || "").toUpperCase();
    const grpStr = String(pl?.pos_group || "").toUpperCase();
    const base = slotBase[k];
    if ((posStr || grpStr) && !posStr.includes(base) && grpStr !== base) {
      return err(400, "wrong_position", `${pl?.name_zh || pl?.name || pid} (${pl?.position || grpStr}) 不能放入 ${k} 槽位`);
    }
  }

  // Check existing lineup for idempotent repeat lock and unified whole-lineup server-time tip-off enforcement
  const [existing] = groupId
    ? await q(`SELECT id, game_date, group_id, slots, total_salary, locked, version FROM public.lineups WHERE user_id = $1::uuid AND game_date = $2::date AND group_id = $3`, [user.id, date, groupId])
    : await q(`SELECT id, game_date, group_id, slots, total_salary, locked, version FROM public.lineups WHERE user_id = $1::uuid AND game_date = $2::date AND group_id IS NULL`, [user.id, date]);

  const oldIds = extractSlotIds(existing?.slots);
  const changedPids = new Set<number>();
  for (const k of LINEUP_SLOT_KEYS) {
    if (oldIds[k] !== slotIds[k]) {
      if (oldIds[k]) changedPids.add(oldIds[k]!);
      if (slotIds[k]) changedPids.add(slotIds[k]!);
    }
  }

  // Idempotent repeat lock of identical already-locked lineup
  if (existing?.locked === true && locked === true && changedPids.size === 0) {
    return json(200, {
      ok: true,
      idempotent: true,
      lineup: {
        id: existing.id,
        game_date: existing.game_date,
        group_id: existing.group_id,
        total_salary: Number(existing.total_salary) || totalSalary,
        locked: true,
        version: Number(existing.version) || 1,
      },
    }, "no-store");
  }

  // Whole-lineup tip-off check covers BOTH old locked slots and new candidate slots
  const pidsToCheckTipOff = new Set<number>(changedPids);
  if (locked) {
    for (const pid of pidList) pidsToCheckTipOff.add(pid);
  }
  if (existing?.locked) {
    for (const pid of Object.values(oldIds)) if (pid) pidsToCheckTipOff.add(pid);
  }

  if (pidsToCheckTipOff.size > 0) {
    const started = await q(`
      SELECT p.id, p.name_zh, p.name, g.state, g.status, g.start_time
      FROM public.players p
      JOIN public.games g ON g.game_date = $2::date AND (g.home_team_id = p.team_id OR g.away_team_id = p.team_id)
      WHERE p.id = ANY($1::bigint[])
        AND (g.state <> 'pre' OR g.status IN ('postponed', 'canceled') OR (g.start_time IS NOT NULL AND g.start_time <= now()))
      LIMIT 1
    `, [Array.from(pidsToCheckTipOff), date]);
    if (started.length > 0) {
      const sp = started[0];
      const isCancelled = sp.status === "postponed" || sp.status === "canceled";
      return err(
        400,
        isCancelled ? "game_canceled" : "game_started",
        isCancelled
          ? `${sp.name_zh || sp.name} 的比赛已延期或取消，无法锁定该阵容`
          : `${sp.name_zh || sp.name} 的比赛已开始或结束，无法修改或锁定该阵容`,
      );
    }
  }

  const storedSlots: Record<string, { player_id: number; salary: number }> = {};
  for (const k of LINEUP_SLOT_KEYS) {
    if (slotIds[k]) storedSlots[k] = { player_id: slotIds[k]!, salary: Number(pById.get(slotIds[k]!)?.salary) || 0 };
  }

  const [saved] = await q(`
    INSERT INTO public.lineups (user_id, game_date, group_id, slots, total_salary, locked)
    VALUES ($1::uuid, $2::date, $3, $4::jsonb, $5, $6)
    ON CONFLICT (user_id, game_date, group_id)
    DO UPDATE SET slots = EXCLUDED.slots, total_salary = EXCLUDED.total_salary, locked = EXCLUDED.locked, version = public.lineups.version + 1
    RETURNING id, game_date, group_id, total_salary, locked, version
  `, [user.id, date, groupId, JSON.stringify(storedSlots), totalSalary, locked]);

  return json(200, { ok: true, lineup: saved }, "no-store");
}

async function getMatchups(req: Req): Promise<Res> {
  const date = isDate(req.query.date) ? req.query.date! : etToday();
  const groupId = isId(req.query.group_id) ? Number(req.query.group_id) : null;
  const user = await getAuthUser(req);

  let group: any = null;
  if (groupId) {
    if (!user) return err(401, "unauthorized", "请先登录后查看房间排名");
    const [g] = await q(
      `SELECT id, name, invite_code, owner_id, salary_cap, rules,
         EXISTS (SELECT 1 FROM public.lineups l WHERE l.group_id = public.groups.id AND l.locked = true) AS has_locked_history
       FROM public.groups WHERE id = $1`,
      [groupId],
    );
    if (!g) return err(404, "not_found", "房间不存在");
    const [mem] = await q(`SELECT role FROM public.group_members WHERE group_id = $1 AND user_id = $2::uuid`, [groupId, user.id]);
    if (!mem) return err(403, "not_member", "仅房间成员可查看该房间排名");
    group = { ...g, role: mem.role, has_locked_history: !!g.has_locked_history };
  }

  // Formal leaderboard includes ONLY locked lineups so drafts never pollute public room rankings
  const lineupRows = groupId
    ? await q(`
        SELECT l.id, l.user_id, l.slots, l.total_salary, l.locked, u.nickname, u.avatar_url
        FROM public.lineups l
        JOIN public.users u ON u.id = l.user_id
        WHERE l.game_date = $1::date AND l.group_id = $2 AND l.locked = true
      `, [date, groupId])
    : user
      ? await q(`
          SELECT l.id, l.user_id, l.slots, l.total_salary, l.locked, u.nickname, u.avatar_url
          FROM public.lineups l
          JOIN public.users u ON u.id = l.user_id
          WHERE l.game_date = $1::date AND l.user_id = $2::uuid AND l.group_id IS NULL AND l.locked = true
        `, [date, user.id])
      : [];

  const allPlayerIds = new Set<number>();
  const parsedEntries = lineupRows.map((r) => {
    const slotIds = extractSlotIds(r.slots);
    Object.values(slotIds).forEach((pid) => pid && allPlayerIds.add(pid));
    return { ...r, slotIds };
  });

  let isPreview = false;
  // Solo/guest preview: allow passing ?slots=C:1,F1:2,... when no locked solo lineup exists yet
  if (parsedEntries.length === 0 && !groupId && req.query.slots) {
    const guestSlots: Partial<Record<SlotKey, number>> = {};
    for (const part of String(req.query.slots).split(",")) {
      const [k, v] = part.split(":");
      if ((LINEUP_SLOT_KEYS as readonly string[]).includes(k) && isId(v)) {
        guestSlots[k as SlotKey] = Number(v);
        allPlayerIds.add(Number(v));
      }
    }
    if (Object.keys(guestSlots).length > 0) {
      isPreview = true;
      parsedEntries.push({
        user_id: user?.id || "guest",
        nickname: user?.nickname || "我 (本地预览)",
        avatar_url: user?.avatar_url || null,
        total_salary: 0,
        locked: false,
        slotIds: guestSlots,
      });
    }
  }

  const pMap = await hydratePlayersByIds(Array.from(allPlayerIds), await currentSeason());

  // Fetch real games & box scores for `date` (including opponent & tip-off time)
  const pidArray = Array.from(allPlayerIds);
  const realStatsRows = pidArray.length
    ? await q(`
        SELECT p.id AS player_id, p.team_id AS player_team_id,
          g.id AS game_id, g.state AS game_state, g.status AS game_status, g.status_zh, g.status_detail, g.period, g.clock, g.start_time,
          g.home_team_id, g.away_team_id, g.home_score, g.away_score,
          ${TEAM_BRIEF("ht")} AS home_team,
          ${TEAM_BRIEF("at")} AS away_team,
          g.meta->>'box_status' AS game_box_status,
          (SELECT count(*)::int FROM public.player_game_stats x WHERE x.game_id = g.id) AS game_stats_count,
          s.dnp, s.dnp_reason, s.minutes, s.pts, s.reb, s.oreb, s.dreb, s.ast, s.stl, s.blk, s.tov, s.pf,
          s.fgm, s.fga, s.fg3m, s.fg3a, s.ftm, s.fta, s.plus_minus
        FROM public.players p
        LEFT JOIN public.games g ON g.game_date = $2::date AND (g.home_team_id = p.team_id OR g.away_team_id = p.team_id)
        LEFT JOIN public.teams ht ON ht.id = g.home_team_id
        LEFT JOIN public.teams at ON at.id = g.away_team_id
        LEFT JOIN public.player_game_stats s ON s.game_id = g.id AND s.player_id = p.id
        WHERE p.id = ANY($1::bigint[])
        ORDER BY (CASE g.state WHEN 'in' THEN 1 WHEN 'final' THEN 2 WHEN 'pre' THEN 3 ELSE 4 END) ASC, s.pts IS NOT NULL DESC, g.id ASC
      `, [pidArray, date])
    : [];

  const boxByPlayer = new Map<number, any>();
  const readinessByPlayer = new Map<number, { gameId: number | null; readiness: GameBoxReadiness }>();
  for (const r of realStatsRows) {
    const pid = Number(r.player_id);
    if (readinessByPlayer.has(pid)) continue;
    const state = r.game_state || "none";
    const readiness = classifyGameReadiness(r);
    readinessByPlayer.set(pid, { gameId: r.game_id ? Number(r.game_id) : null, readiness });

    const isHome = r.home_team_id && Number(r.home_team_id) === Number(r.player_team_id);
    const opponent = r.game_id ? (isHome ? r.away_team : r.home_team) : null;
    const statusText = readiness === "missing_stats"
      ? "待统计"
      : state === "final"
        ? "已完赛"
        : state === "in"
          ? `${r.period ? `Q${r.period}` : "进行中"} ${r.clock || ""}`.trim()
          : state === "pre"
            ? "未开赛"
            : "本日无赛";
    const hasStats = r.pts !== null || r.minutes !== null || r.dnp === true;
    boxByPlayer.set(Number(r.player_id), {
      game_id: r.game_id ? Number(r.game_id) : null,
      game_state: state,
      game_status: r.game_status || state,
      start_time: r.start_time ?? null,
      period: r.period ?? null,
      clock: r.clock ?? null,
      home_away: r.game_id ? (isHome ? "home" : "away") : null,
      opponent,
      box_readiness: readiness,
      status: state === "in" ? "live" : state === "final" ? "final" : "pre",
      statusText,
      dnp: !!r.dnp,
      dnp_reason: r.dnp_reason ?? null,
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
      fg: hasStats ? `${Number(r.fgm) || 0}/${Number(r.fga) || 0}` : "0/0",
      has_stats: hasStats,
    });
  }

  // Settlement readiness depends ONLY on games referenced by locked lineups (or preview entries if solo preview)
  const lockedEntries = parsedEntries.filter((e) => e.locked);
  const scopeBasis = lockedEntries.length > 0 ? lockedEntries : parsedEntries;
  const referencedGameReadiness = new Map<number, GameBoxReadiness>();
  for (const e of scopeBasis) {
    for (const pid of Object.values(e.slotIds)) {
      if (!pid) continue;
      const info = readinessByPlayer.get(Number(pid));
      if (info?.gameId) referencedGameReadiness.set(info.gameId, info.readiness);
    }
  }
  const settlement_status = scopeBasis.length > 0
    ? computeSettlementStatus(Array.from(referencedGameReadiness.values()), date, etToday())
    : "pending";
  const is_final = !isPreview && settlement_status === "final";

  const rules = group?.rules || {};
  const rawEntries = parsedEntries.map((e) => {
    let totalScore = 0;
    let liveCount = 0;
    let finalCount = 0;
    let missingStatsCount = 0;
    const agg = { pts: 0, reb: 0, ast: 0, stl: 0, blk: 0, tov: 0 };
    const slotItems: Record<string, any> = {};

    for (const k of LINEUP_SLOT_KEYS) {
      const pid = e.slotIds[k];
      if (!pid || !pMap.has(pid)) continue;
      const player = pMap.get(pid);
      const box = boxByPlayer.get(pid) || {
        game_state: "none", game_status: "none", start_time: null, opponent: null,
        box_readiness: "none", status: "pre", statusText: "本日无赛", dnp: false,
        min: 0, pts: 0, reb: 0, ast: 0, stl: 0, blk: 0, tov: 0, fg3m: 0, fg: "0/0", has_stats: false,
      };
      if (box.game_state === "in") liveCount++;
      if (box.game_state === "final") finalCount++;
      if (box.box_readiness === "missing_stats") missingStatsCount++;
      const score = calcPlayerFantasy(box, rules);
      totalScore += score.total;
      agg.pts += box.pts; agg.reb += box.reb; agg.ast += box.ast;
      agg.stl += box.stl; agg.blk += box.blk; agg.tov += box.tov;
      slotItems[k] = { player, box, score };
    }

    const computedSalary = Number(e.total_salary) || Object.values(e.slotIds).reduce((s: number, pid: any) => s + (Number(pMap.get(pid)?.salary) || 0), 0);

    return {
      user_id: e.user_id,
      nickname: e.nickname,
      avatar_url: e.avatar_url,
      is_me: user ? e.user_id === user.id : e.user_id === "guest",
      locked: e.locked,
      salary: computedSalary,
      live_count: liveCount,
      final_count: finalCount,
      missing_stats_count: missingStatsCount,
      score: Math.round(totalScore * 10) / 10,
      agg,
      slot_items: slotItems,
    };
  }).sort((a, b) => b.score - a.score);

  const ranked = assignCompetitionRanks(rawEntries).map(({ rank, ...rest }) => ({
    ...rest,
    provisional_rank: groupId ? rank : null,
    rank: is_final && groupId ? rank : is_final ? 1 : null,
  }));

  // Idempotently persist/update lineup_results when authenticated user has locked lineup(s)
  if (user && lockedEntries.length > 0) {
    try {
      await settleLineups(q, { date, groupId, soloUserId: groupId ? null : user.id });
    } catch (e: any) {
      console.warn("[matchups] settleLineups skipped:", e?.message || e);
    }
  }

  const members = groupId
    ? (await q(`
        SELECT gm.user_id, gm.role, u.nickname, u.avatar_url
        FROM public.group_members gm
        JOIN public.users u ON u.id = gm.user_id
        WHERE gm.group_id = $1
        ORDER BY gm.joined_at ASC
      `, [groupId])).map((m: any) => ({
        user_id: m.user_id,
        nickname: m.nickname,
        avatar_url: m.avatar_url,
        role: m.role,
        has_lineup: ranked.some((e) => e.user_id === m.user_id && e.locked),
      }))
    : [];

  const [slateMeta] = await q<{ first_tipoff: string | null }>(
    `SELECT MIN(start_time) AS first_tipoff FROM public.games WHERE game_date = $1::date`,
    [date],
  );

  return json(200, {
    date,
    first_tipoff: slateMeta?.first_tipoff ?? null,
    group,
    salary_cap: group ? Number(group.salary_cap) : DEFAULT_SALARY_CAP,
    rules: group?.rules || null,
    settlement_status,
    is_final,
    is_preview: isPreview,
    total_locked: lockedEntries.length,
    checked_at: new Date().toISOString(),
    members,
    entries: ranked,
  }, "no-store");
}

// ---- Router ----
export async function route(req: Req): Promise<Res> {
  if (req.method === "OPTIONS") return { status: 204, headers: CORS, body: "" };
  const p = req.path.replace(/\/+$/, "") || "/";
  try {
    if (p === "/api/v1/health") return json(200, { ok: true, db: "ok", time: new Date().toISOString() }, "no-store");
    if (p === "/api/v1/meta") return await meta();
    if (p === "/api/v1/cron/sync") return await cronSync(req);
    if (p === "/api/v1/admin/sync-status") return await adminSyncStatus(req);
    if (p === "/api/v1/admin/sync" && req.method === "POST") return await adminSync(req);

    if (p === "/api/v1/auth/wechat" && req.method === "POST") return await wechatLogin(req);
    if (p === "/api/v1/me" && req.method === "PUT") return await updateMe(req);
    if (p === "/api/v1/me" && req.method === "DELETE") return await deleteMe(req);
    if (p === "/api/v1/me") return await getMe(req);
    if (p === "/api/v1/friends" && req.method === "GET") return await getFriends(req);
    if (p === "/api/v1/friends/request" && req.method === "POST") return await requestFriend(req);
    let m = /^\/api\/v1\/friends\/([^/]+)\/respond$/.exec(p);
    if (m && req.method === "POST") return await respondFriend(req, m[1]);
    if (p === "/api/v1/history" && req.method === "GET") return await getHistory(req);

    if (p === "/api/v1/groups" && req.method === "POST") return await createGroup(req);
    if (p === "/api/v1/groups/join" && req.method === "POST") return await joinGroup(req);
    m = /^\/api\/v1\/groups\/([^/]+)\/rules$/.exec(p);
    if (m && req.method === "PUT") return await updateGroupRules(req, m[1]);
    m = /^\/api\/v1\/groups\/([^/]+)\/leave$/.exec(p);
    if (m && req.method === "POST") return await leaveGroup(req, m[1]);
    m = /^\/api\/v1\/groups\/([^/]+)$/.exec(p);
    if (m && req.method === "GET") return await getGroupDetail(req, m[1]);
    if (m && req.method === "DELETE") return await deleteGroup(req, m[1]);
    m = /^\/api\/v1\/groups\/([^/]+)\/invite-friend$/.exec(p);
    if (m && req.method === "POST") return await inviteFriendToGroup(req, m[1]);
    if (p === "/api/v1/lineups" && req.method === "GET") return await getLineup(req);
    if (p === "/api/v1/lineups" && req.method === "PUT") return await saveLineup(req);
    if (p === "/api/v1/matchups") return await getMatchups(req);

    if (p === "/api/v1/teams") return await teams(req);
    if (p === "/api/v1/standings") return await standings(req);
    if (p === "/api/v1/stats/teams") return await teamStats(req);
    if (p === "/api/v1/players") return await players(req);
    if (p === "/api/v1/leaders" || p === "/api/v1/stats/players") return await leaders(req);
    if (p === "/api/v1/games") return await games(req);
    if (p === "/api/v1/injuries") return await injuries();

    m = /^\/api\/v1\/teams\/([^/]+)$/.exec(p);
    if (m) return await teamDetail(req, m[1]);

    m = /^\/api\/v1\/players\/([^/]+)\/gamelog$/.exec(p);
    if (m) return await playerGamelog(req, m[1]);

    m = /^\/api\/v1\/players\/([^/]+)$/.exec(p);
    if (m) return await playerDetail(req, m[1]);

    m = /^\/api\/v1\/games\/([^/]+)\/plays$/.exec(p);
    if (m) return await gamePlays(req, m[1]);

    m = /^\/api\/v1\/games\/([^/]+)$/.exec(p);
    if (m) return await gameDetail(req, m[1]);

    return err(404, "not_found", `unknown endpoint: ${p}`);
  } catch (e: any) {
    console.error("[api error]", p, e);
    return err(500, "internal_error", String(e?.message || e));
  }
}
