// Official-schedule ESPN public JSON provider (scoreboard, summary box scores, team rosters & salaries).
import type { DataProvider, NormalizedGame, NormalizedPlayer, NormalizedPlayerGameStat, NormalizedTeam } from "../provider.ts";

const BASE = "https://site.api.espn.com/apis/site/v2/sports/basketball/nba";
const HEADERS = { "User-Agent": "Mozilla/5.0", Accept: "application/json" };

const ABBR_MAP: Record<string, string> = {
  GS: "GSW", NO: "NOP", NY: "NYK", SA: "SAS", UTAH: "UTA", WSH: "WAS",
};
const normAbbr = (a?: string) => {
  const u = String(a || "").toUpperCase();
  return ABBR_MAP[u] || u;
};

function dateRange(from: string, to: string): string[] {
  const out: string[] = [];
  const d = new Date(`${from}T00:00:00Z`);
  const end = new Date(`${to}T00:00:00Z`);
  while (d <= end && out.length < 15) {
    out.push(d.toISOString().slice(0, 10));
    d.setUTCDate(d.getUTCDate() + 1);
  }
  return out;
}

const toInt = (v: any) => {
  if (v == null || v === "" || v === "--") return 0;
  const n = parseInt(String(v).replace("+", ""), 10);
  return Number.isFinite(n) ? n : 0;
};

const parsePair = (v: any): [number, number] => {
  const parts = String(v || "").split("-");
  return [toInt(parts[0]), toInt(parts[1])];
};

async function fetchJson(url: string): Promise<any> {
  const res = await fetch(url, { headers: HEADERS, signal: AbortSignal.timeout(15000) });
  if (!res.ok) throw new Error(`ESPN ${url} -> HTTP ${res.status}`);
  return res.json();
}

export class EspnProvider implements DataProvider {
  readonly name = "espn";
  private discoveredPlayers = new Map<string, NormalizedPlayer>();

  async fetchTeams(): Promise<NormalizedTeam[]> {
    const data = await fetchJson(`${BASE}/teams`);
    const list = data?.sports?.[0]?.leagues?.[0]?.teams || [];
    return list.map(({ team: t }: any) => ({
      externalId: String(t.id),
      abbr: normAbbr(t.abbreviation),
    }));
  }

  async fetchPlayers(): Promise<NormalizedPlayer[]> {
    return Array.from(this.discoveredPlayers.values());
  }

  async fetchRosterForTeams(espnTeamIds: string[]): Promise<NormalizedPlayer[]> {
    const out: NormalizedPlayer[] = [];
    for (const tid of espnTeamIds) {
      const data = await fetchJson(`${BASE}/teams/${tid}/roster`);
      const teamAbbr = normAbbr(data?.team?.abbreviation);
      for (const a of data?.athletes || []) {
        const extId = String(a.id);
        const p: NormalizedPlayer = {
          externalId: extId,
          teamAbbr,
          name: String(a.fullName || a.displayName || "").trim(),
          firstName: a.firstName || undefined,
          lastName: a.lastName || undefined,
          shortName: a.shortName || undefined,
          position: a.position?.abbreviation || undefined,
          jersey: a.jersey ? String(a.jersey) : undefined,
          headshotUrl: a.headshot?.href || undefined,
          salary: a.contract?.salary ? Number(a.contract.salary) : undefined,
          isActive: true,
        };
        this.discoveredPlayers.set(extId, p);
        out.push(p);
      }
    }
    return out;
  }

  async fetchGames(fromDate: string, toDate: string): Promise<NormalizedGame[]> {
    const out: NormalizedGame[] = [];
    for (const d of dateRange(fromDate, toDate)) {
      const ymd = d.replace(/-/g, "");
      const data = await fetchJson(`${BASE}/scoreboard?dates=${ymd}&limit=100`);
      for (const ev of data?.events || []) {
        const comp = ev.competitions?.[0];
        if (!comp) continue;
        const h = comp.competitors?.find((c: any) => c.homeAway === "home");
        const a = comp.competitors?.find((c: any) => c.homeAway === "away");
        if (!h || !a) continue;
        const rawState = ev.status?.type?.state;
        const state: "pre" | "in" | "final" = rawState === "post" ? "final" : rawState === "in" ? "in" : "pre";
        const status: NormalizedGame["status"] = state === "final" ? "final" : state === "in" ? "live" : "scheduled";
        out.push({
          externalId: String(ev.id),
          season: Number(ev.season?.year) || 2027,
          seasonType: Number(ev.season?.type) || 2,
          gameDate: d,
          startTime: ev.date || `${d}T00:00:00Z`,
          homeAbbr: normAbbr(h.team?.abbreviation),
          awayAbbr: normAbbr(a.team?.abbreviation),
          state,
          status,
          statusDetail: ev.status?.type?.shortDetail || ev.status?.type?.description || undefined,
          period: Number(ev.status?.period) || 0,
          clock: ev.status?.displayClock || undefined,
          homeScore: state === "pre" ? 0 : toInt(h.score),
          awayScore: state === "pre" ? 0 : toInt(a.score),
          homeRecord: h.records?.[0]?.summary || undefined,
          awayRecord: a.records?.[0]?.summary || undefined,
          meta: { espn_event_id: String(ev.id) },
        });
      }
    }
    return out;
  }

  async fetchGameDetail(gameExternalId: string): Promise<{ game?: Partial<NormalizedGame>; box: NormalizedPlayerGameStat[] }> {
    const data = await fetchJson(`${BASE}/summary?event=${gameExternalId}`);
    const comp = data?.header?.competitions?.[0];
    const rawState = comp?.status?.type?.state;
    const state: "pre" | "in" | "final" | undefined = rawState === "post" ? "final" : rawState === "in" ? "in" : rawState === "pre" ? "pre" : undefined;
    const h = comp?.competitors?.find((c: any) => c.homeAway === "home");
    const a = comp?.competitors?.find((c: any) => c.homeAway === "away");

    const box: NormalizedPlayerGameStat[] = [];
    for (const tb of data?.boxscore?.players || []) {
      const teamAbbr = normAbbr(tb.team?.abbreviation);
      const statsBlock = tb.statistics?.[0];
      const keys: string[] = statsBlock?.keys || [];
      for (const ath of statsBlock?.athletes || []) {
        const p = ath.athlete;
        if (!p?.id) continue;
        const extId = String(p.id);
        this.discoveredPlayers.set(extId, {
          externalId: extId,
          teamAbbr,
          name: String(p.displayName || "").trim(),
          shortName: p.shortName || undefined,
          position: p.position?.abbreviation || undefined,
          jersey: p.jersey ? String(p.jersey) : undefined,
          headshotUrl: p.headshot?.href || undefined,
          isActive: true,
        });
        const vals: Record<string, any> = Object.fromEntries(keys.map((k, i) => [k, ath.stats?.[i]]));
        const [fgm, fga] = parsePair(vals["fieldGoalsMade-fieldGoalsAttempted"]);
        const [fg3m, fg3a] = parsePair(vals["threePointFieldGoalsMade-threePointFieldGoalsAttempted"]);
        const [ftm, fta] = parsePair(vals["freeThrowsMade-freeThrowsAttempted"]);
        box.push({
          gameExternalId,
          playerExternalId: extId,
          teamAbbr,
          starter: !!ath.starter,
          dnp: !!ath.didNotPlay,
          dnpReason: ath.didNotPlay ? (ath.reason || undefined) : undefined,
          minutes: ath.didNotPlay ? 0 : toInt(vals.minutes),
          pts: ath.didNotPlay ? 0 : toInt(vals.points),
          reb: ath.didNotPlay ? 0 : toInt(vals.rebounds),
          oreb: ath.didNotPlay ? 0 : toInt(vals.offensiveRebounds),
          dreb: ath.didNotPlay ? 0 : toInt(vals.defensiveRebounds),
          ast: ath.didNotPlay ? 0 : toInt(vals.assists),
          stl: ath.didNotPlay ? 0 : toInt(vals.steals),
          blk: ath.didNotPlay ? 0 : toInt(vals.blocks),
          tov: ath.didNotPlay ? 0 : toInt(vals.turnovers),
          pf: ath.didNotPlay ? 0 : toInt(vals.fouls),
          fgm: ath.didNotPlay ? 0 : fgm,
          fga: ath.didNotPlay ? 0 : fga,
          fg3m: ath.didNotPlay ? 0 : fg3m,
          fg3a: ath.didNotPlay ? 0 : fg3a,
          ftm: ath.didNotPlay ? 0 : ftm,
          fta: ath.didNotPlay ? 0 : fta,
          plusMinus: ath.didNotPlay ? 0 : toInt(vals.plusMinus),
        });
      }
    }

    return {
      game: comp ? {
        state,
        status: state === "final" ? "final" : state === "in" ? "live" : "scheduled",
        statusDetail: comp.status?.type?.shortDetail || undefined,
        period: Number(comp.status?.period) || 0,
        clock: comp.status?.displayClock || undefined,
        homeScore: state === "pre" ? 0 : toInt(h?.score),
        awayScore: state === "pre" ? 0 : toInt(a?.score),
        linescores: {
          home: (h?.linescores || []).map((x: any) => toInt(x.displayValue)),
          away: (a?.linescores || []).map((x: any) => toInt(x.displayValue)),
        },
      } : undefined,
      box,
    };
  }
}
