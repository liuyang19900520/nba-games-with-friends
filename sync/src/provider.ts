export interface NormalizedTeam {
  externalId: string;
  abbr: string;
  venue?: { name: string; city?: string; state?: string; capacity?: number };
  coaches?: { id?: string; name: string; role?: string; experience?: number }[];
  standing?: Record<string, any>;
  recordSplits?: Record<string, any>;
}

export interface NormalizedPlayer {
  externalId: string;
  teamAbbr?: string;
  name: string;
  nameZh?: string;
  firstName?: string;
  lastName?: string;
  shortName?: string;
  position?: string;
  jersey?: string;
  headshotUrl?: string;
  salary?: number;
  isActive: boolean;
  injuryStatus?: string;
  injury?: Record<string, any>;
  bio?: Record<string, any>;
  contracts?: { season: number; salary: number; team_abbr?: string }[];
}

export interface NormalizedGame {
  externalId: string;
  season: number;
  seasonType: number;
  gameDate: string;       // YYYY-MM-DD (US/Eastern)
  startTime: string;      // ISO UTC
  homeAbbr: string;
  awayAbbr: string;
  state: "pre" | "in" | "final";
  status: "scheduled" | "live" | "final" | "postponed" | "canceled";
  statusDetail?: string;
  period?: number;
  clock?: string;
  homeScore?: number;
  awayScore?: number;
  homeRecord?: string;
  awayRecord?: string;
  linescores?: { home: number[]; away: number[] };
  leaders?: Record<string, any>;
  teamStats?: any[];
  plays?: any[];
  winProbability?: any[];
  meta?: Record<string, any>;
}

export interface NormalizedPlayerGameStat {
  gameExternalId: string;
  playerExternalId: string;
  teamAbbr: string;
  starter: boolean;
  dnp: boolean;
  dnpReason?: string;
  minutes: number;
  pts: number; reb: number; oreb: number; dreb: number;
  ast: number; stl: number; blk: number; tov: number; pf: number;
  fgm: number; fga: number; fg3m: number; fg3a: number; ftm: number; fta: number;
  plusMinus: number;
}

export interface DataProvider {
  readonly name: string;
  fetchTeams(): Promise<NormalizedTeam[]>;
  fetchPlayers(): Promise<NormalizedPlayer[]>;
  fetchGames(fromDate: string, toDate: string): Promise<NormalizedGame[]>;
  fetchGameDetail(gameExternalId: string): Promise<{
    game?: Partial<NormalizedGame>;
    box: NormalizedPlayerGameStat[];
  }>;
}
