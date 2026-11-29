import { pool, query, upsert } from "./db.ts";
import { findTeamByAbbr, INJURY_STATUS_ZH, NBA_TEAMS, POSITION_ZH, posGroup } from "./i18n-teams.ts";
import type { DataProvider } from "./provider.ts";
import { SeedProvider } from "./providers/seed.ts";
import { BallDontLieProvider } from "./providers/balldontlie.ts";
import { NbaCdnProvider } from "./providers/nba-cdn.ts";
import { recomputeSeasonStats } from "./aggregator.ts";

function makeProvider(name: string): DataProvider {
  if (name === "balldontlie") return new BallDontLieProvider();
  if (name === "nba-cdn") return new NbaCdnProvider();
  return new SeedProvider();
}

async function resolveOrCreateId(
  entityType: "team" | "player" | "game",
  source: string,
  externalId: string,
  preferredId?: number,
): Promise<number> {
  const existing = await query<{ internal_id: string }>(
    `SELECT internal_id FROM public.external_id_map WHERE entity_type=$1 AND source=$2 AND external_id=$3`,
    [entityType, source, externalId],
  );
  if (existing.length) return Number(existing[0].internal_id);

  let internalId = preferredId;
  if (!internalId) {
    const tbl = entityType === "team" ? "teams" : entityType === "player" ? "players" : "games";
    const rows = await query<{ next_id: string }>(`SELECT coalesce(max(id), 0) + 1 AS next_id FROM public.${tbl}`);
    internalId = Number(rows[0].next_id);
  }
  await upsert("external_id_map", ["entity_type", "source", "external_id"], {
    entity_type: entityType,
    internal_id: internalId,
    source,
    external_id: externalId,
  });
  return internalId;
}

export async function run(argv = process.argv.slice(2)) {
  const providerName = (argv.find((a) => a.startsWith("--provider="))?.split("=")[1] || process.env.SYNC_PROVIDER || "seed").toLowerCase();
  const season = Number(argv.find((a) => a.startsWith("--season="))?.split("=")[1] || 2027);
  const today = new Date().toISOString().slice(0, 10);
  const fromDate = argv.find((a) => a.startsWith("--from="))?.split("=")[1] || today;
  const toDate = argv.find((a) => a.startsWith("--to="))?.split("=")[1] || today;

  const provider = makeProvider(providerName);
  const [{ id: runId }] = await query<{ id: number }>(
    `INSERT INTO public.sync_runs (source, job_type, scope) VALUES ($1, 'sync', $2) RETURNING id`,
    [provider.name, `${fromDate}..${toDate}`],
  );

  let items = 0;
  try {
    // 1. Teams (always seed static 30 NBA teams + overlay provider standing/venue/coaches)
    const pTeams = await provider.fetchTeams();
    const pTeamByAbbr = new Map(pTeams.map((t) => [findTeamByAbbr(t.abbr)?.abbr || t.abbr, t]));
    const LOGO_ABBR: Record<string, string> = { GSW: "GS", NOP: "NO", NYK: "NY", SAS: "SA", UTA: "UTAH", WAS: "WSH" };
    for (const tm of NBA_TEAMS) {
      const ext = pTeamByAbbr.get(tm.abbr);
      const logoFile = LOGO_ABBR[tm.abbr] || tm.abbr;
      await upsert("teams", ["id"], {
        id: tm.id,
        abbr: tm.abbr,
        name: tm.name,
        name_zh: tm.name_zh,
        short_name: tm.short_name,
        short_name_zh: tm.short_name_zh,
        location: tm.location,
        conference: tm.conference,
        division: tm.division,
        division_zh: tm.division_zh,
        color: tm.color,
        alt_color: tm.alt_color,
        logo_url: `/img/teams/${logoFile}.png`,
        venue: ext?.venue ?? null,
        coaches: ext?.coaches ?? [],
        standing: ext?.standing ?? null,
        record_splits: ext?.recordSplits ?? null,
      });
      if (ext?.externalId) await resolveOrCreateId("team", provider.name, ext.externalId, tm.id);
      items++;
    }

    // 2. Players
    const pPlayers = await provider.fetchPlayers();
    for (const pl of pPlayers) {
      const team = pl.teamAbbr ? findTeamByAbbr(pl.teamAbbr) : undefined;
      const internalId = await resolveOrCreateId("player", provider.name, pl.externalId);
      const inj = pl.injury ? { ...pl.injury, status_zh: INJURY_STATUS_ZH[pl.injuryStatus || ""] || pl.injuryStatus } : null;
      await upsert("players", ["id"], {
        id: internalId,
        name: pl.name,
        name_zh: pl.nameZh ?? null,
        first_name: pl.firstName ?? null,
        last_name: pl.lastName ?? null,
        short_name: pl.shortName ?? null,
        team_id: team?.id ?? null,
        position: pl.position ?? null,
        position_zh: pl.position ? POSITION_ZH[pl.position] ?? null : null,
        pos_group: posGroup(pl.position),
        jersey: pl.jersey ?? null,
        headshot_url: pl.headshotUrl ?? null,
        salary: pl.salary ?? null,
        is_active: pl.isActive,
        injury_status: pl.injuryStatus ?? null,
        injury_status_zh: pl.injuryStatus ? INJURY_STATUS_ZH[pl.injuryStatus] || pl.injuryStatus : null,
        injury: inj,
        bio: pl.bio ?? {},
        contracts: pl.contracts ?? [],
      });
      items++;
    }

    // 3. Games + Box Scores
    const pGames = await provider.fetchGames(fromDate, toDate);
    for (const g of pGames) {
      const home = findTeamByAbbr(g.homeAbbr);
      const away = findTeamByAbbr(g.awayAbbr);
      if (!home || !away) continue;
      const gameId = await resolveOrCreateId("game", provider.name, g.externalId);

      let detail: Awaited<ReturnType<DataProvider["fetchGameDetail"]>> = { box: [] };
      if (g.state !== "pre") {
        detail = await provider.fetchGameDetail(g.externalId);
      }
      const merged = { ...g, ...(detail.game || {}) };
      await upsert("games", ["id"], {
        id: gameId,
        season: merged.season,
        season_type: merged.seasonType,
        game_date: merged.gameDate,
        start_time: merged.startTime,
        home_team_id: home.id,
        away_team_id: away.id,
        state: merged.state,
        status: merged.status,
        status_zh: merged.state === "final" ? "已结束" : merged.state === "in" ? "进行中" : "未开始",
        status_detail: merged.statusDetail ?? null,
        period: merged.period ?? 0,
        clock: merged.clock ?? null,
        home_score: merged.homeScore ?? 0,
        away_score: merged.awayScore ?? 0,
        home_record: merged.homeRecord ?? null,
        away_record: merged.awayRecord ?? null,
        linescores: merged.linescores ?? {},
        leaders: merged.leaders ?? {},
        team_stats: merged.teamStats ?? [],
        plays: merged.plays ?? [],
        win_probability: merged.winProbability ?? [],
        meta: merged.meta ?? {},
      });
      items++;

      for (const s of detail.box) {
        const tm = findTeamByAbbr(s.teamAbbr);
        const pid = await resolveOrCreateId("player", provider.name, s.playerExternalId);
        if (!tm) continue;
        await upsert("player_game_stats", ["game_id", "player_id"], {
          game_id: gameId,
          player_id: pid,
          team_id: tm.id,
          starter: s.starter,
          dnp: s.dnp,
          dnp_reason: s.dnpReason ?? null,
          minutes: s.minutes,
          pts: s.pts, reb: s.reb, oreb: s.oreb, dreb: s.dreb,
          ast: s.ast, stl: s.stl, blk: s.blk, tov: s.tov, pf: s.pf,
          fgm: s.fgm, fga: s.fga, fg3m: s.fg3m, fg3a: s.fg3a, ftm: s.ftm, fta: s.fta,
          plus_minus: s.plusMinus,
        });
        items++;
      }
    }

    // 4. Recompute season averages & ranks
    await recomputeSeasonStats(season, 2);

    await pool.query(`UPDATE public.sync_runs SET status='ok', items_synced=$2, finished_at=now() WHERE id=$1`, [runId, items]);
    console.log(`[sync] provider=${provider.name} ok, items=${items}`);
  } catch (err: any) {
    await pool.query(`UPDATE public.sync_runs SET status='error', error=$2, finished_at=now() WHERE id=$1`, [runId, String(err?.message || err)]);
    throw err;
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  run().finally(() => pool.end());
}
