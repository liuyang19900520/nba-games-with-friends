import { pool, query, upsert } from "./db.ts";
import { findTeamByAbbr, INJURY_STATUS_ZH, NBA_TEAMS, POSITION_ZH, posGroup } from "./i18n-teams.ts";
import type { DataProvider } from "./provider.ts";
import { SeedProvider } from "./providers/seed.ts";
import { BallDontLieProvider } from "./providers/balldontlie.ts";
import { NbaCdnProvider } from "./providers/nba-cdn.ts";
import { HupuProvider } from "./providers/hupu.ts";
import { EspnProvider } from "./providers/espn.ts";
import { recomputeSeasonStats } from "./aggregator.ts";
import { settleLineups } from "../../api/settlement.ts";

function makeProvider(name: string): DataProvider {
  if (name === "hupu") return new HupuProvider();
  if (name === "espn") return new EspnProvider();
  if (name === "balldontlie") return new BallDontLieProvider();
  if (name === "nba-cdn") return new NbaCdnProvider();
  return new SeedProvider();
}

async function withRetry<T>(fn: () => Promise<T>, maxAttempts = 3, baseDelayMs = 600): Promise<T> {
  let lastErr: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await fn();
    } catch (e) {
      lastErr = e;
      if (attempt < maxAttempts) {
        await new Promise((r) => setTimeout(r, baseDelayMs * attempt));
      }
    }
  }
  throw lastErr;
}

const idCache = new Map<string, number>();
const nextIdCache = new Map<string, number>();
let cacheLoaded = false;

async function preloadIdCache() {
  if (cacheLoaded) return;
  const rows = await query<{ entity_type: string; source: string; external_id: string; internal_id: string }>(
    `SELECT entity_type, source, external_id, internal_id FROM public.external_id_map`,
  );
  for (const r of rows) idCache.set(`${r.entity_type}:${r.source}:${r.external_id}`, Number(r.internal_id));
  for (const [et, tbl] of [["team", "teams"], ["player", "players"], ["game", "games"]] as const) {
    const [m] = await query<{ m: string }>(
      `SELECT greatest(coalesce((SELECT max(id) FROM public.${tbl}), 0), coalesce((SELECT max(internal_id) FROM public.external_id_map WHERE entity_type=$1), 0)) AS m`,
      [et],
    );
    nextIdCache.set(et, Number(m.m) + 1);
  }
  cacheLoaded = true;
}

async function resolveOrCreateId(
  entityType: "team" | "player" | "game",
  source: string,
  externalId: string,
  preferredId?: number,
): Promise<number> {
  await preloadIdCache();
  const key = `${entityType}:${source}:${externalId}`;
  const cached = idCache.get(key);
  if (cached !== undefined) return cached;

  let internalId = preferredId;
  if (!internalId) {
    internalId = nextIdCache.get(entityType) || 1;
    nextIdCache.set(entityType, internalId + 1);
  }
  idCache.set(key, internalId);
  await upsert("external_id_map", ["entity_type", "source", "external_id"], {
    entity_type: entityType,
    internal_id: internalId,
    source,
    external_id: externalId,
  });
  return internalId;
}

function etDateOffset(days: number): string {
  const d = new Date(Date.now() + days * 86_400_000);
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York" }).format(d);
}

export async function run(argv = process.argv.slice(2)): Promise<{ runId: number; items: number; scope: string }> {
  const providerName = (argv.find((a) => a.startsWith("--provider="))?.split("=")[1] || process.env.SYNC_PROVIDER || "hupu").toLowerCase();
  const season = Number(argv.find((a) => a.startsWith("--season="))?.split("=")[1] || 2027);
  const daysBackArg = argv.find((a) => a.startsWith("--days-back="))?.split("=")[1];
  const aheadArg = argv.find((a) => a.startsWith("--ahead="))?.split("=")[1];
  const gamesOnly = argv.includes("--games-only");
  const fromDate = argv.find((a) => a.startsWith("--from="))?.split("=")[1] || etDateOffset(-(Number(daysBackArg) || 0));
  const toDate = argv.find((a) => a.startsWith("--to="))?.split("=")[1] || etDateOffset(Number(aheadArg) || 0);

  const provider = makeProvider(providerName);
  const scope = `${fromDate}..${toDate}`;
  const [{ id: runId }] = await query<{ id: number }>(
    `INSERT INTO public.sync_runs (source, job_type, scope) VALUES ($1, $2, $3) RETURNING id`,
    [provider.name, gamesOnly ? "games" : "sync", scope],
  );

  let items = 0;
  try {
    // 1. Teams (always seed static 30 NBA teams + overlay provider standing/venue/coaches)
    if (!gamesOnly) {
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
    }

    // 3. Games + Box Scores (chunked in 10-day windows so long backfills work cleanly)
    const forceDetail = argv.includes("--force");
    const withPlays = argv.includes("--with-plays");
    const existingFinal = new Set<number>();
    if (!forceDetail) {
      const finRows = await query<{ id: number }>(
        `SELECT g.id FROM public.games g WHERE g.game_date >= $1::date AND g.game_date <= $2::date AND g.state = 'final'
         AND COALESCE(g.meta->>'box_status', '') <> 'missing'
         AND EXISTS (SELECT 1 FROM public.player_game_stats s WHERE s.game_id = g.id)`,
        [fromDate, toDate],
      );
      for (const r of finRows) existingFinal.add(Number(r.id));
    }

    const chunks: [string, string][] = [];
    let cur = new Date(`${fromDate}T00:00:00Z`);
    const endD = new Date(`${toDate}T00:00:00Z`);
    while (cur <= endD) {
      const cFrom = cur.toISOString().slice(0, 10);
      const cEnd = new Date(Math.min(endD.getTime(), cur.getTime() + 9 * 86_400_000));
      chunks.push([cFrom, cEnd.toISOString().slice(0, 10)]);
      cur = new Date(cEnd.getTime() + 86_400_000);
    }

    const gameErrors: string[] = [];
    const touchedDates = new Set<string>();

    for (const [cFrom, cTo] of chunks) {
      let pGames: Awaited<ReturnType<DataProvider["fetchGames"]>> = [];
      try {
        pGames = await withRetry(() => provider.fetchGames(cFrom, cTo), 2, 800);
      } catch (e: any) {
        const msg = `chunk ${cFrom}..${cTo}: ${String(e?.message || e)}`;
        console.warn(`[sync] ${msg}`);
        gameErrors.push(msg);
        continue;
      }

      for (const g of pGames) {
        const home = findTeamByAbbr(g.homeAbbr);
        const away = findTeamByAbbr(g.awayAbbr);
        if (!home || !away) continue;
        const gameId = await resolveOrCreateId("game", provider.name, g.externalId);
        touchedDates.add(g.gameDate);

        if (g.state === "final" && existingFinal.has(gameId)) {
          continue;
        }

        let detail: Awaited<ReturnType<DataProvider["fetchGameDetail"]>> = { box: [] };
        let detailFailed = false;
        if (g.state !== "pre") {
          try {
            detail = await withRetry(() => provider.fetchGameDetail(g.externalId), 2, 700);
          } catch (e: any) {
            detailFailed = true;
            const msg = `game ${g.externalId} (${g.awayAbbr}@${g.homeAbbr}): ${String(e?.message || e)}`;
            console.warn(`[sync] per-game fetch failed, continuing batch -> ${msg}`);
            gameErrors.push(msg);
          }
        }
        const merged = { ...g, ...(detail.game || {}) };
        const boxStatus = merged.state === "pre"
          ? "scheduled"
          : merged.state === "in"
            ? (detailFailed ? "live_partial" : "live")
            : (detailFailed || detail.box.length === 0 ? "missing" : "final_ready");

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
          plays: withPlays ? (merged.plays ?? []) : [],
          win_probability: merged.winProbability ?? [],
          meta: { ...(merged.meta ?? {}), box_status: boxStatus },
        });
        items++;

        if (detail.box.length > 0) {
          const discovered = await provider.fetchPlayers();
          const byExt = new Map(discovered.map((p) => [p.externalId, p]));
          for (const s of detail.box) {
            const tm = findTeamByAbbr(s.teamAbbr);
            const pid = await resolveOrCreateId("player", provider.name, s.playerExternalId);
            const dPl = byExt.get(s.playerExternalId);
            if (dPl) {
              await upsert("players", ["id"], {
                id: pid,
                name: dPl.name,
                name_zh: dPl.nameZh ?? null,
                short_name: dPl.shortName ?? null,
                team_id: tm?.id ?? null,
                position: dPl.position ?? null,
                position_zh: dPl.position ? POSITION_ZH[dPl.position] ?? null : null,
                pos_group: posGroup(dPl.position),
                is_active: true,
                bio: dPl.bio ?? {},
              });
            }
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
      }
    }

    // 3b. Enrich missing/hotlinked player headshots & bios (rate-limited batch)
    if (!gamesOnly && provider instanceof HupuProvider) {
      const enrichLimit = Number(argv.find((a) => a.startsWith("--enrich="))?.split("=")[1] || 20);
      if (enrichLimit > 0) {
        const missing = await query<{ id: number; bio: any }>(
          `SELECT id, bio FROM public.players WHERE (headshot_url IS NULL OR headshot_url LIKE 'https://gdc.hupucdn.com%') AND bio->>'hupu_slug' IS NOT NULL ORDER BY id DESC LIMIT $1`,
          [enrichLimit],
        );
        for (const row of missing) {
          try {
            const prof = await provider.fetchPlayerProfile(row.bio.hupu_slug);
            await pool.query(
              `UPDATE public.players SET headshot_url = $2, jersey = coalesce($3, jersey), bio = bio || $4::jsonb WHERE id = $1`,
              [row.id, prof.headshotUrl ?? null, prof.jersey ?? null, JSON.stringify(prof.bio ?? {})],
            );
            items++;
          } catch (_) { /* skip individual profile error */ }
        }
      }
    }

    // 3c. Sync player salaries & properly spaced English names from ESPN rosters
    if (!gamesOnly) {
      const [{ need_sal, need_name }] = await query<{ need_sal: number; need_name: number }>(`
        SELECT
          count(*) FILTER (WHERE salary IS NULL)::int AS need_sal,
          count(*) FILTER (WHERE name NOT LIKE '% %')::int AS need_name
        FROM public.players
      `);
      if (argv.includes("--salaries") || need_sal > 50 || need_name > 50) {
        for (let tid = 1; tid <= 30; tid++) {
          try {
            const r = await fetch(`https://site.api.espn.com/apis/site/v2/sports/basketball/nba/teams/${tid}/roster`);
            if (!r.ok) continue;
            const data: any = await r.json();
            const teamAbbr = data.team?.abbreviation;
            for (const a of data.athletes || []) {
              const name = String(a.fullName || "").trim();
              if (!name) continue;
              const sal = a.contract?.salary ? Number(a.contract.salary) : null;
              const contracts = sal ? JSON.stringify([{ season, salary: sal, team_abbr: teamAbbr || null }]) : null;
              const firstName = a.firstName ? String(a.firstName).trim() : null;
              const lastName = a.lastName ? String(a.lastName).trim() : null;
              const stripped = name.replace(/\s+(Jr\.?|Sr\.?|II|III|IV|V)$/i, "").trim();
              await pool.query(
                `UPDATE public.players
                 SET name = $1,
                     first_name = coalesce($5, first_name),
                     last_name = coalesce($6, last_name),
                     salary = coalesce($2, salary),
                     contracts = coalesce($3::jsonb, contracts),
                     jersey = coalesce(jersey, $4)
                 WHERE regexp_replace(lower(name), '[^a-z0-9]', '', 'g') IN (
                   regexp_replace(lower($1), '[^a-z0-9]', '', 'g'),
                   regexp_replace(lower($7), '[^a-z0-9]', '', 'g')
                 )`,
                [name, sal, contracts, a.jersey ? String(a.jersey) : null, firstName, lastName, stripped],
              );
            }
          } catch (_) { /* ignore individual team roster error */ }
        }
      }

      // 3d. Sync league injuries (single JSON call)
      try {
        const injRes = await fetch("https://site.api.espn.com/apis/site/v2/sports/basketball/nba/injuries");
        if (injRes.ok) {
          const injJson: any = await injRes.json();
          await pool.query(`UPDATE public.players SET injury_status = NULL, injury_status_zh = NULL, injury = NULL WHERE injury_status IS NOT NULL`);
          for (const teamBlock of injJson.injuries || []) {
            for (const item of teamBlock.injuries || []) {
              const name = String(item.athlete?.displayName || "").trim();
              if (!name) continue;
              const status = String(item.status || "Out");
              const statusZh = INJURY_STATUS_ZH[status] || status;
              const injObj = {
                status,
                status_zh: statusZh,
                date: item.date ? String(item.date).slice(0, 10) : null,
                type: item.details?.type ?? null,
                detail: item.details?.detail ?? null,
                side: item.details?.side ?? null,
                return_date: item.details?.returnDate ?? null,
                short_comment: item.shortComment ?? null,
              };
              await pool.query(
                `UPDATE public.players SET injury_status = $2, injury_status_zh = $3, injury = $4::jsonb WHERE regexp_replace(lower(name), '[^a-z0-9]', '', 'g') = regexp_replace(lower($1), '[^a-z0-9]', '', 'g')`,
                [name, status, statusZh, JSON.stringify(injObj)],
              );
            }
          }
        }
      } catch (_) { /* ignore injury fetch error */ }
    }

    // 4. Recompute season averages & ranks
    if (!argv.includes("--no-agg")) {
      await recomputeSeasonStats(season, 2);
    }

    // 5. Idempotently settle locked lineups for touched dates (only settles when all picked games are final_ready)
    for (const d of touchedDates) {
      try {
        await settleLineups(query, { date: d });
      } catch (e: any) {
        console.warn(`[sync] settleLineups(${d}) skipped:`, e?.message || e);
      }
    }

    // 6. Prune old sync_runs (>30 days) on non-games-only runs to keep DB usage minimal
    if (!gamesOnly) {
      await pool.query(`DELETE FROM public.sync_runs WHERE started_at < now() - interval '30 days'`);
    }

    const partialErr = gameErrors.length > 0 ? `partial (${gameErrors.length} err): ${gameErrors.slice(0, 3).join("; ")}` : null;
    const finalStatus = gameErrors.length > 0 && items === 0 ? "error" : "ok";
    await pool.query(`UPDATE public.sync_runs SET status=$2, items_synced=$3, error=$4, finished_at=now() WHERE id=$1`, [runId, finalStatus, items, partialErr]);
    console.log(`[sync] provider=${provider.name} status=${finalStatus}, items=${items}, errors=${gameErrors.length}`);
    return { runId, items, scope };
  } catch (err: any) {
    await pool.query(`UPDATE public.sync_runs SET status='error', error=$2, finished_at=now() WHERE id=$1`, [runId, String(err?.message || err)]);
    throw err;
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  run().finally(() => pool.end());
}
