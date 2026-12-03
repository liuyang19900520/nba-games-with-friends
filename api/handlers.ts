// Framework-agnostic API: plain (req) => res against the new minimal NBA schema.
import { q } from "./db.ts";
import { SEASON_TYPES, INJURY_ZH, STATUS_ZH, STAT_LABELS, LEADER_CATS, BASIC_AVG, ADV } from "./i18n.ts";

export interface Req { method: string; path: string; query: Record<string, string | undefined>; headers?: Record<string, string | string[] | undefined> }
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
    SELECT p.id, p.name, p.name_zh, p.last_name, p.short_name, p.position, p.position_zh, p.jersey,
      p.headshot_url, p.salary, p.injury_status,
      (p.bio->>'age')::int AS age, p.bio->>'height' AS height,
      CASE WHEN t.id IS NULL THEN NULL ELSE ${TEAM_BRIEF("t")} END AS team,
      s.pts, s.reb, s.ast, s.gp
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
    SELECT g.id AS game_id, g.game_date AS date,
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

async function requireSuperAdmin(req: Req): Promise<{ email: string } | Res> {
  const raw = req.headers?.authorization || req.headers?.Authorization;
  const authHeader = Array.isArray(raw) ? raw[0] : raw;
  const token = authHeader?.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
  if (!token) return err(401, "unauthorized", "请先使用超级管理员账号登录");

  const r = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
    headers: {
      Authorization: `Bearer ${token}`,
      ...(SUPABASE_ANON_KEY ? { apikey: SUPABASE_ANON_KEY } : {}),
    },
  });
  if (!r.ok) return err(401, "unauthorized", "登录凭证已过期或无效");
  const u: any = await r.json();
  const email = String(u?.email || "").toLowerCase();
  if (!email || email !== SUPER_ADMIN_EMAIL) {
    return err(403, "forbidden", `仅超级管理员 (${SUPER_ADMIN_EMAIL}) 可访问`);
  }
  return { email };
}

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

  return json(200, {
    admin_email: auth.email,
    today_et: today,
    counts,
    upcoming_by_date: upcoming,
    recent_runs: runs,
  }, "no-store");
}

// ---- Router ----
export async function route(req: Req): Promise<Res> {
  if (req.method === "OPTIONS") return { status: 204, headers: CORS, body: "" };
  const p = req.path.replace(/\/+$/, "") || "/";
  try {
    if (p === "/api/v1/health") return json(200, { ok: true, db: "ok", time: new Date().toISOString() }, "no-store");
    if (p === "/api/v1/meta") return await meta();
    if (p === "/api/v1/admin/sync-status") return await adminSyncStatus(req);
    if (p === "/api/v1/teams") return await teams(req);
    if (p === "/api/v1/standings") return await standings(req);
    if (p === "/api/v1/stats/teams") return await teamStats(req);
    if (p === "/api/v1/players") return await players(req);
    if (p === "/api/v1/leaders" || p === "/api/v1/stats/players") return await leaders(req);
    if (p === "/api/v1/games") return await games(req);
    if (p === "/api/v1/injuries") return await injuries();

    let m = /^\/api\/v1\/teams\/([^/]+)$/.exec(p);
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
