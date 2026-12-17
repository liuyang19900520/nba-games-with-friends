// Daily 5 (每日 5 人) — Unified Core Gameplay Page.
// Consolidates pre-game draft (A1), lock/edit (A3), pending/live/missing_stats scoring (B1),
// room leaderboard + 1-tap H2H entry, and final settlement + next game day handoff (B3).
import { View, Text, ScrollView } from '@tarojs/components'
import Taro, { useDidShow, useRouter, useShareAppMessage } from '@tarojs/taro'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { api } from '../../lib/api'
import { getLang, useLang } from '../../lib/i18n'
import { useTabPage, go } from '../../lib/hooks'
import {
  addDays, etToday, localTime, localToday, money, moneyExact, shortMd,
  slateLocalDate, slateLocalShort, slateLocalSpan, smartLocalTipoff,
} from '../../lib/fmt'
import { teamName } from '../../lib/teams'
import { fullName } from '../../lib/names'
import {
  DEFAULT_SALARY_CAP, RoomState, Slot, formatRuleFormula,
} from '../../lib/scoring'
import { STRATEGIES, AiStrategy } from '../../lib/aiLineup'
import { normalizeRules } from '../../lib/fantasy'
import { loadMeta } from '../../lib/meta'
import { ensureFreshAuthSession, loadAuthSession, subscribeAuthSession } from '../../lib/supabaseAuth'
import {
  ORDERED_SLOTS, slotLabel, getPlayerGameInfo, injuryRiskLabel,
  validateLineup, canFormAnyValidLineup, smartFillLineup,
} from '../../lib/eligibility'
import {
  currentAccountKey, soloRoomState, loadActiveContext, saveActiveContext,
  loadScopedDraft, saveScopedDraft, clearScopedDraft, loadGuestDraft, clearGuestDraft,
  loadEditCopy, saveEditCopy, clearEditCopy,
  getLegacyImportCandidate, dismissLegacyImport, markSettledSeen,
  listDraftDatesForRoom, slimPlayer,
} from '../../lib/sessionStore'
import {
  savePickerContext, openLoginWithIntent, consumeFlashNotice,
} from '../../lib/intent'
import BottomNav from '../../components/BottomNav'
import RoomSwitcherSheet from '../../components/RoomSwitcherSheet'
import ScoreBreakdownSheet from '../../components/ScoreBreakdownSheet'
import './index.less'

interface DayOption {
  date: string
  localDate: string
  localLabel: string
  localShort: string
  firstStartTime: string | null
  total: number
  live: number
  pre: number
  final: number
  hasDraft?: boolean
  statusTagZh: string
  statusTagEn: string
}

export default function Daily5Page() {
  const lang = useTabPage('daily5')
  const zh = lang === 'zh'
  const router = useRouter()

  const [auth, setAuth] = useState(() => loadAuthSession())
  const [todayEt, setTodayEt] = useState(() => etToday())
  const todayLocal = localToday()
  const [groups, setGroups] = useState<any[]>([])

  // Determine initial room & date from URL params (Taro router OR H5 hash) or account-scoped active context
  const initCtx = useMemo(() => {
    const p: any = { ...(router?.params || {}) }
    if (typeof window !== 'undefined' && window.location?.hash) {
      const qIdx = window.location.hash.indexOf('?')
      if (qIdx >= 0) {
        const sp = new URLSearchParams(window.location.hash.slice(qIdx + 1))
        if (!p.roomId && sp.get('roomId')) p.roomId = sp.get('roomId')
        if (!p.gameDate && sp.get('gameDate')) p.gameDate = sp.get('gameDate')
      }
    }
    const saved = loadActiveContext()
    let roomId: number | null = saved?.roomId ?? null
    let room: RoomState = saved?.room || soloRoomState()
    if (p.roomId === 'solo') {
      roomId = null
      room = soloRoomState()
    } else if (p.roomId && /^\d+$/.test(String(p.roomId))) {
      roomId = Number(p.roomId)
      if (room.id !== roomId) room = { id: roomId, code: '', name: '好友房间', salary_cap: DEFAULT_SALARY_CAP }
    }
    const gDate = (p.gameDate && /^\d{4}-\d{2}-\d{2}$/.test(p.gameDate))
      ? p.gameDate
      : (saved?.gameDate || '')
    return { roomId, room, gameDate: gDate }
  }, [])

  const [room, setRoom] = useState<RoomState>(initCtx.room)
  const [gameDate, setGameDate] = useState<string>(initCtx.gameDate)
  const [slots, setSlots] = useState<Partial<Record<Slot, any>>>({})
  const [serverLineup, setServerLineup] = useState<any>(null)
  const [matchupData, setMatchupData] = useState<any>(null)
  const [editingLocked, setEditingLocked] = useState(false)
  const [guestPreviewMode, setGuestPreviewMode] = useState(false)

  const [loadingContext, setLoadingContext] = useState(true)
  const [loadErr, setLoadErr] = useState('')
  const [authExpired, setAuthExpired] = useState(false)
  const [membershipError, setMembershipError] = useState('')
  const [pollErr, setPollErr] = useState('')
  const [lastCheckedAt, setLastCheckedAt] = useState<string>('')

  useEffect(() => subscribeAuthSession((next) => {
    setAuth((prev) => (prev?.access_token === next?.access_token && prev?.user?.id === next?.user?.id ? prev : next))
  }), [])
  const [locking, setLocking] = useState(false)
  const [scoreFlash, setScoreFlash] = useState(false)

  // Schedule & player pool
  const [allPlayers, setAllPlayers] = useState<any[]>([])
  const [rangeGames, setRangeGames] = useState<any[]>([])
  const [dayGames, setDayGames] = useState<any[]>([])
  const [gamesLoaded, setGamesLoaded] = useState(false)

  // Sheets & modals (strictly single overlay at a time)
  const [roomSheetOpen, setRoomSheetOpen] = useState(false)
  const [dateSheetOpen, setDateSheetOpen] = useState(false)
  const [capSheetOpen, setCapSheetOpen] = useState(false)
  const [moreSheetOpen, setMoreSheetOpen] = useState(false)
  const [smartFillOpen, setSmartFillOpen] = useState(false)
  const [fullBoardOpen, setFullBoardOpen] = useState(false)
  const [soloCopyPreview, setSoloCopyPreview] = useState<Partial<Record<Slot, any>> | null>(null)
  const [guestConflict, setGuestConflict] = useState<Partial<Record<Slot, any>> | null>(null)
  const [legacyCandidate, setLegacyCandidate] = useState<Partial<Record<Slot, any>> | null>(null)
  const [flashBanner, setFlashBanner] = useState<{ text: string; actionText?: string; actionUrl?: string } | null>(null)
  const [inspectSlot, setInspectSlot] = useState<{ slotLabelText: string; player: any; box: any; score: any } | null>(null)

  // Smart Fill options
  const [sfStrategy, setSfStrategy] = useState<AiStrategy>('balanced')
  const [sfReplaceAll, setSfReplaceAll] = useState(false)
  const [sfSkipInjured, setSfSkipInjured] = useState(true)
  const [sfVariation, setSfVariation] = useState(0)

  // Monotonic request sequence to guarantee Room A stale responses NEVER overwrite Room B!
  const reqSeqRef = useRef(0)
  const prevScoreRef = useRef<number | null>(null)
  const prevRankRef = useRef<number | null>(null)
  const initialScoreLoadedRef = useRef(false)

  const cap = room.id ? (Number(room.salary_cap) || DEFAULT_SALARY_CAP) : DEFAULT_SALARY_CAP
  const activeRules = useMemo(() => normalizeRules(room.id ? (matchupData?.rules || room.rules) : undefined), [room, matchupData?.rules])

  // Load meta, players, and schedule range (-3d .. +13d ET)
  const loadBaseData = async (fresh = false) => {
    try {
      const m = await loadMeta(fresh)
      const tEt = m?.today_et || etToday()
      setTodayEt(tEt)
      const [gRes, pRes] = await Promise.all([
        api.gamesRange(addDays(tEt, -3), addDays(tEt, 13), fresh),
        api.allPlayers(),
      ])
      const gs: any[] = gRes?.games || []
      setRangeGames(gs)
      setAllPlayers(pRes?.players || [])
      setGamesLoaded(true)

      // Pick default gameDate if none chosen yet
      if (!gameDate) {
        const preGames = gs.filter((g) => (g.state || g.status) === 'pre' && g.status !== 'postponed' && g.status !== 'canceled')
        const liveGames = gs.filter((g) => g.state === 'in')
        const chosen = liveGames[0]?.date || preGames[0]?.date || tEt
        setGameDate(chosen)
      }
    } catch (_) {
      setGamesLoaded(true)
      if (!gameDate) setGameDate(etToday())
    }
  }

  useEffect(() => {
    loadBaseData(false)
  }, [])

  // Build available game day options from rangeGames (keyed by canonical slate date, displayed in local time)
  const dayOptions = useMemo<DayOption[]>(() => {
    const byDate = new Map<string, { date: string; total: number; live: number; pre: number; final: number; hasDraft: boolean; games: any[] }>()
    const draftDates = new Set(listDraftDatesForRoom(room.id ?? null))
    for (const g of rangeGames) {
      const d = String(g.date || '').slice(0, 10)
      if (!d) continue
      const cur = byDate.get(d) || { date: d, total: 0, live: 0, pre: 0, final: 0, hasDraft: draftDates.has(d), games: [] }
      cur.total++
      cur.games.push(g)
      const st = String(g.state || g.status || '').toLowerCase()
      if (st === 'in' || st === 'live') cur.live++
      else if (st === 'final') cur.final++
      else if (g.status !== 'postponed' && g.status !== 'canceled') cur.pre++
      byDate.set(d, cur)
    }
    if (gameDate && !byDate.has(gameDate)) {
      byDate.set(gameDate, { date: gameDate, total: 0, live: 0, pre: 0, final: 0, hasDraft: draftDates.has(gameDate), games: [] })
    }
    return Array.from(byDate.values())
      .sort((a, b) => a.date.localeCompare(b.date))
      .map((item) => {
        const sp = slateLocalSpan(item.date, item.games)
        const localDate = sp.primary
        const localLabel = sp.spansTwoDays ? `${sp.min} ~ ${shortMd(sp.max)}` : sp.primary
        const localShort = sp.spansTwoDays ? `${shortMd(sp.min)}–${shortMd(sp.max)}` : shortMd(sp.primary)
        const base = {
          date: item.date,
          localDate,
          localLabel,
          localShort,
          firstStartTime: sp.firstStartTime,
          total: item.total,
          live: item.live,
          pre: item.pre,
          final: item.final,
          hasDraft: item.hasDraft,
        }
        if (item.live > 0) return { ...base, statusTagZh: '进行中', statusTagEn: 'Live' }
        if (item.pre > 0) return { ...base, statusTagZh: '可选', statusTagEn: 'Open' }
        if (item.final > 0) return { ...base, statusTagZh: '已完赛', statusTagEn: 'Final' }
        return { ...base, statusTagZh: '无赛程', statusTagEn: 'Off' }
      })
  }, [rangeGames, room.id, gameDate])

  const currentSlateSpan = useMemo(() => {
    const gamesHint = dayGames.length
      ? dayGames
      : rangeGames.filter((g) => String(g.date || '').slice(0, 10) === gameDate)
    return slateLocalSpan(gameDate, gamesHint)
  }, [gameDate, dayGames, rangeGames])
  const currentSlateLocalDate = currentSlateSpan.primary
  const currentSlateShort = currentSlateSpan.spansTwoDays
    ? `${shortMd(currentSlateSpan.min)}–${shortMd(currentSlateSpan.max)}`
    : shortMd(currentSlateLocalDate)

  const localShortOfSlate = useCallback((etDate: string) => {
    const opt = dayOptions.find((x) => x.date === etDate)
    return opt ? opt.localShort : slateLocalShort(etDate)
  }, [dayOptions])

  const localDateOfSlate = useCallback((etDate: string) => {
    const opt = dayOptions.find((x) => x.date === etDate)
    return opt ? opt.localDate : slateLocalDate(etDate)
  }, [dayOptions])

  // Load room + date context atomically with reqSeq guard
  const fetchRoomDateContext = async (targetRoom: RoomState, targetDate: string, opts?: { silent?: boolean; currentAuth?: any }) => {
    if (!targetDate) return
    const seq = ++reqSeqRef.current
    const curAuth = opts?.currentAuth !== undefined ? opts.currentAuth : loadAuthSession()

    if (!opts?.silent) {
      setLoadingContext(true)
      setLoadErr('')
      setAuthExpired(false)
      setMembershipError('')
      setPollErr('')
      setEditingLocked(false)
      setGuestPreviewMode(false)
      setGuestConflict(null)
      setLegacyCandidate(null)
      // Immediately clear previous room/day roster to prevent stale data flash (Section 03.3)
      setServerLineup(null)
      setMatchupData(null)
      setSlots({})
      initialScoreLoadedRef.current = false
      prevScoreRef.current = null
      prevRankRef.current = null
    }

    try {
      // 1. Fetch day's games
      const gRes = await api.games(targetDate, !!opts?.silent)
      if (seq !== reqSeqRef.current) return
      setDayGames(gRes?.games || [])

      // 2. Proactively refresh Supabase token if expiring; handle unrefreshable expired sessions cleanly
      let activeAuth = curAuth
      if (curAuth?.access_token) {
        activeAuth = await ensureFreshAuthSession(false)
        if (seq !== reqSeqRef.current) return
        if (!activeAuth?.access_token) {
          setAuth(null)
          if (targetRoom.id) {
            setAuthExpired(true)
            return
          }
          if (!opts?.silent) {
            Taro.showToast({ title: zh ? '登录状态已过期，请重新登录' : 'Session expired, please sign in again', icon: 'none' })
          }
        }
      }

      // 3. If signed in, verify membership & groups via /me, then load lineup + matchups
      let resolvedRoom = targetRoom
      if (activeAuth?.access_token) {
        const me = await api.me()
        if (seq !== reqSeqRef.current) return
        const myGroups: any[] = me?.groups || []
        setGroups(myGroups)

        if (targetRoom.id) {
          const matched = myGroups.find((g) => Number(g.id) === Number(targetRoom.id))
          if (!matched) {
            setMembershipError(zh ? `你已不再是「${targetRoom.name}」的成员，无法读取或提交该房阵容。` : `You are no longer a member of "${targetRoom.name}".`)
            setLoadingContext(false)
            return
          }
          resolvedRoom = {
            id: matched.id,
            code: matched.invite_code,
            name: matched.name,
            salary_cap: Number(matched.salary_cap) || DEFAULT_SALARY_CAP,
            role: matched.role,
            rules: matched.rules,
            member_count: matched.member_count,
            has_locked_history: !!matched.has_locked_history,
          }
          setRoom(resolvedRoom)
        }
        saveActiveContext({ roomId: resolvedRoom.id ?? null, room: resolvedRoom, gameDate: targetDate })

        const [luRes, muRes] = await Promise.all([
          api.getLineup(targetDate, resolvedRoom.id ?? null),
          api.matchups(targetDate, resolvedRoom.id ?? null),
        ])
        if (seq !== reqSeqRef.current) return

        setServerLineup(luRes)
        setMatchupData(muRes)
        setLastCheckedAt(localTime(muRes?.checked_at || new Date().toISOString()))
        setPollErr('')

        // Detect score/rank delta for gentle 250ms highlight (not on initial load!)
        const myE = (muRes?.entries || []).find((e: any) => e.is_me && e.locked)
        if (myE) {
          const newScore = Number(myE.score || 0)
          const newRank = myE.rank ?? myE.provisional_rank ?? null
          if (initialScoreLoadedRef.current && prevScoreRef.current !== null && newScore !== prevScoreRef.current) {
            setScoreFlash(true)
            setTimeout(() => setScoreFlash(false), 300)
          }
          if (initialScoreLoadedRef.current && prevRankRef.current !== null && newRank !== null && newRank < prevRankRef.current) {
            Taro.showToast({ title: zh ? `排名升至第 ${newRank} 名` : `Moved up to #${newRank}`, icon: 'none' })
          }
          prevScoreRef.current = newScore
          prevRankRef.current = newRank
          initialScoreLoadedRef.current = true
          if (muRes?.is_final) markSettledSeen(resolvedRoom.id ?? null, targetDate)
        }

        // Check local edit copy if locked, or local draft if unlocked
        if (luRes?.locked) {
          const copy = loadEditCopy(resolvedRoom.id ?? null, targetDate)
          if (copy && Object.keys(copy).length > 0 && !opts?.silent) {
            setSlots(copy)
            setEditingLocked(true)
          } else if (!editingLocked) {
            setSlots(luRes.slots || {})
          }
          // Check if guest had a pre-login draft for solo on this date -> show conflict notice, never auto-overwrite
          if (!resolvedRoom.id && !opts?.silent) {
            const gDraft = loadGuestDraft(targetDate)
            if (Object.keys(gDraft.slots || {}).length > 0) {
              setGuestConflict(gDraft.slots)
            }
          }
        } else {
          // Not locked on server: merge local scoped draft (preferred for in-progress picks) or server draft
          const localDraft = loadScopedDraft(resolvedRoom.id ?? null, targetDate)
          const remoteHasSlots = luRes?.slots && Object.keys(luRes.slots).length > 0
          const localHasSlots = Object.keys(localDraft.slots || {}).length > 0

          if (localHasSlots) {
            setSlots(localDraft.slots)
          } else if (remoteHasSlots) {
            setSlots(luRes.slots)
            saveScopedDraft(resolvedRoom.id ?? null, targetDate, luRes.slots)
          } else {
            setSlots({})
            // If solo, check guest pre-login draft or legacy lineup:v2
            if (!resolvedRoom.id && !opts?.silent) {
              const gDraft = loadGuestDraft(targetDate)
              if (Object.keys(gDraft.slots || {}).length > 0) {
                setGuestConflict(gDraft.slots)
              } else {
                const legacy = getLegacyImportCandidate(targetDate)
                if (legacy) setLegacyCandidate(legacy)
              }
            }
          }
        }
      } else {
        // Guest mode: always solo room locally
        if (targetRoom.id) {
          resolvedRoom = soloRoomState()
          setRoom(resolvedRoom)
        }
        saveActiveContext({ roomId: null, room: resolvedRoom, gameDate: targetDate })
        const draft = loadScopedDraft(null, targetDate, 'guest')
        setSlots(draft.slots || {})
        if (Object.keys(draft.slots || {}).length === 0 && !opts?.silent) {
          const legacy = getLegacyImportCandidate(targetDate)
          if (legacy) setLegacyCandidate(legacy)
        }
      }
    } catch (e: any) {
      if (seq !== reqSeqRef.current) return
      const msg = e?.message || (zh ? '未能读取这个房间' : 'Failed to load room')
      if (e?.status === 401) {
        setAuth(null)
        if (targetRoom.id) {
          setAuthExpired(true)
        } else {
          const solo = soloRoomState()
          saveActiveContext({ roomId: null, room: solo, gameDate: targetDate })
          const draft = loadScopedDraft(null, targetDate, 'guest')
          setSlots(draft.slots || {})
          setLoadErr('')
          if (!opts?.silent) {
            Taro.showToast({ title: zh ? '登录状态已过期，请重新登录' : 'Session expired, please sign in again', icon: 'none' })
          }
        }
      } else if (e?.status === 403) {
        setMembershipError(msg)
      } else if (opts?.silent) {
        setPollErr(zh ? '更新失败 · 重试' : 'Update failed · Retry')
      } else {
        setLoadErr(msg)
      }
    } finally {
      if (seq === reqSeqRef.current && !opts?.silent) {
        setLoadingContext(false)
      }
    }
  }

  // Reload whenever room.id, gameDate, or signed-in user identity changes (NOT on silent token refresh!)
  const authUserId = auth?.user?.id || ''
  useEffect(() => {
    if (!gameDate) return
    fetchRoomDateContext(room, gameDate, { currentAuth: auth })
  }, [room.id, gameDate, authUserId])

  // Sync URL query params (?roomId=...&gameDate=...) when deep-linked while LineupPage is already mounted (H5 hashchange / Taro reuse)
  const applyExplicitRouteParams = useCallback(() => {
    let pRoomId = ''
    let pDate = ''
    if (typeof window !== 'undefined' && window.location?.hash) {
      const hash = window.location.hash
      if (!hash.startsWith('#/pages/lineup/index')) return { hasExplicit: false, changed: false }
      const qIdx = hash.indexOf('?')
      if (qIdx >= 0) {
        const sp = new URLSearchParams(hash.slice(qIdx + 1))
        pRoomId = sp.get('roomId') || ''
        pDate = sp.get('gameDate') || ''
      }
    } else {
      const rp: any = Taro.getCurrentInstance().router?.params || {}
      pRoomId = rp.roomId ? String(rp.roomId) : ''
      pDate = rp.gameDate ? String(rp.gameDate) : ''
    }
    let hasExplicit = false
    let changed = false
    if (pRoomId === 'solo') {
      hasExplicit = true
      if (room.id !== null) { setRoom(soloRoomState()); changed = true }
    } else if (pRoomId && /^\d+$/.test(pRoomId)) {
      hasExplicit = true
      const numId = Number(pRoomId)
      if (numId !== room.id) {
        const known = groups.find((g) => Number(g.id) === numId)
        setRoom(known ? {
          id: known.id,
          code: known.invite_code,
          name: known.name,
          salary_cap: Number(known.salary_cap) || DEFAULT_SALARY_CAP,
          role: known.role,
          rules: known.rules,
          member_count: known.member_count,
          has_locked_history: !!known.has_locked_history,
        } : { id: numId, code: '', name: '好友房间', salary_cap: DEFAULT_SALARY_CAP })
        changed = true
      }
    }
    if (pDate && /^\d{4}-\d{2}-\d{2}$/.test(pDate)) {
      hasExplicit = true
      if (pDate !== gameDate) { setGameDate(pDate); changed = true }
    }
    return { hasExplicit, changed }
  }, [room.id, gameDate, groups])

  useEffect(() => {
    if (typeof window === 'undefined') return
    const onHash = () => { applyExplicitRouteParams() }
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [applyExplicitRouteParams])

  // Refresh on returning from Picker / Room / Login / Foreground
  useDidShow(() => {
    const nextAuth = loadAuthSession()
    const authChanged = nextAuth?.access_token !== auth?.access_token
    if (authChanged) setAuth(nextAuth)

    const flash = consumeFlashNotice()
    if (flash) setFlashBanner(flash)

    // Explicit URL params take precedence over storedCtx if navigated via deep link
    const routeSync = applyExplicitRouteParams()
    if (routeSync.changed) return

    // Check if another page updated active context (e.g., created/joined a room!)
    if (!routeSync.hasExplicit) {
      const storedCtx = loadActiveContext(currentAccountKey())
      if (storedCtx && (storedCtx.roomId !== (room.id ?? null) || (storedCtx.gameDate && storedCtx.gameDate !== gameDate))) {
        setRoom(storedCtx.room)
        if (storedCtx.gameDate) setGameDate(storedCtx.gameDate)
        return
      }
    }

    if (!gameDate) return
    // Sync local draft or edit copy edited on Picker/Player page immediately
    if (editingLocked) {
      const copy = loadEditCopy(room.id ?? null, gameDate)
      if (copy) setSlots(copy)
    } else if (!serverLineup?.locked) {
      const draft = loadScopedDraft(room.id ?? null, gameDate)
      setSlots(draft.slots || {})
    } else {
      // Locked & live/pending: silent foreground refresh
      fetchRoomDateContext(room, gameDate, { silent: true, currentAuth: nextAuth })
    }
  })

  // Polling: 60s when live, missing_stats, or locked pending near tip-off; stops on final!
  const settlementStatus: 'pending' | 'live' | 'missing_stats' | 'final' = matchupData?.settlement_status || 'pending'
  const isFinal = !!matchupData?.is_final
  const isMyLocked = !!serverLineup?.locked
  const entries: any[] = matchupData?.entries || []
  const myEntry = entries.find((e) => e.is_me && (e.locked || guestPreviewMode)) || null

  const shouldPoll = !isFinal && !!auth?.access_token && (
    settlementStatus === 'live' ||
    settlementStatus === 'missing_stats' ||
    (isMyLocked && (gameDate === todayEt || currentSlateLocalDate === todayLocal))
  )

  useEffect(() => {
    if (!shouldPoll || !gameDate) return
    const timer = setInterval(() => {
      fetchRoomDateContext(room, gameDate, { silent: true })
    }, 60_000)
    return () => clearInterval(timer)
  }, [shouldPoll, room.id, gameDate, authUserId])

  // Lineup validation
  const validation = useMemo(
    () => validateLineup(slots, cap, dayGames, gameDate),
    [slots, cap, dayGames, gameDate],
  )

  // Check if user missed the day (not locked, day has games, cannot form any valid 5-player lineup with remaining pre-games)
  const dayMissed = useMemo(() => {
    if (isMyLocked || !gamesLoaded || dayGames.length === 0 || allPlayers.length === 0) return false
    return !canFormAnyValidLineup(allPlayers, dayGames, gameDate, cap)
  }, [isMyLocked, gamesLoaded, dayGames, allPlayers, gameDate, cap])

  const noGamesOnDay = gamesLoaded && dayGames.length === 0 && !isMyLocked

  // Next playable game day (for B3 "选下一比赛日" or missed day)
  const nextPlayableDay = useMemo(() => {
    const future = dayOptions.find((d) => d.date > gameDate && d.pre > 0)
    return future?.date || dayOptions.find((d) => d.date !== gameDate && d.pre > 0)?.date || null
  }, [dayOptions, gameDate])

  // Same-day Solo draft available to copy into an empty room (Section 04 A3.5)
  const sameDaySoloDraft = useMemo(() => {
    if (!room.id || isMyLocked || validation.filledCount > 0 || !gameDate) return null
    const soloDraft = loadScopedDraft(null, gameDate)
    const cnt = ORDERED_SLOTS.filter((s) => soloDraft.slots?.[s.key]?.id).length
    return cnt > 0 ? { slots: soloDraft.slots, count: cnt } : null
  }, [room.id, isMyLocked, validation.filledCount, gameDate])

  // Smart Fill live preview computation
  const smartFillPreview = useMemo(() => {
    if (!smartFillOpen) return null
    return smartFillLineup(allPlayers, dayGames, gameDate, slots, cap, {
      strategy: sfStrategy,
      keepExisting: !sfReplaceAll,
      skipInjured: sfSkipInjured,
      variation: sfVariation,
    })
  }, [smartFillOpen, allPlayers, dayGames, gameDate, slots, cap, sfStrategy, sfReplaceAll, sfSkipInjured, sfVariation])

  // ---- Actions ----

  const openPickerFor = (targetSlot: Slot, mode: 'fill' | 'replace') => {
    if (!gameDate) return
    savePickerContext({
      roomId: room.id ?? null,
      roomName: room.id ? room.name : (zh ? '个人单排' : 'Solo'),
      gameDate,
      cap,
      slot: targetSlot,
      mode,
      editingLocked,
      source: 'roster',
    })
    go('/pages/picker/index')
  }

  const handleSelectRoom = (groupId: number | null) => {
    if (groupId === null) {
      setRoom(soloRoomState())
      return
    }
    const g = groups.find((x) => Number(x.id) === Number(groupId))
    if (g) {
      setRoom({
        id: g.id,
        code: g.invite_code,
        name: g.name,
        salary_cap: Number(g.salary_cap) || DEFAULT_SALARY_CAP,
        role: g.role,
        rules: g.rules,
        member_count: g.member_count,
        has_locked_history: !!g.has_locked_history,
      })
    }
  }

  const executeLock = async () => {
    if (locking) return
    const slotIds: Record<string, number> = {}
    ORDERED_SLOTS.forEach((s) => {
      if (slots[s.key]?.id) slotIds[s.key] = Number(slots[s.key].id)
    })
    setLocking(true)
    try {
      await api.saveLineup({
        date: gameDate,
        group_id: room.id ?? null,
        slots: slotIds,
        locked: true,
      })
      clearEditCopy(room.id ?? null, gameDate)
      clearScopedDraft(room.id ?? null, gameDate)
      setEditingLocked(false)
      Taro.showToast({ title: zh ? '已锁阵参赛' : 'Lineup locked', icon: 'success' })
      // In-place transition to Pending / Live (extra 0 taps!)
      await fetchRoomDateContext(room, gameDate, { silent: false })
    } catch (e: any) {
      // Timeout / network recovery: verify server lineup before telling user to retry (Section 04 A3.2)
      if (!e?.status) {
        try {
          const check = await api.getLineup(gameDate, room.id ?? null)
          const same = check?.locked && ORDERED_SLOTS.every((s) => Number(check.slots?.[s.key]?.id || 0) === (slotIds[s.key] || 0))
          if (same) {
            clearEditCopy(room.id ?? null, gameDate)
            clearScopedDraft(room.id ?? null, gameDate)
            setEditingLocked(false)
            Taro.showToast({ title: zh ? '已确认锁阵成功' : 'Lock confirmed', icon: 'success' })
            await fetchRoomDateContext(room, gameDate, { silent: false })
            return
          }
        } catch (_) {}
      }
      // If editing a locked lineup failed at tip-off boundary, restore official server lineup
      if (editingLocked && e?.status === 400 && String(e?.message || '').includes('已开始')) {
        clearEditCopy(room.id ?? null, gameDate)
        setEditingLocked(false)
        setSlots(serverLineup?.slots || {})
      }
      Taro.showModal({
        title: zh ? '未能锁阵' : 'Could not lock lineup',
        content: e?.message || (zh ? '网络异常，本地阵容已保留，请重试。' : 'Network error. Your draft is preserved.'),
        showCancel: false,
        confirmText: zh ? '知道了' : 'OK',
      })
    } finally {
      setLocking(false)
    }
  }

  const handlePrimaryLockTap = () => {
    if (!validation.canLock) return
    if (!auth?.access_token) {
      // Guest -> save ReturnIntent back to THIS exact roster for review
      const rName = room.id ? room.name : (zh ? '个人单排' : 'Solo')
      openLoginWithIntent({
        action: 'lock_lineup',
        roomId: room.id ?? null,
        gameDate,
        reasonZh: `登录后回到「${rName}」${currentSlateShort}，刚选的 5 人会保留`,
        reasonEn: `Sign in to return to ${rName} (${currentSlateShort}). Your 5 picks are preserved.`,
        returnUrl: `/pages/lineup/index?roomId=${room.id ?? 'solo'}&gameDate=${encodeURIComponent(gameDate)}`,
      })
      return
    }
    // Check explicit "Out / Doubtful" injury risk before locking (Section 04 A3.1)
    const outWarnings = validation.injuryWarnings.filter((w) => w.level === 'out')
    if (outWarnings.length > 0) {
      const names = outWarnings.map((w) => `${fullName(w.player)}（${w.text}）`).join('、')
      Taro.showModal({
        title: zh ? '阵容含预计缺阵球员' : 'Injury Risk Warning',
        content: zh ? `${names} 可能无法出场，是否先去换人？` : `${names} may not play. Swap before locking?`,
        confirmText: zh ? '仍要锁阵' : 'Lock anyway',
        cancelText: zh ? '去换人' : 'Swap',
        success: (r) => {
          if (r.confirm) executeLock()
          else openPickerFor(outWarnings[0].slot, 'replace')
        },
      })
      return
    }
    executeLock()
  }

  const handleGuestPreview = async () => {
    const slotsQs = ORDERED_SLOTS.map((s) => (slots[s.key]?.id ? `${s.key}:${slots[s.key].id}` : '')).filter(Boolean).join(',')
    if (!slotsQs) return
    setLoadingContext(true)
    try {
      const mu = await api.matchups(gameDate, null, slotsQs)
      setMatchupData(mu)
      setGuestPreviewMode(true)
      setLastCheckedAt(localTime(mu?.checked_at || new Date().toISOString()))
    } catch (e: any) {
      Taro.showToast({ title: e?.message || (zh ? '预览加载失败' : 'Preview failed'), icon: 'none' })
    } finally {
      setLoadingContext(false)
    }
  }

  const handleEnterEditLocked = () => {
    if (!serverLineup?.slots) return
    const copy: Partial<Record<Slot, any>> = {}
    ORDERED_SLOTS.forEach((s) => {
      if (serverLineup.slots[s.key]) copy[s.key] = slimPlayer(serverLineup.slots[s.key])
    })
    saveEditCopy(room.id ?? null, gameDate, copy)
    setSlots(copy)
    setEditingLocked(true)
  }

  const handleCancelEditLocked = () => {
    clearEditCopy(room.id ?? null, gameDate)
    setEditingLocked(false)
    setSlots(serverLineup?.slots || {})
  }

  const handleClearDraft = () => {
    setMoreSheetOpen(false)
    const rName = room.id ? room.name : (zh ? '个人单排' : 'Solo')
    Taro.showModal({
      title: zh ? '清空本局草稿？' : 'Clear draft?',
      content: zh
        ? `仅清空「${rName} · ${currentSlateShort}」的未锁定名单，不影响其他房间或比赛日。`
        : `Clear unlocked draft for ${rName} (${currentSlateShort}) only?`,
      confirmText: zh ? '清空' : 'Clear',
      confirmColor: '#F87171',
      success: (r) => {
        if (!r.confirm) return
        setSlots({})
        clearScopedDraft(room.id ?? null, gameDate)
        Taro.showToast({ title: zh ? '已清空草稿' : 'Draft cleared', icon: 'none' })
      },
    })
  }

  // Share config (WeChat native share uses public invite link/code only)
  useShareAppMessage(() => ({
    title: room.id && room.code
      ? (zh ? `来「${room.name}」和我比拼今日 NBA 每日 5 人！` : `Join "${room.name}" for NBA Daily 5!`)
      : (zh ? 'MVB&Kings · 每日 5 人 NBA 实时计分' : 'MVB&Kings · NBA Daily 5'),
    path: room.id && room.code
      ? `/pages/room-join/index?code=${encodeURIComponent(room.code)}`
      : '/pages/lineup/index',
  }))

  // Determine high-level view mode
  const lockedEntries = entries.filter((e) => e.locked)
  const unlockedMembers = (matchupData?.members || []).filter((m: any) => !m.has_lineup)
  const viewMode: 'draft' | 'pending' | 'live' | 'final' | 'missed' | 'offseason' = useMemo(() => {
    if (guestPreviewMode && myEntry) return 'live'
    if (editingLocked) return 'draft'
    if (isMyLocked) {
      if (isFinal) return 'final'
      if (settlementStatus === 'live' || settlementStatus === 'missing_stats') return 'live'
      // Overlay rule: if other room members started scoring while my 5 are pending, show live board + my pending 5
      if (room.id && lockedEntries.some((e) => (e.live_count || 0) > 0 || (e.final_count || 0) > 0)) return 'live'
      return 'pending'
    }
    if (noGamesOnDay) return 'offseason'
    if (dayMissed) return 'missed'
    return 'draft'
  }, [guestPreviewMode, myEntry, editingLocked, isMyLocked, isFinal, settlementStatus, room.id, lockedEntries, noGamesOnDay, dayMissed])

  // Compact room leaderboard slice (max 4 for small rooms; top 1 + self + closest rivals for >4 rooms)
  const visibleBoardEntries = useMemo(() => {
    if (lockedEntries.length <= 4) return lockedEntries
    const picked: any[] = []
    const add = (e?: any) => { if (e && !picked.some((x) => x.user_id === e.user_id)) picked.push(e) }
    const myIdx = lockedEntries.findIndex((e) => e.is_me)
    add(lockedEntries[0])
    if (myIdx > 0) add(lockedEntries[myIdx - 1])
    if (myIdx >= 0) add(lockedEntries[myIdx])
    if (myIdx >= 0 && myIdx + 1 < lockedEntries.length) add(lockedEntries[myIdx + 1])
    for (const e of lockedEntries) {
      if (picked.length >= 4) break
      add(e)
    }
    return picked.sort((a, b) => (a.provisional_rank ?? 99) - (b.provisional_rank ?? 99))
  }, [lockedEntries])

  // Compute rank & gap copy for B1 / B3
  const rankSummary = useMemo(() => {
    if (!room.id || !myEntry || lockedEntries.length === 0) return null
    const myRank = (isFinal ? myEntry.rank : myEntry.provisional_rank) || 1
    const total = lockedEntries.length
    const myScore = Number(myEntry.score || 0)
    const sameRankCount = lockedEntries.filter((e) => (isFinal ? e.rank : e.provisional_rank) === myRank).length
    const isTied = sameRankCount > 1

    if (total === 1) {
      return {
        rankText: zh ? (isFinal ? '仅本人参赛' : '等其他人参赛') : (isFinal ? 'Only entry' : 'Waiting for others'),
        gapText: '',
        keyOpponent: null as any,
      }
    }

    // Check if my players haven't started scoring yet while others have
    const myNotStarted = ORDERED_SLOTS.every((s) => {
      const st = myEntry.slot_items?.[s.key]?.box?.game_state
      return !st || st === 'pre' || st === 'none'
    })
    if (myNotStarted && !isFinal) {
      return {
        rankText: zh ? `暂列 ${myRank} / ${total}` : `#${myRank} / ${total}`,
        gapText: zh ? '你的球员尚未开赛' : 'Your players tip off later',
        keyOpponent: lockedEntries.find((e) => !e.is_me) || null,
      }
    }

    const myIdx = lockedEntries.findIndex((e) => e.is_me)
    if (myRank === 1) {
      const runnerUp = lockedEntries.find((e) => !e.is_me)
      const lead = runnerUp ? Math.round((myScore - Number(runnerUp.score || 0)) * 10) / 10 : 0
      return {
        rankText: isTied
          ? (zh ? `并列第 1 / ${total}` : `T-1st / ${total}`)
          : (zh ? `${isFinal ? '最终' : '暂列'} 1 / ${total}` : `${isFinal ? 'Final' : 'Prov.'} 1 / ${total}`),
        gapText: isTied
          ? (zh ? `与 ${runnerUp?.nickname || '对手'} 并列第 1` : `Tied for 1st with ${runnerUp?.nickname || 'rival'}`)
          : runnerUp
            ? (zh ? `领先 ${runnerUp.nickname} ${lead.toFixed(1)} 分` : `Ahead of ${runnerUp.nickname} by ${lead.toFixed(1)}`)
            : '',
        keyOpponent: runnerUp || null,
      }
    }

    const ahead = myIdx > 0 ? lockedEntries[myIdx - 1] : lockedEntries[0]
    const behind = ahead ? Math.round((Number(ahead.score || 0) - myScore) * 10) / 10 : 0
    return {
      rankText: isTied
        ? (zh ? `并列第 ${myRank} / ${total}` : `T-#${myRank} / ${total}`)
        : (zh ? `${isFinal ? '最终' : '暂列'} ${myRank} / ${total}` : `${isFinal ? 'Final' : 'Prov.'} ${myRank} / ${total}`),
      gapText: ahead
        ? (zh ? `距 ${ahead.nickname} ${behind.toFixed(1)} 分` : `${behind.toFixed(1)} behind ${ahead.nickname}`)
        : '',
      keyOpponent: ahead || null,
    }
  }, [room.id, myEntry, lockedEntries, isFinal, zh])

  // Top contributor for B3 Final
  const topContributor = useMemo(() => {
    if (!myEntry?.slot_items) return null
    let best: { slot: Slot; player: any; box: any; score: any } | null = null
    for (const s of ORDERED_SLOTS) {
      const it = myEntry.slot_items[s.key]
      if (!it?.player) continue
      if (!best || Number(it.score?.total || 0) > Number(best.score?.total || 0)) {
        best = { slot: s.key, player: it.player, box: it.box, score: it.score }
      }
    }
    return best
  }, [myEntry])

  // Missing stats games list
  const missingGames = useMemo(() => {
    if (!myEntry?.slot_items) return []
    const seen = new Map<number, any>()
    for (const s of ORDERED_SLOTS) {
      const it = myEntry.slot_items[s.key]
      if (it?.box?.box_readiness === 'missing_stats' && it.box.game_id) {
        seen.set(it.box.game_id, { gameId: it.box.game_id, player: it.player, opp: it.box.opponent })
      }
    }
    return Array.from(seen.values())
  }, [myEntry])

  // Next unstarted game tip-off (for inter-game gap)
  const nextTipoffText = useMemo(() => {
    if (!myEntry?.slot_items) return ''
    let earliest = Infinity
    let earliestIso = ''
    for (const s of ORDERED_SLOTS) {
      const b = myEntry.slot_items[s.key]?.box
      if (b?.game_state === 'pre' && b.start_time) {
        const ms = Date.parse(b.start_time)
        if (Number.isFinite(ms) && ms < earliest) {
          earliest = ms
          earliestIso = b.start_time
        }
      }
    }
    return earliestIso ? smartLocalTipoff(earliestIso, currentSlateLocalDate) : ''
  }, [myEntry, currentSlateLocalDate])

  // Status badge text in header Row 2
  const headerStatus = useMemo(() => {
    if (guestPreviewMode) return { text: zh ? '预览' : 'Preview', cls: 'warn' }
    if (editingLocked) return { text: zh ? '修改中' : 'Editing', cls: 'warn' }
    if (viewMode === 'final') return { text: zh ? '已结算' : 'Final', cls: 'final' }
    if (viewMode === 'live' && settlementStatus === 'missing_stats') return { text: zh ? '待补统计' : 'Missing stats', cls: 'warn' }
    if (viewMode === 'live') return { text: zh ? '进行中' : 'Live', cls: '' }
    if (viewMode === 'pending') return { text: zh ? '已锁阵' : 'Locked', cls: 'final' }
    if (viewMode === 'missed') return { text: zh ? '已错过' : 'Missed', cls: 'dim' }
    if (viewMode === 'offseason') return { text: zh ? '无赛程' : 'No games', cls: 'dim' }
    return { text: zh ? '草稿' : 'Draft', cls: 'dim' }
  }, [guestPreviewMode, editingLocked, viewMode, settlementStatus, zh])

  const roomDisplayName = room.id ? room.name : (zh ? '个人单排' : 'Solo')

  // Helper to render right-column score cell in B1 / B3
  const renderLiveSlotRight = (slotKey: Slot) => {
    const it = myEntry?.slot_items?.[slotKey]
    if (!it) return <Text className='d5-slot-val dim'>—</Text>
    const b = it.box
    if (b?.box_readiness === 'missing_stats') return <Text className='d5-slot-val warn'>{zh ? '待统计' : 'TBD'}</Text>
    if (b?.game_state === 'pre') return <Text className='d5-slot-val dim'>{smartLocalTipoff(b.start_time, currentSlateLocalDate) || (zh ? '未开赛' : 'Pre')}</Text>
    if (b?.dnp) return <Text className='d5-slot-val dim'>{zh ? '未出场 · 0' : 'DNP · 0'}</Text>
    const val = Number(it.score?.total || 0).toFixed(1)
    return <Text className={'d5-slot-val score' + (b?.game_state === 'in' ? ' live' : '')}>{val}</Text>
  }

  return (
    <View className='page d5-page'>
      {/* Fixed 2-Row Top Bar */}
      <View className='d5-top'>
        <View className='d5-top-r1'>
          <View className='d5-room-trigger' onClick={() => setRoomSheetOpen(true)}>
            <Text className='d5-room-name'>{roomDisplayName}</Text>
            <Text className='d5-caret'>▾</Text>
            {groups.length > 1 && <View className='d5-room-dot' />}
          </View>
          {room.id ? (
            <View
              className='d5-top-link'
              onClick={() => go(`/pages/room/index?id=${room.id}&date=${encodeURIComponent(gameDate)}`)}
            >
              <Text>{zh ? '房间详情 ›' : 'Room ›'}</Text>
            </View>
          ) : (
            <View className='d5-top-link' onClick={() => setRoomSheetOpen(true)}>
              <Text>{zh ? '和好友玩 ›' : 'Play w/ Friends ›'}</Text>
            </View>
          )}
        </View>

        <View className='d5-top-r2'>
          <View className='d5-date-trigger' onClick={() => setDateSheetOpen(true)}>
            <Text>{gameDate ? (zh ? `${currentSlateShort} 比赛日` : `Slate ${currentSlateShort}`) : (zh ? '选择比赛日' : 'Select Date')} ▾</Text>
          </View>
          <Text className={'d5-state-badge ' + headerStatus.cls}>{headerStatus.text}</Text>
        </View>
      </View>

      {/* Flash Notice Banner */}
      {flashBanner && (
        <View className='d5-strip info'>
          <Text className='small flex1' style={{ color: '#56D4F0' }}>{flashBanner.text}</Text>
          {flashBanner.actionUrl && flashBanner.actionText ? (
            <Text
              className='small blue bold'
              style={{ flexShrink: 0, cursor: 'pointer' }}
              onClick={() => {
                const url = flashBanner.actionUrl!
                setFlashBanner(null)
                go(url)
              }}
            >
              {flashBanner.actionText} ›
            </Text>
          ) : (
            <Text className='small dim' onClick={() => setFlashBanner(null)}>✕</Text>
          )}
        </View>
      )}

      {/* Auth Expired Guard (private friend room) */}
      {authExpired ? (
        <View className='card' style={{ padding: '22px 16px', textAlign: 'center', marginTop: '12px' }}>
          <Text className='bold' style={{ fontSize: '16px', color: '#fff', display: 'block' }}>
            {zh ? '登录状态已过期' : 'Session Expired'}
          </Text>
          <Text className='dim small' style={{ display: 'block', margin: '8px 0 16px' }}>
            {zh ? '请重新登录以读取好友房间阵容，或先切回个人单排。' : 'Please sign in again to access this room, or switch to Solo.'}
          </Text>
          <View className='row' style={{ gap: '10px', justifyContent: 'center' }}>
            <View
              className='btn secondary'
              onClick={() => {
                setAuthExpired(false)
                setRoom(soloRoomState())
              }}
            >
              <Text>{zh ? '回到个人单排' : 'Go to Solo'}</Text>
            </View>
            <View
              className='btn primary'
              onClick={() => openLoginWithIntent({
                action: 'open_room',
                reasonZh: `重新登录以进入「${room.name}」`,
                reasonEn: `Sign in again to open "${room.name}"`,
                returnUrl: `/pages/lineup/index?roomId=${room.id}&gameDate=${gameDate}`,
              })}
            >
              <Text>{zh ? '重新登录' : 'Sign In'}</Text>
            </View>
          </View>
        </View>
      ) : membershipError ? (
        <View className='card' style={{ padding: '22px 16px', textAlign: 'center', marginTop: '12px' }}>
          <Text className='bold' style={{ fontSize: '16px', color: '#fff', display: 'block' }}>
            {zh ? '无法访问该房间' : 'Room Unavailable'}
          </Text>
          <Text className='dim small' style={{ display: 'block', margin: '8px 0 16px' }}>{membershipError}</Text>
          <View className='row' style={{ gap: '10px', justifyContent: 'center' }}>
            <View className='btn secondary' onClick={() => setRoomSheetOpen(true)}>
              <Text>{zh ? '切换房间' : 'Switch Room'}</Text>
            </View>
            <View
              className='btn primary'
              onClick={() => {
                setMembershipError('')
                setRoom(soloRoomState())
              }}
            >
              <Text>{zh ? '回到个人单排' : 'Go to Solo'}</Text>
            </View>
          </View>
        </View>
      ) : loadErr ? (
        <View className='card' style={{ padding: '24px 16px', textAlign: 'center', marginTop: '12px' }}>
          <Text className='err' style={{ display: 'block', marginBottom: '12px' }}>
            {zh ? `未能读取这个房间：${loadErr}` : `Failed to load: ${loadErr}`}
          </Text>
          <View className='btn primary' onClick={() => fetchRoomDateContext(room, gameDate)}>
            <Text>{zh ? '重试' : 'Retry'}</Text>
          </View>
        </View>
      ) : loadingContext ? (
        /* Immediate placeholder rows when switching room/date (never leaks previous room's roster) */
        <View className='card d5-roster'>
          {ORDERED_SLOTS.map((s) => (
            <View key={s.key} className='d5-skel-row'>
              <Text className='d5-slot-code'>{s.key}</Text>
              <View className='d5-skel-bar' style={{ width: '48%' }} />
              <View className='d5-skel-bar' style={{ width: '18%' }} />
            </View>
          ))}
        </View>
      ) : (
        /* ===== STATE-DRIVEN MAIN BODY ===== */
        <View>
          {/* Guest Preview Mode Banner */}
          {guestPreviewMode && (
            <View className='d5-strip warn'>
              <Text className='small flex1' style={{ color: '#F5A623', fontWeight: 600 }}>
                {zh ? '预览 · 不参加排名，不写入战绩' : 'Preview · Not ranked or saved to history'}
              </Text>
              <Text className='small blue bold' style={{ flexShrink: 0, cursor: 'pointer' }} onClick={() => setGuestPreviewMode(false)}>
                {zh ? '返回名单' : 'Back to roster'}
              </Text>
            </View>
          )}

          {/* Post-login Guest Draft Conflict Banner */}
          {guestConflict && (
            <View className='d5-strip info'>
              <Text className='small flex1' style={{ color: '#F1F5F9' }}>
                {isMyLocked
                  ? (zh ? '云端已有正式锁阵，保留了登录前的本机草稿' : 'Official locked lineup found. Pre-login draft kept.')
                  : (zh ? `发现登录前的本机草稿（${Object.keys(guestConflict).length} 人）` : `Found pre-login draft (${Object.keys(guestConflict).length} picks)`)}
              </Text>
              <View className='row' style={{ gap: '8px', flexShrink: 0 }}>
                {!isMyLocked && (
                  <Text
                    className='small blue bold'
                    onClick={() => {
                      setSlots(guestConflict)
                      saveScopedDraft(null, gameDate, guestConflict)
                      clearGuestDraft(gameDate)
                      setGuestConflict(null)
                    }}
                  >
                    {zh ? '使用草稿' : 'Use'}
                  </Text>
                )}
                <Text
                  className='small dim'
                  onClick={() => {
                    clearGuestDraft(gameDate)
                    setGuestConflict(null)
                  }}
                >
                  {zh ? '忽略' : 'Dismiss'}
                </Text>
              </View>
            </View>
          )}

          {/* Explicit Legacy Import Candidate (never imports locked) */}
          {legacyCandidate && !isMyLocked && validation.filledCount === 0 && (
            <View className='d5-strip info'>
              <Text className='small flex1' style={{ color: '#F1F5F9' }}>
                {zh ? `发现旧版本地草稿（${Object.keys(legacyCandidate).length} 人），是否导入？` : `Import previous local draft (${Object.keys(legacyCandidate).length})?`}
              </Text>
              <View className='row' style={{ gap: '8px', flexShrink: 0 }}>
                <Text
                  className='small blue bold'
                  onClick={() => {
                    setSlots(legacyCandidate)
                    saveScopedDraft(room.id ?? null, gameDate, legacyCandidate)
                    dismissLegacyImport()
                    setLegacyCandidate(null)
                  }}
                >
                  {zh ? '导入' : 'Import'}
                </Text>
                <Text
                  className='small dim'
                  onClick={() => {
                    dismissLegacyImport()
                    setLegacyCandidate(null)
                  }}
                >
                  {zh ? '不用' : 'No'}
                </Text>
              </View>
            </View>
          )}

          {/* One-time Solo -> Room Copy Offer (Section 04 A3.5) */}
          {sameDaySoloDraft && viewMode === 'draft' && (
            <View className='d5-strip info'>
              <Text className='small flex1' style={{ color: '#F1F5F9' }}>
                {zh ? `你在单排已选 ${sameDaySoloDraft.count} 人，可沿用到本房` : `Reuse your ${sameDaySoloDraft.count} solo picks here`}
              </Text>
              <Text
                className='small blue bold'
                style={{ flexShrink: 0, cursor: 'pointer' }}
                onClick={() => setSoloCopyPreview(sameDaySoloDraft.slots)}
              >
                {zh ? `沿用单排的 ${sameDaySoloDraft.count} 人 ›` : 'Preview ›'}
              </Text>
            </View>
          )}

          {/* Local Edit Copy Banner when modifying a locked lineup */}
          {editingLocked && (
            <View className='d5-strip warn'>
              <Text className='small flex1' style={{ color: '#F5A623' }}>
                {zh ? '原阵容继续参赛，点击保存后替换' : 'Original lineup stays active until saved'}
              </Text>
              <Text className='small bold' style={{ color: '#fff', flexShrink: 0, cursor: 'pointer' }} onClick={handleCancelEditLocked}>
                {zh ? '取消修改' : 'Cancel'}
              </Text>
            </View>
          )}

          {/* ===== VIEW 1: DRAFT (A1 / A3) ===== */}
          {viewMode === 'draft' && (
            <View>
              <View className='d5-hero'>
                {!room.id && validation.filledCount === 0 ? (
                  <>
                    <Text className='d5-big'>{money(cap)}</Text>
                    <Text className='d5-intro'>
                      {zh
                        ? `用 ${money(cap)} 选 1 中锋、2 前锋、2 后卫，按真实表现计分`
                        : `Pick 1 C, 2 F, 2 G under ${money(cap)} scored by live box stats`}
                    </Text>
                  </>
                ) : (
                  <>
                    <View className='d5-big-row' onClick={() => setCapSheetOpen(true)}>
                      <Text className={'d5-big' + (validation.overCapBy > 0 ? ' over' : '')}>
                        {validation.overCapBy > 0
                          ? (zh ? `超 ${moneyExact(validation.overCapBy)}` : `Over ${moneyExact(validation.overCapBy)}`)
                          : (zh ? `剩 ${money(validation.remaining)}` : `${money(validation.remaining)} left`)}
                      </Text>
                      <Text className='dim small'>ⓘ</Text>
                    </View>
                    <Text className='d5-subtitle'>
                      {validation.filledCount < 5
                        ? (zh ? `还差 ${5 - validation.filledCount} 人` : `${5 - validation.filledCount} slot(s) left`)
                        : (zh ? '已选满 5 人' : '5 / 5 selected')}
                      {validation.earliestTipoffIso
                        ? (zh
                          ? ` · 最早开球 ${smartLocalTipoff(validation.earliestTipoffIso, currentSlateLocalDate)}`
                          : ` · First tip ${smartLocalTipoff(validation.earliestTipoffIso, currentSlateLocalDate)}`)
                        : ''}
                    </Text>
                  </>
                )}
              </View>

              {/* Friend Room Social Strip above Roster */}
              {room.id && (
                <View className='d5-strip'>
                  <Text className='small dim'>
                    {lockedEntries.length > 0
                      ? (zh ? `${lockedEntries.length}/${room.member_count || matchupData?.members?.length || 1} 人已锁阵` : `${lockedEntries.length}/${room.member_count || 1} locked`)
                      : (zh ? '还没有人锁阵' : 'No one locked yet')}
                  </Text>
                  {lockedEntries.length > 0 ? (
                    <Text className='small blue bold' style={{ cursor: 'pointer' }} onClick={() => setFullBoardOpen(true)}>
                      {zh ? '看房间榜 ›' : 'Room Board ›'}
                    </Text>
                  ) : (
                    <Text
                      className='small blue bold'
                      style={{ cursor: 'pointer' }}
                      onClick={() => go(`/pages/room-invite/index?id=${room.id}`)}
                    >
                      {zh ? '邀请好友 ›' : 'Invite ›'}
                    </Text>
                  )}
                </View>
              )}

              {/* Unified 5-Row Position Roster */}
              <View className='card d5-roster'>
                {ORDERED_SLOTS.map((s) => {
                  const p = slots[s.key]
                  const issue = validation.slotIssues[s.key]
                  const gInfo = p ? getPlayerGameInfo(p, dayGames, gameDate) : null
                  const inj = p ? injuryRiskLabel(p, lang) : { level: 'none', text: '', detail: '' }
                  return (
                    <View
                      key={s.key}
                      className='d5-slot-row'
                      onClick={() => openPickerFor(s.key, p ? 'replace' : 'fill')}
                    >
                      <Text className='d5-slot-code'>{s.key}</Text>
                      <View className='d5-slot-mid'>
                        {p ? (
                          <>
                            <View className='d5-slot-name-row'>
                              <Text className='d5-slot-name'>{fullName(p)}</Text>
                            </View>
                            {issue ? (
                              <Text className='d5-slot-sub err'>{zh ? issue.messageZh : issue.messageEn}</Text>
                            ) : inj.level !== 'none' ? (
                              <Text
                                className={'d5-slot-sub ' + (inj.level === 'out' ? 'err' : 'warn')}
                                onClick={(e) => {
                                  e.stopPropagation()
                                  Taro.showModal({
                                    title: `${fullName(p)} · ${inj.text}`,
                                    content: `${inj.detail}\n${zh ? '（伤病提示仅供参考，不代表平台禁止参赛）' : '(Advisory only)'}`,
                                    showCancel: false,
                                    confirmText: zh ? '知道了' : 'OK',
                                  })
                                }}
                              >
                                {inj.text} · {gInfo?.tipoffLabel} {gInfo?.matchupLabel}
                              </Text>
                            ) : (
                              <Text className='d5-slot-sub'>
                                {gInfo?.tipoffLabel ? `${gInfo.tipoffLabel} ${gInfo.matchupLabel}` : teamName(p.team)}
                              </Text>
                            )}
                          </>
                        ) : (
                          <Text className='d5-slot-empty'>
                            {zh ? `＋ 选${s.zh}` : `+ Pick ${s.en}`}
                          </Text>
                        )}
                      </View>
                      <View className='d5-slot-right'>
                        {p ? (
                          <>
                            <Text className={'d5-slot-val' + (issue ? ' err' : '')}>
                              {p.salary ? money(p.salary) : (zh ? '待核实' : 'TBD')}
                            </Text>
                            <Text
                              className='d5-info-dot'
                              onClick={(e) => {
                                e.stopPropagation()
                                go(`/pages/player/index?id=${p.id}`)
                              }}
                            >
                              ⓘ
                            </Text>
                          </>
                        ) : (
                          <Text className='dim'>›</Text>
                        )}
                      </View>
                    </View>
                  )
                })}
              </View>

              {/* Secondary Utility Row: Single Smart Fill Entry + More */}
              <View className='d5-util-row'>
                <View className='d5-util-link accent' onClick={() => setSmartFillOpen(true)}>
                  <Text>{zh ? '智能补齐' : 'Smart Fill'}</Text>
                </View>
                <View className='d5-util-link' onClick={() => setMoreSheetOpen(true)}>
                  <Text>{zh ? '更多 ···' : 'More ···'}</Text>
                </View>
              </View>

              {/* Pre-lock summary & Single Focused Primary CTA */}
              {validation.canLock ? (
                <View>
                  <Text className='d5-prelock-note'>
                    {!auth?.access_token
                      ? (zh ? '本机草稿，尚未参赛' : 'Local draft · not entered yet')
                      : (zh
                        ? `${roomDisplayName} · ${currentSlateShort}${validation.earliestTipoffIso ? ` · 最早 ${smartLocalTipoff(validation.earliestTipoffIso, currentSlateLocalDate)} 开赛，之后不能整队解锁` : ''}`
                        : `${roomDisplayName} · ${currentSlateShort} · Locks at first tip-off`)}
                  </Text>
                  <View className={'btn lg primary d5-cta' + (locking ? ' disabled' : '')} onClick={handlePrimaryLockTap}>
                    <Text>
                      {locking
                        ? (zh ? '提交中…' : 'Submitting…')
                        : !auth?.access_token
                          ? (zh ? '登录后参赛' : 'Sign in to enter')
                          : editingLocked
                            ? (zh ? '保存修改' : 'Save changes')
                            : (zh ? '锁阵参赛' : 'Lock lineup')}
                    </Text>
                  </View>
                  {!auth?.access_token && (
                    <View className='d5-sub-cta-row'>
                      <Text className='blue small bold' style={{ cursor: 'pointer' }} onClick={handleGuestPreview}>
                        {zh ? '预览计分' : 'Preview scoring'}
                      </Text>
                    </View>
                  )}
                </View>
              ) : validation.primaryFix ? (
                <View>
                  {validation.hardIssues.length > 0 || validation.overCapBy > 0 ? (
                    <Text className='d5-prelock-note' style={{ color: '#F5A623' }}>
                      {zh ? validation.primaryFix.reasonZh : validation.primaryFix.reasonEn}
                    </Text>
                  ) : null}
                  <View
                    className='btn lg primary d5-cta'
                    onClick={() => openPickerFor(validation.primaryFix!.slot, validation.primaryFix!.kind === 'pick_empty' ? 'fill' : 'replace')}
                  >
                    <Text>{zh ? validation.primaryFix.labelZh : validation.primaryFix.labelEn}</Text>
                  </View>
                </View>
              ) : null}
            </View>
          )}

          {/* ===== VIEW 2: PENDING (B1 Pre-Tipoff Locked Receipt) ===== */}
          {viewMode === 'pending' && (
            <View>
              <View className='d5-hero pending-bg'>
                <Text className='d5-big'>{zh ? '已锁阵 ✓' : 'Locked ✓'}</Text>
                <Text className='d5-subtitle'>
                  {validation.earliestTipoffIso
                    ? (zh ? `首场 ${smartLocalTipoff(validation.earliestTipoffIso, currentSlateLocalDate)} · 当地时间` : `First tip ${smartLocalTipoff(validation.earliestTipoffIso, currentSlateLocalDate)} · Local`)
                    : (zh ? '等待比赛开球' : 'Waiting for tip-off')}
                </Text>
              </View>

              {room.id && (
                <View className='d5-strip'>
                  <Text className='small dim'>
                    {lockedEntries.length <= 1
                      ? (zh ? '等其他人参赛' : 'Waiting for others to lock')
                      : (zh ? `${lockedEntries.length}/${room.member_count || matchupData?.members?.length || lockedEntries.length} 人已锁阵` : `${lockedEntries.length} locked`)}
                  </Text>
                  <Text
                    className='small blue bold'
                    style={{ cursor: 'pointer' }}
                    onClick={() => (lockedEntries.length > 1 ? setFullBoardOpen(true) : go(`/pages/room-invite/index?id=${room.id}`))}
                  >
                    {lockedEntries.length > 1 ? (zh ? '看房间榜 ›' : 'Board ›') : (zh ? '邀请好友 ›' : 'Invite ›')}
                  </Text>
                </View>
              )}

              {/* Same 5-Row Roster, right column switched to local tip-off time */}
              <View className='card d5-roster'>
                {ORDERED_SLOTS.map((s) => {
                  const it = myEntry?.slot_items?.[s.key]
                  const p = it?.player || slots[s.key]
                  const gInfo = p ? getPlayerGameInfo(p, dayGames, gameDate) : null
                  return (
                    <View
                      key={s.key}
                      className='d5-slot-row'
                      onClick={() => p && setInspectSlot({ slotLabelText: slotLabel(s.key, lang), player: p, box: it?.box, score: it?.score })}
                    >
                      <Text className='d5-slot-code'>{s.key}</Text>
                      <View className='d5-slot-mid'>
                        <Text className='d5-slot-name'>{p ? fullName(p) : '—'}</Text>
                        <Text className='d5-slot-sub'>
                          {it?.box?.opponent
                            ? `${zh ? '对 ' : 'vs '}${teamName(it.box.opponent)}`
                            : (gInfo?.matchupLabel || teamName(p?.team))}
                        </Text>
                      </View>
                      <View className='d5-slot-right'>
                        <Text className='d5-slot-val dim'>
                          {smartLocalTipoff(it?.box?.start_time || gInfo?.startTime, currentSlateLocalDate) || (zh ? '未开赛' : 'Pre')}
                        </Text>
                      </View>
                    </View>
                  )
                })}
              </View>

              {/* At most ONE accent action on Pending screen */}
              <View className='d5-util-row' style={{ marginTop: '6px' }}>
                {!validation.anyStarted ? (
                  <View className='btn ghost flex1' onClick={handleEnterEditLocked}>
                    <Text>{zh ? '修改阵容' : 'Edit lineup'}</Text>
                  </View>
                ) : null}
                {room.id ? (
                  <View className='btn primary flex1' onClick={() => go(`/pages/room-invite/index?id=${room.id}`)}>
                    <Text>{zh ? '邀请好友' : 'Invite friends'}</Text>
                  </View>
                ) : (
                  <View className='btn secondary flex1' onClick={() => Taro.redirectTo({ url: '/pages/index/index' })}>
                    <Text>{zh ? '看相关赛程' : 'View schedule'}</Text>
                  </View>
                )}
              </View>
            </View>
          )}

          {/* ===== VIEW 3: LIVE / INTER-GAME / MISSING STATS (B1) ===== */}
          {viewMode === 'live' && (
            <View>
              <View className='d5-hero'>
                <View className='d5-big-row'>
                  <Text className={'d5-big' + (scoreFlash ? ' flash' : '')}>
                    {Number(myEntry?.score || 0).toFixed(1)}
                  </Text>
                  <Text className='d5-big-sub'>
                    {zh ? '分' : 'pts'}{rankSummary ? ` · ${rankSummary.rankText}` : ''}
                  </Text>
                </View>
                <Text className='d5-subtitle'>
                  {[
                    rankSummary?.gapText,
                    myEntry
                      ? (zh
                        ? `${myEntry.final_count || 0} 人已完赛${myEntry.live_count ? ` · ${myEntry.live_count} 人进行中` : ''}`
                        : `${myEntry.final_count || 0} final${myEntry.live_count ? ` · ${myEntry.live_count} live` : ''}`)
                      : '',
                    nextTipoffText && !(myEntry?.live_count) ? (zh ? `等待下一场 ${nextTipoffText}` : `Next tip ${nextTipoffText}`) : '',
                  ].filter(Boolean).join(' · ')}
                </Text>
              </View>

              {/* Missing Stats Banner */}
              {settlementStatus === 'missing_stats' && (
                <View className='d5-strip warn'>
                  <View className='flex1'>
                    <Text className='small bold' style={{ color: '#F5A623', display: 'block' }}>
                      {zh ? '等待补齐统计 · 保留暂计分' : 'Waiting for missing box stats · Provisional'}
                    </Text>
                    <Text className='dim small'>
                      {zh ? `最后检查 ${lastCheckedAt || '—'}，后台持续核对` : `Last checked ${lastCheckedAt || '—'}`}
                    </Text>
                  </View>
                  <View className='row' style={{ gap: '8px', flexShrink: 0 }}>
                    {missingGames[0] && (
                      <Text className='small blue bold' onClick={() => go(`/pages/game/index?id=${missingGames[0].gameId}&fromDaily5=1`)}>
                        {zh ? '缺数比赛' : 'Game'}
                      </Text>
                    )}
                    {nextPlayableDay && (
                      <Text className='small blue bold' onClick={() => setGameDate(nextPlayableDay)}>
                        {zh ? '下一日' : 'Next day'}
                      </Text>
                    )}
                  </View>
                </View>
              )}

              {/* Room Leaderboard (Room only — Solo never shows 1/1!) */}
              {room.id && lockedEntries.length > 0 && (
                <View>
                  <View className='card d5-board'>
                    {visibleBoardEntries.map((e) => {
                      const rk = e.provisional_rank ?? 1
                      return (
                        <View
                          key={e.user_id}
                          className={'d5-rank-row' + (e.is_me ? ' me' : '')}
                          onClick={() => {
                            if (e.is_me) return
                            go(`/pages/h2h/index?roomId=${room.id}&gameDate=${encodeURIComponent(gameDate)}&opponentId=${encodeURIComponent(e.user_id)}`)
                          }}
                        >
                          <Text className='d5-rank-num'>{rk}</Text>
                          <Text className='d5-rank-name'>{e.is_me ? (zh ? '我' : 'Me') : e.nickname}</Text>
                          <Text className='d5-rank-score'>
                            {Number(e.score || 0).toFixed(1)}{!e.is_me ? ' ›' : ''}
                          </Text>
                        </View>
                      )
                    })}
                  </View>
                  {(lockedEntries.length > 4 || unlockedMembers.length > 0) && (
                    <View className='d5-util-row' style={{ paddingTop: 0 }}>
                      <Text className='small blue bold' style={{ cursor: 'pointer' }} onClick={() => setFullBoardOpen(true)}>
                        {zh ? `完整榜单 (${lockedEntries.length}) ›` : `Full board (${lockedEntries.length}) ›`}
                      </Text>
                      {unlockedMembers.length > 0 && (
                        <Text className='small dim'>
                          {zh ? `${unlockedMembers.length} 人未锁阵` : `${unlockedMembers.length} not locked`}
                        </Text>
                      )}
                    </View>
                  )}
                </View>
              )}

              {/* My 5 Roster Section Header + Update Timestamp */}
              <View className='d5-sec-bar'>
                <Text className='d5-sec-title'>{zh ? '我的五人' : 'My 5'}</Text>
                <View
                  className='row'
                  style={{ gap: '6px', cursor: 'pointer' }}
                  onClick={() => fetchRoomDateContext(room, gameDate, { silent: true })}
                >
                  <Text className='small' style={{ color: pollErr ? '#F87171' : '#94A3B8' }}>
                    {pollErr || (zh ? `上次检查 ${lastCheckedAt || '—'}` : `Checked ${lastCheckedAt || '—'}`)}
                  </Text>
                  <Text className='blue small bold'>↻</Text>
                </View>
              </View>

              <View className='card d5-roster'>
                {ORDERED_SLOTS.map((s) => {
                  const it = myEntry?.slot_items?.[s.key]
                  const p = it?.player || slots[s.key]
                  const b = it?.box
                  return (
                    <View
                      key={s.key}
                      className='d5-slot-row'
                      onClick={() => p && setInspectSlot({ slotLabelText: slotLabel(s.key, lang), player: p, box: b, score: it?.score })}
                    >
                      <Text className='d5-slot-code'>{s.key}</Text>
                      <View className='d5-slot-mid'>
                        <Text className='d5-slot-name'>{p ? fullName(p) : '—'}</Text>
                        <Text className='d5-slot-sub'>
                          {b?.statusText || (zh ? '待更新' : 'Pending')}
                          {b?.opponent ? ` · ${zh ? '对 ' : 'vs '}${teamName(b.opponent)}` : ''}
                        </Text>
                      </View>
                      <View className='d5-slot-right'>
                        {renderLiveSlotRight(s.key)}
                      </View>
                    </View>
                  )
                })}
              </View>
            </View>
          )}

          {/* ===== VIEW 4: FINAL / SETTLED (B3) ===== */}
          {viewMode === 'final' && (
            <View>
              <View className='d5-hero'>
                <View className='d5-big-row'>
                  <Text className='d5-big'>{Number(myEntry?.score || 0).toFixed(1)}</Text>
                  <Text className='d5-big-sub'>
                    {zh ? '分' : 'pts'}{rankSummary ? ` · ${rankSummary.rankText}` : (zh ? ' · 已结算' : ' · Final')}
                  </Text>
                </View>
                {rankSummary?.gapText ? <Text className='d5-subtitle'>{rankSummary.gapText}</Text> : null}
              </View>

              {/* Quick Insight Links (Key H2H + Room Board) */}
              {room.id && (
                <View className='d5-util-row' style={{ paddingTop: 0 }}>
                  {rankSummary?.keyOpponent && (
                    <Text
                      className='small blue bold'
                      style={{ cursor: 'pointer' }}
                      onClick={() => go(`/pages/h2h/index?roomId=${room.id}&gameDate=${encodeURIComponent(gameDate)}&opponentId=${encodeURIComponent(rankSummary.keyOpponent.user_id)}`)}
                    >
                      {zh ? `查看与 ${rankSummary.keyOpponent.nickname} 对位 ›` : `H2H vs ${rankSummary.keyOpponent.nickname} ›`}
                    </Text>
                  )}
                  <Text className='small blue bold' style={{ cursor: 'pointer' }} onClick={() => setFullBoardOpen(true)}>
                    {zh ? '房间榜 ›' : 'Room Board ›'}
                  </Text>
                </View>
              )}

              {/* My 5 Final Scores */}
              <View className='card d5-roster'>
                {ORDERED_SLOTS.map((s) => {
                  const it = myEntry?.slot_items?.[s.key]
                  const p = it?.player
                  const isTop = topContributor && topContributor.slot === s.key && Number(it?.score?.total || 0) > 0
                  return (
                    <View
                      key={s.key}
                      className='d5-slot-row'
                      onClick={() => p && setInspectSlot({ slotLabelText: slotLabel(s.key, lang), player: p, box: it?.box, score: it?.score })}
                    >
                      <Text className='d5-slot-code'>{s.key}</Text>
                      <View className='d5-slot-mid'>
                        <View className='d5-slot-name-row'>
                          <Text className='d5-slot-name'>{p ? fullName(p) : '—'}</Text>
                          {isTop && <Text className='d5-mvp-chip'>{zh ? '最高贡献' : 'MVP'}</Text>}
                        </View>
                        <Text className='d5-slot-sub'>
                          {it?.box?.dnp
                            ? (zh ? '未出场' : 'DNP')
                            : `${it?.box?.pts ?? 0}分 ${it?.box?.reb ?? 0}板 ${it?.box?.ast ?? 0}助`}
                        </Text>
                      </View>
                      <View className='d5-slot-right'>
                        {renderLiveSlotRight(s.key)}
                        <Text className='dim small'>›</Text>
                      </View>
                    </View>
                  )
                })}
              </View>

              {/* Single Primary CTA: Next Game Day (same room!) */}
              {nextPlayableDay ? (
                <View className='btn lg primary d5-cta' onClick={() => setGameDate(nextPlayableDay)}>
                  <Text>{zh ? `选下一比赛日 (${localShortOfSlate(nextPlayableDay)})` : `Next Game Day (${localShortOfSlate(nextPlayableDay)})`}</Text>
                </View>
              ) : (
                <View className='btn lg secondary d5-cta' onClick={() => go('/pages/history/index')}>
                  <Text>{zh ? '查看本局记录' : 'View Game History'}</Text>
                </View>
              )}
            </View>
          )}

          {/* ===== VIEW 5: MISSED DAY (Not locked, cannot form valid 5) ===== */}
          {viewMode === 'missed' && (
            <View>
              <View className='card' style={{ padding: '18px 16px', marginBottom: '12px' }}>
                <Text className='bold' style={{ fontSize: '16px', color: '#fff', display: 'block' }}>
                  {zh ? '本日已无法凑齐可参赛的五人' : 'Unable to complete a valid lineup today'}
                </Text>
                <Text className='dim small' style={{ display: 'block', marginTop: '6px' }}>
                  {zh ? '本日大部分或全部比赛已开赛，未锁定草稿已保留为只读。' : 'Remaining games can no longer form a 5-player lineup. Your draft is preserved read-only.'}
                </Text>
              </View>

              {validation.filledCount > 0 && (
                <View className='card d5-roster'>
                  {ORDERED_SLOTS.map((s) => {
                    const p = slots[s.key]
                    return (
                      <View key={s.key} className='d5-slot-row'>
                        <Text className='d5-slot-code'>{s.key}</Text>
                        <Text className='d5-slot-name flex1'>{p ? fullName(p) : '—'}</Text>
                        <Text className='d5-slot-val dim'>{p?.salary ? money(p.salary) : ''}</Text>
                      </View>
                    )
                  })}
                </View>
              )}

              <View className='row' style={{ gap: '10px' }}>
                {nextPlayableDay && (
                  <View className='btn lg primary flex1' onClick={() => setGameDate(nextPlayableDay)}>
                    <Text>{zh ? `选下一比赛日 (${localShortOfSlate(nextPlayableDay)})` : `Next Day (${localShortOfSlate(nextPlayableDay)})`}</Text>
                  </View>
                )}
                {room.id && lockedEntries.length > 0 && (
                  <View className='btn lg secondary flex1' onClick={() => setFullBoardOpen(true)}>
                    <Text>{zh ? '看本日榜' : 'Room Board'}</Text>
                  </View>
                )}
              </View>
            </View>
          )}

          {/* ===== VIEW 6: OFF-SEASON / NO GAMES ON DAY ===== */}
          {viewMode === 'offseason' && (
            <View className='card' style={{ padding: '24px 16px', textAlign: 'center' }}>
              <Text className='bold' style={{ fontSize: '16px', color: '#fff', display: 'block' }}>
                {zh ? `${currentSlateShort} 暂无 NBA 比赛` : `No NBA Games on ${currentSlateShort}`}
              </Text>
              <Text className='dim small' style={{ display: 'block', margin: '8px 0 16px' }}>
                {nextPlayableDay
                  ? (zh ? `最近可选比赛日：${localDateOfSlate(nextPlayableDay)}` : `Next playable slate: ${localDateOfSlate(nextPlayableDay)}`)
                  : (zh ? '近 14 天赛程待公布' : 'Upcoming schedule TBD')}
              </Text>
              <View className='row' style={{ gap: '10px', justifyContent: 'center' }}>
                {nextPlayableDay ? (
                  <View className='btn primary' onClick={() => setGameDate(nextPlayableDay)}>
                    <Text>{zh ? `切到 ${localShortOfSlate(nextPlayableDay)}` : `Go to ${localShortOfSlate(nextPlayableDay)}`}</Text>
                  </View>
                ) : (
                  <View className='btn primary' onClick={() => Taro.redirectTo({ url: '/pages/index/index' })}>
                    <Text>{zh ? '看赛程' : 'View Games'}</Text>
                  </View>
                )}
                {auth?.access_token && (
                  <View className='btn ghost' onClick={() => go('/pages/history/index')}>
                    <Text>{zh ? '看历史战绩' : 'History'}</Text>
                  </View>
                )}
              </View>
            </View>
          )}
        </View>
      )}

      {/* ===== SHORT DRAWERS (Single Layer, Never Stacked) ===== */}

      {/* C1 Room Switcher Sheet */}
      <RoomSwitcherSheet
        open={roomSheetOpen}
        groups={groups}
        activeRoomId={room.id ?? null}
        isSignedIn={!!auth?.access_token}
        onClose={() => setRoomSheetOpen(false)}
        onSelect={handleSelectRoom}
        onGoJoin={() => go('/pages/room-join/index')}
        onGoCreate={() => go('/pages/room-create/index')}
      />

      {/* Game Day Picker Sheet */}
      {dateSheetOpen && (
        <View className='sheet-mask' onClick={() => setDateSheetOpen(false)}>
          <View className='sheet-box' onClick={(e) => e.stopPropagation()}>
            <View className='sheet-head'>
              <Text className='sheet-title'>{zh ? '选择比赛日（当地时间）' : 'Select Game Day (Local)'}</Text>
              <Text className='sheet-close' onClick={() => setDateSheetOpen(false)}>{zh ? '关闭' : 'Close'}</Text>
            </View>
            <ScrollView scrollY style={{ maxHeight: '52vh' }}>
              {dayOptions.map((d) => {
                const isSel = d.date === gameDate
                return (
                  <View
                    key={d.date}
                    className={'rsw-item' + (isSel ? ' on' : '')}
                    style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '10px 12px', marginBottom: '8px', borderRadius: '10px', background: '#131A26', border: isSel ? '1px solid #56D4F0' : '1px solid rgba(255,255,255,0.08)' }}
                    onClick={() => {
                      setGameDate(d.date)
                      setDateSheetOpen(false)
                    }}
                  >
                    <View>
                      <Text style={{ color: '#fff', fontWeight: 600, fontSize: '14px' }}>
                        {d.localLabel} {d.localDate === todayLocal ? (zh ? '· 今天' : '· Today') : ''}
                      </Text>
                      <Text className='dim small' style={{ display: 'block' }}>
                        {d.total > 0
                          ? (zh ? `${d.total} 场比赛${d.firstStartTime ? ` · ${localTime(d.firstStartTime)} 起` : ''}` : `${d.total} games${d.firstStartTime ? ` · from ${localTime(d.firstStartTime)}` : ''}`)
                          : (zh ? '无赛程' : 'No games')}
                        {d.hasDraft ? (zh ? ' · 有草稿' : ' · Draft') : ''}
                      </Text>
                    </View>
                    <Text className='small bold' style={{ color: d.live > 0 ? '#56D4F0' : d.pre > 0 ? '#34D399' : '#94A3B8' }}>
                      {zh ? d.statusTagZh : d.statusTagEn}
                    </Text>
                  </View>
                )
              })}
            </ScrollView>
          </View>
        </View>
      )}

      {/* Budget & Rules Info Sheet */}
      {capSheetOpen && (
        <View className='sheet-mask' onClick={() => setCapSheetOpen(false)}>
          <View className='sheet-box' onClick={(e) => e.stopPropagation()}>
            <View className='sheet-head'>
              <Text className='sheet-title'>{zh ? '预算与计分规则' : 'Salary Cap & Rules'}</Text>
              <Text className='sheet-close' onClick={() => setCapSheetOpen(false)}>{zh ? '关闭' : 'Close'}</Text>
            </View>
            <View className='card kv' style={{ marginBottom: '12px' }}>
              <View className='kv-r'><Text className='dim'>{zh ? '已用薪资' : 'Used'}</Text><Text className='kv-v bold'>{money(validation.totalSalary)}</Text></View>
              <View className='kv-r'><Text className='dim'>{zh ? '薪资上限' : 'Salary Cap'}</Text><Text className='kv-v'>{money(cap)}</Text></View>
              <View className='kv-r'>
                <Text className='dim'>{zh ? '剩余每位均额' : 'Avg per open slot'}</Text>
                <Text className='kv-v'>
                  {validation.emptySlots.length > 0 && validation.remaining > 0
                    ? money(validation.remaining / validation.emptySlots.length)
                    : '—'}
                </Text>
              </View>
              <View className='kv-r'><Text className='dim'>{zh ? '计分公式' : 'Scoring'}</Text><Text className='kv-v small'>{formatRuleFormula(activeRules)}</Text></View>
              <View className='kv-r'>
                <Text className='dim'>{zh ? '里程碑奖励' : 'Bonuses'}</Text>
                <Text className='kv-v small'>DD +{activeRules.doubleDouble} · TD +{activeRules.tripleDouble}</Text>
              </View>
            </View>
          </View>
        </View>
      )}

      {/* Single Unified Smart Fill Drawer */}
      {smartFillOpen && (
        <View className='sheet-mask' onClick={() => setSmartFillOpen(false)}>
          <View className='sheet-box' onClick={(e) => e.stopPropagation()}>
            <View className='sheet-head'>
              <Text className='sheet-title'>{zh ? '智能补齐' : 'Smart Fill'}</Text>
              <Text className='sheet-close' onClick={() => setSmartFillOpen(false)}>{zh ? '取消' : 'Cancel'}</Text>
            </View>

            <View className='sf-strat-row'>
              {STRATEGIES.map((st) => (
                <View key={st.key} className={'sf-chip' + (sfStrategy === st.key ? ' on' : '')} onClick={() => setSfStrategy(st.key)}>
                  <Text>{zh ? st.zh : st.en}</Text>
                </View>
              ))}
            </View>

            <View className='row' style={{ justifyContent: 'space-between', marginBottom: '10px', gap: '8px' }}>
              <View className='row' style={{ gap: '8px' }}>
                <View className={'sf-chip' + (!sfReplaceAll ? ' on' : '')} onClick={() => setSfReplaceAll(false)}>
                  <Text>{zh ? '保留已选' : 'Keep picked'}</Text>
                </View>
                <View className={'sf-chip' + (sfReplaceAll ? ' on' : '')} onClick={() => setSfReplaceAll(true)}>
                  <Text>{zh ? '重新选五人' : 'Replace all 5'}</Text>
                </View>
              </View>
              <Text className='blue small bold' style={{ cursor: 'pointer' }} onClick={() => setSfVariation((v) => v + 1)}>
                {zh ? '换一组' : 'Shuffle'}
              </Text>
            </View>

            {smartFillPreview?.ok ? (
              <View className='card' style={{ padding: '6px 12px', marginBottom: '12px' }}>
                {ORDERED_SLOTS.map((s) => {
                  const p = smartFillPreview.slots[s.key]
                  const isAdded = smartFillPreview.addedSlots.includes(s.key)
                  const isReplaced = smartFillPreview.replacedSlots.includes(s.key)
                  return (
                    <View key={s.key} className='sf-diff-row'>
                      <Text className='d5-slot-code'>{s.key}</Text>
                      <Text className='flex1 ell' style={{ color: '#fff', fontWeight: 600 }}>{p ? fullName(p) : '—'}</Text>
                      <Text className='dim small num' style={{ marginRight: '8px' }}>{p?.salary ? money(p.salary) : ''}</Text>
                      {isAdded ? <Text className='sf-tag-new'>{zh ? '补入' : 'Add'}</Text>
                        : isReplaced ? <Text className='sf-tag-new'>{zh ? '替换' : 'Swap'}</Text>
                          : <Text className='sf-tag-keep'>{zh ? '保留' : 'Keep'}</Text>}
                    </View>
                  )
                })}
                <View className='row' style={{ justifyContent: 'space-between', paddingTop: '8px' }}>
                  <Text className='dim small'>{zh ? '总薪资' : 'Total Salary'}</Text>
                  <Text className='blue bold num small'>{money(smartFillPreview.totalSalary)} / {money(cap)}</Text>
                </View>
              </View>
            ) : (
              <View className='card' style={{ padding: '14px', marginBottom: '12px' }}>
                <Text className='small' style={{ color: '#F5A623' }}>
                  {zh ? (smartFillPreview?.reasonZh || '无法生成合法阵容') : (smartFillPreview?.reasonEn || 'Cannot fill under cap')}
                </Text>
              </View>
            )}

            <View className='row' style={{ gap: '10px' }}>
              <View className='btn ghost flex1' onClick={() => setSmartFillOpen(false)}>
                <Text>{zh ? '取消' : 'Cancel'}</Text>
              </View>
              <View
                className={'btn primary flex1' + (!smartFillPreview?.ok ? ' disabled' : '')}
                onClick={() => {
                  if (!smartFillPreview?.ok) return
                  const next = smartFillPreview.slots
                  setSlots(next)
                  if (editingLocked) saveEditCopy(room.id ?? null, gameDate, next)
                  else saveScopedDraft(room.id ?? null, gameDate, next)
                  setSmartFillOpen(false)
                }}
              >
                <Text>
                  {!smartFillPreview?.ok
                    ? (zh ? '无法补齐' : 'Unavailable')
                    : smartFillPreview.replacedSlots.length > 0
                      ? (zh ? `替换 ${smartFillPreview.replacedSlots.length + smartFillPreview.addedSlots.length} 人` : `Apply (${smartFillPreview.replacedSlots.length + smartFillPreview.addedSlots.length})`)
                      : (zh ? `补入 ${smartFillPreview.addedSlots.length} 人` : `Fill ${smartFillPreview.addedSlots.length}`)}
                </Text>
              </View>
            </View>
          </View>
        </View>
      )}

      {/* More Actions Short Sheet */}
      {moreSheetOpen && (
        <View className='sheet-mask' onClick={() => setMoreSheetOpen(false)}>
          <View className='sheet-box' onClick={(e) => e.stopPropagation()}>
            <View className='sheet-head'>
              <Text className='sheet-title'>{zh ? '更多操作' : 'More'}</Text>
              <Text className='sheet-close' onClick={() => setMoreSheetOpen(false)}>{zh ? '关闭' : 'Close'}</Text>
            </View>
            <View className='card kv'>
              <View className='kv-r' onClick={() => { setMoreSheetOpen(false); go('/pages/fantasy/index') }}>
                <Text>{zh ? '本机计分试算' : 'Local Score Simulator'}</Text>
                <Text className='blue'>›</Text>
              </View>
              <View className='kv-r' onClick={() => { setMoreSheetOpen(false); Taro.redirectTo({ url: '/pages/index/index' }) }}>
                <Text>{zh ? '查看当日赛程' : 'View Games'}</Text>
                <Text className='blue'>›</Text>
              </View>
              {validation.filledCount > 0 && !editingLocked && (
                <View className='kv-r' onClick={handleClearDraft}>
                  <Text style={{ color: '#F87171' }}>{zh ? '清空草稿' : 'Clear Draft'}</Text>
                  <Text style={{ color: '#F87171' }}>›</Text>
                </View>
              )}
            </View>
          </View>
        </View>
      )}

      {/* Full Room Leaderboard Drawer */}
      {fullBoardOpen && (
        <View className='sheet-mask' onClick={() => setFullBoardOpen(false)}>
          <View className='sheet-box' onClick={(e) => e.stopPropagation()}>
            <View className='sheet-head'>
              <Text className='sheet-title'>{roomDisplayName} · {currentSlateShort} {zh ? '榜单' : 'Board'}</Text>
              <Text className='sheet-close' onClick={() => setFullBoardOpen(false)}>{zh ? '关闭' : 'Close'}</Text>
            </View>
            <ScrollView scrollY style={{ maxHeight: '56vh' }}>
              <View className='card d5-board'>
                {lockedEntries.map((e) => {
                  const rk = (isFinal ? e.rank : e.provisional_rank) ?? 1
                  return (
                    <View
                      key={e.user_id}
                      className={'d5-rank-row' + (e.is_me ? ' me' : '')}
                      onClick={() => {
                        setFullBoardOpen(false)
                        if (!e.is_me && room.id) {
                          go(`/pages/h2h/index?roomId=${room.id}&gameDate=${encodeURIComponent(gameDate)}&opponentId=${encodeURIComponent(e.user_id)}`)
                        }
                      }}
                    >
                      <Text className='d5-rank-num'>{rk}</Text>
                      <Text className='d5-rank-name'>{e.is_me ? (zh ? '我' : 'Me') : e.nickname}</Text>
                      <Text className='d5-rank-score'>{Number(e.score || 0).toFixed(1)}{!e.is_me ? ' ›' : ''}</Text>
                    </View>
                  )
                })}
              </View>
              {unlockedMembers.length > 0 && (
                <View style={{ marginTop: '10px' }}>
                  <Text className='dim small' style={{ display: 'block', marginBottom: '6px' }}>
                    {zh ? '尚未锁阵（不参与排名）' : 'Not locked (unranked)'}
                  </Text>
                  <View className='card'>
                    {unlockedMembers.map((m: any) => (
                      <View key={m.user_id} className='d5-rank-row' style={{ cursor: 'default' }}>
                        <Text className='dim small'>—</Text>
                        <Text className='d5-rank-name dim'>{m.nickname}</Text>
                        <Text className='dim small'>{zh ? '未锁阵' : 'Draft'}</Text>
                      </View>
                    ))}
                  </View>
                </View>
              )}
            </ScrollView>
          </View>
        </View>
      )}

      {/* Solo -> Room Copy Preview Drawer */}
      {soloCopyPreview && (
        <View className='sheet-mask' onClick={() => setSoloCopyPreview(null)}>
          <View className='sheet-box' onClick={(e) => e.stopPropagation()}>
            <View className='sheet-head'>
              <Text className='sheet-title'>{zh ? `沿用单排阵容到「${roomDisplayName}」` : `Reuse Solo Picks in ${roomDisplayName}`}</Text>
              <Text className='sheet-close' onClick={() => setSoloCopyPreview(null)}>{zh ? '取消' : 'Cancel'}</Text>
            </View>
            <View className='card' style={{ padding: '6px 12px', marginBottom: '12px' }}>
              {ORDERED_SLOTS.map((s) => {
                const p = soloCopyPreview[s.key]
                if (!p) return null
                const gInfo = getPlayerGameInfo(p, dayGames, gameDate)
                const ok = gInfo.status === 'eligible'
                return (
                  <View key={s.key} className='sf-diff-row'>
                    <Text className='d5-slot-code'>{s.key}</Text>
                    <Text className='flex1 ell' style={{ color: '#fff' }}>{fullName(p)}</Text>
                    <Text className='small' style={{ color: ok ? '#34D399' : '#F87171' }}>
                      {ok ? money(p.salary) : (zh ? '已不可选' : 'Unavailable')}
                    </Text>
                  </View>
                )
              })}
            </View>
            <Text className='dim small' style={{ display: 'block', marginBottom: '12px' }}>
              {zh ? '仅复制到本房草稿（不复制锁阵状态），个人单排原阵容仍保留。' : 'Copies into room draft only (unlocked). Your Solo lineup stays untouched.'}
            </Text>
            <View className='row' style={{ gap: '10px' }}>
              <View className='btn ghost flex1' onClick={() => setSoloCopyPreview(null)}>
                <Text>{zh ? '取消' : 'Cancel'}</Text>
              </View>
              <View
                className='btn primary flex1'
                onClick={() => {
                  setSlots(soloCopyPreview)
                  saveScopedDraft(room.id ?? null, gameDate, soloCopyPreview)
                  setSoloCopyPreview(null)
                }}
              >
                <Text>{zh ? '确认沿用' : 'Confirm Copy'}</Text>
              </View>
            </View>
          </View>
        </View>
      )}

      {/* Player Score Breakdown Sheet */}
      <ScoreBreakdownSheet
        open={!!inspectSlot}
        slotLabelText={inspectSlot?.slotLabelText || ''}
        player={inspectSlot?.player}
        box={inspectSlot?.box}
        serverScore={inspectSlot?.score}
        rules={room.id ? (matchupData?.rules || room.rules) : undefined}
        gameDate={gameDate}
        onClose={() => setInspectSlot(null)}
      />

      <BottomNav active='daily5' />
    </View>
  )
}
