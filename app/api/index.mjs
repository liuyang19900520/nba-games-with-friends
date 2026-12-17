import{createRequire}from'module';const require=createRequire(import.meta.url);

// api/handlers.ts
import { createHash, createHmac, timingSafeEqual } from "node:crypto";

// api/db.ts
import pg from "pg";
pg.types.setTypeParser(1082, (v) => v);
pg.types.setTypeParser(20, (v) => Number(v));
pg.types.setTypeParser(1700, (v) => Number(v));
var pool;
function db() {
  if (!pool) {
    const raw = process.env.DATABASE_URL ?? "";
    const useSsl = /sslmode=require|supabase/.test(raw);
    const connectionString = useSsl ? raw.replace(/([?&])sslmode=[^&]*(&?)/, (_, p1, p2) => p2 ? p1 : "").replace(/[?&]$/, "") : raw;
    pool = new pg.Pool({
      connectionString,
      max: 1,
      idleTimeoutMillis: 1e4,
      connectionTimeoutMillis: 3e3,
      statement_timeout: 5e3,
      query_timeout: 6e3,
      ssl: useSsl ? { rejectUnauthorized: false } : void 0
    });
  }
  return pool;
}
var q = async (sql, params = []) => (await db().query(sql, params)).rows;

// api/i18n.ts
var SEASON_TYPES = {
  "1": { en: "Preseason", zh: "\u5B63\u524D\u8D5B" },
  "2": { en: "Regular Season", zh: "\u5E38\u89C4\u8D5B" },
  "3": { en: "Postseason", zh: "\u5B63\u540E\u8D5B" },
  "5": { en: "Play-In", zh: "\u9644\u52A0\u8D5B" }
};
var INJURY_ZH = {
  Out: "\u7F3A\u9635",
  "Day-To-Day": "\u6BCF\u65E5\u89C2\u5BDF",
  Questionable: "\u51FA\u6218\u6210\u7591",
  Doubtful: "\u5927\u6982\u7387\u7F3A\u9635",
  Probable: "\u5927\u6982\u7387\u51FA\u6218",
  Suspension: "\u7981\u8D5B",
  "Injured Reserve": "\u4F24\u75C5\u540D\u5355",
  Active: "\u53EF\u51FA\u6218"
};
var STATUS_ZH = { scheduled: "\u672A\u5F00\u59CB", live: "\u8FDB\u884C\u4E2D", final: "\u5DF2\u7ED3\u675F", postponed: "\u5EF6\u671F", canceled: "\u53D6\u6D88" };
var STAT_LABELS = {
  gp: { en: "Games Played", zh: "\u51FA\u573A", abbr: "GP" },
  gs: { en: "Games Started", zh: "\u9996\u53D1", abbr: "GS" },
  min: { en: "Minutes", zh: "\u4E0A\u573A\u65F6\u95F4", abbr: "MIN" },
  pts: { en: "Points", zh: "\u5F97\u5206", abbr: "PTS" },
  reb: { en: "Rebounds", zh: "\u7BEE\u677F", abbr: "REB" },
  oreb: { en: "Offensive Rebounds", zh: "\u524D\u573A\u7BEE\u677F", abbr: "OREB" },
  dreb: { en: "Defensive Rebounds", zh: "\u540E\u573A\u7BEE\u677F", abbr: "DREB" },
  ast: { en: "Assists", zh: "\u52A9\u653B", abbr: "AST" },
  stl: { en: "Steals", zh: "\u62A2\u65AD", abbr: "STL" },
  blk: { en: "Blocks", zh: "\u76D6\u5E3D", abbr: "BLK" },
  tov: { en: "Turnovers", zh: "\u5931\u8BEF", abbr: "TO" },
  pf: { en: "Fouls", zh: "\u72AF\u89C4", abbr: "PF" },
  fgm: { en: "Field Goals Made", zh: "\u6295\u7BEE\u547D\u4E2D", abbr: "FGM" },
  fga: { en: "Field Goals Attempted", zh: "\u6295\u7BEE\u51FA\u624B", abbr: "FGA" },
  fg3m: { en: "3-Pointers Made", zh: "\u573A\u5747\u4E09\u5206\u547D\u4E2D", abbr: "3PM" },
  fg3a: { en: "3-Pointers Attempted", zh: "\u4E09\u5206\u51FA\u624B", abbr: "3PA" },
  ftm: { en: "Free Throws Made", zh: "\u7F5A\u7403\u547D\u4E2D", abbr: "FTM" },
  fta: { en: "Free Throws Attempted", zh: "\u7F5A\u7403\u51FA\u624B", abbr: "FTA" },
  fg_pct: { en: "Field Goal %", zh: "\u6295\u7BEE\u547D\u4E2D\u7387", abbr: "FG%" },
  fg3_pct: { en: "3-Point %", zh: "\u4E09\u5206\u547D\u4E2D\u7387", abbr: "3P%" },
  ft_pct: { en: "Free Throw %", zh: "\u7F5A\u7403\u547D\u4E2D\u7387", abbr: "FT%" },
  ts_pct: { en: "True Shooting %", zh: "\u771F\u5B9E\u547D\u4E2D\u7387", abbr: "TS%" },
  efg_pct: { en: "Effective FG %", zh: "\u6709\u6548\u547D\u4E2D\u7387", abbr: "eFG%" },
  pts_total: { en: "Total Points", zh: "\u603B\u5F97\u5206", abbr: "PTS" },
  reb_total: { en: "Total Rebounds", zh: "\u603B\u7BEE\u677F", abbr: "REB" },
  ast_total: { en: "Total Assists", zh: "\u603B\u52A9\u653B", abbr: "AST" },
  stl_total: { en: "Total Steals", zh: "\u603B\u62A2\u65AD", abbr: "STL" },
  blk_total: { en: "Total Blocks", zh: "\u603B\u76D6\u5E3D", abbr: "BLK" },
  fg3m_total: { en: "Total 3-Pointers Made", zh: "\u4E09\u5206\u603B\u547D\u4E2D\u6570", abbr: "3PM" },
  dd2: { en: "Double-Doubles", zh: "\u4E24\u53CC", abbr: "DD2" },
  td3: { en: "Triple-Doubles", zh: "\u4E09\u53CC", abbr: "TD3" },
  per: { en: "Player Efficiency Rating", zh: "PER\u6548\u7387\u503C", abbr: "PER" },
  nba_rating: { en: "NBA Rating", zh: "NBA\u8BC4\u5206", abbr: "RAT" },
  usage_rate: { en: "Usage Rate", zh: "\u7403\u6743\u4F7F\u7528\u7387", abbr: "USG%" },
  vorp: { en: "Value Over Replacement", zh: "VORP", abbr: "VORP" },
  ast_to: { en: "Assist/Turnover", zh: "\u52A9\u653B\u5931\u8BEF\u6BD4", abbr: "AST/TO" },
  stl_to: { en: "Steal/Turnover", zh: "\u62A2\u65AD\u5931\u8BEF\u6BD4", abbr: "STL/TO" },
  reb_rate: { en: "Rebound Rate", zh: "\u7BEE\u677F\u7387", abbr: "REB%" },
  pts_per_poss: { en: "Points per Possession", zh: "\u6BCF\u56DE\u5408\u5F97\u5206", abbr: "PPP" },
  plus_minus: { en: "Plus/Minus", zh: "\u6B63\u8D1F\u503C", abbr: "+/-" },
  fast_break_pts: { en: "Fast Break Points", zh: "\u5FEB\u653B\u5F97\u5206", abbr: "FBP" },
  pts_in_paint: { en: "Points in Paint", zh: "\u5185\u7EBF\u5F97\u5206", abbr: "PIP" },
  turnover_pts: { en: "Points off Turnovers", zh: "\u5229\u7528\u5931\u8BEF\u5F97\u5206", abbr: "POT" },
  largest_lead: { en: "Largest Lead", zh: "\u6700\u5927\u9886\u5148", abbr: "LL" }
};
var LEADER_CATS = [
  { key: "pts", col: "pts", type: "basic", kind: "per_game" },
  { key: "reb", col: "reb", type: "basic", kind: "per_game" },
  { key: "oreb", col: "oreb", type: "basic", kind: "per_game" },
  { key: "dreb", col: "dreb", type: "basic", kind: "per_game" },
  { key: "ast", col: "ast", type: "basic", kind: "per_game" },
  { key: "stl", col: "stl", type: "basic", kind: "per_game" },
  { key: "blk", col: "blk", type: "basic", kind: "per_game" },
  { key: "tov", col: "tov", type: "basic", kind: "per_game" },
  { key: "pf", col: "pf", type: "basic", kind: "per_game" },
  { key: "min", col: "min", type: "basic", kind: "per_game" },
  { key: "fg_pct", col: "fg_pct", type: "basic", kind: "pct", attempts: "fga >= 3" },
  { key: "fgm", col: "fgm", type: "basic", kind: "per_game" },
  { key: "fg3m_total", col: "fg3m_total", type: "basic", kind: "total" },
  { key: "fg3m", col: "fg3m", type: "basic", kind: "per_game" },
  { key: "fg3_pct", col: "fg3_pct", type: "basic", kind: "pct", attempts: "fg3a >= 1" },
  { key: "ft_pct", col: "ft_pct", type: "basic", kind: "pct", attempts: "fta >= 1" },
  { key: "ftm", col: "ftm", type: "basic", kind: "per_game" },
  { key: "dd2", col: "dd2", type: "basic", kind: "total" },
  { key: "td3", col: "td3", type: "basic", kind: "total" },
  { key: "pts_total", col: "pts_total", type: "basic", kind: "total" },
  { key: "per", col: "per", type: "advanced", kind: "per_game" },
  { key: "ts_pct", col: "ts_pct", type: "advanced", kind: "pct", attempts: "fga >= 3" },
  { key: "efg_pct", col: "efg_pct", type: "advanced", kind: "pct", attempts: "fga >= 3" },
  { key: "nba_rating", col: "nba_rating", type: "advanced", kind: "per_game" },
  { key: "usage_rate", col: "usage_rate", type: "advanced", kind: "per_game" },
  { key: "vorp", col: "vorp", type: "advanced", kind: "total" },
  { key: "ast_to", col: "ast_to", type: "advanced", kind: "per_game" },
  { key: "stl_to", col: "stl_to", type: "advanced", kind: "per_game" },
  { key: "reb_rate", col: "reb_rate", type: "advanced", kind: "per_game" },
  { key: "pts_per_poss", col: "pts_per_poss", type: "advanced", kind: "per_game" },
  { key: "plus_minus", col: "plus_minus", type: "advanced", kind: "per_game" }
];
var BASIC_AVG = ["gp", "gs", "min", "pts", "reb", "oreb", "dreb", "ast", "stl", "blk", "tov", "pf", "fgm", "fga", "fg3m", "fg3a", "ftm", "fta", "fg_pct", "fg3_pct", "ft_pct", "pts_total", "reb_total", "ast_total", "stl_total", "blk_total", "fg3m_total", "dd2", "td3"];
var ADV = ["per", "ts_pct", "efg_pct", "nba_rating", "usage_rate", "vorp", "ast_to", "stl_to", "reb_rate", "pts_per_poss", "plus_minus"];

// sync/src/db.ts
import { Pool } from "pg";
var url = process.env.DATABASE_URL || "postgres://postgres@127.0.0.1:5434/postgres";
var pool2 = new Pool({
  connectionString: url,
  max: 2,
  connectionTimeoutMillis: 1e4,
  idleTimeoutMillis: 3e4,
  ssl: /sslmode=require|supabase/.test(url) ? { rejectUnauthorized: false } : void 0
});
async function query(sql, params = []) {
  const res = await pool2.query(sql, params);
  return res.rows;
}
async function upsert(table, pk, row) {
  const cols = Object.keys(row);
  const vals = cols.map((c) => {
    const v = row[c];
    return v !== null && typeof v === "object" && !(v instanceof Date) ? JSON.stringify(v) : v;
  });
  const placeholders = cols.map((_, i) => `$${i + 1}`).join(", ");
  const updates = cols.filter((c) => !pk.includes(c)).map((c) => `${c} = EXCLUDED.${c}`).join(", ");
  const conflict = pk.join(", ");
  const sql = updates ? `INSERT INTO public.${table} (${cols.join(", ")}) VALUES (${placeholders}) ON CONFLICT (${conflict}) DO UPDATE SET ${updates}` : `INSERT INTO public.${table} (${cols.join(", ")}) VALUES (${placeholders}) ON CONFLICT (${conflict}) DO NOTHING`;
  await pool2.query(sql, vals);
}

// sync/src/i18n-teams.ts
var NBA_TEAMS = [
  { id: 1, abbr: "ATL", name: "Atlanta Hawks", name_zh: "\u4E9A\u7279\u5170\u5927\u8001\u9E70", short_name: "Hawks", short_name_zh: "\u8001\u9E70", location: "Atlanta", conference: "East", division: "Southeast", division_zh: "\u4E1C\u5357\u8D5B\u533A", color: "#E03A3E", alt_color: "#C1D32F" },
  { id: 2, abbr: "BOS", name: "Boston Celtics", name_zh: "\u6CE2\u58EB\u987F\u51EF\u5C14\u7279\u4EBA", short_name: "Celtics", short_name_zh: "\u51EF\u5C14\u7279\u4EBA", location: "Boston", conference: "East", division: "Atlantic", division_zh: "\u5927\u897F\u6D0B\u8D5B\u533A", color: "#007A33", alt_color: "#BA9653" },
  { id: 3, abbr: "BKN", name: "Brooklyn Nets", name_zh: "\u5E03\u9C81\u514B\u6797\u7BEE\u7F51", short_name: "Nets", short_name_zh: "\u7BEE\u7F51", location: "Brooklyn", conference: "East", division: "Atlantic", division_zh: "\u5927\u897F\u6D0B\u8D5B\u533A", color: "#000000", alt_color: "#FFFFFF" },
  { id: 4, abbr: "CHA", name: "Charlotte Hornets", name_zh: "\u590F\u6D1B\u7279\u9EC4\u8702", short_name: "Hornets", short_name_zh: "\u9EC4\u8702", location: "Charlotte", conference: "East", division: "Southeast", division_zh: "\u4E1C\u5357\u8D5B\u533A", color: "#1D1160", alt_color: "#00788C" },
  { id: 5, abbr: "CHI", name: "Chicago Bulls", name_zh: "\u829D\u52A0\u54E5\u516C\u725B", short_name: "Bulls", short_name_zh: "\u516C\u725B", location: "Chicago", conference: "East", division: "Central", division_zh: "\u4E2D\u90E8\u8D5B\u533A", color: "#CE1141", alt_color: "#000000" },
  { id: 6, abbr: "CLE", name: "Cleveland Cavaliers", name_zh: "\u514B\u5229\u592B\u5170\u9A91\u58EB", short_name: "Cavaliers", short_name_zh: "\u9A91\u58EB", location: "Cleveland", conference: "East", division: "Central", division_zh: "\u4E2D\u90E8\u8D5B\u533A", color: "#860038", alt_color: "#FDBB30" },
  { id: 7, abbr: "DAL", name: "Dallas Mavericks", name_zh: "\u8FBE\u62C9\u65AF\u72EC\u884C\u4FA0", short_name: "Mavericks", short_name_zh: "\u72EC\u884C\u4FA0", location: "Dallas", conference: "West", division: "Southwest", division_zh: "\u897F\u5357\u8D5B\u533A", color: "#00538C", alt_color: "#B8C4CA" },
  { id: 8, abbr: "DEN", name: "Denver Nuggets", name_zh: "\u4E39\u4F5B\u6398\u91D1", short_name: "Nuggets", short_name_zh: "\u6398\u91D1", location: "Denver", conference: "West", division: "Northwest", division_zh: "\u897F\u5317\u8D5B\u533A", color: "#0E2240", alt_color: "#FEC524" },
  { id: 9, abbr: "DET", name: "Detroit Pistons", name_zh: "\u5E95\u7279\u5F8B\u6D3B\u585E", short_name: "Pistons", short_name_zh: "\u6D3B\u585E", location: "Detroit", conference: "East", division: "Central", division_zh: "\u4E2D\u90E8\u8D5B\u533A", color: "#C8102E", alt_color: "#1D42BA" },
  { id: 10, abbr: "GSW", name: "Golden State Warriors", name_zh: "\u91D1\u5DDE\u52C7\u58EB", short_name: "Warriors", short_name_zh: "\u52C7\u58EB", location: "Golden State", conference: "West", division: "Pacific", division_zh: "\u592A\u5E73\u6D0B\u8D5B\u533A", color: "#1D428A", alt_color: "#FFC72C" },
  { id: 11, abbr: "HOU", name: "Houston Rockets", name_zh: "\u4F11\u65AF\u987F\u706B\u7BAD", short_name: "Rockets", short_name_zh: "\u706B\u7BAD", location: "Houston", conference: "West", division: "Southwest", division_zh: "\u897F\u5357\u8D5B\u533A", color: "#CE1141", alt_color: "#C4CED4" },
  { id: 12, abbr: "IND", name: "Indiana Pacers", name_zh: "\u5370\u7B2C\u5B89\u7EB3\u6B65\u884C\u8005", short_name: "Pacers", short_name_zh: "\u6B65\u884C\u8005", location: "Indiana", conference: "East", division: "Central", division_zh: "\u4E2D\u90E8\u8D5B\u533A", color: "#002D62", alt_color: "#FDBB30" },
  { id: 13, abbr: "LAC", name: "LA Clippers", name_zh: "\u6D1B\u6749\u77F6\u5FEB\u8239", short_name: "Clippers", short_name_zh: "\u5FEB\u8239", location: "Los Angeles", conference: "West", division: "Pacific", division_zh: "\u592A\u5E73\u6D0B\u8D5B\u533A", color: "#C8102E", alt_color: "#1D428A" },
  { id: 14, abbr: "LAL", name: "Los Angeles Lakers", name_zh: "\u6D1B\u6749\u77F6\u6E56\u4EBA", short_name: "Lakers", short_name_zh: "\u6E56\u4EBA", location: "Los Angeles", conference: "West", division: "Pacific", division_zh: "\u592A\u5E73\u6D0B\u8D5B\u533A", color: "#552583", alt_color: "#FDB927" },
  { id: 15, abbr: "MEM", name: "Memphis Grizzlies", name_zh: "\u5B5F\u83F2\u65AF\u7070\u718A", short_name: "Grizzlies", short_name_zh: "\u7070\u718A", location: "Memphis", conference: "West", division: "Southwest", division_zh: "\u897F\u5357\u8D5B\u533A", color: "#5D76A9", alt_color: "#12173F" },
  { id: 16, abbr: "MIA", name: "Miami Heat", name_zh: "\u8FC8\u963F\u5BC6\u70ED\u706B", short_name: "Heat", short_name_zh: "\u70ED\u706B", location: "Miami", conference: "East", division: "Southeast", division_zh: "\u4E1C\u5357\u8D5B\u533A", color: "#98002E", alt_color: "#F9A01B" },
  { id: 17, abbr: "MIL", name: "Milwaukee Bucks", name_zh: "\u5BC6\u5C14\u6C83\u57FA\u96C4\u9E7F", short_name: "Bucks", short_name_zh: "\u96C4\u9E7F", location: "Milwaukee", conference: "East", division: "Central", division_zh: "\u4E2D\u90E8\u8D5B\u533A", color: "#00471B", alt_color: "#EEE1C6" },
  { id: 18, abbr: "MIN", name: "Minnesota Timberwolves", name_zh: "\u660E\u5C3C\u82CF\u8FBE\u68EE\u6797\u72FC", short_name: "Timberwolves", short_name_zh: "\u68EE\u6797\u72FC", location: "Minnesota", conference: "West", division: "Northwest", division_zh: "\u897F\u5317\u8D5B\u533A", color: "#0C2340", alt_color: "#236192" },
  { id: 19, abbr: "NOP", name: "New Orleans Pelicans", name_zh: "\u65B0\u5965\u5C14\u826F\u9E48\u9E55", short_name: "Pelicans", short_name_zh: "\u9E48\u9E55", location: "New Orleans", conference: "West", division: "Southwest", division_zh: "\u897F\u5357\u8D5B\u533A", color: "#0C2340", alt_color: "#C8102E" },
  { id: 20, abbr: "NYK", name: "New York Knicks", name_zh: "\u7EBD\u7EA6\u5C3C\u514B\u65AF", short_name: "Knicks", short_name_zh: "\u5C3C\u514B\u65AF", location: "New York", conference: "East", division: "Atlantic", division_zh: "\u5927\u897F\u6D0B\u8D5B\u533A", color: "#006BB6", alt_color: "#F58426" },
  { id: 21, abbr: "OKC", name: "Oklahoma City Thunder", name_zh: "\u4FC4\u514B\u62C9\u8377\u9A6C\u57CE\u96F7\u9706", short_name: "Thunder", short_name_zh: "\u96F7\u9706", location: "Oklahoma City", conference: "West", division: "Northwest", division_zh: "\u897F\u5317\u8D5B\u533A", color: "#007AC1", alt_color: "#EF3B24" },
  { id: 22, abbr: "ORL", name: "Orlando Magic", name_zh: "\u5965\u5170\u591A\u9B54\u672F", short_name: "Magic", short_name_zh: "\u9B54\u672F", location: "Orlando", conference: "East", division: "Southeast", division_zh: "\u4E1C\u5357\u8D5B\u533A", color: "#0077C0", alt_color: "#C4CED4" },
  { id: 23, abbr: "PHI", name: "Philadelphia 76ers", name_zh: "\u8D39\u57CE76\u4EBA", short_name: "76ers", short_name_zh: "76\u4EBA", location: "Philadelphia", conference: "East", division: "Atlantic", division_zh: "\u5927\u897F\u6D0B\u8D5B\u533A", color: "#006BB6", alt_color: "#ED174C" },
  { id: 24, abbr: "PHX", name: "Phoenix Suns", name_zh: "\u83F2\u5C3C\u514B\u65AF\u592A\u9633", short_name: "Suns", short_name_zh: "\u592A\u9633", location: "Phoenix", conference: "West", division: "Pacific", division_zh: "\u592A\u5E73\u6D0B\u8D5B\u533A", color: "#1D1160", alt_color: "#E56020" },
  { id: 25, abbr: "POR", name: "Portland Trail Blazers", name_zh: "\u6CE2\u7279\u5170\u5F00\u62D3\u8005", short_name: "Trail Blazers", short_name_zh: "\u5F00\u62D3\u8005", location: "Portland", conference: "West", division: "Northwest", division_zh: "\u897F\u5317\u8D5B\u533A", color: "#E03A3E", alt_color: "#000000" },
  { id: 26, abbr: "SAC", name: "Sacramento Kings", name_zh: "\u8428\u514B\u62C9\u95E8\u6258\u56FD\u738B", short_name: "Kings", short_name_zh: "\u56FD\u738B", location: "Sacramento", conference: "West", division: "Pacific", division_zh: "\u592A\u5E73\u6D0B\u8D5B\u533A", color: "#5A2D81", alt_color: "#63727A" },
  { id: 27, abbr: "SAS", name: "San Antonio Spurs", name_zh: "\u5723\u5B89\u4E1C\u5C3C\u5965\u9A6C\u523A", short_name: "Spurs", short_name_zh: "\u9A6C\u523A", location: "San Antonio", conference: "West", division: "Southwest", division_zh: "\u897F\u5357\u8D5B\u533A", color: "#000000", alt_color: "#C4CED4" },
  { id: 28, abbr: "TOR", name: "Toronto Raptors", name_zh: "\u591A\u4F26\u591A\u731B\u9F99", short_name: "Raptors", short_name_zh: "\u731B\u9F99", location: "Toronto", conference: "East", division: "Atlantic", division_zh: "\u5927\u897F\u6D0B\u8D5B\u533A", color: "#CE1141", alt_color: "#000000" },
  { id: 29, abbr: "UTA", name: "Utah Jazz", name_zh: "\u72B9\u4ED6\u7235\u58EB", short_name: "Jazz", short_name_zh: "\u7235\u58EB", location: "Utah", conference: "West", division: "Northwest", division_zh: "\u897F\u5317\u8D5B\u533A", color: "#002B5C", alt_color: "#F9A01B" },
  { id: 30, abbr: "WAS", name: "Washington Wizards", name_zh: "\u534E\u76DB\u987F\u5947\u624D", short_name: "Wizards", short_name_zh: "\u5947\u624D", location: "Washington", conference: "East", division: "Southeast", division_zh: "\u4E1C\u5357\u8D5B\u533A", color: "#002B5C", alt_color: "#E31837" }
];
var ABBR_ALIAS = {
  GS: "GSW",
  NO: "NOP",
  NY: "NYK",
  SA: "SAS",
  UTAH: "UTA",
  WSH: "WAS",
  PHO: "PHX",
  BRK: "BKN",
  CHO: "CHA"
};
function findTeamByAbbr(abbr) {
  const norm = ABBR_ALIAS[abbr.toUpperCase()] || abbr.toUpperCase();
  return NBA_TEAMS.find((t) => t.abbr === norm);
}
var POSITION_ZH = {
  PG: "\u63A7\u7403\u540E\u536B",
  SG: "\u5F97\u5206\u540E\u536B",
  SF: "\u5C0F\u524D\u950B",
  PF: "\u5927\u524D\u950B",
  C: "\u4E2D\u950B",
  G: "\u540E\u536B",
  F: "\u524D\u950B",
  "G-F": "\u950B\u536B\u6447\u6446",
  "F-G": "\u950B\u536B\u6447\u6446",
  "F-C": "\u950B\u7EBF/\u4E2D\u950B",
  "C-F": "\u950B\u7EBF/\u4E2D\u950B"
};
function posGroup(pos) {
  const p = (pos || "").toUpperCase();
  if (p.includes("C")) return "C";
  if (p.includes("F")) return "F";
  if (p.includes("G")) return "G";
  return null;
}
var INJURY_STATUS_ZH = {
  Out: "\u7F3A\u9635",
  "Day-To-Day": "\u6BCF\u65E5\u89C2\u5BDF",
  Questionable: "\u51FA\u6218\u6210\u7591",
  Doubtful: "\u5927\u6982\u7387\u7F3A\u9635",
  Probable: "\u5927\u6982\u7387\u51FA\u6218",
  Suspension: "\u7981\u8D5B"
};

// sync/src/providers/seed.ts
function addDaysStr(base, days) {
  const d = new Date(base);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
var SEED_PLAYERS = [
  { id: "p1", abbr: "LAL", name: "LeBron James", nameZh: "\u52D2\u5E03\u6717\xB7\u8A79\u59C6\u65AF", first: "LeBron", last: "James", pos: "SF", jersey: "23", salary: 48728845 },
  { id: "p2", abbr: "LAL", name: "Anthony Davis", nameZh: "\u5B89\u4E1C\u5C3C\xB7\u6234\u7EF4\u65AF", first: "Anthony", last: "Davis", pos: "C", jersey: "3", salary: 43219440 },
  { id: "p3", abbr: "LAL", name: "Austin Reaves", nameZh: "\u5965\u65AF\u6C40\xB7\u91CC\u592B\u65AF", first: "Austin", last: "Reaves", pos: "SG", jersey: "15", salary: 12976362 },
  { id: "p4", abbr: "LAL", name: "D'Angelo Russell", nameZh: "\u4E39\u5409\u6D1B\xB7\u62C9\u585E\u5C14", first: "D'Angelo", last: "Russell", pos: "PG", jersey: "1", salary: 18692307 },
  { id: "p5", abbr: "LAL", name: "Rui Hachimura", nameZh: "\u516B\u6751\u5792", first: "Rui", last: "Hachimura", pos: "PF", jersey: "28", salary: 17e6 },
  { id: "p6", abbr: "BOS", name: "Jayson Tatum", nameZh: "\u6770\u68EE\xB7\u5854\u56FE\u59C6", first: "Jayson", last: "Tatum", pos: "SF", jersey: "0", salary: 34848340 },
  { id: "p7", abbr: "BOS", name: "Jaylen Brown", nameZh: "\u6770\u4F26\xB7\u5E03\u6717", first: "Jaylen", last: "Brown", pos: "SG", jersey: "7", salary: 49205800 },
  { id: "p8", abbr: "BOS", name: "Derrick White", nameZh: "\u5FB7\u91CC\u514B\xB7\u6000\u7279", first: "Derrick", last: "White", pos: "PG", jersey: "9", salary: 20071429 },
  { id: "p9", abbr: "BOS", name: "Kristaps Porzingis", nameZh: "\u514B\u91CC\u65AF\u5854\u666E\u65AF\xB7\u6CE2\u5C14\u6D25\u5409\u65AF", first: "Kristaps", last: "Porzingis", pos: "C", jersey: "8", salary: 29268293, injury: { status: "Day-To-Day", type: "Ankle", detail: "Left ankle sprain", returnDate: "2026-12-01" } },
  { id: "p10", abbr: "BOS", name: "Jrue Holiday", nameZh: "\u6731\xB7\u970D\u52D2\u8FEA", first: "Jrue", last: "Holiday", pos: "PG", jersey: "4", salary: 3e7 },
  { id: "p11", abbr: "GSW", name: "Stephen Curry", nameZh: "\u65AF\u8482\u82AC\xB7\u5E93\u91CC", first: "Stephen", last: "Curry", pos: "PG", jersey: "30", salary: 55761216 },
  { id: "p12", abbr: "GSW", name: "Draymond Green", nameZh: "\u5FB7\u96F7\u8499\u5FB7\xB7\u683C\u6797", first: "Draymond", last: "Green", pos: "PF", jersey: "23", salary: 24107143 },
  { id: "p13", abbr: "GSW", name: "Andrew Wiggins", nameZh: "\u5B89\u5FB7\u9C81\xB7\u5A01\u91D1\u65AF", first: "Andrew", last: "Wiggins", pos: "SF", jersey: "22", salary: 26276786 },
  { id: "p14", abbr: "OKC", name: "Shai Gilgeous-Alexander", nameZh: "\u8C22\u4F0A\xB7\u5409\u5C14\u6770\u65AF-\u4E9A\u5386\u5C71\u5927", first: "Shai", last: "Gilgeous-Alexander", pos: "PG", jersey: "2", salary: 35859950 },
  { id: "p15", abbr: "OKC", name: "Jalen Williams", nameZh: "\u6770\u4F26\xB7\u5A01\u5EC9\u59C6\u65AF", first: "Jalen", last: "Williams", pos: "SF", jersey: "8", salary: 4775760 },
  { id: "p16", abbr: "OKC", name: "Chet Holmgren", nameZh: "\u5207\u7279\xB7\u970D\u59C6\u683C\u4F26", first: "Chet", last: "Holmgren", pos: "C", jersey: "7", salary: 10880640, injury: { status: "Out", type: "Hip", detail: "Right iliac wing fracture", returnDate: "2027-01-15" } },
  { id: "p17", abbr: "DEN", name: "Nikola Jokic", nameZh: "\u5C3C\u53E4\u62C9\xB7\u7EA6\u57FA\u5947", first: "Nikola", last: "Jokic", pos: "C", jersey: "15", salary: 51415938 },
  { id: "p18", abbr: "DEN", name: "Jamal Murray", nameZh: "\u8D3E\u9A6C\u5C14\xB7\u7A46\u96F7", first: "Jamal", last: "Murray", pos: "PG", jersey: "27", salary: 36016200 },
  { id: "p19", abbr: "SAS", name: "Victor Wembanyama", nameZh: "\u7EF4\u514B\u6258\xB7\u6587\u73ED\u4E9A\u9A6C", first: "Victor", last: "Wembanyama", pos: "C", jersey: "1", salary: 12768960 },
  { id: "p20", abbr: "DAL", name: "Luka Doncic", nameZh: "\u5362\u5361\xB7\u4E1C\u5951\u5947", first: "Luka", last: "Doncic", pos: "PG", jersey: "77", salary: 43031940 },
  { id: "p21", abbr: "DAL", name: "Kyrie Irving", nameZh: "\u51EF\u91CC\xB7\u6B27\u6587", first: "Kyrie", last: "Irving", pos: "SG", jersey: "11", salary: 41e6 },
  { id: "p22", abbr: "MIL", name: "Giannis Antetokounmpo", nameZh: "\u626C\u5C3C\u65AF\xB7\u963F\u5FB7\u6258\u6606\u535A", first: "Giannis", last: "Antetokounmpo", pos: "PF", jersey: "34", salary: 48787676 },
  { id: "p23", abbr: "NYK", name: "Jalen Brunson", nameZh: "\u6770\u4F26\xB7\u5E03\u4F26\u68EE", first: "Jalen", last: "Brunson", pos: "PG", jersey: "11", salary: 24960001 },
  { id: "p24", abbr: "CLE", name: "Donovan Mitchell", nameZh: "\u591A\u8BFA\u4E07\xB7\u7C73\u5207\u5C14", first: "Donovan", last: "Mitchell", pos: "SG", jersey: "45", salary: 35410310 },
  { id: "p25", abbr: "MIN", name: "Anthony Edwards", nameZh: "\u5B89\u4E1C\u5C3C\xB7\u7231\u5FB7\u534E\u5179", first: "Anthony", last: "Edwards", pos: "SG", jersey: "5", salary: 42176400 },
  { id: "p26", abbr: "PHX", name: "Kevin Durant", nameZh: "\u51EF\u6587\xB7\u675C\u5170\u7279", first: "Kevin", last: "Durant", pos: "PF", jersey: "35", salary: 51179021 }
];
var SeedProvider = class {
  name = "seed";
  async fetchTeams() {
    const east = NBA_TEAMS.filter((t) => t.conference === "East");
    const west = NBA_TEAMS.filter((t) => t.conference === "West");
    const makeStanding = (idx, conf) => {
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
        streak: idx < 5 ? `W${5 - idx}` : `L${idx % 3 + 1}`,
        ppg: +(118.5 - idx * 0.6).toFixed(1),
        opp_ppg: +(109.2 + idx * 0.5).toFixed(1),
        diff: +(9.3 - idx * 1.1).toFixed(1),
        summary: `#${idx + 1} in ${conf}ern Conference`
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
          road: { wins: Math.floor(st.wins / 2), losses: Math.ceil(st.losses / 2) }
        }
      };
    });
  }
  async fetchPlayers() {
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
      injury: p.injury ? {
        status: p.injury.status,
        type: p.injury.type,
        detail: p.injury.detail,
        return_date: p.injury.returnDate,
        date: (/* @__PURE__ */ new Date()).toISOString().slice(0, 10)
      } : void 0,
      bio: {
        height_in: 76 + idx % 10,
        height: `${Math.floor((76 + idx % 10) / 12)}' ${(76 + idx % 10) % 12}"`,
        weight_lb: 205 + idx % 5 * 12,
        weight: `${205 + idx % 5 * 12} lbs`,
        age: 23 + idx % 14,
        birth_date: `${1988 + idx % 14}-03-15`,
        birth_place: "USA",
        college: idx % 3 === 0 ? "Duke" : idx % 3 === 1 ? "Kentucky" : "Kansas",
        draft: { year: 2016 + idx % 8, round: 1, pick: idx % 15 + 1, team: p.abbr, display: `${2016 + idx % 8}: Rd 1, Pk ${idx % 15 + 1} (${p.abbr})` },
        experience: 2 + idx % 12,
        debut_year: 2016 + idx % 8
      },
      contracts: [
        { season: 2027, salary: p.salary, team_abbr: p.abbr },
        { season: 2026, salary: Math.round(p.salary * 0.93), team_abbr: p.abbr }
      ]
    }));
  }
  async fetchGames(_fromDate, _toDate) {
    const now = /* @__PURE__ */ new Date();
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
          home: { pts: { player_id: 1, player_name: "LeBron James", name_zh: "\u52D2\u5E03\u6717\xB7\u8A79\u59C6\u65AF", value: "32" } },
          away: { pts: { player_id: 6, player_name: "Jayson Tatum", name_zh: "\u6770\u68EE\xB7\u5854\u56FE\u59C6", value: "30" } }
        },
        teamStats: [
          { home_away: "away", stats: { fieldGoalPct: "47.2", threePointPct: "36.8", totalRebounds: "42", assists: "25", turnovers: "11", fastBreakPoints: "14", pointsInPaint: "44" } },
          { home_away: "home", stats: { fieldGoalPct: "50.6", threePointPct: "39.4", totalRebounds: "46", assists: "28", turnovers: "9", fastBreakPoints: "18", pointsInPaint: "52" } }
        ],
        plays: [
          { seq: 1, id: "pl1", period: 1, clock: "11:42", type: "Jump Shot", text: "LeBron James makes 25-foot three point jumper", team_abbr: "LAL", scoring: true, away_score: 0, home_score: 3 },
          { seq: 2, id: "pl2", period: 4, clock: "00:18", type: "Driving Layup", text: "Anthony Davis makes driving layup", team_abbr: "LAL", scoring: true, away_score: 114, home_score: 118 }
        ],
        winProbability: [
          { seq: 1, home_win_pct: 52, tie_pct: 0 },
          { seq: 2, home_win_pct: 64.5, tie_pct: 0 },
          { seq: 3, home_win_pct: 96.8, tie_pct: 0 }
        ],
        meta: {
          venue: { name: "Crypto.com Arena", city: "Los Angeles", state: "CA" },
          attendance: 18997,
          broadcasts: [{ type: "TV", market: "National", station: "ESPN" }],
          officials: [{ name: "Scott Foster", position: "Crew Chief" }],
          odds: [{ provider: "Consensus", details: "BOS -2.5", spread: -2.5, over_under: 229.5 }],
          season_series: [{ summary: "LAL leads series 1-0" }]
        }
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
          home: { pts: { player_id: 11, player_name: "Stephen Curry", name_zh: "\u65AF\u8482\u82AC\xB7\u5E93\u91CC", value: "26" } },
          away: { pts: { player_id: 14, player_name: "Shai Gilgeous-Alexander", name_zh: "\u8C22\u4F0A\xB7\u5409\u5C14\u6770\u65AF-\u4E9A\u5386\u5C71\u5927", value: "29" } }
        }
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
          odds: [{ provider: "Consensus", details: "DEN -3.5", spread: -3.5, over_under: 234.5 }]
        }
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
        awayRecord: "11-7"
      }
    ];
  }
  async fetchGameDetail(gameExternalId) {
    if (gameExternalId === "g-final-1") {
      return {
        box: [
          { gameExternalId, playerExternalId: "p1", teamAbbr: "LAL", starter: true, dnp: false, minutes: 36, pts: 32, reb: 8, oreb: 1, dreb: 7, ast: 10, stl: 1, blk: 1, tov: 3, pf: 2, fgm: 12, fga: 21, fg3m: 4, fg3a: 8, ftm: 4, fta: 5, plusMinus: 9 },
          { gameExternalId, playerExternalId: "p2", teamAbbr: "LAL", starter: true, dnp: false, minutes: 37, pts: 28, reb: 14, oreb: 4, dreb: 10, ast: 3, stl: 1, blk: 3, tov: 2, pf: 3, fgm: 11, fga: 19, fg3m: 1, fg3a: 2, ftm: 5, fta: 6, plusMinus: 7 },
          { gameExternalId, playerExternalId: "p3", teamAbbr: "LAL", starter: true, dnp: false, minutes: 32, pts: 18, reb: 4, oreb: 1, dreb: 3, ast: 6, stl: 1, blk: 0, tov: 1, pf: 2, fgm: 6, fga: 12, fg3m: 3, fg3a: 6, ftm: 3, fta: 3, plusMinus: 5 },
          { gameExternalId, playerExternalId: "p6", teamAbbr: "BOS", starter: true, dnp: false, minutes: 38, pts: 30, reb: 9, oreb: 2, dreb: 7, ast: 5, stl: 1, blk: 1, tov: 2, pf: 2, fgm: 10, fga: 22, fg3m: 4, fg3a: 10, ftm: 6, fta: 7, plusMinus: -4 },
          { gameExternalId, playerExternalId: "p7", teamAbbr: "BOS", starter: true, dnp: false, minutes: 35, pts: 25, reb: 5, oreb: 1, dreb: 4, ast: 4, stl: 2, blk: 0, tov: 3, pf: 3, fgm: 10, fga: 20, fg3m: 2, fg3a: 6, ftm: 3, fta: 4, plusMinus: -3 },
          { gameExternalId, playerExternalId: "p9", teamAbbr: "BOS", starter: false, dnp: true, dnpReason: "Injury/Illness - Left Ankle", minutes: 0, pts: 0, reb: 0, oreb: 0, dreb: 0, ast: 0, stl: 0, blk: 0, tov: 0, pf: 0, fgm: 0, fga: 0, fg3m: 0, fg3a: 0, ftm: 0, fta: 0, plusMinus: 0 }
        ]
      };
    }
    if (gameExternalId === "g-live-1") {
      return {
        box: [
          { gameExternalId, playerExternalId: "p11", teamAbbr: "GSW", starter: true, dnp: false, minutes: 26, pts: 26, reb: 4, oreb: 0, dreb: 4, ast: 6, stl: 1, blk: 0, tov: 2, pf: 1, fgm: 9, fga: 17, fg3m: 6, fg3a: 11, ftm: 2, fta: 2, plusMinus: -1 },
          { gameExternalId, playerExternalId: "p14", teamAbbr: "OKC", starter: true, dnp: false, minutes: 27, pts: 29, reb: 5, oreb: 1, dreb: 4, ast: 5, stl: 2, blk: 1, tov: 1, pf: 2, fgm: 10, fga: 18, fg3m: 2, fg3a: 4, ftm: 7, fta: 7, plusMinus: 3 }
        ]
      };
    }
    return { box: [] };
  }
};

// sync/src/providers/balldontlie.ts
var BASE = "https://api.balldontlie.io/v1";
var BallDontLieProvider = class {
  name = "balldontlie";
  apiKey;
  constructor(apiKey = process.env.BALLDONTLIE_API_KEY || "") {
    if (!apiKey) throw new Error("BALLDONTLIE_API_KEY is required for BallDontLieProvider");
    this.apiKey = apiKey;
  }
  async get(path2) {
    const res = await fetch(`${BASE}${path2}`, {
      headers: { Authorization: this.apiKey, Accept: "application/json" }
    });
    if (!res.ok) throw new Error(`BallDontLie ${path2} -> HTTP ${res.status}`);
    return await res.json();
  }
  async fetchTeams() {
    const { data } = await this.get("/teams");
    return data.filter((t) => t.id <= 30).map((t) => ({
      externalId: String(t.id),
      abbr: t.abbreviation
    }));
  }
  async fetchPlayers() {
    const out = [];
    let cursor;
    for (let page = 0; page < 10; page++) {
      const qs = cursor ? `?per_page=100&cursor=${cursor}` : "?per_page=100";
      const res = await this.get(`/players${qs}`);
      for (const p of res.data) {
        out.push({
          externalId: String(p.id),
          teamAbbr: p.team?.abbreviation,
          name: `${p.first_name} ${p.last_name}`,
          firstName: p.first_name,
          lastName: p.last_name,
          shortName: `${p.first_name?.[0] || ""}. ${p.last_name}`,
          position: p.position || void 0,
          jersey: p.jersey_number || void 0,
          isActive: Boolean(p.team),
          bio: {
            height: p.height || null,
            weight: p.weight ? `${p.weight} lbs` : null,
            college: p.college || null,
            draft: p.draft_year ? { year: p.draft_year, round: p.draft_round, pick: p.draft_number } : null
          }
        });
      }
      cursor = res.meta?.next_cursor;
      if (!cursor) break;
    }
    return out;
  }
  async fetchGames(fromDate, toDate) {
    const out = [];
    let cursor;
    for (let page = 0; page < 10; page++) {
      const qs = `?start_date=${fromDate}&end_date=${toDate}&per_page=100${cursor ? `&cursor=${cursor}` : ""}`;
      const res = await this.get(`/games${qs}`);
      for (const g of res.data) {
        const st = String(g.status || "").toLowerCase();
        const state = st === "final" ? "final" : g.period > 0 ? "in" : "pre";
        out.push({
          externalId: String(g.id),
          season: Number(g.season) + 1,
          // BDL uses start year (2026 -> 2027)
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
          awayScore: g.visitor_team_score ?? 0
        });
      }
      cursor = res.meta?.next_cursor;
      if (!cursor) break;
    }
    return out;
  }
  async fetchGameDetail(gameExternalId) {
    const res = await this.get(`/stats?game_ids[]=${gameExternalId}&per_page=100`);
    const box = res.data.map((s) => ({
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
      plusMinus: 0
    }));
    return { box };
  }
};

// sync/src/providers/nba-cdn.ts
var CDN_BASE = (process.env.NBA_PROXY_URL || "https://cdn.nba.com").replace(/\/$/, "");
var HEADERS = {
  Referer: "https://www.nba.com/",
  Origin: "https://www.nba.com",
  "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
  Accept: "application/json"
};
function parseIsoMins(iso) {
  if (!iso) return 0;
  const m = /PT(\d+)M/.exec(iso);
  return m ? parseInt(m[1], 10) : 0;
}
var NbaCdnProvider = class {
  name = "nba_cdn";
  async get(path2) {
    const res = await fetch(`${CDN_BASE}${path2}`, { headers: HEADERS });
    if (!res.ok) throw new Error(`NBA CDN ${path2} -> HTTP ${res.status}`);
    return await res.json();
  }
  async fetchTeams() {
    return [];
  }
  async fetchPlayers() {
    return [];
  }
  async fetchGames(_fromDate, _toDate) {
    const data = await this.get("/static/json/liveData/scoreboard/todaysScoreboard_00.json");
    const sb = data?.scoreboard;
    if (!sb?.games) return [];
    const gameDate = sb.gameDate;
    return sb.games.map((g) => {
      const state = g.gameStatus === 3 ? "final" : g.gameStatus === 2 ? "in" : "pre";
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
          home: (g.homeTeam.periods || []).map((p) => p.score),
          away: (g.awayTeam.periods || []).map((p) => p.score)
        }
      };
    });
  }
  async fetchGameDetail(gameExternalId) {
    const [boxJson, pbpJson] = await Promise.all([
      this.get(`/static/json/liveData/boxscore/boxscore_${gameExternalId}.json`),
      this.get(`/static/json/liveData/playbyplay/playbyplay_${gameExternalId}.json`).catch(() => null)
    ]);
    const g = boxJson?.game;
    if (!g) return { box: [] };
    const mapSide = (side) => (side?.players || []).map((p) => {
      const s = p.statistics || {};
      return {
        gameExternalId,
        playerExternalId: String(p.personId),
        teamAbbr: side.teamTricode,
        starter: p.starter === "1",
        dnp: p.played !== "1",
        dnpReason: p.notPlayingReason || void 0,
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
        plusMinus: s.plusMinusPoints ?? 0
      };
    });
    const plays = (pbpJson?.game?.actions || []).map((a, i) => ({
      seq: a.orderNumber ?? i + 1,
      id: String(a.actionNumber ?? i + 1),
      period: a.period,
      clock: a.clock,
      type: a.actionType,
      text: a.description,
      scoring: Boolean(a.shotResult === "Made" || a.actionType === "freethrow"),
      away_score: Number(a.scoreAway || 0),
      home_score: Number(a.scoreHome || 0),
      wallclock: a.timeActual
    }));
    return {
      game: {
        plays,
        meta: {
          venue: g.arena ? { name: g.arena.arenaName, city: g.arena.arenaCity, state: g.arena.arenaState } : void 0,
          attendance: g.attendance || void 0,
          officials: (g.officials || []).map((o) => ({ name: o.name, position: o.assignment }))
        }
      },
      box: [...mapSide(g.awayTeam), ...mapSide(g.homeTeam)]
    };
  }
};

// sync/src/providers/hupu.ts
import fs from "node:fs";
import path from "node:path";
var IMG_DIR = path.resolve(import.meta.dirname, "../../../app/static/img/players");
var HEADERS2 = {
  "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
  Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
  "Accept-Language": "zh-CN,zh;q=0.9,en;q=0.8"
};
var sleep = (ms) => new Promise((r) => setTimeout(r, ms));
var TEAM_BY_ZH = /* @__PURE__ */ new Map();
for (const t of NBA_TEAMS) {
  TEAM_BY_ZH.set(t.short_name_zh, t.abbr);
  TEAM_BY_ZH.set(t.name_zh, t.abbr);
}
TEAM_BY_ZH.set("\u72EC\u884C\u4FA0", "DAL");
TEAM_BY_ZH.set("\u5FEB\u8239", "LAC");
TEAM_BY_ZH.set("\u5F00\u62D3\u8005", "POR");
TEAM_BY_ZH.set("\u68EE\u6797\u72FC", "MIN");
TEAM_BY_ZH.set("76\u4EBA", "PHI");
function abbrFromZh(zh) {
  const clean = zh.replace(/\s+/g, "").trim();
  if (TEAM_BY_ZH.has(clean)) return TEAM_BY_ZH.get(clean);
  for (const [k, v] of TEAM_BY_ZH.entries()) {
    if (clean.includes(k)) return v;
  }
  return void 0;
}
var stripTags = (s) => s.replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();
var parsePair = (s) => {
  const m = /(\d+)\s*-\s*(\d+)/.exec(s);
  return m ? [Number(m[1]), Number(m[2])] : [0, 0];
};
function dateRange(from, to) {
  const out = [];
  const d = /* @__PURE__ */ new Date(`${from}T00:00:00Z`);
  const end = /* @__PURE__ */ new Date(`${to}T00:00:00Z`);
  while (d <= end && out.length < 15) {
    out.push(d.toISOString().slice(0, 10));
    d.setUTCDate(d.getUTCDate() + 1);
  }
  return out;
}
var HupuProvider = class {
  name = "hupu";
  discoveredPlayers = /* @__PURE__ */ new Map();
  async getHtml(url2) {
    let lastErr;
    for (let attempt = 1; attempt <= 3; attempt++) {
      await sleep(attempt === 1 ? 250 : 1200 * attempt);
      try {
        const res = await fetch(url2, { headers: HEADERS2, signal: AbortSignal.timeout(15e3) });
        if (!res.ok) throw new Error(`Hupu ${url2} -> HTTP ${res.status}`);
        return await res.text();
      } catch (err2) {
        lastErr = err2;
      }
    }
    throw lastErr;
  }
  async fetchTeams() {
    const html = await this.getHtml("https://nba.hupu.com/standings");
    const trs = html.match(/<tr[\s\S]*?<\/tr>/g) || [];
    const out = [];
    let currentConf = "East";
    for (const tr of trs) {
      const txt = stripTags(tr);
      if (txt.includes("\u4E1C\u90E8") && txt.includes("\u6392\u540D")) {
        currentConf = "East";
        continue;
      }
      if (txt.includes("\u897F\u90E8") && txt.includes("\u6392\u540D")) {
        currentConf = "West";
        continue;
      }
      const tds = (tr.match(/<td[\s\S]*?<\/td>/g) || []).map(stripTags);
      if (tds.length < 13) continue;
      const rank = parseInt(tds[0], 10);
      if (!Number.isFinite(rank)) continue;
      const abbr = abbrFromZh(tds[1]);
      if (!abbr) continue;
      const wins = parseInt(tds[2], 10) || 0;
      const losses = parseInt(tds[3], 10) || 0;
      const pct = parseFloat(tds[4].replace("%", "")) / 100;
      out.push({
        externalId: abbr,
        abbr,
        standing: {
          conf_rank: rank,
          seed: rank,
          wins,
          losses,
          win_pct: Number.isFinite(pct) ? +pct.toFixed(3) : 0,
          games_behind: parseFloat(tds[5]) || 0,
          home: tds[6],
          away: tds[7],
          div: tds[8],
          conf: tds[9],
          ppg: parseFloat(tds[10]) || null,
          opp_ppg: parseFloat(tds[11]) || null,
          diff: parseFloat(tds[12]) || null,
          streak: tds[13] || "-",
          summary: `#${rank} in ${currentConf}ern Conference`
        }
      });
    }
    return out;
  }
  async fetchGames(fromDate, toDate) {
    const toPlusOne = /* @__PURE__ */ new Date(`${toDate}T00:00:00Z`);
    toPlusOne.setUTCDate(toPlusOne.getUTCDate() + 1);
    const days = dateRange(fromDate, toPlusOne.toISOString().slice(0, 10));
    const byId = /* @__PURE__ */ new Map();
    for (const day of days) {
      const html = await this.getHtml(`https://nba.hupu.com/games/${day}`);
      const chunks = html.split('<div class="list_box">').slice(1);
      for (const chunk of chunks) {
        const txtBlocks = [...chunk.matchAll(/<div class="txt">([\s\S]*?)<\/div>/g)].map((m) => m[1]);
        if (txtBlocks.length < 2) continue;
        const parseTxt = (block) => {
          const numM = /<span class="num[^"]*">\s*([^<]*)\s*<\/span>/.exec(block);
          const aM = /<a[^>]*>([^<]+)<\/a>/.exec(block);
          return { score: numM ? parseInt(numM[1], 10) : NaN, name: aM ? aM[1].trim() : "" };
        };
        const t1 = parseTxt(txtBlocks[0]);
        const t2 = parseTxt(txtBlocks[1]);
        if (!t1.name || !t2.name) continue;
        const boxM = /games\/boxscore\/(\d+)/.exec(chunk);
        const gameId = boxM ? boxM[1] : `${day}-${t1.name}-${t2.name}`;
        const score1 = t1.score;
        const abbr1 = abbrFromZh(t1.name);
        const score2 = t2.score;
        const abbr2 = abbrFromZh(t2.name);
        if (!abbr1 || !abbr2) continue;
        const statusM = /<div class="team_vs_b">[\s\S]*?<span class="b">([\s\S]*?)<\/span>/.exec(chunk);
        const statusTxt = statusM ? stripTags(statusM[1]) : "";
        const isFinal = statusTxt.includes("\u5DF2\u7ED3\u675F") || statusTxt.includes("Final");
        const hasScore = Number.isFinite(score1) && score1 > 0 || Number.isFinite(score2) && score2 > 0;
        const isLive = !isFinal && (hasScore || statusTxt.includes("\u8FDB\u884C\u4E2D") || statusTxt.includes("\u8282") || statusTxt.includes("\u52A0\u65F6") || statusTxt.includes("\u534A\u573A"));
        const state = isFinal ? "final" : isLive ? "in" : "pre";
        const timeM = /(\d{2}):(\d{2})/.exec(statusTxt);
        const startIso = timeM ? (/* @__PURE__ */ new Date(`${day}T${timeM[1]}:${timeM[2]}:00+08:00`)).toISOString() : `${day}T02:00:00Z`;
        const etDate = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York" }).format(new Date(startIso));
        if (etDate < fromDate || etDate > toDate) continue;
        byId.set(gameId, {
          externalId: gameId,
          season: 2027,
          seasonType: 2,
          gameDate: etDate,
          startTime: startIso,
          awayAbbr: abbr1,
          homeAbbr: abbr2,
          state,
          status: state === "final" ? "final" : state === "in" ? "live" : "scheduled",
          statusDetail: state === "pre" ? "\u672A\u5F00\u59CB" : statusTxt || (state === "final" ? "\u5DF2\u7ED3\u675F" : "\u8FDB\u884C\u4E2D"),
          awayScore: Number.isFinite(score1) ? score1 : 0,
          homeScore: Number.isFinite(score2) ? score2 : 0
        });
      }
    }
    return Array.from(byId.values());
  }
  async fetchGameDetail(gameExternalId) {
    if (!/^\d+$/.test(gameExternalId)) return { box: [] };
    const html = await this.getHtml(`https://nba.hupu.com/games/boxscore/${gameExternalId}`);
    const box = [];
    const awayLines = [];
    const homeLines = [];
    const sections = html.split('<div class="table_list_live">');
    for (const tr of sections[0]?.match(/<tr[\s\S]*?<\/tr>/g) || []) {
      const cells = (tr.match(/<td[\s\S]*?<\/td>/g) || []).map(stripTags);
      if (cells.length >= 5 && cells.length <= 8 && !tr.includes("/players/") && abbrFromZh(cells[0])) {
        const qs = cells.slice(1, -1).map((x) => parseInt(x, 10) || 0);
        if (!awayLines.length) awayLines.push(...qs);
        else if (!homeLines.length) homeLines.push(...qs);
      }
    }
    for (const sec of sections.slice(1)) {
      const h2M = /<h2[^>]*>([^<]+)<\/h2>/i.exec(sec);
      const secTeam = h2M ? abbrFromZh(h2M[1].replace(/（.*?）/g, "")) : void 0;
      if (!secTeam) continue;
      let isStarter = true;
      for (const tr of sec.match(/<tr[\s\S]*?<\/tr>/g) || []) {
        const txt = stripTags(tr);
        if (txt.includes("\u9996\u53D1")) {
          isStarter = true;
          continue;
        }
        if (txt.includes("\u66FF\u8865")) {
          isStarter = false;
          continue;
        }
        const cells = (tr.match(/<td[\s\S]*?<\/td>/g) || []).map(stripTags);
        const playerM = /nba\.hupu\.com\/players\/([a-z0-9-]+)-(\d+)\.html[^>]*>([^<]+)<\/a>/i.exec(tr);
        if (!playerM || cells.length < 15) continue;
        const [, slug, pid, nameZh] = playerM;
        const pos = cells[1] || void 0;
        const mins = parseInt(cells[2], 10) || 0;
        const [fgm, fga] = parsePair(cells[3]);
        const [fg3m, fg3a] = parsePair(cells[4]);
        const [ftm, fta] = parsePair(cells[5]);
        const oreb = parseInt(cells[6], 10) || 0;
        const dreb = parseInt(cells[7], 10) || 0;
        const reb = parseInt(cells[8], 10) || 0;
        const ast = parseInt(cells[9], 10) || 0;
        const pf = parseInt(cells[10], 10) || 0;
        const stl = parseInt(cells[11], 10) || 0;
        const tov = parseInt(cells[12], 10) || 0;
        const blk = parseInt(cells[13], 10) || 0;
        const pts = parseInt(cells[14], 10) || 0;
        const plusMinus = parseInt(cells[15], 10) || 0;
        const engGuess = slug.replace(/-/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
        if (!this.discoveredPlayers.has(pid)) {
          this.discoveredPlayers.set(pid, {
            externalId: pid,
            teamAbbr: secTeam,
            name: engGuess,
            nameZh: nameZh.trim(),
            shortName: nameZh.trim(),
            position: pos,
            isActive: true,
            bio: { hupu_slug: `${slug}-${pid}` }
          });
        }
        box.push({
          gameExternalId,
          playerExternalId: pid,
          teamAbbr: secTeam,
          starter: isStarter,
          dnp: mins === 0,
          minutes: mins,
          pts,
          reb,
          oreb,
          dreb,
          ast,
          stl,
          blk,
          tov,
          pf,
          fgm,
          fga,
          fg3m,
          fg3a,
          ftm,
          fta,
          plusMinus
        });
      }
    }
    const plays = [];
    try {
      const pbpHtml = await this.getHtml(`https://nba.hupu.com/games/playbyplay/${gameExternalId}`);
      const trs = pbpHtml.match(/<tr[\s\S]*?<\/tr>/g) || [];
      let period = 1;
      let seq = 0;
      for (const tr of trs) {
        const cells = (tr.match(/<td[\s\S]*?<\/td>/g) || []).map(stripTags);
        if (cells.length !== 4) continue;
        const [clock, teamZh, text, scoreStr] = cells;
        if (clock === "\u65F6\u95F4" || !text) continue;
        if (text.includes("\u7B2C\u4E8C\u8282\u5F00\u59CB")) period = 2;
        else if (text.includes("\u7B2C\u4E09\u8282\u5F00\u59CB")) period = 3;
        else if (text.includes("\u7B2C\u56DB\u8282\u5F00\u59CB")) period = 4;
        else if (text.includes("\u52A0\u65F6")) period = Math.max(5, period + (text.includes("\u5F00\u59CB") ? 1 : 0));
        const [awayScore, homeScore] = parsePair(scoreStr);
        seq++;
        plays.push({
          seq,
          id: `${gameExternalId}-${seq}`,
          period,
          clock,
          type: "play",
          text,
          team_abbr: abbrFromZh(teamZh) || null,
          scoring: text.includes("\u547D\u4E2D") || text.includes("\u7F5A\u7403"),
          away_score: awayScore,
          home_score: homeScore
        });
      }
    } catch (_) {
    }
    return {
      game: {
        ...awayLines.length || homeLines.length ? { linescores: { away: awayLines, home: homeLines } } : {},
        ...plays.length ? { plays } : {}
      },
      box
    };
  }
  async fetchPlayerProfile(slugAndId) {
    const html = await this.getHtml(`https://nba.hupu.com/players/${slugAndId}.html`);
    const imgM = /https?:\/\/gdc\.hupucdn\.com\/gdc\/nba\/players\/[^"'\s>]+/i.exec(html);
    let headshotUrl;
    if (imgM) {
      const pid = slugAndId.split("-").pop() || slugAndId;
      const file = `hupu-${pid}.jpg`;
      const dest = path.join(IMG_DIR, file);
      if (fs.existsSync(dest)) {
        headshotUrl = `/img/players/${file}`;
      } else {
        try {
          fs.mkdirSync(IMG_DIR, { recursive: true });
          const imgRes = await fetch(imgM[0], { headers: { ...HEADERS2, Referer: "https://nba.hupu.com/" } });
          if (imgRes.ok) {
            const buf = Buffer.from(await imgRes.arrayBuffer());
            if (buf.length > 500) {
              fs.writeFileSync(dest, buf);
              headshotUrl = `/img/players/${file}`;
            }
          }
        } catch (_) {
        }
      }
    }
    const fontM = /<div class="font">([\s\S]*?)<\/div>/i.exec(html);
    const infoTxt = fontM ? stripTags(fontM[1]) : "";
    const jerseyM = /（(\d+)号）/.exec(infoTxt);
    const heightM = /身高：([^体]+)/.exec(infoTxt);
    const weightM = /体重：([^生]+)/.exec(infoTxt);
    const birthM = /生日：(\d{4}-\d{2}-\d{2})/.exec(infoTxt);
    const schoolM = /学校：([^选国]+)/.exec(infoTxt);
    const draftM = /选秀：([^国]+)/.exec(infoTxt);
    const age = birthM ? Math.max(18, (/* @__PURE__ */ new Date()).getUTCFullYear() - Number(birthM[1].slice(0, 4))) : null;
    return {
      headshotUrl,
      jersey: jerseyM ? jerseyM[1] : void 0,
      bio: {
        height: heightM ? heightM[1].trim() : null,
        weight: weightM ? weightM[1].trim() : null,
        birth_date: birthM ? birthM[1] : null,
        age,
        college: schoolM ? schoolM[1].trim() : null,
        draft: draftM ? { display: draftM[1].trim() } : null
      }
    };
  }
  async fetchPlayers() {
    return Array.from(this.discoveredPlayers.values());
  }
};

// sync/src/providers/espn.ts
var BASE2 = "https://site.api.espn.com/apis/site/v2/sports/basketball/nba";
var HEADERS3 = { "User-Agent": "Mozilla/5.0", Accept: "application/json" };
var ABBR_MAP = {
  GS: "GSW",
  NO: "NOP",
  NY: "NYK",
  SA: "SAS",
  UTAH: "UTA",
  WSH: "WAS"
};
var normAbbr = (a) => {
  const u = String(a || "").toUpperCase();
  return ABBR_MAP[u] || u;
};
function dateRange2(from, to) {
  const out = [];
  const d = /* @__PURE__ */ new Date(`${from}T00:00:00Z`);
  const end = /* @__PURE__ */ new Date(`${to}T00:00:00Z`);
  while (d <= end && out.length < 15) {
    out.push(d.toISOString().slice(0, 10));
    d.setUTCDate(d.getUTCDate() + 1);
  }
  return out;
}
var toInt = (v) => {
  if (v == null || v === "" || v === "--") return 0;
  const n = parseInt(String(v).replace("+", ""), 10);
  return Number.isFinite(n) ? n : 0;
};
var parsePair2 = (v) => {
  const parts = String(v || "").split("-");
  return [toInt(parts[0]), toInt(parts[1])];
};
async function fetchJson(url2) {
  const res = await fetch(url2, { headers: HEADERS3, signal: AbortSignal.timeout(15e3) });
  if (!res.ok) throw new Error(`ESPN ${url2} -> HTTP ${res.status}`);
  return res.json();
}
var EspnProvider = class {
  name = "espn";
  discoveredPlayers = /* @__PURE__ */ new Map();
  async fetchTeams() {
    const data = await fetchJson(`${BASE2}/teams`);
    const list = data?.sports?.[0]?.leagues?.[0]?.teams || [];
    return list.map(({ team: t }) => ({
      externalId: String(t.id),
      abbr: normAbbr(t.abbreviation)
    }));
  }
  async fetchPlayers() {
    return Array.from(this.discoveredPlayers.values());
  }
  async fetchRosterForTeams(espnTeamIds) {
    const out = [];
    for (const tid of espnTeamIds) {
      const data = await fetchJson(`${BASE2}/teams/${tid}/roster`);
      const teamAbbr = normAbbr(data?.team?.abbreviation);
      for (const a of data?.athletes || []) {
        const extId = String(a.id);
        const p = {
          externalId: extId,
          teamAbbr,
          name: String(a.fullName || a.displayName || "").trim(),
          firstName: a.firstName || void 0,
          lastName: a.lastName || void 0,
          shortName: a.shortName || void 0,
          position: a.position?.abbreviation || void 0,
          jersey: a.jersey ? String(a.jersey) : void 0,
          headshotUrl: a.headshot?.href || void 0,
          salary: a.contract?.salary ? Number(a.contract.salary) : void 0,
          isActive: true
        };
        this.discoveredPlayers.set(extId, p);
        out.push(p);
      }
    }
    return out;
  }
  async fetchGames(fromDate, toDate) {
    const out = [];
    for (const d of dateRange2(fromDate, toDate)) {
      const ymd = d.replace(/-/g, "");
      const data = await fetchJson(`${BASE2}/scoreboard?dates=${ymd}&limit=100`);
      for (const ev of data?.events || []) {
        const comp = ev.competitions?.[0];
        if (!comp) continue;
        const h = comp.competitors?.find((c) => c.homeAway === "home");
        const a = comp.competitors?.find((c) => c.homeAway === "away");
        if (!h || !a) continue;
        const rawState = ev.status?.type?.state;
        const state = rawState === "post" ? "final" : rawState === "in" ? "in" : "pre";
        const status = state === "final" ? "final" : state === "in" ? "live" : "scheduled";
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
          statusDetail: ev.status?.type?.shortDetail || ev.status?.type?.description || void 0,
          period: Number(ev.status?.period) || 0,
          clock: ev.status?.displayClock || void 0,
          homeScore: state === "pre" ? 0 : toInt(h.score),
          awayScore: state === "pre" ? 0 : toInt(a.score),
          homeRecord: h.records?.[0]?.summary || void 0,
          awayRecord: a.records?.[0]?.summary || void 0,
          meta: { espn_event_id: String(ev.id) }
        });
      }
    }
    return out;
  }
  async fetchGameDetail(gameExternalId) {
    const data = await fetchJson(`${BASE2}/summary?event=${gameExternalId}`);
    const comp = data?.header?.competitions?.[0];
    const rawState = comp?.status?.type?.state;
    const state = rawState === "post" ? "final" : rawState === "in" ? "in" : rawState === "pre" ? "pre" : void 0;
    const h = comp?.competitors?.find((c) => c.homeAway === "home");
    const a = comp?.competitors?.find((c) => c.homeAway === "away");
    const box = [];
    for (const tb of data?.boxscore?.players || []) {
      const teamAbbr = normAbbr(tb.team?.abbreviation);
      const statsBlock = tb.statistics?.[0];
      const keys = statsBlock?.keys || [];
      for (const ath of statsBlock?.athletes || []) {
        const p = ath.athlete;
        if (!p?.id) continue;
        const extId = String(p.id);
        this.discoveredPlayers.set(extId, {
          externalId: extId,
          teamAbbr,
          name: String(p.displayName || "").trim(),
          shortName: p.shortName || void 0,
          position: p.position?.abbreviation || void 0,
          jersey: p.jersey ? String(p.jersey) : void 0,
          headshotUrl: p.headshot?.href || void 0,
          isActive: true
        });
        const vals = Object.fromEntries(keys.map((k, i) => [k, ath.stats?.[i]]));
        const [fgm, fga] = parsePair2(vals["fieldGoalsMade-fieldGoalsAttempted"]);
        const [fg3m, fg3a] = parsePair2(vals["threePointFieldGoalsMade-threePointFieldGoalsAttempted"]);
        const [ftm, fta] = parsePair2(vals["freeThrowsMade-freeThrowsAttempted"]);
        box.push({
          gameExternalId,
          playerExternalId: extId,
          teamAbbr,
          starter: !!ath.starter,
          dnp: !!ath.didNotPlay,
          dnpReason: ath.didNotPlay ? ath.reason || void 0 : void 0,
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
          plusMinus: ath.didNotPlay ? 0 : toInt(vals.plusMinus)
        });
      }
    }
    return {
      game: comp ? {
        state,
        status: state === "final" ? "final" : state === "in" ? "live" : "scheduled",
        statusDetail: comp.status?.type?.shortDetail || void 0,
        period: Number(comp.status?.period) || 0,
        clock: comp.status?.displayClock || void 0,
        homeScore: state === "pre" ? 0 : toInt(h?.score),
        awayScore: state === "pre" ? 0 : toInt(a?.score),
        linescores: {
          home: (h?.linescores || []).map((x) => toInt(x.displayValue)),
          away: (a?.linescores || []).map((x) => toInt(x.displayValue))
        }
      } : void 0,
      box
    };
  }
};

// sync/src/aggregator.ts
async function recomputeSeasonStats(season, seasonType = 2) {
  await pool2.query(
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
    [season, seasonType]
  );
  await pool2.query(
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
    [season, seasonType]
  );
}

// api/settlement.ts
var LINEUP_SLOT_KEYS = ["C", "F1", "F2", "G1", "G2"];
var DEFAULT_FANTASY_WEIGHTS = {
  min: 0,
  pts: 1,
  reb: 1.2,
  oreb: 0,
  dreb: 0,
  ast: 1.5,
  stl: 3,
  blk: 3,
  tov: -1,
  pf: 0,
  fgm: 0,
  fga: 0,
  fg3m: 0,
  fg3a: 0,
  ftm: 0,
  fta: 0,
  plus_minus: 0
};
function normalizeFantasyRules(input) {
  const weights = { ...DEFAULT_FANTASY_WEIGHTS };
  if (input && Array.isArray(input.stats)) {
    for (const s of input.stats) {
      if (s?.key && typeof s.weight === "number" && Number.isFinite(s.weight) && s.key in weights) {
        weights[s.key] = s.weight;
      }
    }
  }
  const doubleDouble = typeof input?.doubleDouble === "number" && Number.isFinite(input.doubleDouble) ? input.doubleDouble : 1.5;
  const tripleDouble = typeof input?.tripleDouble === "number" && Number.isFinite(input.tripleDouble) ? input.tripleDouble : 3;
  return { weights, doubleDouble, tripleDouble, raw: input && Array.isArray(input.stats) ? input : null };
}
function calcPlayerFantasy(box, ruleInput) {
  const norm = normalizeFantasyRules(ruleInput);
  if (!box || box.dnp === true) {
    return {
      total: 0,
      bonusPoints: 0,
      bonusKey: void 0,
      breakdown: { pts: 0, reb: 0, ast: 0, def: 0, fg3m: 0, tov: 0 },
      dnp: !!box?.dnp
    };
  }
  const ptsOf = (k) => (Number(box[k]) || 0) * (norm.weights[k] || 0);
  let sum = 0;
  for (const k of Object.keys(norm.weights)) sum += ptsOf(k);
  const pos10 = ["pts", "reb", "ast", "stl", "blk"].filter((k) => (Number(box[k]) || 0) >= 10).length;
  const bonusKey = pos10 >= 3 ? "tripleDouble" : pos10 >= 2 ? "doubleDouble" : void 0;
  const bonusPoints = bonusKey === "tripleDouble" ? norm.tripleDouble : bonusKey === "doubleDouble" ? norm.doubleDouble : 0;
  const round1 = (n) => Math.round(n * 10) / 10;
  return {
    total: round1(sum + bonusPoints),
    bonusPoints: round1(bonusPoints),
    bonusKey,
    breakdown: {
      pts: round1(ptsOf("pts")),
      reb: round1(ptsOf("reb")),
      ast: round1(ptsOf("ast")),
      def: round1(ptsOf("stl") + ptsOf("blk")),
      fg3m: round1(ptsOf("fg3m")),
      tov: round1(ptsOf("tov"))
    },
    dnp: false
  };
}
function extractSlotIds(rawSlots) {
  const out = {};
  if (!rawSlots || typeof rawSlots !== "object") return out;
  for (const k of LINEUP_SLOT_KEYS) {
    const v = rawSlots[k];
    const pid = typeof v === "object" && v !== null ? Number(v.player_id ?? v.id) : Number(v);
    if (Number.isInteger(pid) && pid > 0) out[k] = pid;
  }
  return out;
}
function assignCompetitionRanks(sortedDesc) {
  let prevScore = null;
  let prevRank = 0;
  return sortedDesc.map((item, idx) => {
    const rank = prevScore !== null && item.score === prevScore ? prevRank : idx + 1;
    prevScore = item.score;
    prevRank = rank;
    return { ...item, rank };
  });
}
function classifyGameReadiness(row) {
  if (!row.game_id) return "none";
  const st = row.game_state || "pre";
  if (st === "in") return "live";
  if (st === "pre") return "pending";
  if (st === "final") {
    const cnt = Number(row.game_stats_count || 0);
    if (cnt <= 0 || row.game_box_status === "missing") return "missing_stats";
    return "final_ready";
  }
  return "pending";
}
function computeSettlementStatus(gameStates, date, todayEt) {
  const relevant = gameStates.filter((s) => s !== "none");
  if (relevant.length === 0) {
    return date < todayEt ? "final" : "pending";
  }
  if (relevant.some((s) => s === "live")) return "live";
  if (relevant.some((s) => s === "missing_stats")) return "missing_stats";
  const hasFinal = relevant.some((s) => s === "final_ready");
  const hasPending = relevant.some((s) => s === "pending");
  if (hasFinal && hasPending) return "live";
  if (hasPending) return "pending";
  return "final";
}
async function settleLineups(queryFn, opts) {
  const todayEt = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York" }).format(/* @__PURE__ */ new Date());
  const scopes = [];
  if (opts.groupId !== void 0 && opts.groupId !== null) {
    const [g] = await queryFn(`SELECT id, name, rules FROM public.groups WHERE id = $1`, [opts.groupId]);
    if (g) scopes.push({ groupId: Number(g.id), groupName: g.name, rules: g.rules || {}, soloUserId: null });
  } else if (opts.soloUserId) {
    scopes.push({ groupId: null, groupName: null, rules: {}, soloUserId: opts.soloUserId });
  } else {
    const roomRows = await queryFn(
      `SELECT DISTINCT g.id, g.name, g.rules
       FROM public.lineups l
       JOIN public.groups g ON g.id = l.group_id
       WHERE l.game_date = $1::date AND l.locked = true AND l.group_id IS NOT NULL`,
      [opts.date]
    );
    for (const g of roomRows) {
      scopes.push({ groupId: Number(g.id), groupName: g.name, rules: g.rules || {}, soloUserId: null });
    }
    const soloRows = await queryFn(
      `SELECT DISTINCT l.user_id
       FROM public.lineups l
       WHERE l.game_date = $1::date AND l.locked = true AND l.group_id IS NULL`,
      [opts.date]
    );
    for (const u of soloRows) {
      scopes.push({ groupId: null, groupName: null, rules: {}, soloUserId: String(u.user_id) });
    }
  }
  let settledCount = 0;
  for (const sc of scopes) {
    const lineups = sc.groupId !== null ? await queryFn(
      `SELECT l.id, l.user_id, l.slots, l.total_salary, l.locked
           FROM public.lineups l
           WHERE l.game_date = $1::date AND l.group_id = $2 AND l.locked = true`,
      [opts.date, sc.groupId]
    ) : await queryFn(
      `SELECT l.id, l.user_id, l.slots, l.total_salary, l.locked
           FROM public.lineups l
           WHERE l.game_date = $1::date AND l.group_id IS NULL AND l.user_id = $2::uuid AND l.locked = true`,
      [opts.date, sc.soloUserId]
    );
    if (!lineups.length) continue;
    const allPids = /* @__PURE__ */ new Set();
    const parsed = lineups.map((l) => {
      const slotIds = extractSlotIds(l.slots);
      Object.values(slotIds).forEach((pid) => pid && allPids.add(pid));
      return { ...l, id: Number(l.id), slotIds };
    });
    const pidArr = Array.from(allPids);
    const statRows = pidArr.length ? await queryFn(
      `SELECT p.id AS player_id, p.name, p.name_zh, p.position, t.abbr AS team_abbr,
             g.id AS game_id, g.state AS game_state, g.meta->>'box_status' AS game_box_status,
             (SELECT count(*)::int FROM public.player_game_stats x WHERE x.game_id = g.id) AS game_stats_count,
             s.dnp, s.minutes, s.pts, s.reb, s.oreb, s.dreb, s.ast, s.stl, s.blk, s.tov, s.pf,
             s.fgm, s.fga, s.fg3m, s.fg3a, s.ftm, s.fta, s.plus_minus
           FROM public.players p
           LEFT JOIN public.teams t ON t.id = p.team_id
           LEFT JOIN public.games g ON g.game_date = $2::date AND (g.home_team_id = p.team_id OR g.away_team_id = p.team_id)
           LEFT JOIN public.player_game_stats s ON s.game_id = g.id AND s.player_id = p.id
           WHERE p.id = ANY($1::bigint[])
           ORDER BY (CASE g.state WHEN 'in' THEN 1 WHEN 'final' THEN 2 WHEN 'pre' THEN 3 ELSE 4 END) ASC, s.pts IS NOT NULL DESC, g.id ASC`,
      [pidArr, opts.date]
    ) : [];
    const rowByPid = /* @__PURE__ */ new Map();
    const gameReadinessByGameId = /* @__PURE__ */ new Map();
    for (const r of statRows) {
      const pid = Number(r.player_id);
      if (rowByPid.has(pid)) continue;
      rowByPid.set(pid, r);
      if (r.game_id) {
        gameReadinessByGameId.set(Number(r.game_id), classifyGameReadiness(r));
      }
    }
    const scopeStatus = computeSettlementStatus(Array.from(gameReadinessByGameId.values()), opts.date, todayEt);
    const scored = parsed.map((l) => {
      let total = 0;
      const snapshot = {};
      for (const k of LINEUP_SLOT_KEYS) {
        const pid = l.slotIds[k];
        if (!pid) continue;
        const r = rowByPid.get(pid);
        const box = r && (r.pts !== null || r.minutes !== null || r.dnp === true) ? {
          dnp: !!r.dnp,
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
          plus_minus: Number(r.plus_minus) || 0
        } : { dnp: false, min: 0, pts: 0, reb: 0, ast: 0, stl: 0, blk: 0, tov: 0 };
        const calc = calcPlayerFantasy(box, sc.rules);
        total += calc.total;
        snapshot[k] = {
          player_id: pid,
          name: r?.name || "",
          name_zh: r?.name_zh || null,
          team_abbr: r?.team_abbr || null,
          pts: box.pts,
          reb: box.reb,
          ast: box.ast,
          dnp: !!box.dnp,
          score: calc.total
        };
      }
      return { ...l, score: Math.round(total * 10) / 10, snapshot };
    }).sort((a, b) => b.score - a.score);
    const ranked = assignCompetitionRanks(scored);
    const isFinal = scopeStatus === "final";
    for (const item of ranked) {
      await queryFn(
        `INSERT INTO public.lineup_results
           (lineup_id, user_id, game_date, group_id, group_name, status, score, rank, total_entries, slots_snapshot, settled_at)
         VALUES ($1, $2::uuid, $3::date, $4, $5, $6, $7, $8, $9, $10::jsonb, CASE WHEN $6 = 'final' THEN now() ELSE NULL END)
         ON CONFLICT (lineup_id) DO UPDATE SET
           group_name = EXCLUDED.group_name,
           status = EXCLUDED.status,
           score = EXCLUDED.score,
           rank = EXCLUDED.rank,
           total_entries = EXCLUDED.total_entries,
           slots_snapshot = EXCLUDED.slots_snapshot,
           settled_at = CASE
             WHEN EXCLUDED.status = 'final' THEN COALESCE(public.lineup_results.settled_at, now())
             ELSE NULL
           END`,
        [
          item.id,
          item.user_id,
          opts.date,
          sc.groupId,
          sc.groupName,
          scopeStatus,
          item.score,
          isFinal ? item.rank : null,
          ranked.length,
          JSON.stringify(item.snapshot)
        ]
      );
      if (isFinal) settledCount++;
    }
  }
  return { scopes: scopes.length, settled: settledCount };
}

// sync/src/sync.ts
function makeProvider(name) {
  if (name === "hupu") return new HupuProvider();
  if (name === "espn") return new EspnProvider();
  if (name === "balldontlie") return new BallDontLieProvider();
  if (name === "nba-cdn") return new NbaCdnProvider();
  return new SeedProvider();
}
async function withRetry(fn, maxAttempts = 3, baseDelayMs = 600) {
  let lastErr;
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
var idCache = /* @__PURE__ */ new Map();
var nextIdCache = /* @__PURE__ */ new Map();
var cacheLoaded = false;
async function preloadIdCache() {
  if (cacheLoaded) return;
  const rows = await query(
    `SELECT entity_type, source, external_id, internal_id FROM public.external_id_map`
  );
  for (const r of rows) idCache.set(`${r.entity_type}:${r.source}:${r.external_id}`, Number(r.internal_id));
  for (const [et, tbl] of [["team", "teams"], ["player", "players"], ["game", "games"]]) {
    const [m] = await query(
      `SELECT greatest(coalesce((SELECT max(id) FROM public.${tbl}), 0), coalesce((SELECT max(internal_id) FROM public.external_id_map WHERE entity_type=$1), 0)) AS m`,
      [et]
    );
    nextIdCache.set(et, Number(m.m) + 1);
  }
  cacheLoaded = true;
}
async function resolveOrCreateId(entityType, source, externalId, preferredId) {
  await preloadIdCache();
  const key = `${entityType}:${source}:${externalId}`;
  const cached = idCache.get(key);
  if (cached !== void 0) return cached;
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
    external_id: externalId
  });
  return internalId;
}
function etDateOffset(days) {
  const d = new Date(Date.now() + days * 864e5);
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York" }).format(d);
}
async function run(argv = process.argv.slice(2)) {
  const providerName = (argv.find((a) => a.startsWith("--provider="))?.split("=")[1] || process.env.SYNC_PROVIDER || "hupu").toLowerCase();
  const season = Number(argv.find((a) => a.startsWith("--season="))?.split("=")[1] || 2027);
  const daysBackArg = argv.find((a) => a.startsWith("--days-back="))?.split("=")[1];
  const aheadArg = argv.find((a) => a.startsWith("--ahead="))?.split("=")[1];
  const gamesOnly = argv.includes("--games-only");
  const fromDate = argv.find((a) => a.startsWith("--from="))?.split("=")[1] || etDateOffset(-(Number(daysBackArg) || 0));
  const toDate = argv.find((a) => a.startsWith("--to="))?.split("=")[1] || etDateOffset(Number(aheadArg) || 0);
  const provider = makeProvider(providerName);
  const scope = `${fromDate}..${toDate}`;
  const [{ id: runId }] = await query(
    `INSERT INTO public.sync_runs (source, job_type, scope) VALUES ($1, $2, $3) RETURNING id`,
    [provider.name, gamesOnly ? "games" : "sync", scope]
  );
  let items = 0;
  try {
    if (!gamesOnly) {
      const pTeams = await provider.fetchTeams();
      const pTeamByAbbr = new Map(pTeams.map((t) => [findTeamByAbbr(t.abbr)?.abbr || t.abbr, t]));
      const LOGO_ABBR = { GSW: "GS", NOP: "NO", NYK: "NY", SAS: "SA", UTA: "UTAH", WAS: "WSH" };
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
          record_splits: ext?.recordSplits ?? null
        });
        if (ext?.externalId) await resolveOrCreateId("team", provider.name, ext.externalId, tm.id);
        items++;
      }
      const pPlayers = await provider.fetchPlayers();
      for (const pl of pPlayers) {
        const team = pl.teamAbbr ? findTeamByAbbr(pl.teamAbbr) : void 0;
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
          contracts: pl.contracts ?? []
        });
        items++;
      }
    }
    const forceDetail = argv.includes("--force");
    const withPlays = argv.includes("--with-plays");
    const existingFinal = /* @__PURE__ */ new Set();
    if (!forceDetail) {
      const finRows = await query(
        `SELECT g.id FROM public.games g WHERE g.game_date >= $1::date AND g.game_date <= $2::date AND g.state = 'final'
         AND COALESCE(g.meta->>'box_status', '') <> 'missing'
         AND EXISTS (SELECT 1 FROM public.player_game_stats s WHERE s.game_id = g.id)`,
        [fromDate, toDate]
      );
      for (const r of finRows) existingFinal.add(Number(r.id));
    }
    const chunks = [];
    let cur = /* @__PURE__ */ new Date(`${fromDate}T00:00:00Z`);
    const endD = /* @__PURE__ */ new Date(`${toDate}T00:00:00Z`);
    while (cur <= endD) {
      const cFrom = cur.toISOString().slice(0, 10);
      const cEnd = new Date(Math.min(endD.getTime(), cur.getTime() + 9 * 864e5));
      chunks.push([cFrom, cEnd.toISOString().slice(0, 10)]);
      cur = new Date(cEnd.getTime() + 864e5);
    }
    const gameErrors = [];
    const touchedDates = /* @__PURE__ */ new Set();
    for (const [cFrom, cTo] of chunks) {
      let pGames = [];
      try {
        pGames = await withRetry(() => provider.fetchGames(cFrom, cTo), 2, 800);
      } catch (e) {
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
        let detail = { box: [] };
        let detailFailed = false;
        if (g.state !== "pre") {
          try {
            detail = await withRetry(() => provider.fetchGameDetail(g.externalId), 2, 700);
          } catch (e) {
            detailFailed = true;
            const msg = `game ${g.externalId} (${g.awayAbbr}@${g.homeAbbr}): ${String(e?.message || e)}`;
            console.warn(`[sync] per-game fetch failed, continuing batch -> ${msg}`);
            gameErrors.push(msg);
          }
        }
        const merged = { ...g, ...detail.game || {} };
        const boxStatus = merged.state === "pre" ? "scheduled" : merged.state === "in" ? detailFailed ? "live_partial" : "live" : detailFailed || detail.box.length === 0 ? "missing" : "final_ready";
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
          status_zh: merged.state === "final" ? "\u5DF2\u7ED3\u675F" : merged.state === "in" ? "\u8FDB\u884C\u4E2D" : "\u672A\u5F00\u59CB",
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
          plays: withPlays ? merged.plays ?? [] : [],
          win_probability: merged.winProbability ?? [],
          meta: { ...merged.meta ?? {}, box_status: boxStatus }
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
                bio: dPl.bio ?? {}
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
              pts: s.pts,
              reb: s.reb,
              oreb: s.oreb,
              dreb: s.dreb,
              ast: s.ast,
              stl: s.stl,
              blk: s.blk,
              tov: s.tov,
              pf: s.pf,
              fgm: s.fgm,
              fga: s.fga,
              fg3m: s.fg3m,
              fg3a: s.fg3a,
              ftm: s.ftm,
              fta: s.fta,
              plus_minus: s.plusMinus
            });
            items++;
          }
        }
      }
    }
    if (!gamesOnly && provider instanceof HupuProvider) {
      const enrichLimit = Number(argv.find((a) => a.startsWith("--enrich="))?.split("=")[1] || 20);
      if (enrichLimit > 0) {
        const missing = await query(
          `SELECT id, bio FROM public.players WHERE (headshot_url IS NULL OR headshot_url LIKE 'https://gdc.hupucdn.com%') AND bio->>'hupu_slug' IS NOT NULL ORDER BY id DESC LIMIT $1`,
          [enrichLimit]
        );
        for (const row of missing) {
          try {
            const prof = await provider.fetchPlayerProfile(row.bio.hupu_slug);
            await pool2.query(
              `UPDATE public.players SET headshot_url = $2, jersey = coalesce($3, jersey), bio = bio || $4::jsonb WHERE id = $1`,
              [row.id, prof.headshotUrl ?? null, prof.jersey ?? null, JSON.stringify(prof.bio ?? {})]
            );
            items++;
          } catch (_) {
          }
        }
      }
    }
    if (!gamesOnly) {
      const [{ need_sal, need_name }] = await query(`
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
            const data = await r.json();
            const teamAbbr = data.team?.abbreviation;
            for (const a of data.athletes || []) {
              const name = String(a.fullName || "").trim();
              if (!name) continue;
              const sal = a.contract?.salary ? Number(a.contract.salary) : null;
              const contracts = sal ? JSON.stringify([{ season, salary: sal, team_abbr: teamAbbr || null }]) : null;
              const firstName = a.firstName ? String(a.firstName).trim() : null;
              const lastName = a.lastName ? String(a.lastName).trim() : null;
              const stripped = name.replace(/\s+(Jr\.?|Sr\.?|II|III|IV|V)$/i, "").trim();
              await pool2.query(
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
                [name, sal, contracts, a.jersey ? String(a.jersey) : null, firstName, lastName, stripped]
              );
            }
          } catch (_) {
          }
        }
      }
      try {
        const injRes = await fetch("https://site.api.espn.com/apis/site/v2/sports/basketball/nba/injuries");
        if (injRes.ok) {
          const injJson = await injRes.json();
          await pool2.query(`UPDATE public.players SET injury_status = NULL, injury_status_zh = NULL, injury = NULL WHERE injury_status IS NOT NULL`);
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
                short_comment: item.shortComment ?? null
              };
              await pool2.query(
                `UPDATE public.players SET injury_status = $2, injury_status_zh = $3, injury = $4::jsonb WHERE regexp_replace(lower(name), '[^a-z0-9]', '', 'g') = regexp_replace(lower($1), '[^a-z0-9]', '', 'g')`,
                [name, status, statusZh, JSON.stringify(injObj)]
              );
            }
          }
        }
      } catch (_) {
      }
    }
    if (!argv.includes("--no-agg")) {
      await recomputeSeasonStats(season, 2);
    }
    for (const d of touchedDates) {
      try {
        await settleLineups(query, { date: d });
      } catch (e) {
        console.warn(`[sync] settleLineups(${d}) skipped:`, e?.message || e);
      }
    }
    if (!gamesOnly) {
      await pool2.query(`DELETE FROM public.sync_runs WHERE started_at < now() - interval '30 days'`);
    }
    const partialErr = gameErrors.length > 0 ? `partial (${gameErrors.length} err): ${gameErrors.slice(0, 3).join("; ")}` : null;
    const finalStatus = gameErrors.length > 0 && items === 0 ? "error" : "ok";
    await pool2.query(`UPDATE public.sync_runs SET status=$2, items_synced=$3, error=$4, finished_at=now() WHERE id=$1`, [runId, finalStatus, items, partialErr]);
    console.log(`[sync] provider=${provider.name} status=${finalStatus}, items=${items}, errors=${gameErrors.length}`);
    return { runId, items, scope };
  } catch (err2) {
    await pool2.query(`UPDATE public.sync_runs SET status='error', error=$2, finished_at=now() WHERE id=$1`, [runId, String(err2?.message || err2)]);
    throw err2;
  }
}
if (import.meta.url === `file://${process.argv[1]}`) {
  run().finally(() => pool2.end());
}

// api/handlers.ts
var etToday = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York" }).format(/* @__PURE__ */ new Date());
var isDate = (s) => !!s && /^\d{4}-\d{2}-\d{2}$/.test(s);
var isId = (s) => !!s && /^\d{1,12}$/.test(s);
var CORS = { "access-control-allow-origin": "*", "access-control-allow-methods": "GET,POST,PUT,DELETE,OPTIONS", "access-control-allow-headers": "*" };
var json = (status, data, cache) => ({
  status,
  body: JSON.stringify(data),
  headers: { "content-type": "application/json; charset=utf-8", "cache-control": cache, ...CORS }
});
var err = (status, code, message) => json(status, { error: { code, message } }, "no-store");
var SHORT = "public, max-age=15, s-maxage=30, stale-while-revalidate=120";
var MID = "public, max-age=60, s-maxage=300, stale-while-revalidate=3600";
var LONG = "public, max-age=300, s-maxage=3600, stale-while-revalidate=86400";
var seasonLabel = (s) => `${s - 1}-${String(s).slice(2)}`;
var TEAM_BRIEF = (a) => `json_build_object('id',${a}.id,'abbr',${a}.abbr,'name',${a}.name,'name_zh',${a}.name_zh,'short_name',${a}.short_name,'short_name_zh',${a}.short_name_zh,'logo_url',${a}.logo_url,'color',${a}.color)`;
var TEAM_FULL = `t.id, t.abbr, t.name, t.name_zh, t.short_name, t.short_name_zh, t.location, t.color, t.alt_color, t.logo_url,
  t.conference, CASE t.conference WHEN 'East' THEN '\u4E1C\u90E8' ELSE '\u897F\u90E8' END AS conference_zh, t.division, t.division_zh,
  t.standing, t.standing->>'summary' AS standing_summary`;
var POSITIONS_ZH = {
  PG: "\u63A7\u7403\u540E\u536B",
  SG: "\u5F97\u5206\u540E\u536B",
  SF: "\u5C0F\u524D\u950B",
  PF: "\u5927\u524D\u950B",
  C: "\u4E2D\u950B",
  G: "\u540E\u536B",
  F: "\u524D\u950B",
  "G-F": "\u950B\u536B\u6447\u6446",
  "F-C": "\u950B\u7EBF/\u4E2D\u950B"
};
var curSeasonCache;
async function currentSeason() {
  if (curSeasonCache && Date.now() - curSeasonCache.at < 6e5) return curSeasonCache.v;
  const [r] = await q(`SELECT coalesce((SELECT max(season) FROM games), 2027) AS s`);
  curSeasonCache = { v: Number(r.s), at: Date.now() };
  return curSeasonCache.v;
}
var seasonOf = async (r) => Number(r.query.season) > 1990 ? Number(r.query.season) : await currentSeason();
var typeOf = (r) => [1, 2, 3, 5].includes(Number(r.query.season_type)) ? Number(r.query.season_type) : 2;
async function meta() {
  const season = await currentSeason();
  const seasons = await q(`SELECT season, array_agg(DISTINCT season_type ORDER BY season_type) AS types FROM (
    SELECT season, season_type FROM games UNION SELECT season, season_type FROM player_season_stats
  ) x GROUP BY season ORDER BY season DESC`);
  const teamsRows = await q(`SELECT id AS team_id, abbr, name_zh, short_name_zh, conference, division, division_zh FROM teams ORDER BY id`);
  const cats = (t) => LEADER_CATS.filter((c) => c.type === t && c.key !== "per" && c.key !== "nba_rating" && c.key !== "usage_rate" && c.key !== "vorp" && c.key !== "reb_rate" && c.key !== "pts_per_poss").map((c) => ({ key: c.key, kind: c.kind, ...STAT_LABELS[c.key] }));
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
    conferences_zh: { East: "\u4E1C\u90E8", West: "\u897F\u90E8" },
    stat_labels: STAT_LABELS,
    teams_zh: Object.fromEntries(teamsRows.map((t) => [t.team_id, t])),
    last_sync: sync ?? null
  }, MID);
}
async function teams(r) {
  const season = await seasonOf(r);
  const rows = await q(`SELECT ${TEAM_FULL} FROM teams t ORDER BY t.conference, (t.standing->>'conf_rank')::int NULLS LAST, t.abbr`);
  return json(200, { season, teams: rows }, MID);
}
async function teamDetail(r, id) {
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
  const team_stats = ts ? {
    season,
    season_type: stype,
    gp: ts.gp,
    stats: ts.ranks || {},
    from_box_scores: { gp: ts.gp, pts: ts.pts, reb: ts.reb, ast: ts.ast, stl: ts.stl, blk: ts.blk, tov: ts.tov, fg_pct: ts.fg_pct, fg3_pct: ts.fg3_pct, ft_pct: ts.ft_pct, oreb: ts.oreb, opp_pts: ts.opp_pts }
  } : null;
  return json(200, { team: t, executives: t.executives, roster, schedule, team_stats }, MID);
}
async function standings(r) {
  const season = await seasonOf(r);
  const rows = await q(`
    SELECT t.id, t.abbr, t.name, t.name_zh, t.short_name, t.short_name_zh, t.logo_url, t.color, t.conference, t.standing
    FROM teams t
    ORDER BY t.conference, (t.standing->>'conf_rank')::int NULLS LAST, t.abbr
  `);
  const mapConf = (conf, name, name_zh) => ({
    name,
    abbr: conf,
    name_zh,
    teams: rows.filter((x) => x.conference === conf).map((x, idx) => {
      const s = x.standing || {};
      return {
        rank: s.conf_rank ?? idx + 1,
        team: { id: x.id, abbr: x.abbr, name: x.name, name_zh: x.name_zh, short_name: x.short_name, short_name_zh: x.short_name_zh, logo_url: x.logo_url, color: x.color },
        wins: s.wins ?? 0,
        losses: s.losses ?? 0,
        win_pct: s.win_pct ?? 0,
        games_behind: s.games_behind ?? 0,
        home: s.home ?? "0-0",
        away: s.away ?? "0-0",
        conf: s.conf ?? "0-0",
        div: s.div ?? "0-0",
        last10: s.last10 ?? "0-0",
        streak: s.streak ?? "-",
        ppg: s.ppg ?? null,
        opp_ppg: s.opp_ppg ?? null,
        diff: s.diff ?? null,
        seed: s.seed ?? idx + 1,
        clincher: s.clincher ?? null
      };
    })
  });
  return json(200, {
    season,
    conferences: [mapConf("East", "Eastern Conference", "\u4E1C\u90E8"), mapConf("West", "Western Conference", "\u897F\u90E8")]
  }, MID);
}
async function teamStats(r) {
  const season = await seasonOf(r);
  const stype = typeOf(r);
  const rows = await q(`
    SELECT s.*, ${TEAM_BRIEF("t")} AS team
    FROM team_season_stats s
    JOIN teams t ON t.id=s.team_id
    WHERE s.season=$1 AND s.season_type=$2
  `, [season, stype]);
  const defs = [
    { key: "pts", zh: "\u5F97\u5206", en: "Points", order: "desc" },
    { key: "reb", zh: "\u7BEE\u677F", en: "Rebounds", order: "desc" },
    { key: "ast", zh: "\u52A9\u653B", en: "Assists", order: "desc" },
    { key: "stl", zh: "\u62A2\u65AD", en: "Steals", order: "desc" },
    { key: "blk", zh: "\u76D6\u5E3D", en: "Blocks", order: "desc" },
    { key: "tov", zh: "\u5931\u8BEF", en: "Turnovers", order: "asc" },
    { key: "fg_pct", zh: "\u6295\u7BEE\u547D\u4E2D\u7387", en: "FG%", order: "desc" },
    { key: "fg3_pct", zh: "\u4E09\u5206\u547D\u4E2D\u7387", en: "3P%", order: "desc" },
    { key: "ft_pct", zh: "\u7F5A\u7403\u547D\u4E2D\u7387", en: "FT%", order: "desc" },
    { key: "oreb", zh: "\u524D\u573A\u7BEE\u677F", en: "OREB", order: "desc" },
    { key: "opp_pts", zh: "\u5931\u5206", en: "Opp Points", order: "asc" }
  ];
  const categories = defs.map((d) => {
    const valid = rows.filter((x) => x[d.key] != null);
    valid.sort((a, b) => d.order === "asc" ? a[d.key] - b[d.key] : b[d.key] - a[d.key]);
    return {
      ...d,
      teams: valid.map((x, idx) => ({ rank: idx + 1, team: x.team, value: x[d.key], gp: x.gp }))
    };
  });
  return json(200, { season, season_type: stype, source: "box", categories }, MID);
}
async function players(r) {
  const season = await seasonOf(r);
  const stype = typeOf(r);
  const limit = Math.min(600, Math.max(1, Number(r.query.limit) || 50));
  const offset = Math.max(0, Number(r.query.offset) || 0);
  const qStr = (r.query.q || "").trim().toLowerCase();
  const teamId = isId(r.query.team) ? Number(r.query.team) : null;
  const pos = (r.query.position || "").trim().toUpperCase();
  const where = ["p.is_active"];
  const params = [season, stype];
  if (qStr) {
    params.push(`%${qStr}%`);
    where.push(`(lower(p.name) LIKE $${params.length} OR lower(coalesce(p.name_zh,'')) LIKE $${params.length})`);
  }
  if (teamId) {
    params.push(teamId);
    where.push(`p.team_id = $${params.length}`);
  }
  if (pos) {
    params.push(pos);
    where.push(`(p.pos_group = $${params.length} OR p.position = $${params.length})`);
  }
  const sqlWhere = where.join(" AND ");
  const [{ total }] = await q(`SELECT count(*)::int AS total FROM players p WHERE ${sqlWhere}`, params.slice(2).length ? params.slice(2) : []);
  const listParams = [season, stype, limit, offset];
  let idx = 4;
  const w2 = ["p.is_active"];
  if (qStr) {
    listParams.push(`%${qStr}%`);
    w2.push(`(lower(p.name) LIKE $${++idx} OR lower(coalesce(p.name_zh,'')) LIKE $${idx})`);
  }
  if (teamId) {
    listParams.push(teamId);
    w2.push(`p.team_id = $${++idx}`);
  }
  if (pos) {
    listParams.push(pos);
    w2.push(`(p.pos_group = $${++idx} OR p.position = $${idx})`);
  }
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
async function playerDetail(r, id) {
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
    id: p.id,
    name: p.name,
    name_zh: p.name_zh,
    first_name: p.first_name,
    last_name: p.last_name,
    short_name: p.short_name,
    team: p.team,
    position: p.position,
    position_zh: p.position_zh,
    jersey: p.jersey,
    headshot_url: p.headshot_url,
    height_in: bio.height_in ?? null,
    height: bio.height ?? null,
    weight_lb: bio.weight_lb ?? null,
    weight: bio.weight ?? null,
    birth_date: bio.birth_date ?? null,
    age: bio.age ?? null,
    birth_place: bio.birth_place ?? null,
    college: bio.college ?? null,
    draft: bio.draft ?? null,
    experience: bio.experience ?? null,
    debut_year: bio.debut_year ?? null,
    status: p.status,
    salary: p.salary,
    injury: p.injury,
    contracts: p.contracts || []
  };
  const [st] = await q(`SELECT * FROM player_season_stats WHERE player_id=$1 AND season=$2 AND season_type=$3`, [id, season, stype]);
  const ranks = st?.ranks || {};
  const pack = (keys) => {
    if (!st) return {};
    const out = {};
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
    game_log
  }, MID);
}
async function loadGameLog(id, season, stype) {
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
async function playerGamelog(r, id) {
  if (!isId(id)) return err(400, "bad_id", "invalid player id");
  const season = await seasonOf(r);
  const stype = typeOf(r);
  const game_log = await loadGameLog(id, season, stype);
  return json(200, { player_id: Number(id), season, season_type: stype, game_log }, MID);
}
async function leaders(r) {
  const season = await seasonOf(r);
  const stype = typeOf(r);
  const cat = r.query.category;
  const kind = r.query.type === "advanced" ? "advanced" : "basic";
  const limit = Math.min(100, Math.max(1, Number(r.query.limit) || (cat ? 30 : 5)));
  const buildCat = async (c) => {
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
      stats: { pts: row.pts, reb: row.reb, ast: row.ast, stl: row.stl, blk: row.blk, min: row.min, fg_pct: row.fg_pct, fg3_pct: row.fg3_pct, ft_pct: row.ft_pct }
    }));
  };
  if (cat) {
    const c = LEADER_CATS.find((x) => x.key === cat);
    if (!c) return err(400, "bad_category", `unknown category: ${cat}`);
    return json(200, {
      season,
      season_type: stype,
      category: { key: c.key, ...STAT_LABELS[c.key], type: c.type },
      leaders: await buildCat(c)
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
    const sorted = allRows.filter((row) => row[c.col] != null).sort((a, b) => Number(b[c.col]) - Number(a[c.col])).slice(0, limit).map((row, idx) => ({
      rank: idx + 1,
      value: row[c.col],
      gp: row.gp,
      player: row.player,
      team: row.team,
      stats: { pts: row.pts, reb: row.reb, ast: row.ast, stl: row.stl, blk: row.blk, min: row.min, fg_pct: row.fg_pct, fg3_pct: row.fg3_pct, ft_pct: row.ft_pct }
    }));
    return { key: c.key, ...STAT_LABELS[c.key], leaders: sorted };
  });
  return json(200, { season, season_type: stype, type: kind, categories: categories.filter((c) => c.leaders.length > 0) }, MID);
}
async function games(r) {
  const { date, from, to, team } = r.query;
  let sqlWhere = "";
  const params = [];
  if (isDate(from) && isDate(to)) {
    params.push(from, to);
    sqlWhere = "g.game_date BETWEEN $1 AND $2";
  } else if (isId(team)) {
    const season = await seasonOf(r);
    params.push(team, season);
    sqlWhere = "(g.home_team_id=$1 OR g.away_team_id=$1) AND g.season=$2";
  } else {
    const d = isDate(date) ? date : etToday();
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
    odds: g.meta?.odds?.[0] ?? null
  }));
  return json(200, { date: date || null, games: list }, SHORT);
}
async function gameDetail(r, id) {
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
  const groupBox = (tid) => {
    const players2 = boxRows.filter((x) => x.team_id === tid);
    const played = players2.filter((x) => !x.dnp);
    const sum = (k) => played.reduce((acc, row) => acc + (Number(row[k]) || 0), 0);
    return {
      team_id: tid,
      players: players2.map(({ minutes, ...x }) => ({ ...x, min: minutes })),
      totals: played.length ? { pts: sum("pts"), reb: sum("reb"), ast: sum("ast"), stl: sum("stl"), blk: sum("blk"), tov: sum("tov"), fgm: sum("fgm"), fga: sum("fga"), fg3m: sum("fg3m"), fg3a: sum("fg3a"), ftm: sum("ftm"), fta: sum("fta") } : null
    };
  };
  const team_stats = (g.team_stats || []).map((ts) => ({
    ...ts,
    team_id: ts.team_id ?? (ts.home_away === "home" ? g.home_team_id : g.away_team_id)
  }));
  const m = g.meta || {};
  return json(200, {
    game: {
      id: g.id,
      date: g.game_date,
      start_time: g.start_time,
      state: g.state,
      status: g.status,
      status_zh: g.status_zh,
      status_detail: g.status_detail,
      period: g.period,
      clock: g.clock,
      season: g.season,
      season_type: g.season_type,
      home: g.home,
      away: g.away,
      venue: m.venue ?? null,
      attendance: m.attendance ?? null,
      neutral_site: m.neutral_site ?? false,
      officials: m.officials ?? [],
      broadcasts: m.broadcasts ?? [],
      odds: m.odds ?? [],
      season_series: m.season_series ?? []
    },
    team_stats,
    box: [groupBox(g.away_team_id), groupBox(g.home_team_id)],
    leaders: g.leaders?.detail ?? [],
    injuries: m.injuries ?? [],
    win_probability: g.win_probability ?? [],
    plays: r.query.plays === "0" ? void 0 : g.plays ?? []
  }, g.state === "final" ? LONG : SHORT);
}
async function gamePlays(r, id) {
  if (!isId(id)) return err(400, "bad_id", "invalid game id");
  const [g] = await q(`SELECT state, plays FROM games WHERE id=$1`, [id]);
  if (!g) return err(404, "not_found", "game not found");
  const since = Number(r.query.since) || 0;
  const plays = (g.plays || []).filter((p) => (p.seq || 0) > since);
  return json(200, { game_id: Number(id), plays }, g.state === "final" ? LONG : SHORT);
}
async function injuries() {
  const rows = await q(`
    SELECT p.id, p.name, p.name_zh, p.position, p.headshot_url, p.injury_status, p.injury_status_zh, p.injury,
      ${TEAM_BRIEF("t")} AS team
    FROM players p
    JOIN teams t ON t.id=p.team_id
    WHERE p.injury_status IS NOT NULL
    ORDER BY t.id, p.name
  `);
  const byTeam = /* @__PURE__ */ new Map();
  for (const r of rows) {
    if (!byTeam.has(r.team.id)) byTeam.set(r.team.id, { team: r.team, injuries: [] });
    const inj = r.injury || {};
    byTeam.get(r.team.id).injuries.push({
      player: { id: r.id, name: r.name, name_zh: r.name_zh, position: r.position, headshot_url: r.headshot_url },
      status: r.injury_status,
      status_zh: r.injury_status_zh || INJURY_ZH[r.injury_status] || r.injury_status,
      date: inj.date ?? null,
      type: inj.type ?? null,
      detail: inj.detail ?? null,
      side: inj.side ?? null,
      return_date: inj.return_date ?? null,
      short_comment: inj.short_comment ?? null
    });
  }
  return json(200, { updated_at: (/* @__PURE__ */ new Date()).toISOString(), teams: Array.from(byTeam.values()) }, MID);
}
var SUPER_ADMIN_EMAIL = (process.env.SUPER_ADMIN_EMAIL || "liuyang19900520@gmail.com").toLowerCase();
var SUPABASE_URL = process.env.TARO_APP_SUPABASE_URL || "https://mskiqxypbmgcgxhziqjh.supabase.co";
var SUPABASE_ANON_KEY = process.env.TARO_APP_SUPABASE_ANON_KEY || "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im1za2lxeHlwYm1nY2d4aHppcWpoIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTYyNzc0OTUsImV4cCI6MjExMTg1MzQ5NX0.Tm6VedgutFpZ3JKmQJgyaYZpLfMTjNN54Rx50c4PRiY";
var WECHAT_APPID = (process.env.WECHAT_APPID || "wxd1f487978b59e764").trim();
var WECHAT_APPSECRET = (process.env.WECHAT_APPSECRET || "").trim();
var DEFAULT_SALARY_CAP = 185e6;
var WX_TOKEN_TTL_SEC = 30 * 24 * 3600;
function wxSigningKey() {
  const secret = (process.env.APP_JWT_SECRET || WECHAT_APPSECRET || "").trim();
  if (!secret) return null;
  return createHash("sha256").update(`nba-v2-wx-jwt:${secret}`).digest();
}
function signWxToken(userId, openid) {
  const key = wxSigningKey();
  if (!key) throw new Error("Missing WECHAT_APPSECRET / APP_JWT_SECRET");
  const payload = Buffer.from(
    JSON.stringify({ sub: userId, openid, prv: "wechat_mp", exp: Math.floor(Date.now() / 1e3) + WX_TOKEN_TTL_SEC })
  ).toString("base64url");
  const sig = createHmac("sha256", key).update(payload).digest("base64url");
  return `wx.${payload}.${sig}`;
}
function verifyWxToken(token) {
  if (!token.startsWith("wx.")) return null;
  const key = wxSigningKey();
  if (!key) return null;
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  const [, payload, sig] = parts;
  const expected = createHmac("sha256", key).update(payload).digest();
  let got;
  try {
    got = Buffer.from(sig, "base64url");
  } catch {
    return null;
  }
  if (got.length !== expected.length || !timingSafeEqual(got, expected)) return null;
  try {
    const obj = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    if (!obj?.sub || !obj?.exp || obj.exp < Math.floor(Date.now() / 1e3)) return null;
    return { sub: String(obj.sub), openid: String(obj.openid || "") };
  } catch {
    return null;
  }
}
function parseBody(req) {
  if (!req.body) return {};
  try {
    return JSON.parse(req.body);
  } catch {
    return {};
  }
}
function bearerToken(req) {
  const raw = req.headers?.authorization || req.headers?.Authorization;
  const authHeader = Array.isArray(raw) ? raw[0] : raw;
  return authHeader?.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
}
async function getAuthUser(req) {
  const token = bearerToken(req);
  if (!token) return null;
  if (token.startsWith("wx.")) {
    const verified = verifyWxToken(token);
    if (!verified) return null;
    const [row] = await q(
      `SELECT u.id, u.nickname, u.avatar_url, u.friend_code,
         (SELECT ui.provider_uid FROM public.user_identities ui WHERE ui.user_id = u.id AND ui.provider = 'email' LIMIT 1) AS email
       FROM public.users u WHERE u.id = $1::uuid AND u.deleted_at IS NULL`,
      [verified.sub]
    );
    if (!row) return null;
    return {
      id: row.id,
      email: String(row.email || "").toLowerCase(),
      nickname: row.nickname || "\u5FAE\u4FE1\u7403\u8FF7",
      avatar_url: row.avatar_url ?? null,
      friend_code: row.friend_code ?? null,
      openid: verified.openid || null
    };
  }
  const r = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
    headers: {
      Authorization: `Bearer ${token}`,
      ...SUPABASE_ANON_KEY ? { apikey: SUPABASE_ANON_KEY } : {}
    }
  });
  if (!r.ok) return null;
  const u = await r.json();
  if (!u?.id) return null;
  const email = String(u.email || "").toLowerCase();
  const meta2 = u.user_metadata || {};
  const nickname = String(meta2.full_name || meta2.name || (email ? email.split("@")[0] : "NBA \u7403\u8FF7")).slice(0, 60);
  const avatarUrl = meta2.avatar_url || meta2.picture || null;
  const [existing] = await q(
    `SELECT id, deleted_at FROM public.users WHERE id = $1::uuid`,
    [u.id]
  );
  if (existing?.deleted_at) return null;
  const [savedUser] = await q(
    `INSERT INTO public.users (id, nickname, avatar_url) VALUES ($1::uuid, $2, $3)
     ON CONFLICT (id) DO UPDATE SET nickname = COALESCE(NULLIF(public.users.nickname, 'NBA Fan'), EXCLUDED.nickname),
       avatar_url = COALESCE(EXCLUDED.avatar_url, public.users.avatar_url)
     RETURNING id, nickname, avatar_url, friend_code`,
    [u.id, nickname, avatarUrl]
  );
  if (email) {
    await q(
      `INSERT INTO public.user_identities (user_id, provider, provider_uid, meta)
       VALUES ($1::uuid, 'email', $2, $3::jsonb)
       ON CONFLICT (provider, provider_uid) DO UPDATE SET last_login_at = now(), meta = EXCLUDED.meta`,
      [u.id, email, JSON.stringify({ auth_provider: u.app_metadata?.provider || "google" })]
    );
  }
  return {
    id: u.id,
    email,
    nickname: savedUser?.nickname || nickname,
    avatar_url: savedUser?.avatar_url ?? avatarUrl,
    friend_code: savedUser?.friend_code ?? null
  };
}
async function wechatLogin(req) {
  if (!WECHAT_APPSECRET) {
    return err(503, "wechat_not_configured", "\u670D\u52A1\u7AEF\u5C1A\u672A\u914D\u7F6E WECHAT_APPSECRET\uFF0C\u8BF7\u5148\u5728 Vercel \u73AF\u5883\u53D8\u91CF\u4E2D\u914D\u7F6E\u540E\u518D\u4F7F\u7528\u5FAE\u4FE1\u767B\u5F55");
  }
  const body = parseBody(req);
  const code = String(body.code || "").trim();
  if (!code) return err(400, "bad_code", "\u7F3A\u5C11\u5FAE\u4FE1\u767B\u5F55 code");
  const reqNickname = typeof body.nickname === "string" ? body.nickname.trim().slice(0, 40) : "";
  const reqAvatar = typeof body.avatar_url === "string" ? body.avatar_url.trim().slice(0, 500) : "";
  const wxUrl = `https://api.weixin.qq.com/sns/jscode2session?appid=${encodeURIComponent(WECHAT_APPID)}&secret=${encodeURIComponent(WECHAT_APPSECRET)}&js_code=${encodeURIComponent(code)}&grant_type=authorization_code`;
  const wxRes = await fetch(wxUrl);
  const wxData = await wxRes.json().catch(() => ({}));
  if (!wxRes.ok || wxData.errcode || !wxData.openid) {
    return err(400, "wechat_auth_failed", `\u5FAE\u4FE1\u767B\u5F55\u6821\u9A8C\u5931\u8D25: ${wxData.errmsg || wxData.errcode || wxRes.status}`);
  }
  const openid = String(wxData.openid);
  const unionid = wxData.unionid ? String(wxData.unionid) : null;
  const [existingIdentity] = await q(
    `SELECT user_id FROM public.user_identities WHERE provider = 'wechat_mp' AND provider_uid = $1`,
    [openid]
  );
  const currentAuthed = await getAuthUser(req);
  let userId;
  let bound = false;
  if (currentAuthed) {
    if (existingIdentity && existingIdentity.user_id !== currentAuthed.id) {
      return err(409, "wechat_already_bound", "\u8BE5\u5FAE\u4FE1\u5DF2\u7ED1\u5B9A\u5176\u4ED6\u8D26\u53F7\uFF0C\u8BF7\u76F4\u63A5\u9000\u51FA\u540E\u4F7F\u7528\u5FAE\u4FE1\u4E00\u952E\u767B\u5F55");
    }
    userId = currentAuthed.id;
    await q(
      `INSERT INTO public.user_identities (user_id, provider, provider_uid, unionid, app_id, meta)
       VALUES ($1::uuid, 'wechat_mp', $2, $3, $4, $5::jsonb)
       ON CONFLICT (provider, provider_uid) DO UPDATE SET last_login_at = now(), unionid = COALESCE(EXCLUDED.unionid, public.user_identities.unionid)`,
      [userId, openid, unionid, WECHAT_APPID, JSON.stringify({ app_id: WECHAT_APPID })]
    );
    bound = true;
  } else if (existingIdentity?.user_id) {
    userId = existingIdentity.user_id;
    await q(
      `UPDATE public.user_identities SET last_login_at = now(), unionid = COALESCE($2, unionid)
       WHERE provider = 'wechat_mp' AND provider_uid = $1`,
      [openid, unionid]
    );
  } else {
    const defaultNick = reqNickname || `\u5FAE\u4FE1\u7403\u8FF7_${openid.slice(-4)}`;
    const [created] = await q(
      `INSERT INTO public.users (nickname, avatar_url) VALUES ($1, $2) RETURNING id`,
      [defaultNick, reqAvatar || null]
    );
    userId = created.id;
    await q(
      `INSERT INTO public.user_identities (user_id, provider, provider_uid, unionid, app_id, meta)
       VALUES ($1::uuid, 'wechat_mp', $2, $3, $4, $5::jsonb)`,
      [userId, openid, unionid, WECHAT_APPID, JSON.stringify({ app_id: WECHAT_APPID })]
    );
  }
  if (reqNickname || reqAvatar) {
    await q(
      `UPDATE public.users SET
         nickname = COALESCE(NULLIF($2, ''), nickname),
         avatar_url = COALESCE(NULLIF($3, ''), avatar_url)
       WHERE id = $1::uuid`,
      [userId, reqNickname, reqAvatar]
    );
  }
  const [userRow] = await q(
    `SELECT u.id, u.nickname, u.avatar_url, u.friend_code,
       (SELECT ui.provider_uid FROM public.user_identities ui WHERE ui.user_id = u.id AND ui.provider = 'email' LIMIT 1) AS email
     FROM public.users u WHERE u.id = $1::uuid`,
    [userId]
  );
  const accessToken = signWxToken(userId, openid);
  return json(200, {
    access_token: accessToken,
    bound,
    user: {
      id: userRow.id,
      email: userRow.email || void 0,
      name: userRow.nickname,
      avatar_url: userRow.avatar_url || void 0,
      friend_code: userRow.friend_code || void 0,
      openid,
      provider: "wechat_mp"
    }
  }, "no-store");
}
async function updateMe(req) {
  const user = await requireUser(req);
  if ("status" in user) return user;
  const body = parseBody(req);
  const nickname = typeof body.nickname === "string" ? body.nickname.trim().slice(0, 40) : "";
  const avatarUrl = typeof body.avatar_url === "string" ? body.avatar_url.trim().slice(0, 500) : "";
  if (!nickname && !avatarUrl) return err(400, "bad_body", "\u8BF7\u8F93\u5165\u8981\u66F4\u65B0\u7684\u6635\u79F0\u6216\u5934\u50CF");
  const [saved] = await q(
    `UPDATE public.users SET
       nickname = COALESCE(NULLIF($2, ''), nickname),
       avatar_url = COALESCE(NULLIF($3, ''), avatar_url)
     WHERE id = $1::uuid
     RETURNING id, nickname, avatar_url, friend_code`,
    [user.id, nickname, avatarUrl]
  );
  return json(200, { user: { ...user, nickname: saved.nickname, avatar_url: saved.avatar_url, friend_code: saved.friend_code } }, "no-store");
}
async function deleteMe(req) {
  const user = await requireUser(req);
  if ("status" in user) return user;
  await q(`DELETE FROM public.user_identities WHERE user_id = $1::uuid`, [user.id]);
  await q(`DELETE FROM public.group_members WHERE user_id = $1::uuid`, [user.id]);
  await q(`DELETE FROM public.friendships WHERE requester_id = $1::uuid OR addressee_id = $1::uuid`, [user.id]).catch(() => {
  });
  await q(`DELETE FROM public.lineups WHERE user_id = $1::uuid`, [user.id]);
  await q(
    `UPDATE public.users SET deleted_at = now(), nickname = 'Deleted User', avatar_url = NULL WHERE id = $1::uuid`,
    [user.id]
  );
  return json(200, { ok: true, deleted: true }, "no-store");
}
async function requireUser(req) {
  const token = bearerToken(req);
  if (!token) return err(401, "unauthorized", "\u8BF7\u5148\u767B\u5F55\u540E\u518D\u64CD\u4F5C");
  const u = await getAuthUser(req);
  if (!u) return err(401, "unauthorized", "\u767B\u5F55\u51ED\u8BC1\u5DF2\u8FC7\u671F\u6216\u65E0\u6548");
  return u;
}
async function requireSuperAdmin(req) {
  const u = await requireUser(req);
  if ("status" in u) return u;
  if (!u.email || u.email !== SUPER_ADMIN_EMAIL) {
    return err(403, "forbidden", "\u4EC5\u8D85\u7EA7\u7BA1\u7406\u5458\u53EF\u8BBF\u95EE");
  }
  return u;
}
async function adminSyncStatus(req) {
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
  const toMb = (b) => Math.round(Number(b || 0) / (1024 * 1024) * 10) / 10;
  const dbMb = toMb(dbSize?.db_bytes || 0);
  return json(200, {
    admin_email: auth.email,
    today_et: today,
    counts,
    db_usage: {
      db_mb: dbMb,
      limit_mb: 500,
      pct: Math.round(dbMb / 500 * 1e3) / 10,
      games_mb: toMb(dbSize?.games_bytes || 0),
      player_game_stats_mb: toMb(dbSize?.pgs_bytes || 0),
      players_mb: toMb(dbSize?.players_bytes || 0)
    },
    upcoming_by_date: upcoming,
    recent_runs: runs
  }, "no-store");
}
async function adminSync(req) {
  const auth = await requireSuperAdmin(req);
  if ("status" in auth) return auth;
  const body = parseBody(req);
  const mode = body.mode === "schedule" ? "schedule" : body.mode === "full" ? "full" : "live";
  const argv = mode === "schedule" ? ["--provider=hupu", "--days-back=1", "--ahead=7", "--enrich=0", "--no-agg"] : mode === "full" ? ["--provider=hupu", "--days-back=1", "--ahead=3"] : ["--provider=hupu", "--games-only", "--days-back=1", "--ahead=1"];
  const result = await run(argv);
  return json(200, { ok: true, mode, ...result }, "no-store");
}
async function cronSync(req) {
  const cronSecret = process.env.CRON_SECRET;
  const token = bearerToken(req);
  const isVercelCron = !!req.headers?.["x-vercel-cron"];
  if (cronSecret) {
    if (token !== cronSecret) return err(401, "unauthorized", "invalid cron secret");
  } else if (!isVercelCron) {
    const auth = await requireSuperAdmin(req);
    if ("status" in auth) return auth;
  }
  const result = await run(["--provider=hupu", "--games-only", "--days-back=1", "--ahead=2"]);
  return json(200, { ok: true, ...result }, "no-store");
}
async function hydratePlayersByIds(ids, season) {
  if (!ids.length) return /* @__PURE__ */ new Map();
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
  return new Map(rows.map((r) => [Number(r.id), r]));
}
async function getMe(req) {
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
async function getGroupDetail(req, id) {
  if (!isId(id)) return err(400, "bad_id", "invalid group id");
  const user = await requireUser(req);
  if ("status" in user) return user;
  const date = isDate(req.query.date) ? req.query.date : etToday();
  const [g] = await q(
    `SELECT g.id, g.name, g.invite_code, g.owner_id, g.salary_cap, g.rules, g.created_at,
       gm.role,
       EXISTS (SELECT 1 FROM public.lineups l WHERE l.group_id = g.id AND l.locked = true) AS has_locked_history
     FROM public.groups g
     LEFT JOIN public.group_members gm ON gm.group_id = g.id AND gm.user_id = $2::uuid
     WHERE g.id = $1`,
    [id, user.id]
  );
  if (!g) return err(404, "not_found", "\u623F\u95F4\u4E0D\u5B58\u5728");
  if (!g.role) return err(403, "not_member", "\u4F60\u5DF2\u4E0D\u518D\u662F\u8BE5\u623F\u95F4\u6210\u5458");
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
    [id, date]
  );
  const [slateMeta] = await q(
    `SELECT MIN(start_time) AS first_tipoff FROM public.games WHERE game_date = $1::date`,
    [date]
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
      has_locked_history: !!g.has_locked_history
    },
    members
  }, "no-store");
}
async function createGroup(req) {
  const user = await requireUser(req);
  if ("status" in user) return user;
  const body = parseBody(req);
  const name = String(body.name || "").trim().slice(0, 40) || `${user.nickname} \u7684\u8001\u53CB\u5C40`;
  const cap = Math.min(3e8, Math.max(1e8, Number(body.salary_cap) || DEFAULT_SALARY_CAP));
  const rules = body.rules && typeof body.rules === "object" ? body.rules : {};
  const [group] = await q(
    `INSERT INTO public.groups (name, owner_id, salary_cap, rules)
     VALUES ($1, $2::uuid, $3, $4::jsonb)
     RETURNING id, name, invite_code, owner_id, salary_cap, rules, created_at`,
    [name, user.id, cap, JSON.stringify(rules)]
  );
  await q(
    `INSERT INTO public.group_members (group_id, user_id, role) VALUES ($1, $2::uuid, 'owner') ON CONFLICT DO NOTHING`,
    [group.id, user.id]
  );
  return json(200, { group: { ...group, role: "owner", member_count: 1, has_locked_history: false } }, "no-store");
}
async function joinGroup(req) {
  const user = await requireUser(req);
  if ("status" in user) return user;
  const body = parseBody(req);
  const code = String(body.code || "").trim().replace(/^#/, "");
  if (!code) return err(400, "bad_code", "\u8BF7\u8F93\u5165\u623F\u95F4\u9080\u8BF7\u7801");
  const [group] = await q(
    `SELECT id, name, invite_code, owner_id, salary_cap, rules, created_at,
       EXISTS (SELECT 1 FROM public.lineups l WHERE l.group_id = public.groups.id AND l.locked = true) AS has_locked_history
     FROM public.groups WHERE lower(invite_code) = lower($1)`,
    [code]
  );
  if (!group) return err(404, "not_found", `\u672A\u627E\u5230\u9080\u8BF7\u7801\u4E3A #${code} \u7684\u623F\u95F4`);
  const [existingMem] = await q(
    `SELECT role FROM public.group_members WHERE group_id = $1 AND user_id = $2::uuid`,
    [group.id, user.id]
  );
  const alreadyMember = !!existingMem;
  if (!alreadyMember) {
    await q(
      `INSERT INTO public.group_members (group_id, user_id, role) VALUES ($1, $2::uuid, 'member') ON CONFLICT DO NOTHING`,
      [group.id, user.id]
    );
  }
  const [{ cnt }] = await q(`SELECT count(*)::int AS cnt FROM public.group_members WHERE group_id = $1`, [group.id]);
  const role = group.owner_id === user.id ? "owner" : "member";
  return json(200, { already_member: alreadyMember, group: { ...group, role, member_count: cnt, has_locked_history: !!group.has_locked_history } }, "no-store");
}
async function updateGroupRules(req, id) {
  if (!isId(id)) return err(400, "bad_id", "invalid group id");
  const user = await requireUser(req);
  if ("status" in user) return user;
  const [g] = await q(`SELECT id, owner_id, name, salary_cap, rules FROM public.groups WHERE id = $1`, [id]);
  if (!g) return err(404, "not_found", "\u623F\u95F4\u4E0D\u5B58\u5728");
  if (g.owner_id !== user.id) return err(403, "forbidden", "\u4EC5\u623F\u4E3B\u53EF\u4EE5\u4FEE\u6539\u623F\u95F4\u89C4\u5219");
  const [{ has_history }] = await q(
    `SELECT EXISTS (SELECT 1 FROM public.lineups WHERE group_id = $1 AND locked = true) AS has_history`,
    [id]
  );
  const body = parseBody(req);
  const changingScoringOrCap = body.salary_cap !== void 0 && Number(body.salary_cap) !== Number(g.salary_cap) || body.rules !== void 0 && JSON.stringify(body.rules) !== JSON.stringify(g.rules || {});
  if (has_history && changingScoringOrCap) {
    return err(409, "rules_locked", "\u8BE5\u623F\u95F4\u5DF2\u6709\u53C2\u8D5B\u8BB0\u5F55\uFF0C\u65E0\u6CD5\u4FEE\u6539\u89C4\u5219\u6216\u85AA\u8D44\u5E3D\uFF0C\u8BF7\u4F7F\u7528\u65B0\u89C4\u5219\u521B\u5EFA\u623F\u95F4");
  }
  const nextName = body.name ? String(body.name).trim().slice(0, 40) : g.name;
  const nextCap = body.salary_cap ? Math.min(3e8, Math.max(1e8, Number(body.salary_cap))) : g.salary_cap;
  const nextRules = body.rules && typeof body.rules === "object" ? body.rules : g.rules;
  const [updated] = await q(
    `UPDATE public.groups SET name = $2, salary_cap = $3, rules = $4::jsonb WHERE id = $1
     RETURNING id, name, invite_code, owner_id, salary_cap, rules, created_at`,
    [id, nextName, nextCap, JSON.stringify(nextRules)]
  );
  return json(200, { group: { ...updated, role: "owner", has_locked_history: !!has_history } }, "no-store");
}
async function leaveGroup(req, id) {
  if (!isId(id)) return err(400, "bad_id", "invalid group id");
  const user = await requireUser(req);
  if ("status" in user) return user;
  const [g] = await q(`SELECT id, owner_id FROM public.groups WHERE id = $1`, [id]);
  if (!g) return err(404, "not_found", "\u623F\u95F4\u4E0D\u5B58\u5728");
  if (g.owner_id === user.id) {
    const others = await q(
      `SELECT user_id FROM public.group_members WHERE group_id = $1 AND user_id <> $2::uuid ORDER BY joined_at ASC LIMIT 1`,
      [id, user.id]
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
async function deleteGroup(req, id) {
  if (!isId(id)) return err(400, "bad_id", "invalid group id");
  const user = await requireUser(req);
  if ("status" in user) return user;
  const [g] = await q(`SELECT id, owner_id FROM public.groups WHERE id = $1`, [id]);
  if (!g) return err(404, "not_found", "\u623F\u95F4\u4E0D\u5B58\u5728");
  if (g.owner_id !== user.id) return err(403, "forbidden", "\u4EC5\u623F\u4E3B\u53EF\u4EE5\u89E3\u6563\u623F\u95F4");
  await q(`DELETE FROM public.groups WHERE id = $1`, [id]);
  return json(200, { ok: true, deleted: true }, "no-store");
}
async function inviteFriendToGroup(req, id) {
  if (!isId(id)) return err(400, "bad_id", "invalid group id");
  const user = await requireUser(req);
  if ("status" in user) return user;
  const [g] = await q(`SELECT id, name, invite_code, owner_id, salary_cap, rules FROM public.groups WHERE id = $1`, [id]);
  if (!g) return err(404, "not_found", "\u623F\u95F4\u4E0D\u5B58\u5728");
  if (g.owner_id !== user.id) return err(403, "forbidden", "\u4EC5\u623F\u4E3B\u53EF\u76F4\u63A5\u9080\u8BF7\u597D\u53CB\u8FDB\u623F");
  const body = parseBody(req);
  const friendUserId = String(body.friend_user_id || "").trim();
  if (!/^[0-9a-f-]{36}$/i.test(friendUserId)) return err(400, "bad_friend_id", "\u65E0\u6548\u7684\u597D\u53CB ID");
  const [rel] = await q(
    `SELECT id FROM public.friendships
     WHERE status = 'accepted'
       AND ((requester_id = $1::uuid AND addressee_id = $2::uuid)
         OR (requester_id = $2::uuid AND addressee_id = $1::uuid))`,
    [user.id, friendUserId]
  );
  if (!rel) return err(403, "not_friends", "\u53CC\u65B9\u5C1A\u672A\u6210\u4E3A\u597D\u53CB\uFF0C\u8BF7\u5148\u901A\u8FC7\u597D\u53CB\u7801\u6DFB\u52A0\u5E76\u63A5\u53D7\u597D\u53CB");
  await q(
    `INSERT INTO public.group_members (group_id, user_id, role) VALUES ($1, $2::uuid, 'member') ON CONFLICT DO NOTHING`,
    [g.id, friendUserId]
  );
  const [{ cnt }] = await q(`SELECT count(*)::int AS cnt FROM public.group_members WHERE group_id = $1`, [g.id]);
  return json(200, { ok: true, group: { ...g, role: "owner", member_count: cnt } }, "no-store");
}
async function getFriends(req) {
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
  const friends = [];
  const incoming_requests = [];
  const outgoing_requests = [];
  for (const r of rows) {
    const isReq = r.requester_id === user.id;
    const other = isReq ? { user_id: r.addressee_id, nickname: r.addr_nickname, avatar_url: r.addr_avatar, friend_code: r.addr_code } : { user_id: r.requester_id, nickname: r.req_nickname, avatar_url: r.req_avatar, friend_code: r.req_code };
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
    outgoing_requests
  }, "no-store");
}
async function requestFriend(req) {
  const user = await requireUser(req);
  if ("status" in user) return user;
  const body = parseBody(req);
  const code = String(body.friend_code || "").trim().replace(/^#/, "").toUpperCase();
  if (!code) return err(400, "bad_code", "\u8BF7\u8F93\u5165\u597D\u53CB\u7801");
  const [target] = await q(`SELECT id, nickname, avatar_url, friend_code FROM public.users WHERE upper(friend_code) = $1`, [code]);
  if (!target) return err(404, "not_found", `\u672A\u627E\u5230\u597D\u53CB\u7801\u4E3A ${code} \u7684\u7528\u6237`);
  if (target.id === user.id) return err(400, "self_request", "\u4E0D\u80FD\u6DFB\u52A0\u81EA\u5DF1\u4E3A\u597D\u53CB");
  const [existing] = await q(
    `SELECT id, requester_id, addressee_id, status FROM public.friendships
     WHERE (requester_id = $1::uuid AND addressee_id = $2::uuid)
        OR (requester_id = $2::uuid AND addressee_id = $1::uuid)`,
    [user.id, target.id]
  );
  if (existing) {
    if (existing.status === "accepted") return err(409, "already_friends", "\u4F60\u4EEC\u5DF2\u7ECF\u662F\u597D\u53CB\u4E86");
    if (existing.status === "pending") {
      if (existing.addressee_id === user.id) {
        const [acc] = await q(`UPDATE public.friendships SET status = 'accepted' WHERE id = $1 RETURNING id, status`, [existing.id]);
        return json(200, { ok: true, friendship: acc, auto_accepted: true, target }, "no-store");
      }
      return err(409, "already_pending", "\u5DF2\u53D1\u9001\u8FC7\u597D\u53CB\u8BF7\u6C42\uFF0C\u7B49\u5F85\u5BF9\u65B9\u786E\u8BA4");
    }
    const [reopened] = await q(
      `UPDATE public.friendships SET requester_id = $2::uuid, addressee_id = $3::uuid, status = 'pending' WHERE id = $1 RETURNING id, status`,
      [existing.id, user.id, target.id]
    );
    return json(200, { ok: true, friendship: reopened, target }, "no-store");
  }
  const [created] = await q(
    `INSERT INTO public.friendships (requester_id, addressee_id, status) VALUES ($1::uuid, $2::uuid, 'pending') RETURNING id, status`,
    [user.id, target.id]
  );
  return json(200, { ok: true, friendship: created, target }, "no-store");
}
async function respondFriend(req, id) {
  if (!isId(id)) return err(400, "bad_id", "invalid friendship id");
  const user = await requireUser(req);
  if ("status" in user) return user;
  const body = parseBody(req);
  const action = body.action === "accept" ? "accepted" : body.action === "decline" ? "declined" : "";
  if (!action) return err(400, "bad_action", "action \u5FC5\u987B\u4E3A accept \u6216 decline");
  const [f] = await q(`SELECT id, requester_id, addressee_id, status FROM public.friendships WHERE id = $1`, [id]);
  if (!f) return err(404, "not_found", "\u597D\u53CB\u8BF7\u6C42\u4E0D\u5B58\u5728");
  if (f.addressee_id !== user.id) return err(403, "forbidden", "\u4EC5\u88AB\u8BF7\u6C42\u4EBA\u53EF\u5904\u7406\u8BE5\u597D\u53CB\u8BF7\u6C42");
  if (f.status !== "pending") return err(400, "not_pending", "\u8BE5\u597D\u53CB\u8BF7\u6C42\u5DF2\u5904\u7406");
  const [updated] = await q(`UPDATE public.friendships SET status = $2 WHERE id = $1 RETURNING id, requester_id, addressee_id, status, updated_at`, [id, action]);
  return json(200, { ok: true, friendship: updated }, "no-store");
}
async function getHistory(req) {
  const user = await requireUser(req);
  if ("status" in user) return user;
  const unsettled = await q(
    `SELECT DISTINCT l.game_date::text AS game_date, l.group_id
     FROM public.lineups l
     LEFT JOIN public.lineup_results r ON r.lineup_id = l.id
     WHERE l.user_id = $1::uuid AND l.locked = true AND (r.id IS NULL OR r.status <> 'final')
     ORDER BY l.game_date::text DESC
     LIMIT 20`,
    [user.id]
  );
  for (const row of unsettled) {
    await settleLineups(q, {
      date: row.game_date,
      groupId: row.group_id != null ? Number(row.group_id) : null,
      soloUserId: row.group_id == null ? user.id : null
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
    group_name: r.group_id ? r.group_name || "\u597D\u53CB\u623F\u95F4" : "\u4E2A\u4EBA\u5355\u6392",
    status: r.status,
    is_final: r.status === "final",
    score: Number(r.score) || 0,
    rank: r.status === "final" && r.rank != null ? Number(r.rank) : null,
    total_entries: Number(r.total_entries) || 1,
    total_salary: Number(r.total_salary) || 0,
    locked: !!r.locked,
    settled_at: r.settled_at ?? null,
    slots: r.slots_snapshot || {}
  }));
  const settled = records.filter((x) => x.is_final);
  const avgScore = settled.length ? Math.round(settled.reduce((s, x) => s + x.score, 0) / settled.length * 10) / 10 : 0;
  const bestScore = settled.length ? Math.max(...settled.map((x) => x.score)) : 0;
  const wins = settled.filter((x) => x.mode === "room" && x.rank === 1).length;
  return json(200, {
    summary: {
      total_games: records.length,
      settled_games: settled.length,
      avg_score: avgScore,
      best_score: bestScore,
      wins
    },
    records
  }, "no-store");
}
async function getLineup(req) {
  const user = await requireUser(req);
  if ("status" in user) return user;
  const date = isDate(req.query.date) ? req.query.date : etToday();
  const groupId = isId(req.query.group_id) ? Number(req.query.group_id) : null;
  if (groupId) {
    const [mem] = await q(
      `SELECT role FROM public.group_members WHERE group_id = $1 AND user_id = $2::uuid`,
      [groupId, user.id]
    );
    if (!mem) return err(403, "not_member", "\u4F60\u5DF2\u4E0D\u518D\u662F\u8BE5\u623F\u95F4\u6210\u5458");
  }
  const [row] = groupId ? await q(`SELECT * FROM public.lineups WHERE user_id = $1::uuid AND game_date = $2::date AND group_id = $3`, [user.id, date, groupId]) : await q(`SELECT * FROM public.lineups WHERE user_id = $1::uuid AND game_date = $2::date AND group_id IS NULL`, [user.id, date]);
  if (!row) return json(200, { date, group_id: groupId, locked: false, total_salary: 0, slots: {} }, "no-store");
  const slotIds = extractSlotIds(row.slots);
  const pMap = await hydratePlayersByIds(Object.values(slotIds), await currentSeason());
  const hydrated = {};
  for (const k of LINEUP_SLOT_KEYS) {
    if (slotIds[k] && pMap.has(slotIds[k])) hydrated[k] = pMap.get(slotIds[k]);
  }
  return json(200, {
    id: row.id,
    date: row.game_date,
    group_id: row.group_id,
    locked: row.locked,
    total_salary: Number(row.total_salary) || 0,
    version: Number(row.version) || 1,
    updated_at: row.updated_at ?? null,
    slots: hydrated
  }, "no-store");
}
async function saveLineup(req) {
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
      [groupId, user.id]
    );
    if (!gm) return err(403, "not_member", "\u4F60\u8FD8\u4E0D\u662F\u8BE5\u623F\u95F4\u6210\u5458");
    salaryCap = Number(gm.salary_cap) || DEFAULT_SALARY_CAP;
  }
  const slotIds = extractSlotIds(body.slots);
  const pidList = Object.values(slotIds);
  if (new Set(pidList).size !== pidList.length) return err(400, "duplicate_player", "\u540C\u4E00\u540D\u7403\u5458\u4E0D\u80FD\u91CD\u590D\u4E0A\u9635");
  if (locked && pidList.length < 5) return err(400, "incomplete_lineup", `\u8BF7\u5148\u9009\u6EE1 5 \u540D\u7403\u5458 (${pidList.length}/5)`);
  const pRows = pidList.length ? await q(`SELECT id, salary, team_id, position, pos_group, name, name_zh FROM public.players WHERE id = ANY($1::bigint[])`, [pidList]) : [];
  if (pRows.length !== pidList.length) return err(400, "invalid_player", "\u9635\u5BB9\u5305\u542B\u4E0D\u5B58\u5728\u7684\u7403\u5458");
  const pById = new Map(pRows.map((p) => [Number(p.id), p]));
  const totalSalary = pidList.reduce((sum, pid) => sum + (Number(pById.get(pid)?.salary) || 0), 0);
  if (locked && totalSalary > salaryCap) {
    const diffM = ((totalSalary - salaryCap) / 1e6).toFixed(2);
    return err(400, "over_cap", `\u9635\u5BB9\u603B\u85AA\u8D44\u8D85\u51FA\u4E0A\u9650 $${diffM}M\uFF08\u4E0A\u9650 $${(salaryCap / 1e6).toFixed(1)}M\uFF09`);
  }
  const slotBase = { C: "C", F1: "F", F2: "F", G1: "G", G2: "G" };
  for (const k of LINEUP_SLOT_KEYS) {
    const pid = slotIds[k];
    if (!pid) continue;
    const pl = pById.get(pid);
    const posStr = String(pl?.position || "").toUpperCase();
    const grpStr = String(pl?.pos_group || "").toUpperCase();
    const base = slotBase[k];
    if ((posStr || grpStr) && !posStr.includes(base) && grpStr !== base) {
      return err(400, "wrong_position", `${pl?.name_zh || pl?.name || pid} (${pl?.position || grpStr}) \u4E0D\u80FD\u653E\u5165 ${k} \u69FD\u4F4D`);
    }
  }
  const [existing] = groupId ? await q(`SELECT id, game_date, group_id, slots, total_salary, locked, version FROM public.lineups WHERE user_id = $1::uuid AND game_date = $2::date AND group_id = $3`, [user.id, date, groupId]) : await q(`SELECT id, game_date, group_id, slots, total_salary, locked, version FROM public.lineups WHERE user_id = $1::uuid AND game_date = $2::date AND group_id IS NULL`, [user.id, date]);
  const oldIds = extractSlotIds(existing?.slots);
  const changedPids = /* @__PURE__ */ new Set();
  for (const k of LINEUP_SLOT_KEYS) {
    if (oldIds[k] !== slotIds[k]) {
      if (oldIds[k]) changedPids.add(oldIds[k]);
      if (slotIds[k]) changedPids.add(slotIds[k]);
    }
  }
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
        version: Number(existing.version) || 1
      }
    }, "no-store");
  }
  const pidsToCheckTipOff = new Set(changedPids);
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
        isCancelled ? `${sp.name_zh || sp.name} \u7684\u6BD4\u8D5B\u5DF2\u5EF6\u671F\u6216\u53D6\u6D88\uFF0C\u65E0\u6CD5\u9501\u5B9A\u8BE5\u9635\u5BB9` : `${sp.name_zh || sp.name} \u7684\u6BD4\u8D5B\u5DF2\u5F00\u59CB\u6216\u7ED3\u675F\uFF0C\u65E0\u6CD5\u4FEE\u6539\u6216\u9501\u5B9A\u8BE5\u9635\u5BB9`
      );
    }
  }
  const storedSlots = {};
  for (const k of LINEUP_SLOT_KEYS) {
    if (slotIds[k]) storedSlots[k] = { player_id: slotIds[k], salary: Number(pById.get(slotIds[k])?.salary) || 0 };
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
async function getMatchups(req) {
  const date = isDate(req.query.date) ? req.query.date : etToday();
  const groupId = isId(req.query.group_id) ? Number(req.query.group_id) : null;
  const user = await getAuthUser(req);
  let group = null;
  if (groupId) {
    if (!user) return err(401, "unauthorized", "\u8BF7\u5148\u767B\u5F55\u540E\u67E5\u770B\u623F\u95F4\u6392\u540D");
    const [g] = await q(
      `SELECT id, name, invite_code, owner_id, salary_cap, rules,
         EXISTS (SELECT 1 FROM public.lineups l WHERE l.group_id = public.groups.id AND l.locked = true) AS has_locked_history
       FROM public.groups WHERE id = $1`,
      [groupId]
    );
    if (!g) return err(404, "not_found", "\u623F\u95F4\u4E0D\u5B58\u5728");
    const [mem] = await q(`SELECT role FROM public.group_members WHERE group_id = $1 AND user_id = $2::uuid`, [groupId, user.id]);
    if (!mem) return err(403, "not_member", "\u4EC5\u623F\u95F4\u6210\u5458\u53EF\u67E5\u770B\u8BE5\u623F\u95F4\u6392\u540D");
    group = { ...g, role: mem.role, has_locked_history: !!g.has_locked_history };
  }
  const lineupRows = groupId ? await q(`
        SELECT l.id, l.user_id, l.slots, l.total_salary, l.locked, u.nickname, u.avatar_url
        FROM public.lineups l
        JOIN public.users u ON u.id = l.user_id
        WHERE l.game_date = $1::date AND l.group_id = $2 AND l.locked = true
      `, [date, groupId]) : user ? await q(`
          SELECT l.id, l.user_id, l.slots, l.total_salary, l.locked, u.nickname, u.avatar_url
          FROM public.lineups l
          JOIN public.users u ON u.id = l.user_id
          WHERE l.game_date = $1::date AND l.user_id = $2::uuid AND l.group_id IS NULL AND l.locked = true
        `, [date, user.id]) : [];
  const allPlayerIds = /* @__PURE__ */ new Set();
  const parsedEntries = lineupRows.map((r) => {
    const slotIds = extractSlotIds(r.slots);
    Object.values(slotIds).forEach((pid) => pid && allPlayerIds.add(pid));
    return { ...r, slotIds };
  });
  let isPreview = false;
  if (parsedEntries.length === 0 && !groupId && req.query.slots) {
    const guestSlots = {};
    for (const part of String(req.query.slots).split(",")) {
      const [k, v] = part.split(":");
      if (LINEUP_SLOT_KEYS.includes(k) && isId(v)) {
        guestSlots[k] = Number(v);
        allPlayerIds.add(Number(v));
      }
    }
    if (Object.keys(guestSlots).length > 0) {
      isPreview = true;
      parsedEntries.push({
        user_id: user?.id || "guest",
        nickname: user?.nickname || "\u6211 (\u672C\u5730\u9884\u89C8)",
        avatar_url: user?.avatar_url || null,
        total_salary: 0,
        locked: false,
        slotIds: guestSlots
      });
    }
  }
  const pMap = await hydratePlayersByIds(Array.from(allPlayerIds), await currentSeason());
  const pidArray = Array.from(allPlayerIds);
  const realStatsRows = pidArray.length ? await q(`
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
      `, [pidArray, date]) : [];
  const boxByPlayer = /* @__PURE__ */ new Map();
  const readinessByPlayer = /* @__PURE__ */ new Map();
  for (const r of realStatsRows) {
    const pid = Number(r.player_id);
    if (readinessByPlayer.has(pid)) continue;
    const state = r.game_state || "none";
    const readiness = classifyGameReadiness(r);
    readinessByPlayer.set(pid, { gameId: r.game_id ? Number(r.game_id) : null, readiness });
    const isHome = r.home_team_id && Number(r.home_team_id) === Number(r.player_team_id);
    const opponent = r.game_id ? isHome ? r.away_team : r.home_team : null;
    const statusText = readiness === "missing_stats" ? "\u5F85\u7EDF\u8BA1" : state === "final" ? "\u5DF2\u5B8C\u8D5B" : state === "in" ? `${r.period ? `Q${r.period}` : "\u8FDB\u884C\u4E2D"} ${r.clock || ""}`.trim() : state === "pre" ? "\u672A\u5F00\u8D5B" : "\u672C\u65E5\u65E0\u8D5B";
    const hasStats = r.pts !== null || r.minutes !== null || r.dnp === true;
    boxByPlayer.set(Number(r.player_id), {
      game_id: r.game_id ? Number(r.game_id) : null,
      game_state: state,
      game_status: r.game_status || state,
      start_time: r.start_time ?? null,
      period: r.period ?? null,
      clock: r.clock ?? null,
      home_away: r.game_id ? isHome ? "home" : "away" : null,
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
      has_stats: hasStats
    });
  }
  const lockedEntries = parsedEntries.filter((e) => e.locked);
  const scopeBasis = lockedEntries.length > 0 ? lockedEntries : parsedEntries;
  const referencedGameReadiness = /* @__PURE__ */ new Map();
  for (const e of scopeBasis) {
    for (const pid of Object.values(e.slotIds)) {
      if (!pid) continue;
      const info = readinessByPlayer.get(Number(pid));
      if (info?.gameId) referencedGameReadiness.set(info.gameId, info.readiness);
    }
  }
  const settlement_status = scopeBasis.length > 0 ? computeSettlementStatus(Array.from(referencedGameReadiness.values()), date, etToday()) : "pending";
  const is_final = !isPreview && settlement_status === "final";
  const rules = group?.rules || {};
  const rawEntries = parsedEntries.map((e) => {
    let totalScore = 0;
    let liveCount = 0;
    let finalCount = 0;
    let missingStatsCount = 0;
    const agg = { pts: 0, reb: 0, ast: 0, stl: 0, blk: 0, tov: 0 };
    const slotItems = {};
    for (const k of LINEUP_SLOT_KEYS) {
      const pid = e.slotIds[k];
      if (!pid || !pMap.has(pid)) continue;
      const player = pMap.get(pid);
      const box = boxByPlayer.get(pid) || {
        game_state: "none",
        game_status: "none",
        start_time: null,
        opponent: null,
        box_readiness: "none",
        status: "pre",
        statusText: "\u672C\u65E5\u65E0\u8D5B",
        dnp: false,
        min: 0,
        pts: 0,
        reb: 0,
        ast: 0,
        stl: 0,
        blk: 0,
        tov: 0,
        fg3m: 0,
        fg: "0/0",
        has_stats: false
      };
      if (box.game_state === "in") liveCount++;
      if (box.game_state === "final") finalCount++;
      if (box.box_readiness === "missing_stats") missingStatsCount++;
      const score = calcPlayerFantasy(box, rules);
      totalScore += score.total;
      agg.pts += box.pts;
      agg.reb += box.reb;
      agg.ast += box.ast;
      agg.stl += box.stl;
      agg.blk += box.blk;
      agg.tov += box.tov;
      slotItems[k] = { player, box, score };
    }
    const computedSalary = Number(e.total_salary) || Object.values(e.slotIds).reduce((s, pid) => s + (Number(pMap.get(pid)?.salary) || 0), 0);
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
      slot_items: slotItems
    };
  }).sort((a, b) => b.score - a.score);
  const ranked = assignCompetitionRanks(rawEntries).map(({ rank, ...rest }) => ({
    ...rest,
    provisional_rank: groupId ? rank : null,
    rank: is_final && groupId ? rank : is_final ? 1 : null
  }));
  if (user && lockedEntries.length > 0) {
    try {
      await settleLineups(q, { date, groupId, soloUserId: groupId ? null : user.id });
    } catch (e) {
      console.warn("[matchups] settleLineups skipped:", e?.message || e);
    }
  }
  const members = groupId ? (await q(`
        SELECT gm.user_id, gm.role, u.nickname, u.avatar_url
        FROM public.group_members gm
        JOIN public.users u ON u.id = gm.user_id
        WHERE gm.group_id = $1
        ORDER BY gm.joined_at ASC
      `, [groupId])).map((m) => ({
    user_id: m.user_id,
    nickname: m.nickname,
    avatar_url: m.avatar_url,
    role: m.role,
    has_lineup: ranked.some((e) => e.user_id === m.user_id && e.locked)
  })) : [];
  const [slateMeta] = await q(
    `SELECT MIN(start_time) AS first_tipoff FROM public.games WHERE game_date = $1::date`,
    [date]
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
    checked_at: (/* @__PURE__ */ new Date()).toISOString(),
    members,
    entries: ranked
  }, "no-store");
}
async function route(req) {
  if (req.method === "OPTIONS") return { status: 204, headers: CORS, body: "" };
  const p = req.path.replace(/\/+$/, "") || "/";
  try {
    if (p === "/api/v1/health") return json(200, { ok: true, db: "ok", time: (/* @__PURE__ */ new Date()).toISOString() }, "no-store");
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
  } catch (e) {
    console.error("[api error]", p, e);
    return err(500, "internal_error", String(e?.message || e));
  }
}

// api/vercel.ts
function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on("data", (c) => chunks.push(Buffer.isBuffer(c) ? c : Buffer.from(c)));
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}
async function handler(req, res) {
  const url2 = new URL(req.url || "/", "http://localhost");
  const query2 = {};
  url2.searchParams.forEach((v, k) => {
    query2[k] = v;
  });
  const method = req.method || "GET";
  const body = method === "GET" || method === "HEAD" || method === "OPTIONS" ? void 0 : typeof req.body === "string" ? req.body : req.body ? JSON.stringify(req.body) : await readBody(req);
  const r = await route({ method, path: url2.pathname, query: query2, headers: req.headers, body });
  res.writeHead(r.status, r.headers);
  res.end(method === "HEAD" ? void 0 : r.body);
}
export {
  handler as default
};
