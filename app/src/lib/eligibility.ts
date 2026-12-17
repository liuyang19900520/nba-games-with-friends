// Unified Player Eligibility, Lineup Validation, Budget Analysis, and Smart Fill Engine.
// Guarantees frontend constraints match backend PUT /api/v1/lineups validation 100%.
import { getLang } from './i18n'
import { moneyExact, slateLocalDate, smartLocalTipoff } from './fmt'
import { teamName } from './teams'
import { fullName } from './names'
import type { Slot } from './scoring'
import type { AiStrategy } from './aiLineup'

export const ORDERED_SLOTS: { key: Slot; base: 'C' | 'F' | 'G'; zh: string; en: string }[] = [
  { key: 'C', base: 'C', zh: '中锋', en: 'C' },
  { key: 'F1', base: 'F', zh: '前锋 1', en: 'F1' },
  { key: 'F2', base: 'F', zh: '前锋 2', en: 'F2' },
  { key: 'G1', base: 'G', zh: '后卫 1', en: 'G1' },
  { key: 'G2', base: 'G', zh: '后卫 2', en: 'G2' },
]

export const SLOT_BASE: Record<Slot, 'C' | 'F' | 'G'> = {
  C: 'C', F1: 'F', F2: 'F', G1: 'G', G2: 'G',
}

export function slotLabel(slot: Slot, lang = getLang()): string {
  const item = ORDERED_SLOTS.find((s) => s.key === slot)
  if (!item) return slot
  return lang === 'zh' ? item.zh : item.en
}

/** Matches backend saveLineup eligibility check (position OR pos_group) */
export function playerFitsSlot(player: any, slot: Slot): boolean {
  if (!player) return false
  const base = SLOT_BASE[slot]
  const posStr = String(player.position || '').toUpperCase()
  const grpStr = String(player.pos_group || '').toUpperCase()
  if (!posStr && !grpStr) return true
  return posStr.includes(base) || grpStr === base
}

export type PlayerGameEligibility = 'eligible' | 'started' | 'canceled' | 'no_game'

export interface PlayerDayGameInfo {
  status: PlayerGameEligibility
  game: any | null
  opponent: any | null
  homeAway: 'home' | 'away' | null
  startTime: string | null
  tipoffLabel: string
  matchupLabel: string
}

export function getPlayerGameInfo(player: any, dayGames: any[], gameDate: string, nowMs = Date.now()): PlayerDayGameInfo {
  const tid = Number(player?.team?.id || player?.team_id || 0)
  if (!tid || !dayGames?.length) {
    return { status: 'no_game', game: null, opponent: null, homeAway: null, startTime: null, tipoffLabel: '', matchupLabel: '' }
  }
  const game = dayGames.find((g) => Number(g.home?.id) === tid || Number(g.away?.id) === tid) || null
  if (!game) {
    return { status: 'no_game', game: null, opponent: null, homeAway: null, startTime: null, tipoffLabel: '', matchupLabel: '' }
  }
  const isHome = Number(game.home?.id) === tid
  const opponent = isHome ? game.away : game.home
  const st = String(game.state || game.status || '').toLowerCase()
  const rawStatus = String(game.status || '').toLowerCase()
  const startMs = game.start_time ? Date.parse(game.start_time) : NaN
  const isCanceled = rawStatus === 'postponed' || rawStatus === 'canceled' || st === 'postponed' || st === 'canceled'
  const isStarted = !isCanceled && (st !== 'pre' || (Number.isFinite(startMs) && startMs <= nowMs))

  const zh = getLang() === 'zh'
  const oppTxt = opponent ? `${zh ? '对 ' : isHome ? 'vs ' : '@ '}${teamName(opponent)}` : ''
  const tipoffLabel = smartLocalTipoff(game.start_time, slateLocalDate(gameDate, dayGames))
  return {
    status: isCanceled ? 'canceled' : isStarted ? 'started' : 'eligible',
    game,
    opponent,
    homeAway: isHome ? 'home' : 'away',
    startTime: game.start_time || null,
    tipoffLabel,
    matchupLabel: oppTxt,
  }
}

export function injuryRiskLabel(player: any, lang = getLang()): { level: 'out' | 'warn' | 'none'; text: string; detail: string } {
  const raw = String(player?.injury_status || player?.injury?.status || '').toLowerCase()
  if (!raw) return { level: 'none', text: '', detail: '' }
  const detail = [
    player?.injury?.type,
    player?.injury?.detail,
    player?.injury?.return_date ? `${lang === 'zh' ? '预计复出' : 'Est. return'} ${player.injury.return_date}` : '',
    player?.injury?.short_comment,
  ].filter(Boolean).join(' · ')

  if (raw.includes('out') || raw.includes('doubtful') || raw.includes('suspend')) {
    return {
      level: 'out',
      text: lang === 'zh' ? '预计缺阵' : 'Out / Doubtful',
      detail: detail || (lang === 'zh' ? '来源：球队伤病报告（仅供参考）' : 'Source: team injury report'),
    }
  }
  return {
    level: 'warn',
    text: lang === 'zh' ? '出战成疑' : 'Questionable',
    detail: detail || (lang === 'zh' ? '来源：球队伤病报告（仅供参考）' : 'Source: team injury report'),
  }
}

export interface SlotIssue {
  slot: Slot
  code: 'started' | 'canceled' | 'no_game' | 'wrong_pos' | 'duplicate'
  messageZh: string
  messageEn: string
}

export interface LineupValidation {
  filledCount: number
  emptySlots: Slot[]
  totalSalary: number
  remaining: number
  overCapBy: number
  slotIssues: Partial<Record<Slot, SlotIssue>>
  hardIssues: SlotIssue[]
  injuryWarnings: { slot: Slot; player: any; level: 'out' | 'warn'; text: string; detail: string }[]
  earliestTipoffIso: string | null
  anyStarted: boolean
  canLock: boolean
  /** Highest-priority fix prompt for bottom bar */
  primaryFix: null | {
    kind: 'replace_slot' | 'reduce_cap' | 'pick_empty'
    slot: Slot
    labelZh: string
    labelEn: string
    reasonZh: string
    reasonEn: string
  }
}

export function validateLineup(
  slots: Partial<Record<Slot, any>>,
  cap: number,
  dayGames: any[],
  gameDate: string,
  nowMs = Date.now(),
): LineupValidation {
  const emptySlots: Slot[] = []
  const slotIssues: Partial<Record<Slot, SlotIssue>> = {}
  const hardIssues: SlotIssue[] = []
  const injuryWarnings: LineupValidation['injuryWarnings'] = []
  const seenIds = new Map<number, Slot>()

  let filledCount = 0
  let totalSalary = 0
  let earliestMs = Infinity
  let earliestTipoffIso: string | null = null
  let anyStarted = false

  for (const s of ORDERED_SLOTS) {
    const p = slots[s.key]
    if (!p?.id) {
      emptySlots.push(s.key)
      continue
    }
    filledCount++
    totalSalary += Number(p.salary) || 0

    const pid = Number(p.id)
    if (seenIds.has(pid)) {
      const iss: SlotIssue = {
        slot: s.key,
        code: 'duplicate',
        messageZh: `与 ${slotLabel(seenIds.get(pid)!, 'zh')} 重复`,
        messageEn: `Duplicate of ${seenIds.get(pid)}`,
      }
      slotIssues[s.key] = iss
      hardIssues.push(iss)
    } else {
      seenIds.set(pid, s.key)
    }

    if (!slotIssues[s.key] && !playerFitsSlot(p, s.key)) {
      const iss: SlotIssue = {
        slot: s.key,
        code: 'wrong_pos',
        messageZh: `位置不符 (${p.position || p.pos_group})`,
        messageEn: `Wrong pos (${p.position || p.pos_group})`,
      }
      slotIssues[s.key] = iss
      hardIssues.push(iss)
    }

    const gInfo = getPlayerGameInfo(p, dayGames, gameDate, nowMs)
    if (gInfo.startTime) {
      const ms = Date.parse(gInfo.startTime)
      if (Number.isFinite(ms) && ms < earliestMs) {
        earliestMs = ms
        earliestTipoffIso = gInfo.startTime
      }
    }
    if (gInfo.status === 'started') {
      anyStarted = true
      if (!slotIssues[s.key]) {
        const iss: SlotIssue = {
          slot: s.key,
          code: 'started',
          messageZh: '已开赛',
          messageEn: 'Game started',
        }
        slotIssues[s.key] = iss
        hardIssues.push(iss)
      }
    } else if (gInfo.status === 'canceled') {
      if (!slotIssues[s.key]) {
        const iss: SlotIssue = {
          slot: s.key,
          code: 'canceled',
          messageZh: '比赛延期/取消',
          messageEn: 'Postponed/Canceled',
        }
        slotIssues[s.key] = iss
        hardIssues.push(iss)
      }
    } else if (gInfo.status === 'no_game' && dayGames.length > 0) {
      if (!slotIssues[s.key]) {
        const iss: SlotIssue = {
          slot: s.key,
          code: 'no_game',
          messageZh: '本日无比赛',
          messageEn: 'No game today',
        }
        slotIssues[s.key] = iss
        hardIssues.push(iss)
      }
    }

    const inj = injuryRiskLabel(p)
    if (inj.level === 'out' || inj.level === 'warn') {
      injuryWarnings.push({ slot: s.key, player: p, level: inj.level, text: inj.text, detail: inj.detail })
    }
  }

  const remaining = cap - totalSalary
  const overCapBy = Math.max(0, totalSalary - cap)

  // Priority per Section 03: 1. invalid players, 2. over cap, 3. empty slots
  let primaryFix: LineupValidation['primaryFix'] = null
  if (hardIssues.length > 0) {
    const first = hardIssues[0]
    const pName = fullName(slots[first.slot])
    primaryFix = {
      kind: 'replace_slot',
      slot: first.slot,
      labelZh: `替换 ${slotLabel(first.slot, 'zh')}（${first.messageZh}）`,
      labelEn: `Replace ${first.slot} (${first.messageEn})`,
      reasonZh: `${pName} ${first.messageZh}`,
      reasonEn: `${pName}: ${first.messageEn}`,
    }
  } else if (overCapBy > 0) {
    // Pick highest-salary filled slot to suggest reducing cap
    let bestSlot: Slot = 'C'
    let maxSal = -1
    for (const s of ORDERED_SLOTS) {
      const sal = Number(slots[s.key]?.salary) || 0
      if (slots[s.key]?.id && sal > maxSal) {
        maxSal = sal
        bestSlot = s.key
      }
    }
    const diffTxt = moneyExact(overCapBy)
    primaryFix = {
      kind: 'reduce_cap',
      slot: bestSlot,
      labelZh: `降低薪资 ${diffTxt}`,
      labelEn: `Trim ${diffTxt}`,
      reasonZh: `超出薪资帽 ${diffTxt}，建议调整高薪槽位`,
      reasonEn: `Over cap by ${diffTxt}`,
    }
  } else if (emptySlots.length > 0) {
    const next = emptySlots[0]
    primaryFix = {
      kind: 'pick_empty',
      slot: next,
      labelZh: filledCount === 0 ? '开始选人' : '继续选人',
      labelEn: filledCount === 0 ? 'Start picking' : 'Continue picking',
      reasonZh: `还差 ${emptySlots.length} 人`,
      reasonEn: `${emptySlots.length} slot(s) left`,
    }
  }

  const canLock = filledCount === 5 && hardIssues.length === 0 && overCapBy === 0

  return {
    filledCount,
    emptySlots,
    totalSalary,
    remaining,
    overCapBy,
    slotIssues,
    hardIssues,
    injuryWarnings,
    earliestTipoffIso,
    anyStarted,
    canLock,
    primaryFix,
  }
}

/** Check whether remaining eligible games on `gameDate` can still form a valid 5-player lineup */
export function canFormAnyValidLineup(allPlayers: any[], dayGames: any[], gameDate: string, cap: number, nowMs = Date.now()): boolean {
  const eligible = allPlayers.filter((p) => p?.id && getPlayerGameInfo(p, dayGames, gameDate, nowMs).status === 'eligible')
  if (eligible.length < 5) return false
  const minCost = computeMinCombinationCost(ORDERED_SLOTS.map((s) => s.key), eligible, new Set())
  return minCost !== null && minCost <= cap
}

/** Exact minimum salary needed to fill `neededSlots` with distinct eligible players (returns null if impossible) */
export function computeMinCombinationCost(neededSlots: Slot[], eligiblePool: any[], takenIds: Set<number>): number | null {
  if (neededSlots.length === 0) return 0
  const bySlot = neededSlots.map((slot) =>
    eligiblePool
      .filter((p) => p?.id && !takenIds.has(Number(p.id)) && playerFitsSlot(p, slot))
      .sort((a, b) => (Number(a.salary) || 0) - (Number(b.salary) || 0))
      .slice(0, 8),
  )
  if (bySlot.some((cands) => cands.length === 0)) return null

  let best = Infinity
  const used = new Set<number>(takenIds)
  const dfs = (idx: number, sum: number) => {
    if (sum >= best) return
    if (idx === neededSlots.length) {
      best = sum
      return
    }
    for (const p of bySlot[idx]) {
      const id = Number(p.id)
      if (used.has(id)) continue
      used.add(id)
      dfs(idx + 1, sum + (Number(p.salary) || 0))
      used.delete(id)
    }
  }
  dfs(0, 0)
  return Number.isFinite(best) ? best : null
}

/** Find next empty slot in C -> F1 -> F2 -> G1 -> G2 cyclic order after `fromSlot` */
export function findNextEmptySlot(slots: Partial<Record<Slot, any>>, fromSlot: Slot): Slot | null {
  const order: Slot[] = ['C', 'F1', 'F2', 'G1', 'G2']
  const startIdx = order.indexOf(fromSlot)
  for (let offset = 1; offset <= order.length; offset++) {
    const candidate = order[(startIdx + offset) % order.length]
    if (!slots[candidate]?.id) return candidate
  }
  return null
}

// ---- Unified Smart Fill (strictly eligible on gameDate, respects cap & existing picks) ----

function scoreCandidate(p: any, base: 'C' | 'F' | 'G', strategy: AiStrategy): number {
  const pts = Number(p.pts) || 0
  const reb = Number(p.reb) || 0
  const ast = Number(p.ast) || 0
  const stl = Number(p.stl) || 0
  const blk = Number(p.blk) || 0
  const gp = Number(p.gp) || 0
  const salM = (Number(p.salary) || 0) / 1e6
  const activeBonus = gp > 0 ? Math.min(gp, 15) * 0.15 : -15
  const posBonus = base === 'C' ? reb * 0.35 : base === 'G' ? ast * 0.35 : (pts + reb) * 0.1

  switch (strategy) {
    case 'scoring':
      return pts * 1.65 + (pts >= 22 ? 4 : 0) + ast * 0.25 + reb * 0.2 + activeBonus
    case 'allaround':
      return pts * 0.95 + reb * 1.45 + ast * 1.65 + (stl + blk) * 1.2 + activeBonus
    case 'value': {
      const prod = pts + reb * 1.1 + ast * 1.25 + (stl + blk) * 1.5
      const floorPenalty = pts < 8 ? 0.45 : 1
      return (prod / Math.max(salM, 2.5)) * 10 * floorPenalty + activeBonus * 0.5
    }
    case 'random':
    case 'balanced':
    default:
      return pts + reb * 1.15 + ast * 1.3 + (stl + blk) * 1.5 + posBonus + activeBonus
  }
}

export interface SmartFillResult {
  ok: boolean
  slots: Partial<Record<Slot, any>>
  addedSlots: Slot[]
  replacedSlots: Slot[]
  totalSalary: number
  missingSlots: Slot[]
  reasonZh?: string
  reasonEn?: string
}

export function smartFillLineup(
  allPlayers: any[],
  dayGames: any[],
  gameDate: string,
  currentSlots: Partial<Record<Slot, any>>,
  cap: number,
  options: {
    strategy: AiStrategy
    keepExisting: boolean
    skipInjured: boolean
    variation?: number
  },
  nowMs = Date.now(),
): SmartFillResult {
  // Strict pool: ONLY players whose game on gameDate is pre-tipoff and not canceled/postponed
  const eligiblePool = allPlayers.filter((p) => p?.id && getPlayerGameInfo(p, dayGames, gameDate, nowMs).status === 'eligible')

  const resultSlots: Partial<Record<Slot, any>> = {}
  const taken = new Set<number>()
  let spent = 0

  if (options.keepExisting) {
    for (const s of ORDERED_SLOTS) {
      const cur = currentSlots[s.key]
      if (!cur?.id) continue
      const gInfo = getPlayerGameInfo(cur, dayGames, gameDate, nowMs)
      if (gInfo.status === 'eligible' && playerFitsSlot(cur, s.key) && !taken.has(Number(cur.id))) {
        resultSlots[s.key] = cur
        taken.add(Number(cur.id))
        spent += Number(cur.salary) || 0
      }
    }
  }

  const slotsToFill = ORDERED_SLOTS.filter((s) => !resultSlots[s.key]).map((s) => s.key)
  if (slotsToFill.length === 0) {
    if (spent > cap) {
      return {
        ok: false,
        slots: currentSlots,
        addedSlots: [],
        replacedSlots: [],
        totalSalary: spent,
        missingSlots: [],
        reasonZh: `当前已选 5 人超预算 ${moneyExact(spent - cap)}，请先替换高薪球员或选择「重新选五人」`,
        reasonEn: `Current 5 players exceed cap by ${moneyExact(spent - cap)}. Replace a player or choose Replace All.`,
      }
    }
    return { ok: true, slots: resultSlots, addedSlots: [], replacedSlots: [], totalSalary: spent, missingSlots: [] }
  }

  // Verify feasibility with preferred injury filter first, then relax injury (never relax gameDate/tipoff/position/cap!)
  const tryFill = (skipInj: boolean): { ok: boolean; slots: Partial<Record<Slot, any>>; spent: number; missing: Slot[] } => {
    const pool = skipInj ? eligiblePool.filter((p) => injuryRiskLabel(p).level !== 'out') : eligiblePool
    const working: Partial<Record<Slot, any>> = { ...resultSlots }
    const used = new Set<number>(taken)
    let curSpent = spent
    const missing: Slot[] = []

    for (let i = 0; i < slotsToFill.length; i++) {
      const slot = slotsToFill[i]
      const base = SLOT_BASE[slot]
      const restSlots = slotsToFill.slice(i + 1)

      const cands = pool
        .filter((p) => !used.has(Number(p.id)) && playerFitsSlot(p, slot))
        .map((p) => ({ p, score: scoreCandidate(p, base, options.strategy) }))
        .sort((a, b) => b.score - a.score)

      // Keep only candidates that leave enough budget for remaining slots to be feasibly filled
      const feasible: { p: any; score: number }[] = []
      for (const c of cands) {
        const sal = Number(c.p.salary) || 0
        if (curSpent + sal > cap) continue
        if (restSlots.length > 0) {
          used.add(Number(c.p.id))
          const minRest = computeMinCombinationCost(restSlots, pool, used)
          used.delete(Number(c.p.id))
          if (minRest === null || curSpent + sal + minRest > cap) continue
        }
        feasible.push(c)
        if (feasible.length >= 16) break
      }

      if (!feasible.length) {
        missing.push(slot)
        continue
      }

      let chosen: any
      if (options.strategy === 'random') {
        const top = feasible.slice(0, Math.min(10, feasible.length))
        chosen = top[Math.floor(Math.random() * top.length)].p
      } else if ((options.variation || 0) > 0 && feasible.length > 1) {
        const top = feasible.slice(0, Math.min(4, feasible.length))
        chosen = top[((options.variation || 0) + i) % top.length].p
      } else {
        chosen = feasible[0].p
      }

      working[slot] = chosen
      used.add(Number(chosen.id))
      curSpent += Number(chosen.salary) || 0
    }

    return { ok: missing.length === 0 && curSpent <= cap, slots: working, spent: curSpent, missing }
  }

  let attempt = tryFill(options.skipInjured)
  if (!attempt.ok && options.skipInjured) {
    attempt = tryFill(false)
  }

  if (!attempt.ok) {
    const missLabelsZh = attempt.missing.map((s) => slotLabel(s, 'zh')).join('、')
    const missLabelsEn = attempt.missing.join(', ')
    const minNeeded = computeMinCombinationCost(slotsToFill, eligiblePool, taken)
    const capGap = minNeeded !== null ? Math.max(0, spent + minNeeded - cap) : 0
    return {
      ok: false,
      slots: currentSlots,
      addedSlots: [],
      replacedSlots: [],
      totalSalary: spent,
      missingSlots: attempt.missing,
      reasonZh: capGap > 0
        ? `剩余预算不足以补齐 ${missLabelsZh || '空位'}（至少还差 ${moneyExact(capGap)}），请先换下高薪球员或选择「重新选五人」`
        : `本日未开赛候选不足，无法在预算内补齐 ${missLabelsZh || '空位'}`,
      reasonEn: capGap > 0
        ? `Need at least ${moneyExact(capGap)} more cap to fill ${missLabelsEn || 'open slots'}. Swap a high-salary player or choose Replace All.`
        : `Not enough eligible players remaining today to fill ${missLabelsEn || 'open slots'} under cap.`,
    }
  }

  const addedSlots: Slot[] = []
  const replacedSlots: Slot[] = []
  for (const s of ORDERED_SLOTS) {
    const oldId = currentSlots[s.key]?.id
    const newId = attempt.slots[s.key]?.id
    if (!oldId && newId) addedSlots.push(s.key)
    else if (oldId && newId && Number(oldId) !== Number(newId)) replacedSlots.push(s.key)
  }

  return {
    ok: true,
    slots: attempt.slots,
    addedSlots,
    replacedSlots,
    totalSalary: attempt.spent,
    missingSlots: [],
  }
}
