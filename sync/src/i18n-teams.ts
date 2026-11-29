export interface TeamMeta {
  id: number;
  abbr: string;
  name: string;
  name_zh: string;
  short_name: string;
  short_name_zh: string;
  location: string;
  conference: "East" | "West";
  division: string;
  division_zh: string;
  color: string;
  alt_color: string;
}

export const NBA_TEAMS: TeamMeta[] = [
  { id: 1, abbr: "ATL", name: "Atlanta Hawks", name_zh: "亚特兰大老鹰", short_name: "Hawks", short_name_zh: "老鹰", location: "Atlanta", conference: "East", division: "Southeast", division_zh: "东南赛区", color: "#E03A3E", alt_color: "#C1D32F" },
  { id: 2, abbr: "BOS", name: "Boston Celtics", name_zh: "波士顿凯尔特人", short_name: "Celtics", short_name_zh: "凯尔特人", location: "Boston", conference: "East", division: "Atlantic", division_zh: "大西洋赛区", color: "#007A33", alt_color: "#BA9653" },
  { id: 3, abbr: "BKN", name: "Brooklyn Nets", name_zh: "布鲁克林篮网", short_name: "Nets", short_name_zh: "篮网", location: "Brooklyn", conference: "East", division: "Atlantic", division_zh: "大西洋赛区", color: "#000000", alt_color: "#FFFFFF" },
  { id: 4, abbr: "CHA", name: "Charlotte Hornets", name_zh: "夏洛特黄蜂", short_name: "Hornets", short_name_zh: "黄蜂", location: "Charlotte", conference: "East", division: "Southeast", division_zh: "东南赛区", color: "#1D1160", alt_color: "#00788C" },
  { id: 5, abbr: "CHI", name: "Chicago Bulls", name_zh: "芝加哥公牛", short_name: "Bulls", short_name_zh: "公牛", location: "Chicago", conference: "East", division: "Central", division_zh: "中部赛区", color: "#CE1141", alt_color: "#000000" },
  { id: 6, abbr: "CLE", name: "Cleveland Cavaliers", name_zh: "克利夫兰骑士", short_name: "Cavaliers", short_name_zh: "骑士", location: "Cleveland", conference: "East", division: "Central", division_zh: "中部赛区", color: "#860038", alt_color: "#FDBB30" },
  { id: 7, abbr: "DAL", name: "Dallas Mavericks", name_zh: "达拉斯独行侠", short_name: "Mavericks", short_name_zh: "独行侠", location: "Dallas", conference: "West", division: "Southwest", division_zh: "西南赛区", color: "#00538C", alt_color: "#B8C4CA" },
  { id: 8, abbr: "DEN", name: "Denver Nuggets", name_zh: "丹佛掘金", short_name: "Nuggets", short_name_zh: "掘金", location: "Denver", conference: "West", division: "Northwest", division_zh: "西北赛区", color: "#0E2240", alt_color: "#FEC524" },
  { id: 9, abbr: "DET", name: "Detroit Pistons", name_zh: "底特律活塞", short_name: "Pistons", short_name_zh: "活塞", location: "Detroit", conference: "East", division: "Central", division_zh: "中部赛区", color: "#C8102E", alt_color: "#1D42BA" },
  { id: 10, abbr: "GSW", name: "Golden State Warriors", name_zh: "金州勇士", short_name: "Warriors", short_name_zh: "勇士", location: "Golden State", conference: "West", division: "Pacific", division_zh: "太平洋赛区", color: "#1D428A", alt_color: "#FFC72C" },
  { id: 11, abbr: "HOU", name: "Houston Rockets", name_zh: "休斯顿火箭", short_name: "Rockets", short_name_zh: "火箭", location: "Houston", conference: "West", division: "Southwest", division_zh: "西南赛区", color: "#CE1141", alt_color: "#C4CED4" },
  { id: 12, abbr: "IND", name: "Indiana Pacers", name_zh: "印第安纳步行者", short_name: "Pacers", short_name_zh: "步行者", location: "Indiana", conference: "East", division: "Central", division_zh: "中部赛区", color: "#002D62", alt_color: "#FDBB30" },
  { id: 13, abbr: "LAC", name: "LA Clippers", name_zh: "洛杉矶快船", short_name: "Clippers", short_name_zh: "快船", location: "Los Angeles", conference: "West", division: "Pacific", division_zh: "太平洋赛区", color: "#C8102E", alt_color: "#1D428A" },
  { id: 14, abbr: "LAL", name: "Los Angeles Lakers", name_zh: "洛杉矶湖人", short_name: "Lakers", short_name_zh: "湖人", location: "Los Angeles", conference: "West", division: "Pacific", division_zh: "太平洋赛区", color: "#552583", alt_color: "#FDB927" },
  { id: 15, abbr: "MEM", name: "Memphis Grizzlies", name_zh: "孟菲斯灰熊", short_name: "Grizzlies", short_name_zh: "灰熊", location: "Memphis", conference: "West", division: "Southwest", division_zh: "西南赛区", color: "#5D76A9", alt_color: "#12173F" },
  { id: 16, abbr: "MIA", name: "Miami Heat", name_zh: "迈阿密热火", short_name: "Heat", short_name_zh: "热火", location: "Miami", conference: "East", division: "Southeast", division_zh: "东南赛区", color: "#98002E", alt_color: "#F9A01B" },
  { id: 17, abbr: "MIL", name: "Milwaukee Bucks", name_zh: "密尔沃基雄鹿", short_name: "Bucks", short_name_zh: "雄鹿", location: "Milwaukee", conference: "East", division: "Central", division_zh: "中部赛区", color: "#00471B", alt_color: "#EEE1C6" },
  { id: 18, abbr: "MIN", name: "Minnesota Timberwolves", name_zh: "明尼苏达森林狼", short_name: "Timberwolves", short_name_zh: "森林狼", location: "Minnesota", conference: "West", division: "Northwest", division_zh: "西北赛区", color: "#0C2340", alt_color: "#236192" },
  { id: 19, abbr: "NOP", name: "New Orleans Pelicans", name_zh: "新奥尔良鹈鹕", short_name: "Pelicans", short_name_zh: "鹈鹕", location: "New Orleans", conference: "West", division: "Southwest", division_zh: "西南赛区", color: "#0C2340", alt_color: "#C8102E" },
  { id: 20, abbr: "NYK", name: "New York Knicks", name_zh: "纽约尼克斯", short_name: "Knicks", short_name_zh: "尼克斯", location: "New York", conference: "East", division: "Atlantic", division_zh: "大西洋赛区", color: "#006BB6", alt_color: "#F58426" },
  { id: 21, abbr: "OKC", name: "Oklahoma City Thunder", name_zh: "俄克拉荷马城雷霆", short_name: "Thunder", short_name_zh: "雷霆", location: "Oklahoma City", conference: "West", division: "Northwest", division_zh: "西北赛区", color: "#007AC1", alt_color: "#EF3B24" },
  { id: 22, abbr: "ORL", name: "Orlando Magic", name_zh: "奥兰多魔术", short_name: "Magic", short_name_zh: "魔术", location: "Orlando", conference: "East", division: "Southeast", division_zh: "东南赛区", color: "#0077C0", alt_color: "#C4CED4" },
  { id: 23, abbr: "PHI", name: "Philadelphia 76ers", name_zh: "费城76人", short_name: "76ers", short_name_zh: "76人", location: "Philadelphia", conference: "East", division: "Atlantic", division_zh: "大西洋赛区", color: "#006BB6", alt_color: "#ED174C" },
  { id: 24, abbr: "PHX", name: "Phoenix Suns", name_zh: "菲尼克斯太阳", short_name: "Suns", short_name_zh: "太阳", location: "Phoenix", conference: "West", division: "Pacific", division_zh: "太平洋赛区", color: "#1D1160", alt_color: "#E56020" },
  { id: 25, abbr: "POR", name: "Portland Trail Blazers", name_zh: "波特兰开拓者", short_name: "Trail Blazers", short_name_zh: "开拓者", location: "Portland", conference: "West", division: "Northwest", division_zh: "西北赛区", color: "#E03A3E", alt_color: "#000000" },
  { id: 26, abbr: "SAC", name: "Sacramento Kings", name_zh: "萨克拉门托国王", short_name: "Kings", short_name_zh: "国王", location: "Sacramento", conference: "West", division: "Pacific", division_zh: "太平洋赛区", color: "#5A2D81", alt_color: "#63727A" },
  { id: 27, abbr: "SAS", name: "San Antonio Spurs", name_zh: "圣安东尼奥马刺", short_name: "Spurs", short_name_zh: "马刺", location: "San Antonio", conference: "West", division: "Southwest", division_zh: "西南赛区", color: "#000000", alt_color: "#C4CED4" },
  { id: 28, abbr: "TOR", name: "Toronto Raptors", name_zh: "多伦多猛龙", short_name: "Raptors", short_name_zh: "猛龙", location: "Toronto", conference: "East", division: "Atlantic", division_zh: "大西洋赛区", color: "#CE1141", alt_color: "#000000" },
  { id: 29, abbr: "UTA", name: "Utah Jazz", name_zh: "犹他爵士", short_name: "Jazz", short_name_zh: "爵士", location: "Utah", conference: "West", division: "Northwest", division_zh: "西北赛区", color: "#002B5C", alt_color: "#F9A01B" },
  { id: 30, abbr: "WAS", name: "Washington Wizards", name_zh: "华盛顿奇才", short_name: "Wizards", short_name_zh: "奇才", location: "Washington", conference: "East", division: "Southeast", division_zh: "东南赛区", color: "#002B5C", alt_color: "#E31837" },
];

const ABBR_ALIAS: Record<string, string> = {
  GS: "GSW", NO: "NOP", NY: "NYK", SA: "SAS", UTAH: "UTA", WSH: "WAS", PHO: "PHX", BRK: "BKN", CHO: "CHA",
};

export function findTeamByAbbr(abbr: string): TeamMeta | undefined {
  const norm = ABBR_ALIAS[abbr.toUpperCase()] || abbr.toUpperCase();
  return NBA_TEAMS.find((t) => t.abbr === norm);
}

export const POSITION_ZH: Record<string, string> = {
  PG: "控球后卫", SG: "得分后卫", SF: "小前锋", PF: "大前锋", C: "中锋",
  G: "后卫", F: "前锋", "G-F": "锋卫摇摆", "F-G": "锋卫摇摆", "F-C": "锋线/中锋", "C-F": "锋线/中锋",
};

export function posGroup(pos?: string | null): "G" | "F" | "C" | null {
  const p = (pos || "").toUpperCase();
  if (p.includes("C")) return "C";
  if (p.includes("F")) return "F";
  if (p.includes("G")) return "G";
  return null;
}

export const INJURY_STATUS_ZH: Record<string, string> = {
  Out: "缺阵", "Day-To-Day": "每日观察", Questionable: "出战成疑",
  Doubtful: "大概率缺阵", Probable: "大概率出战", Suspension: "禁赛",
};
