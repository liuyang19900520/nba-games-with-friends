import type { DataProvider, NormalizedGame, NormalizedPlayer, NormalizedPlayerGameStat, NormalizedTeam } from "../provider.ts";

// Official NBA CDN live endpoints (requires residential/non-datacenter IP or NBA_PROXY_URL)
const CDN_BASE = (process.env.NBA_PROXY_URL || "https://cdn.nba.com").replace(/\/$/, "");
const HEADERS = {
  Referer: "https://www.nba.com/",
  Origin: "https://www.nba.com",
  "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
  Accept: "application/json",
};

function parseIsoMins(iso?: string): number {
  if (!iso) return 0;
  const m = /PT(\d+)M/.exec(iso);
  return m ? parseInt(m[1], 10) : 0;
}

export class NbaCdnProvider implements DataProvider {
  readonly name = "nba_cdn";

  private async get<T>(path: string): Promise<T> {
    const res = await fetch(`${CDN_BASE}${path}`, { headers: HEADERS });
    if (!res.ok) throw new Error(`NBA CDN ${path} -> HTTP ${res.status}`);
    return (await res.json()) as T;
  }

  async fetchTeams(): Promise<NormalizedTeam[]> {
    // NBA CDN scoreboard provides teams dynamically; static 30 teams come from i18n-teams.ts
    return [];
  }

  async fetchPlayers(): Promise<NormalizedPlayer[]> {
    return [];
  }

  async fetchGames(_fromDate: string, _toDate: string): Promise<NormalizedGame[]> {
    const data = await this.get<any>("/static/json/liveData/scoreboard/todaysScoreboard_00.json");
    const sb = data?.scoreboard;
    if (!sb?.games) return [];
    const gameDate = sb.gameDate;
    return sb.games.map((g: any) => {
      const state: "pre" | "in" | "final" = g.gameStatus === 3 ? "final" : g.gameStatus === 2 ? "in" : "pre";
      return {
        externalId: g.gameId,
        season: Number(String(gameDate).slice(0, 4)) + (Number(String(gameDate).slice(5, 7)) >= 10 ? 1 : 0),
        seasonType: 2,
        gameDate,
        startTime: g.gameTimeUTC,
        homeAbbr: g.homeTeam.teamTricode,
        awayAbbr: g.awayTeam.teamTricode,
        state,
        status: state === "final" ? "final" : state === "in" ? "live" : "scheduled",
        statusDetail: g.gameStatusText,
        period: g.period || 0,
        clock: g.gameClock || "",
        homeScore: g.homeTeam.score ?? 0,
        awayScore: g.awayTeam.score ?? 0,
        homeRecord: `${g.homeTeam.wins}-${g.homeTeam.losses}`,
        awayRecord: `${g.awayTeam.wins}-${g.awayTeam.losses}`,
        linescores: {
          home: (g.homeTeam.periods || []).map((p: any) => p.score),
          away: (g.awayTeam.periods || []).map((p: any) => p.score),
        },
      };
    });
  }

  async fetchGameDetail(gameExternalId: string): Promise<{ game?: Partial<NormalizedGame>; box: NormalizedPlayerGameStat[] }> {
    const [boxJson, pbpJson] = await Promise.all([
      this.get<any>(`/static/json/liveData/boxscore/boxscore_${gameExternalId}.json`),
      this.get<any>(`/static/json/liveData/playbyplay/playbyplay_${gameExternalId}.json`).catch(() => null),
    ]);
    const g = boxJson?.game;
    if (!g) return { box: [] };

    const mapSide = (side: any): NormalizedPlayerGameStat[] =>
      (side?.players || []).map((p: any) => {
        const s = p.statistics || {};
        return {
          gameExternalId,
          playerExternalId: String(p.personId),
          teamAbbr: side.teamTricode,
          starter: p.starter === "1",
          dnp: p.played !== "1",
          dnpReason: p.notPlayingReason || undefined,
          minutes: parseIsoMins(s.minutes),
          pts: s.points ?? 0,
          reb: s.reboundsTotal ?? 0,
          oreb: s.reboundsOffensive ?? 0,
          dreb: s.reboundsDefensive ?? 0,
          ast: s.assists ?? 0,
          stl: s.steals ?? 0,
          blk: s.blocks ?? 0,
          tov: s.turnovers ?? 0,
          pf: s.foulsPersonal ?? 0,
          fgm: s.fieldGoalsMade ?? 0,
          fga: s.fieldGoalsAttempted ?? 0,
          fg3m: s.threePointersMade ?? 0,
          fg3a: s.threePointersAttempted ?? 0,
          ftm: s.freeThrowsMade ?? 0,
          fta: s.freeThrowsAttempted ?? 0,
          plusMinus: s.plusMinusPoints ?? 0,
        };
      });

    const plays = (pbpJson?.game?.actions || []).map((a: any, i: number) => ({
      seq: a.orderNumber ?? i + 1,
      id: String(a.actionNumber ?? i + 1),
      period: a.period,
      clock: a.clock,
      type: a.actionType,
      text: a.description,
      scoring: Boolean(a.shotResult === "Made" || a.actionType === "freethrow"),
      away_score: Number(a.scoreAway || 0),
      home_score: Number(a.scoreHome || 0),
      wallclock: a.timeActual,
    }));

    return {
      game: {
        plays,
        meta: {
          venue: g.arena ? { name: g.arena.arenaName, city: g.arena.arenaCity, state: g.arena.arenaState } : undefined,
          attendance: g.attendance || undefined,
          officials: (g.officials || []).map((o: any) => ({ name: o.name, position: o.assignment })),
        },
      },
      box: [...mapSide(g.awayTeam), ...mapSide(g.homeTeam)],
    };
  }
}
