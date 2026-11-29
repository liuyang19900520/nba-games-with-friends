import type { DataProvider, NormalizedGame, NormalizedPlayer, NormalizedPlayerGameStat, NormalizedTeam } from "../provider.ts";
import { NBA_TEAMS } from "../i18n-teams.ts";

function addDaysStr(base: Date, days: number): string {
  const d = new Date(base);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

const SEED_PLAYERS: Array<{
  id: string; abbr: string; name: string; nameZh: string; first: string; last: string;
  pos: string; jersey: string; salary: number; injury?: { status: string; type: string; detail: string; returnDate?: string };
}> = [
  { id: "p1", abbr: "LAL", name: "LeBron James", nameZh: "勒布朗·詹姆斯", first: "LeBron", last: "James", pos: "SF", jersey: "23", salary: 48728845 },
  { id: "p2", abbr: "LAL", name: "Anthony Davis", nameZh: "安东尼·戴维斯", first: "Anthony", last: "Davis", pos: "C", jersey: "3", salary: 43219440 },
  { id: "p3", abbr: "LAL", name: "Austin Reaves", nameZh: "奥斯汀·里夫斯", first: "Austin", last: "Reaves", pos: "SG", jersey: "15", salary: 12976362 },
  { id: "p4", abbr: "LAL", name: "D'Angelo Russell", nameZh: "丹吉洛·拉塞尔", first: "D'Angelo", last: "Russell", pos: "PG", jersey: "1", salary: 18692307 },
  { id: "p5", abbr: "LAL", name: "Rui Hachimura", nameZh: "八村垒", first: "Rui", last: "Hachimura", pos: "PF", jersey: "28", salary: 17000000 },
  { id: "p6", abbr: "BOS", name: "Jayson Tatum", nameZh: "杰森·塔图姆", first: "Jayson", last: "Tatum", pos: "SF", jersey: "0", salary: 34848340 },
  { id: "p7", abbr: "BOS", name: "Jaylen Brown", nameZh: "杰伦·布朗", first: "Jaylen", last: "Brown", pos: "SG", jersey: "7", salary: 49205800 },
  { id: "p8", abbr: "BOS", name: "Derrick White", nameZh: "德里克·怀特", first: "Derrick", last: "White", pos: "PG", jersey: "9", salary: 20071429 },
  { id: "p9", abbr: "BOS", name: "Kristaps Porzingis", nameZh: "克里斯塔普斯·波尔津吉斯", first: "Kristaps", last: "Porzingis", pos: "C", jersey: "8", salary: 29268293, injury: { status: "Day-To-Day", type: "Ankle", detail: "Left ankle sprain", returnDate: "2026-12-01" } },
  { id: "p10", abbr: "BOS", name: "Jrue Holiday", nameZh: "朱·霍勒迪", first: "Jrue", last: "Holiday", pos: "PG", jersey: "4", salary: 30000000 },
  { id: "p11", abbr: "GSW", name: "Stephen Curry", nameZh: "斯蒂芬·库里", first: "Stephen", last: "Curry", pos: "PG", jersey: "30", salary: 55761216 },
  { id: "p12", abbr: "GSW", name: "Draymond Green", nameZh: "德雷蒙德·格林", first: "Draymond", last: "Green", pos: "PF", jersey: "23", salary: 24107143 },
  { id: "p13", abbr: "GSW", name: "Andrew Wiggins", nameZh: "安德鲁·威金斯", first: "Andrew", last: "Wiggins", pos: "SF", jersey: "22", salary: 26276786 },
  { id: "p14", abbr: "OKC", name: "Shai Gilgeous-Alexander", nameZh: "谢伊·吉尔杰斯-亚历山大", first: "Shai", last: "Gilgeous-Alexander", pos: "PG", jersey: "2", salary: 35859950 },
  { id: "p15", abbr: "OKC", name: "Jalen Williams", nameZh: "杰伦·威廉姆斯", first: "Jalen", last: "Williams", pos: "SF", jersey: "8", salary: 4775760 },
  { id: "p16", abbr: "OKC", name: "Chet Holmgren", nameZh: "切特·霍姆格伦", first: "Chet", last: "Holmgren", pos: "C", jersey: "7", salary: 10880640, injury: { status: "Out", type: "Hip", detail: "Right iliac wing fracture", returnDate: "2027-01-15" } },
  { id: "p17", abbr: "DEN", name: "Nikola Jokic", nameZh: "尼古拉·约基奇", first: "Nikola", last: "Jokic", pos: "C", jersey: "15", salary: 51415938 },
  { id: "p18", abbr: "DEN", name: "Jamal Murray", nameZh: "贾马尔·穆雷", first: "Jamal", last: "Murray", pos: "PG", jersey: "27", salary: 36016200 },
  { id: "p19", abbr: "SAS", name: "Victor Wembanyama", nameZh: "维克托·文班亚马", first: "Victor", last: "Wembanyama", pos: "C", jersey: "1", salary: 12768960 },
  { id: "p20", abbr: "DAL", name: "Luka Doncic", nameZh: "卢卡·东契奇", first: "Luka", last: "Doncic", pos: "PG", jersey: "77", salary: 43031940 },
  { id: "p21", abbr: "DAL", name: "Kyrie Irving", nameZh: "凯里·欧文", first: "Kyrie", last: "Irving", pos: "SG", jersey: "11", salary: 41000000 },
  { id: "p22", abbr: "MIL", name: "Giannis Antetokounmpo", nameZh: "扬尼斯·阿德托昆博", first: "Giannis", last: "Antetokounmpo", pos: "PF", jersey: "34", salary: 48787676 },
  { id: "p23", abbr: "NYK", name: "Jalen Brunson", nameZh: "杰伦·布伦森", first: "Jalen", last: "Brunson", pos: "PG", jersey: "11", salary: 24960001 },
  { id: "p24", abbr: "CLE", name: "Donovan Mitchell", nameZh: "多诺万·米切尔", first: "Donovan", last: "Mitchell", pos: "SG", jersey: "45", salary: 35410310 },
  { id: "p25", abbr: "MIN", name: "Anthony Edwards", nameZh: "安东尼·爱德华兹", first: "Anthony", last: "Edwards", pos: "SG", jersey: "5", salary: 42176400 },
  { id: "p26", abbr: "PHX", name: "Kevin Durant", nameZh: "凯文·杜兰特", first: "Kevin", last: "Durant", pos: "PF", jersey: "35", salary: 51179021 },
];

export class SeedProvider implements DataProvider {
  readonly name = "seed";

  async fetchTeams(): Promise<NormalizedTeam[]> {
    const east = NBA_TEAMS.filter((t) => t.conference === "East");
    const west = NBA_TEAMS.filter((t) => t.conference === "West");
    const makeStanding = (idx: number, conf: "East" | "West") => {
      const wins = Math.max(4, 16 - idx);
      const losses = 18 - wins;
      return {
        conf_rank: idx + 1,
        seed: idx + 1,
        wins,
        losses,
        win_pct: +(wins / (wins + losses)).toFixed(3),
        games_behind: +(idx * 0.5).toFixed(1),
        home: `${Math.ceil(wins / 2)}-${Math.floor(losses / 2)}`,
        away: `${Math.floor(wins / 2)}-${Math.ceil(losses / 2)}`,
        conf: `${Math.max(1, wins - 3)}-${Math.max(1, losses - 2)}`,
        div: `${Math.max(1, Math.floor(wins / 3))}-${Math.max(0, Math.floor(losses / 3))}`,
        last10: `${Math.min(10, wins)}-${10 - Math.min(10, wins)}`,
        streak: idx < 5 ? `W${5 - idx}` : `L${(idx % 3) + 1}`,
        ppg: +(118.5 - idx * 0.6).toFixed(1),
        opp_ppg: +(109.2 + idx * 0.5).toFixed(1),
        diff: +(9.3 - idx * 1.1).toFixed(1),
        summary: `#${idx + 1} in ${conf}ern Conference`,
      };
    };

    return NBA_TEAMS.map((t) => {
      const idx = (t.conference === "East" ? east : west).findIndex((x) => x.abbr === t.abbr);
      const st = makeStanding(idx, t.conference);
      return {
        externalId: t.abbr,
        abbr: t.abbr,
        venue: { name: `${t.short_name} Arena`, city: t.location, capacity: 19500 },
        coaches: [{ id: `c-${t.abbr}`, name: `${t.short_name} Head Coach`, role: "Head Coach", experience: 4 }],
        standing: st,
        recordSplits: {
          overall: { wins: st.wins, losses: st.losses, avgPointsFor: st.ppg, avgPointsAgainst: st.opp_ppg, differential: st.diff, playoffSeed: st.seed },
          home: { wins: Math.ceil(st.wins / 2), losses: Math.floor(st.losses / 2) },
          road: { wins: Math.floor(st.wins / 2), losses: Math.ceil(st.losses / 2) },
        },
      };
    });
  }

  async fetchPlayers(): Promise<NormalizedPlayer[]> {
    return SEED_PLAYERS.map((p, idx) => ({
      externalId: p.id,
      teamAbbr: p.abbr,
      name: p.name,
      nameZh: p.nameZh,
      firstName: p.first,
      lastName: p.last,
      shortName: `${p.first[0]}. ${p.last}`,
      position: p.pos,
      jersey: p.jersey,
      salary: p.salary,
      isActive: true,
      injuryStatus: p.injury?.status,
      injury: p.injury
        ? {
            status: p.injury.status,
            type: p.injury.type,
            detail: p.injury.detail,
            return_date: p.injury.returnDate,
            date: new Date().toISOString().slice(0, 10),
          }
        : undefined,
      bio: {
        height_in: 76 + (idx % 10),
        height: `${Math.floor((76 + (idx % 10)) / 12)}' ${(76 + (idx % 10)) % 12}"`,
        weight_lb: 205 + (idx % 5) * 12,
        weight: `${205 + (idx % 5) * 12} lbs`,
        age: 23 + (idx % 14),
        birth_date: `${1988 + (idx % 14)}-03-15`,
        birth_place: "USA",
        college: idx % 3 === 0 ? "Duke" : idx % 3 === 1 ? "Kentucky" : "Kansas",
        draft: { year: 2016 + (idx % 8), round: 1, pick: (idx % 15) + 1, team: p.abbr, display: `${2016 + (idx % 8)}: Rd 1, Pk ${(idx % 15) + 1} (${p.abbr})` },
        experience: 2 + (idx % 12),
        debut_year: 2016 + (idx % 8),
      },
      contracts: [
        { season: 2027, salary: p.salary, team_abbr: p.abbr },
        { season: 2026, salary: Math.round(p.salary * 0.93), team_abbr: p.abbr },
      ],
    }));
  }

  async fetchGames(_fromDate: string, _toDate: string): Promise<NormalizedGame[]> {
    const now = new Date();
    const yesterday = addDaysStr(now, -1);
    const today = addDaysStr(now, 0);
    const tomorrow = addDaysStr(now, 1);

    return [
      {
        externalId: "g-final-1",
        season: 2027,
        seasonType: 2,
        gameDate: yesterday,
        startTime: `${yesterday}T23:30:00Z`,
        homeAbbr: "LAL",
        awayAbbr: "BOS",
        state: "final",
        status: "final",
        statusDetail: "Final",
        period: 4,
        clock: "0.0",
        homeScore: 118,
        awayScore: 114,
        homeRecord: "12-6",
        awayRecord: "14-4",
        linescores: { home: [28, 31, 29, 30], away: [30, 26, 28, 30] },
        leaders: {
          home: { pts: { player_id: 1, player_name: "LeBron James", name_zh: "勒布朗·詹姆斯", value: "32" } },
          away: { pts: { player_id: 6, player_name: "Jayson Tatum", name_zh: "杰森·塔图姆", value: "30" } },
        },
        teamStats: [
          { home_away: "away", stats: { fieldGoalPct: "47.2", threePointPct: "36.8", totalRebounds: "42", assists: "25", turnovers: "11", fastBreakPoints: "14", pointsInPaint: "44" } },
          { home_away: "home", stats: { fieldGoalPct: "50.6", threePointPct: "39.4", totalRebounds: "46", assists: "28", turnovers: "9", fastBreakPoints: "18", pointsInPaint: "52" } },
        ],
        plays: [
          { seq: 1, id: "pl1", period: 1, clock: "11:42", type: "Jump Shot", text: "LeBron James makes 25-foot three point jumper", team_abbr: "LAL", scoring: true, away_score: 0, home_score: 3 },
          { seq: 2, id: "pl2", period: 4, clock: "00:18", type: "Driving Layup", text: "Anthony Davis makes driving layup", team_abbr: "LAL", scoring: true, away_score: 114, home_score: 118 },
        ],
        winProbability: [
          { seq: 1, home_win_pct: 52.0, tie_pct: 0 },
          { seq: 2, home_win_pct: 64.5, tie_pct: 0 },
          { seq: 3, home_win_pct: 96.8, tie_pct: 0 },
        ],
        meta: {
          venue: { name: "Crypto.com Arena", city: "Los Angeles", state: "CA" },
          attendance: 18997,
          broadcasts: [{ type: "TV", market: "National", station: "ESPN" }],
          officials: [{ name: "Scott Foster", position: "Crew Chief" }],
          odds: [{ provider: "Consensus", details: "BOS -2.5", spread: -2.5, over_under: 229.5 }],
          season_series: [{ summary: "LAL leads series 1-0" }],
        },
      },
      {
        externalId: "g-live-1",
        season: 2027,
        seasonType: 2,
        gameDate: today,
        startTime: `${today}T23:00:00Z`,
        homeAbbr: "GSW",
        awayAbbr: "OKC",
        state: "in",
        status: "live",
        statusDetail: "Q3 04:18",
        period: 3,
        clock: "04:18",
        homeScore: 84,
        awayScore: 86,
        homeRecord: "11-7",
        awayRecord: "15-3",
        linescores: { home: [27, 29, 28], away: [29, 27, 30] },
        leaders: {
          home: { pts: { player_id: 11, player_name: "Stephen Curry", name_zh: "斯蒂芬·库里", value: "26" } },
          away: { pts: { player_id: 14, player_name: "Shai Gilgeous-Alexander", name_zh: "谢伊·吉尔杰斯-亚历山大", value: "29" } },
        },
      },
      {
        externalId: "g-pre-1",
        season: 2027,
        seasonType: 2,
        gameDate: tomorrow,
        startTime: `${tomorrow}T01:00:00Z`,
        homeAbbr: "DEN",
        awayAbbr: "DAL",
        state: "pre",
        status: "scheduled",
        statusDetail: "Scheduled",
        period: 0,
        homeScore: 0,
        awayScore: 0,
        homeRecord: "12-6",
        awayRecord: "11-7",
        meta: {
          venue: { name: "Ball Arena", city: "Denver", state: "CO" },
          odds: [{ provider: "Consensus", details: "DEN -3.5", spread: -3.5, over_under: 234.5 }],
        },
      },
      {
        externalId: "g-pre-2",
        season: 2027,
        seasonType: 2,
        gameDate: tomorrow,
        startTime: `${tomorrow}T02:30:00Z`,
        homeAbbr: "SAS",
        awayAbbr: "MIN",
        state: "pre",
        status: "scheduled",
        statusDetail: "Scheduled",
        period: 0,
        homeScore: 0,
        awayScore: 0,
        homeRecord: "10-8",
        awayRecord: "11-7",
      },
    ];
  }

  async fetchGameDetail(gameExternalId: string): Promise<{ box: NormalizedPlayerGameStat[] }> {
    if (gameExternalId === "g-final-1") {
      return {
        box: [
          { gameExternalId, playerExternalId: "p1", teamAbbr: "LAL", starter: true, dnp: false, minutes: 36, pts: 32, reb: 8, oreb: 1, dreb: 7, ast: 10, stl: 1, blk: 1, tov: 3, pf: 2, fgm: 12, fga: 21, fg3m: 4, fg3a: 8, ftm: 4, fta: 5, plusMinus: 9 },
          { gameExternalId, playerExternalId: "p2", teamAbbr: "LAL", starter: true, dnp: false, minutes: 37, pts: 28, reb: 14, oreb: 4, dreb: 10, ast: 3, stl: 1, blk: 3, tov: 2, pf: 3, fgm: 11, fga: 19, fg3m: 1, fg3a: 2, ftm: 5, fta: 6, plusMinus: 7 },
          { gameExternalId, playerExternalId: "p3", teamAbbr: "LAL", starter: true, dnp: false, minutes: 32, pts: 18, reb: 4, oreb: 1, dreb: 3, ast: 6, stl: 1, blk: 0, tov: 1, pf: 2, fgm: 6, fga: 12, fg3m: 3, fg3a: 6, ftm: 3, fta: 3, plusMinus: 5 },
          { gameExternalId, playerExternalId: "p6", teamAbbr: "BOS", starter: true, dnp: false, minutes: 38, pts: 30, reb: 9, oreb: 2, dreb: 7, ast: 5, stl: 1, blk: 1, tov: 2, pf: 2, fgm: 10, fga: 22, fg3m: 4, fg3a: 10, ftm: 6, fta: 7, plusMinus: -4 },
          { gameExternalId, playerExternalId: "p7", teamAbbr: "BOS", starter: true, dnp: false, minutes: 35, pts: 25, reb: 5, oreb: 1, dreb: 4, ast: 4, stl: 2, blk: 0, tov: 3, pf: 3, fgm: 10, fga: 20, fg3m: 2, fg3a: 6, ftm: 3, fta: 4, plusMinus: -3 },
          { gameExternalId, playerExternalId: "p9", teamAbbr: "BOS", starter: false, dnp: true, dnpReason: "Injury/Illness - Left Ankle", minutes: 0, pts: 0, reb: 0, oreb: 0, dreb: 0, ast: 0, stl: 0, blk: 0, tov: 0, pf: 0, fgm: 0, fga: 0, fg3m: 0, fg3a: 0, ftm: 0, fta: 0, plusMinus: 0 },
        ],
      };
    }
    if (gameExternalId === "g-live-1") {
      return {
        box: [
          { gameExternalId, playerExternalId: "p11", teamAbbr: "GSW", starter: true, dnp: false, minutes: 26, pts: 26, reb: 4, oreb: 0, dreb: 4, ast: 6, stl: 1, blk: 0, tov: 2, pf: 1, fgm: 9, fga: 17, fg3m: 6, fg3a: 11, ftm: 2, fta: 2, plusMinus: -1 },
          { gameExternalId, playerExternalId: "p14", teamAbbr: "OKC", starter: true, dnp: false, minutes: 27, pts: 29, reb: 5, oreb: 1, dreb: 4, ast: 5, stl: 2, blk: 1, tov: 1, pf: 2, fgm: 10, fga: 18, fg3m: 2, fg3a: 4, ftm: 7, fta: 7, plusMinus: 3 },
        ],
      };
    }
    return { box: [] };
  }
}
