import { pool } from "./db.ts";

/**
 * Recompute player_season_stats and team_season_stats (+ league ranks)
 * directly from player_game_stats & games so all leaderboards stay 100% consistent.
 */
export async function recomputeSeasonStats(season: number, seasonType = 2) {
  await pool.query(
    `
    WITH base AS (
      SELECT
        s.player_id,
        g.season,
        g.season_type,
        (array_agg(s.team_id ORDER BY g.start_time DESC))[1] AS team_id,
        count(*)::int AS gp,
        count(*) FILTER (WHERE s.starter)::int AS gs,
        round(avg(s.minutes), 1) AS min,
        round(avg(s.pts), 1) AS pts,
        round(avg(s.reb), 1) AS reb,
        round(avg(s.oreb), 1) AS oreb,
        round(avg(s.dreb), 1) AS dreb,
        round(avg(s.ast), 1) AS ast,
        round(avg(s.stl), 1) AS stl,
        round(avg(s.blk), 1) AS blk,
        round(avg(s.tov), 1) AS tov,
        round(avg(s.pf), 1) AS pf,
        round(avg(s.fgm), 1) AS fgm,
        round(avg(s.fga), 1) AS fga,
        round(100.0 * sum(s.fgm) / nullif(sum(s.fga), 0), 1) AS fg_pct,
        round(avg(s.fg3m), 1) AS fg3m,
        round(avg(s.fg3a), 1) AS fg3a,
        round(100.0 * sum(s.fg3m) / nullif(sum(s.fg3a), 0), 1) AS fg3_pct,
        round(avg(s.ftm), 1) AS ftm,
        round(avg(s.fta), 1) AS fta,
        round(100.0 * sum(s.ftm) / nullif(sum(s.fta), 0), 1) AS ft_pct,
        round(100.0 * sum(s.pts) / nullif(2 * (sum(s.fga) + 0.44 * sum(s.fta)), 0), 1) AS ts_pct,
        round(100.0 * (sum(s.fgm) + 0.5 * sum(s.fg3m)) / nullif(sum(s.fga), 0), 1) AS efg_pct,
        round(sum(s.ast)::numeric / nullif(sum(s.tov), 0), 2) AS ast_to,
        round(sum(s.stl)::numeric / nullif(sum(s.tov), 0), 2) AS stl_to,
        round(avg(s.plus_minus), 1) AS plus_minus,
        count(*) FILTER (WHERE (s.pts>=10)::int + (s.reb>=10)::int + (s.ast>=10)::int + (s.stl>=10)::int + (s.blk>=10)::int >= 2)::int AS dd2,
        count(*) FILTER (WHERE (s.pts>=10)::int + (s.reb>=10)::int + (s.ast>=10)::int + (s.stl>=10)::int + (s.blk>=10)::int >= 3)::int AS td3,
        sum(s.pts)::int AS pts_total,
        sum(s.reb)::int AS reb_total,
        sum(s.ast)::int AS ast_total,
        sum(s.stl)::int AS stl_total,
        sum(s.blk)::int AS blk_total,
        sum(s.fg3m)::int AS fg3m_total
      FROM public.player_game_stats s
      JOIN public.games g ON g.id = s.game_id
      WHERE g.season = $1 AND g.season_type = $2 AND NOT s.dnp AND coalesce(s.minutes, 0) > 0
      GROUP BY s.player_id, g.season, g.season_type
    ),
    ranked AS (
      SELECT b.*,
        (b.gp >= greatest(1, ceil(0.7 * max(b.gp) OVER ()))) AS qualified,
        rank() OVER (ORDER BY b.pts DESC) AS r_pts,
        rank() OVER (ORDER BY b.reb DESC) AS r_reb,
        rank() OVER (ORDER BY b.ast DESC) AS r_ast,
        rank() OVER (ORDER BY b.stl DESC) AS r_stl,
        rank() OVER (ORDER BY b.blk DESC) AS r_blk,
        rank() OVER (ORDER BY b.fg_pct DESC NULLS LAST) AS r_fg_pct,
        rank() OVER (ORDER BY b.fg3_pct DESC NULLS LAST) AS r_fg3_pct,
        rank() OVER (ORDER BY b.ft_pct DESC NULLS LAST) AS r_ft_pct,
        rank() OVER (ORDER BY b.ts_pct DESC NULLS LAST) AS r_ts_pct
      FROM base b
    )
    INSERT INTO public.player_season_stats (
      player_id, season, season_type, team_id, gp, gs, min, pts, reb, oreb, dreb,
      ast, stl, blk, tov, pf, fgm, fga, fg_pct, fg3m, fg3a, fg3_pct, ftm, fta, ft_pct,
      ts_pct, efg_pct, ast_to, stl_to, plus_minus, dd2, td3,
      pts_total, reb_total, ast_total, stl_total, blk_total, fg3m_total,
      qualified, ranks
    )
    SELECT
      player_id, season, season_type, team_id, gp, gs, min, pts, reb, oreb, dreb,
      ast, stl, blk, tov, pf, fgm, fga, fg_pct, fg3m, fg3a, fg3_pct, ftm, fta, ft_pct,
      ts_pct, efg_pct, ast_to, stl_to, plus_minus, dd2, td3,
      pts_total, reb_total, ast_total, stl_total, blk_total, fg3m_total,
      qualified,
      jsonb_build_object(
        'pts', r_pts, 'reb', r_reb, 'ast', r_ast, 'stl', r_stl, 'blk', r_blk,
        'fg_pct', r_fg_pct, 'fg3_pct', r_fg3_pct, 'ft_pct', r_ft_pct, 'ts_pct', r_ts_pct
      )
    FROM ranked
    ON CONFLICT (player_id, season, season_type) DO UPDATE SET
      team_id = EXCLUDED.team_id, gp = EXCLUDED.gp, gs = EXCLUDED.gs, min = EXCLUDED.min,
      pts = EXCLUDED.pts, reb = EXCLUDED.reb, oreb = EXCLUDED.oreb, dreb = EXCLUDED.dreb,
      ast = EXCLUDED.ast, stl = EXCLUDED.stl, blk = EXCLUDED.blk, tov = EXCLUDED.tov, pf = EXCLUDED.pf,
      fgm = EXCLUDED.fgm, fga = EXCLUDED.fga, fg_pct = EXCLUDED.fg_pct,
      fg3m = EXCLUDED.fg3m, fg3a = EXCLUDED.fg3a, fg3_pct = EXCLUDED.fg3_pct,
      ftm = EXCLUDED.ftm, fta = EXCLUDED.fta, ft_pct = EXCLUDED.ft_pct,
      ts_pct = EXCLUDED.ts_pct, efg_pct = EXCLUDED.efg_pct,
      ast_to = EXCLUDED.ast_to, stl_to = EXCLUDED.stl_to, plus_minus = EXCLUDED.plus_minus,
      dd2 = EXCLUDED.dd2, td3 = EXCLUDED.td3,
      pts_total = EXCLUDED.pts_total, reb_total = EXCLUDED.reb_total, ast_total = EXCLUDED.ast_total,
      stl_total = EXCLUDED.stl_total, blk_total = EXCLUDED.blk_total, fg3m_total = EXCLUDED.fg3m_total,
      qualified = EXCLUDED.qualified, ranks = EXCLUDED.ranks
    `,
    [season, seasonType],
  );

  // Team season stats from player_game_stats + games
  await pool.query(
    `
    WITH tg AS (
      SELECT
        s.team_id,
        g.season,
        g.season_type,
        g.id AS game_id,
        sum(s.pts) AS pts, sum(s.reb) AS reb, sum(s.oreb) AS oreb,
        sum(s.ast) AS ast, sum(s.stl) AS stl, sum(s.blk) AS blk, sum(s.tov) AS tov,
        sum(s.fgm) AS fgm, sum(s.fga) AS fga, sum(s.fg3m) AS fg3m, sum(s.fg3a) AS fg3a,
        sum(s.ftm) AS ftm, sum(s.fta) AS fta,
        CASE WHEN g.home_team_id = s.team_id THEN g.away_score ELSE g.home_score END AS opp_pts
      FROM public.player_game_stats s
      JOIN public.games g ON g.id = s.game_id
      WHERE g.season = $1 AND g.season_type = $2 AND g.state IN ('in','final')
      GROUP BY s.team_id, g.season, g.season_type, g.id, g.home_team_id, g.home_score, g.away_score
    ),
    agg AS (
      SELECT
        team_id, season, season_type,
        count(*)::int AS gp,
        round(avg(pts), 1) AS pts, round(avg(reb), 1) AS reb, round(avg(ast), 1) AS ast,
        round(avg(stl), 1) AS stl, round(avg(blk), 1) AS blk, round(avg(tov), 1) AS tov,
        round(100.0 * sum(fgm) / nullif(sum(fga), 0), 1) AS fg_pct,
        round(100.0 * sum(fg3m) / nullif(sum(fg3a), 0), 1) AS fg3_pct,
        round(100.0 * sum(ftm) / nullif(sum(fta), 0), 1) AS ft_pct,
        round(avg(oreb), 1) AS oreb,
        round(avg(opp_pts), 1) AS opp_pts
      FROM tg
      GROUP BY team_id, season, season_type
    ),
    ranked AS (
      SELECT a.*,
        rank() OVER (ORDER BY pts DESC) AS r_pts,
        rank() OVER (ORDER BY reb DESC) AS r_reb,
        rank() OVER (ORDER BY ast DESC) AS r_ast,
        rank() OVER (ORDER BY opp_pts ASC) AS r_opp_pts
      FROM agg a
    )
    INSERT INTO public.team_season_stats (
      team_id, season, season_type, gp, pts, reb, ast, stl, blk, tov,
      fg_pct, fg3_pct, ft_pct, oreb, opp_pts, ranks
    )
    SELECT
      team_id, season, season_type, gp, pts, reb, ast, stl, blk, tov,
      fg_pct, fg3_pct, ft_pct, oreb, opp_pts,
      jsonb_build_object(
        'pts', jsonb_build_object('value', pts, 'rank', r_pts),
        'reb', jsonb_build_object('value', reb, 'rank', r_reb),
        'ast', jsonb_build_object('value', ast, 'rank', r_ast),
        'opp_pts', jsonb_build_object('value', opp_pts, 'rank', r_opp_pts)
      )
    FROM ranked
    ON CONFLICT (team_id, season, season_type) DO UPDATE SET
      gp = EXCLUDED.gp, pts = EXCLUDED.pts, reb = EXCLUDED.reb, ast = EXCLUDED.ast,
      stl = EXCLUDED.stl, blk = EXCLUDED.blk, tov = EXCLUDED.tov,
      fg_pct = EXCLUDED.fg_pct, fg3_pct = EXCLUDED.fg3_pct, ft_pct = EXCLUDED.ft_pct,
      oreb = EXCLUDED.oreb, opp_pts = EXCLUDED.opp_pts, ranks = EXCLUDED.ranks
    `,
    [season, seasonType],
  );
}
