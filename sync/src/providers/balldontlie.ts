import type { DataProvider, NormalizedGame, NormalizedPlayer, NormalizedPlayerGameStat, NormalizedTeam } from "../provider.ts";

const BASE = "https://api.balldontlie.io/v1";

export class BallDontLieProvider implements DataProvider {
  readonly name = "balldontlie";
  private apiKey: string;

  constructor(apiKey = process.env.BALLDONTLIE_API_KEY || "") {
    if (!apiKey) throw new Error("BALLDONTLIE_API_KEY is required for BallDontLieProvider");
    this.apiKey = apiKey;
  }

  private async get<T>(path: string): Promise<T> {
    const res = await fetch(`${BASE}${path}`, {
      headers: { Authorization: this.apiKey, Accept: "application/json" },
    });
    if (!res.ok) throw new Error(`BallDontLie ${path} -> HTTP ${res.status}`);
    return (await res.json()) as T;
  }

  async fetchTeams(): Promise<NormalizedTeam[]> {
    const { data } = await this.get<{ data: any[] }>("/teams");
    return data
      .filter((t) => t.id <= 30)
      .map((t) => ({
        externalId: String(t.id),
        abbr: t.abbreviation,
      }));
  }

  async fetchPlayers(): Promise<NormalizedPlayer[]> {
    const out: NormalizedPlayer[] = [];
    let cursor: number | undefined;
    for (let page = 0; page < 10; page++) {
      const qs = cursor ? `?per_page=100&cursor=${cursor}` : "?per_page=100";
      const res = await this.get<{ data: any[]; meta?: { next_cursor?: number } }>(`/players${qs}`);
      for (const p of res.data) {
        out.push({
          externalId: String(p.id),
          teamAbbr: p.team?.abbreviation,
          name: `${p.first_name} ${p.last_name}`,
          firstName: p.first_name,
          lastName: p.last_name,
          shortName: `${p.first_name?.[0] || ""}. ${p.last_name}`,
          position: p.position || undefined,
          jersey: p.jersey_number || undefined,
          isActive: Boolean(p.team),
          bio: {
            height: p.height || null,
            weight: p.weight ? `${p.weight} lbs` : null,
            college: p.college || null,
            draft: p.draft_year
              ? { year: p.draft_year, round: p.draft_round, pick: p.draft_number }
              : null,
          },
        });
      }
      cursor = res.meta?.next_cursor;
      if (!cursor) break;
    }
    return out;
  }

  async fetchGames(fromDate: string, toDate: string): Promise<NormalizedGame[]> {
    const out: NormalizedGame[] = [];
    let cursor: number | undefined;
    for (let page = 0; page < 10; page++) {
      const qs = `?start_date=${fromDate}&end_date=${toDate}&per_page=100${cursor ? `&cursor=${cursor}` : ""}`;
      const res = await this.get<{ data: any[]; meta?: { next_cursor?: number } }>(`/games${qs}`);
      for (const g of res.data) {
        const st = String(g.status || "").toLowerCase();
        const state: "pre" | "in" | "final" = st === "final" ? "final" : g.period > 0 ? "in" : "pre";
        out.push({
          externalId: String(g.id),
          season: Number(g.season) + 1, // BDL uses start year (2026 -> 2027)
          seasonType: g.postseason ? 3 : 2,
          gameDate: String(g.date).slice(0, 10),
          startTime: g.datetime || `${String(g.date).slice(0, 10)}T23:00:00Z`,
          homeAbbr: g.home_team.abbreviation,
          awayAbbr: g.visitor_team.abbreviation,
          state,
          status: state === "final" ? "final" : state === "in" ? "live" : "scheduled",
          statusDetail: g.status,
          period: g.period || 0,
          clock: g.time || "",
          homeScore: g.home_team_score ?? 0,
          awayScore: g.visitor_team_score ?? 0,
        });
      }
      cursor = res.meta?.next_cursor;
      if (!cursor) break;
    }
    return out;
  }

  async fetchGameDetail(gameExternalId: string): Promise<{ box: NormalizedPlayerGameStat[] }> {
    const res = await this.get<{ data: any[] }>(`/stats?game_ids[]=${gameExternalId}&per_page=100`);
    const box: NormalizedPlayerGameStat[] = res.data.map((s) => ({
      gameExternalId,
      playerExternalId: String(s.player.id),
      teamAbbr: s.team.abbreviation,
      starter: false,
      dnp: !s.min || s.min === "00" || s.min === "0",
      minutes: parseInt(String(s.min || "0"), 10) || 0,
      pts: s.pts ?? 0,
      reb: s.reb ?? 0,
      oreb: s.oreb ?? 0,
      dreb: s.dreb ?? 0,
      ast: s.ast ?? 0,
      stl: s.stl ?? 0,
      blk: s.blk ?? 0,
      tov: s.turnover ?? 0,
      pf: s.pf ?? 0,
      fgm: s.fgm ?? 0,
      fga: s.fga ?? 0,
      fg3m: s.fg3m ?? 0,
      fg3a: s.fg3a ?? 0,
      ftm: s.ftm ?? 0,
      fta: s.fta ?? 0,
      plusMinus: 0,
    }));
    return { box };
  }
}
