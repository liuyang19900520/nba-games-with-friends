import fs from "node:fs";
import path from "node:path";
import type { DataProvider, NormalizedGame, NormalizedPlayer, NormalizedPlayerGameStat, NormalizedTeam } from "../provider.ts";
import { NBA_TEAMS } from "../i18n-teams.ts";

const IMG_DIR = path.resolve(import.meta.dirname, "../../../app/static/img/players");

const HEADERS = {
  "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
  Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
  "Accept-Language": "zh-CN,zh;q=0.9,en;q=0.8",
};

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const TEAM_BY_ZH = new Map<string, string>();
for (const t of NBA_TEAMS) {
  TEAM_BY_ZH.set(t.short_name_zh, t.abbr);
  TEAM_BY_ZH.set(t.name_zh, t.abbr);
}
TEAM_BY_ZH.set("独行侠", "DAL");
TEAM_BY_ZH.set("快船", "LAC");
TEAM_BY_ZH.set("开拓者", "POR");
TEAM_BY_ZH.set("森林狼", "MIN");
TEAM_BY_ZH.set("76人", "PHI");

function abbrFromZh(zh: string): string | undefined {
  const clean = zh.replace(/\s+/g, "").trim();
  if (TEAM_BY_ZH.has(clean)) return TEAM_BY_ZH.get(clean);
  for (const [k, v] of TEAM_BY_ZH.entries()) {
    if (clean.includes(k)) return v;
  }
  return undefined;
}

const stripTags = (s: string) => s.replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();
const parsePair = (s: string): [number, number] => {
  const m = /(\d+)\s*-\s*(\d+)/.exec(s);
  return m ? [Number(m[1]), Number(m[2])] : [0, 0];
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

export class HupuProvider implements DataProvider {
  readonly name = "hupu";
  private discoveredPlayers = new Map<string, NormalizedPlayer>();

  private async getHtml(url: string): Promise<string> {
    let lastErr: unknown;
    for (let attempt = 1; attempt <= 3; attempt++) {
      await sleep(attempt === 1 ? 250 : 1200 * attempt);
      try {
        const res = await fetch(url, { headers: HEADERS, signal: AbortSignal.timeout(15000) });
        if (!res.ok) throw new Error(`Hupu ${url} -> HTTP ${res.status}`);
        return await res.text();
      } catch (err) {
        lastErr = err;
      }
    }
    throw lastErr;
  }

  async fetchTeams(): Promise<NormalizedTeam[]> {
    const html = await this.getHtml("https://nba.hupu.com/standings");
    const trs = html.match(/<tr[\s\S]*?<\/tr>/g) || [];
    const out: NormalizedTeam[] = [];
    let currentConf: "East" | "West" = "East";

    for (const tr of trs) {
      const txt = stripTags(tr);
      if (txt.includes("东部") && txt.includes("排名")) { currentConf = "East"; continue; }
      if (txt.includes("西部") && txt.includes("排名")) { currentConf = "West"; continue; }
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
          summary: `#${rank} in ${currentConf}ern Conference`,
        },
      });
    }
    return out;
  }

  async fetchGames(fromDate: string, toDate: string): Promise<NormalizedGame[]> {
    // Hupu schedule pages are indexed by Beijing date (UTC+8), ~13h ahead of US Eastern.
    // An ET evening game on `toDate` appears on Hupu's `toDate + 1` Beijing date page.
    const toPlusOne = new Date(`${toDate}T00:00:00Z`);
    toPlusOne.setUTCDate(toPlusOne.getUTCDate() + 1);
    const days = dateRange(fromDate, toPlusOne.toISOString().slice(0, 10));
    const byId = new Map<string, NormalizedGame>();

    for (const day of days) {
      const html = await this.getHtml(`https://nba.hupu.com/games/${day}`);
      const chunks = html.split('<div class="list_box">').slice(1);
      for (const chunk of chunks) {
        // Extract team names (and optional scores) from <div class="txt"> inside team_vs_a_1 and team_vs_a_2
        const txtBlocks = [...chunk.matchAll(/<div class="txt">([\s\S]*?)<\/div>/g)].map((m) => m[1]);
        if (txtBlocks.length < 2) continue;
        const parseTxt = (block: string) => {
          const numM = /<span class="num[^"]*">\s*([^<]*)\s*<\/span>/.exec(block);
          const aM = /<a[^>]*>([^<]+)<\/a>/.exec(block);
          return { score: numM ? parseInt(numM[1], 10) : NaN, name: aM ? aM[1].trim() : "" };
        };
        const t1 = parseTxt(txtBlocks[0]);
        const t2 = parseTxt(txtBlocks[1]);
        if (!t1.name || !t2.name) continue;

        // Hupu lists away/top or team1 vs team2; match boxscore ID
        const boxM = /games\/boxscore\/(\d+)/.exec(chunk);
        const gameId = boxM ? boxM[1] : `${day}-${t1.name}-${t2.name}`;

        const score1 = t1.score;
        const abbr1 = abbrFromZh(t1.name);
        const score2 = t2.score;
        const abbr2 = abbrFromZh(t2.name);
        if (!abbr1 || !abbr2) continue;

        const statusM = /<div class="team_vs_b">[\s\S]*?<span class="b">([\s\S]*?)<\/span>/.exec(chunk);
        const statusTxt = statusM ? stripTags(statusM[1]) : "";
        const isFinal = statusTxt.includes("已结束") || statusTxt.includes("Final");
        const hasScore = (Number.isFinite(score1) && score1 > 0) || (Number.isFinite(score2) && score2 > 0);
        const isLive = !isFinal && (hasScore || statusTxt.includes("进行中") || statusTxt.includes("节") || statusTxt.includes("加时") || statusTxt.includes("半场"));
        const state: "pre" | "in" | "final" = isFinal ? "final" : isLive ? "in" : "pre";

        // Hupu displays Beijing time (UTC+8); parse HH:MM if pre
        const timeM = /(\d{2}):(\d{2})/.exec(statusTxt);
        const startIso = timeM
          ? new Date(`${day}T${timeM[1]}:${timeM[2]}:00+08:00`).toISOString()
          : `${day}T02:00:00Z`;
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
          statusDetail: state === "pre" ? "未开始" : (statusTxt || (state === "final" ? "已结束" : "进行中")),
          awayScore: Number.isFinite(score1) ? score1 : 0,
          homeScore: Number.isFinite(score2) ? score2 : 0,
        });
      }
    }
    return Array.from(byId.values());
  }

  async fetchGameDetail(gameExternalId: string): Promise<{ game?: Partial<NormalizedGame>; box: NormalizedPlayerGameStat[] }> {
    if (!/^\d+$/.test(gameExternalId)) return { box: [] };
    const html = await this.getHtml(`https://nba.hupu.com/games/boxscore/${gameExternalId}`);
    const box: NormalizedPlayerGameStat[] = [];
    const awayLines: number[] = [];
    const homeLines: number[] = [];
    const sections = html.split('<div class="table_list_live">');
    // Section 0 has quarter linescores
    for (const tr of sections[0]?.match(/<tr[\s\S]*?<\/tr>/g) || []) {
      const cells = (tr.match(/<td[\s\S]*?<\/td>/g) || []).map(stripTags);
      if (cells.length >= 5 && cells.length <= 8 && !tr.includes("/players/") && abbrFromZh(cells[0])) {
        const qs = cells.slice(1, -1).map((x) => parseInt(x, 10) || 0);
        if (!awayLines.length) awayLines.push(...qs);
        else if (!homeLines.length) homeLines.push(...qs);
      }
    }

    // Sections 1..N are team boxscore tables with <h2>TeamName（客队/主队）</h2>
    for (const sec of sections.slice(1)) {
      const h2M = /<h2[^>]*>([^<]+)<\/h2>/i.exec(sec);
      const secTeam = h2M ? abbrFromZh(h2M[1].replace(/（.*?）/g, "")) : undefined;
      if (!secTeam) continue;
      let isStarter = true;
      for (const tr of sec.match(/<tr[\s\S]*?<\/tr>/g) || []) {
        const txt = stripTags(tr);
        if (txt.includes("首发")) { isStarter = true; continue; }
        if (txt.includes("替补")) { isStarter = false; continue; }
        const cells = (tr.match(/<td[\s\S]*?<\/td>/g) || []).map(stripTags);
        const playerM = /nba\.hupu\.com\/players\/([a-z0-9-]+)-(\d+)\.html[^>]*>([^<]+)<\/a>/i.exec(tr);
        if (!playerM || cells.length < 15) continue;

        const [, slug, pid, nameZh] = playerM;
        const pos = cells[1] || undefined;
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
            bio: { hupu_slug: `${slug}-${pid}` },
          });
        }

        box.push({
          gameExternalId,
          playerExternalId: pid,
          teamAbbr: secTeam,
          starter: isStarter,
          dnp: mins === 0,
          minutes: mins,
          pts, reb, oreb, dreb, ast, stl, blk, tov, pf,
          fgm, fga, fg3m, fg3a, ftm, fta, plusMinus,
        });
      }
    }

    // Fetch Chinese Play-by-Play
    const plays: any[] = [];
    try {
      const pbpHtml = await this.getHtml(`https://nba.hupu.com/games/playbyplay/${gameExternalId}`);
      const trs = pbpHtml.match(/<tr[\s\S]*?<\/tr>/g) || [];
      let period = 1;
      let seq = 0;
      for (const tr of trs) {
        const cells = (tr.match(/<td[\s\S]*?<\/td>/g) || []).map(stripTags);
        if (cells.length !== 4) continue;
        const [clock, teamZh, text, scoreStr] = cells;
        if (clock === "时间" || !text) continue;
        if (text.includes("第二节开始")) period = 2;
        else if (text.includes("第三节开始")) period = 3;
        else if (text.includes("第四节开始")) period = 4;
        else if (text.includes("加时")) period = Math.max(5, period + (text.includes("开始") ? 1 : 0));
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
          scoring: text.includes("命中") || text.includes("罚球"),
          away_score: awayScore,
          home_score: homeScore,
        });
      }
    } catch (_) { /* ignore PBP if unavailable */ }

    return {
      game: {
        ...(awayLines.length || homeLines.length ? { linescores: { away: awayLines, home: homeLines } } : {}),
        ...(plays.length ? { plays } : {}),
      },
      box,
    };
  }

  async fetchPlayerProfile(slugAndId: string): Promise<{ headshotUrl?: string; jersey?: string; bio?: Record<string, any> }> {
    const html = await this.getHtml(`https://nba.hupu.com/players/${slugAndId}.html`);
    const imgM = /https?:\/\/gdc\.hupucdn\.com\/gdc\/nba\/players\/[^"'\s>]+/i.exec(html);
    let headshotUrl: string | undefined;
    if (imgM) {
      const pid = slugAndId.split("-").pop() || slugAndId;
      const file = `hupu-${pid}.jpg`;
      const dest = path.join(IMG_DIR, file);
      if (fs.existsSync(dest)) {
        headshotUrl = `/img/players/${file}`;
      } else {
        try {
          fs.mkdirSync(IMG_DIR, { recursive: true });
          const imgRes = await fetch(imgM[0], { headers: { ...HEADERS, Referer: "https://nba.hupu.com/" } });
          if (imgRes.ok) {
            const buf = Buffer.from(await imgRes.arrayBuffer());
            if (buf.length > 500) {
              fs.writeFileSync(dest, buf);
              headshotUrl = `/img/players/${file}`;
            }
          }
        } catch (_) { /* ignore image download failure */ }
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
    const age = birthM ? Math.max(18, new Date().getUTCFullYear() - Number(birthM[1].slice(0, 4))) : null;
    return {
      headshotUrl,
      jersey: jerseyM ? jerseyM[1] : undefined,
      bio: {
        height: heightM ? heightM[1].trim() : null,
        weight: weightM ? weightM[1].trim() : null,
        birth_date: birthM ? birthM[1] : null,
        age,
        college: schoolM ? schoolM[1].trim() : null,
        draft: draftM ? { display: draftM[1].trim() } : null,
      },
    };
  }

  async fetchPlayers(): Promise<NormalizedPlayer[]> {
    return Array.from(this.discoveredPlayers.values());
  }
}
