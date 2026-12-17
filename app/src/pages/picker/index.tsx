// A2 Continuous Picker & Single-Slot Replacement Page.
// Supports:
//  - Continuous fill (C -> F1 -> F2 -> G1 -> G2 cyclic empty search, returns to roster on 5th pick, never auto-locks)
//  - Replace mode (keeps old player until "换入" is tapped, exposes "移出此位置" + undo)
//  - Tap player name -> D7 Player Detail (preserves slot, search, filters on back)
//  - Only right-side "选入/换入" button mutates lineup (prevents accidental tap)
//  - Unavailable section shows exact reason (已在 F1 / 已开赛 / 本日无比赛 / 超 $XM)
import { View, Text, Input, ScrollView } from '@tarojs/components'
import Taro, { useDidShow } from '@tarojs/taro'
import { useEffect, useMemo, useState } from 'react'
import { api } from '../../lib/api'
import { getLang, useLang } from '../../lib/i18n'
import { useFetch, go } from '../../lib/hooks'
import { money, moneyExact, slateLocalShort, stat } from '../../lib/fmt'
import { headshotOf, teamName } from '../../lib/teams'
import { fullName } from '../../lib/names'
import { Slot } from '../../lib/scoring'
import {
  ORDERED_SLOTS, slotLabel, playerFitsSlot, getPlayerGameInfo, injuryRiskLabel,
  computeMinCombinationCost, findNextEmptySlot,
} from '../../lib/eligibility'
import {
  loadScopedDraft, saveScopedDraft, loadEditCopy, saveEditCopy, slimPlayer,
} from '../../lib/sessionStore'
import {
  loadPickerContext, patchPickerContext, setFlashNotice, safeBack,
} from '../../lib/intent'
import { Loader, Img } from '../../components/ui'
import './index.less'

interface UndoStep {
  slot: Slot
  prevPlayer: any | null
  pickedName: string
  action: 'pick' | 'replace' | 'remove'
}

export default function PickerPage() {
  const lang = useLang()
  const zh = lang === 'zh'
  const [ctx, setCtx] = useState(() => loadPickerContext())
  const [slot, setSlot] = useState<Slot>(() => ctx?.slot || 'C')
  const [mode, setMode] = useState<'fill' | 'replace'>(() => ctx?.mode || 'fill')
  const [slots, setSlots] = useState<Partial<Record<Slot, any>>>(() => {
    const c = loadPickerContext()
    if (!c) return {}
    if (c.editingLocked) return loadEditCopy(c.roomId, c.gameDate) || {}
    return loadScopedDraft(c.roomId, c.gameDate).slots || {}
  })
  const [query, setQuery] = useState(() => ctx?.searchQuery || '')
  const [onlyWithinCap, setOnlyWithinCap] = useState(() => ctx?.onlyWithinCap !== false)
  const [hideInjured, setHideInjured] = useState(() => !!ctx?.hideInjured)
  const [sortBy, setSortBy] = useState<'pts' | 'salary_asc' | 'salary_desc'>(() => ctx?.sortBy || 'pts')
  const [teamFilterId, setTeamFilterId] = useState<number | null>(() => ctx?.teamFilterId ?? null)
  const [gameTeamIds, setGameTeamIds] = useState<number[]>(() => ctx?.filterTeamIds || [])
  const [filterSheetOpen, setFilterSheetOpen] = useState(false)
  const [undoStack, setUndoStack] = useState<UndoStep[]>([])
  const [pickedAnyFromGame, setPickedAnyFromGame] = useState(false)

  useDidShow(() => {
    const latest = loadPickerContext()
    if (latest) {
      setCtx(latest)
      const nextSlots = latest.editingLocked
        ? (loadEditCopy(latest.roomId, latest.gameDate) || {})
        : (loadScopedDraft(latest.roomId, latest.gameDate).slots || {})
      setSlots(nextSlots)
      if (latest.slot) setSlot(latest.slot)
      setMode(latest.mode || 'fill')
      setQuery(latest.searchQuery || '')
      setGameTeamIds(latest.filterTeamIds || [])
    }
  })

  const roomId = ctx?.roomId ?? null
  const gameDate = ctx?.gameDate || ''
  const cap = ctx?.cap || 185_000_000
  const editingLocked = !!ctx?.editingLocked

  const playersQ = useFetch(() => api.allPlayers(), [])
  const gamesQ = useFetch(() => (gameDate ? api.games(gameDate) : Promise.resolve({ games: [] })), [gameDate])

  const allPlayers: any[] = playersQ.data?.players || []
  const dayGames: any[] = gamesQ.data?.games || []

  useEffect(() => {
    Taro.setNavigationBarTitle({
      title: mode === 'replace'
        ? (zh ? `替换 ${slotLabel(slot, 'zh')}` : `Replace ${slot}`)
        : (zh ? `选${slotLabel(slot, 'zh')}` : `Pick ${slot}`),
    }).catch(() => {})
  }, [slot, mode, zh])

  // Persist picker filter state so Player Detail -> Back restores exact state
  useEffect(() => {
    patchPickerContext({
      slot,
      mode,
      searchQuery: query,
      onlyWithinCap,
      hideInjured,
      sortBy,
      teamFilterId,
      filterTeamIds: gameTeamIds,
    })
  }, [slot, mode, query, onlyWithinCap, hideInjured, sortBy, teamFilterId, gameTeamIds])

  const persistSlots = (next: Partial<Record<Slot, any>>) => {
    setSlots(next)
    if (editingLocked) saveEditCopy(roomId, gameDate, next)
    else saveScopedDraft(roomId, gameDate, next)
  }

  // Budget available for THIS slot = cap - sum(other 4 slots)
  const otherSpent = useMemo(() => {
    return ORDERED_SLOTS.reduce((sum, s) => {
      if (s.key === slot) return sum
      return sum + (Number(slots[s.key]?.salary) || 0)
    }, 0)
  }, [slots, slot])

  const availableForSlot = cap - otherSpent
  const filledCount = ORDERED_SLOTS.filter((s) => slots[s.key]?.id).length
  const emptySlots = ORDERED_SLOTS.filter((s) => !slots[s.key]?.id).map((s) => s.key)
  const otherEmptyCount = emptySlots.filter((s) => s !== slot).length

  const takenMap = useMemo(() => {
    const m = new Map<number, Slot>()
    for (const s of ORDERED_SLOTS) {
      if (slots[s.key]?.id) m.set(Number(slots[s.key].id), s.key)
    }
    return m
  }, [slots])

  // Distinct teams playing today (for filter sheet)
  const playingTeams = useMemo(() => {
    const seen = new Map<number, any>()
    for (const g of dayGames) {
      if (g.away?.id) seen.set(Number(g.away.id), g.away)
      if (g.home?.id) seen.set(Number(g.home.id), g.home)
    }
    return Array.from(seen.values())
  }, [dayGames])

  // Partition candidates into eligible selectable list & unavailable list (for search / budget visibility)
  const { selectable, unavailable, eligiblePoolToday } = useMemo(() => {
    const q = query.trim().toLowerCase()
    const okList: Array<{ p: any; gInfo: ReturnType<typeof getPlayerGameInfo>; inj: ReturnType<typeof injuryRiskLabel> }> = []
    const unavailList: Array<{ p: any; gInfo: ReturnType<typeof getPlayerGameInfo>; reason: string; reasonKind: 'over' | 'err' | 'dim' }> = []
    const todayEligible: any[] = []

    for (const p of allPlayers) {
      if (!p?.id) continue
      const gInfo = getPlayerGameInfo(p, dayGames, gameDate)
      if (gInfo.status === 'eligible') todayEligible.push(p)

      // Search match across zh name, en name, team name/abbr
      if (q) {
        const hay = `${p.name || ''} ${p.name_zh || ''} ${p.team?.name || ''} ${p.team?.name_zh || ''} ${p.team?.short_name_zh || ''} ${p.team?.abbr || ''}`.toLowerCase()
        if (!hay.includes(q)) continue
      }

      // Team filters
      const tid = Number(p.team?.id || 0)
      if (teamFilterId && tid !== teamFilterId) continue
      if (gameTeamIds.length > 0 && !gameTeamIds.includes(tid)) continue

      const fitsPos = playerFitsSlot(p, slot)
      const takenSlot = takenMap.get(Number(p.id))
      const sal = Number(p.salary) || 0
      const overBy = sal - availableForSlot
      const inj = injuryRiskLabel(p, lang)

      if (!fitsPos) {
        if (q) {
          unavailList.push({
            p, gInfo,
            reason: zh ? `位置不符 (${p.position || p.pos_group || '-'})` : `Pos mismatch (${p.position || '-'})`,
            reasonKind: 'dim',
          })
        }
        continue
      }

      if (takenSlot) {
        if (q || takenSlot === slot) {
          unavailList.push({
            p, gInfo,
            reason: zh ? `已在 ${slotLabel(takenSlot, 'zh')}` : `In ${takenSlot}`,
            reasonKind: 'dim',
          })
        }
        continue
      }

      if (gInfo.status !== 'eligible') {
        if (q) {
          const reason = gInfo.status === 'started'
            ? (zh ? '已开赛' : 'Started')
            : gInfo.status === 'canceled'
              ? (zh ? '比赛延期/取消' : 'Postponed')
              : (zh ? '本日无比赛' : 'No game')
          unavailList.push({ p, gInfo, reason, reasonKind: 'err' })
        }
        continue
      }

      if (hideInjured && inj.level === 'out') continue

      if (overBy > 0) {
        if (!onlyWithinCap || q) {
          unavailList.push({
            p, gInfo,
            reason: zh ? `超 ${moneyExact(overBy)}` : `Over ${moneyExact(overBy)}`,
            reasonKind: 'over',
          })
        }
        continue
      }

      okList.push({ p, gInfo, inj })
    }

    okList.sort((a, b) => {
      if (sortBy === 'salary_asc') return (Number(a.p.salary) || 0) - (Number(b.p.salary) || 0)
      if (sortBy === 'salary_desc') return (Number(b.p.salary) || 0) - (Number(a.p.salary) || 0)
      return (Number(b.p.pts) || -1) - (Number(a.p.pts) || -1)
    })

    return { selectable: okList, unavailable: unavailList.slice(0, 25), eligiblePoolToday: todayEligible }
  }, [allPlayers, dayGames, gameDate, query, teamFilterId, gameTeamIds, slot, takenMap, availableForSlot, hideInjured, onlyWithinCap, sortBy, zh, lang])

  // Check if remaining empty slots can feasibly fit under cap
  const budgetGapInfo = useMemo(() => {
    if (!eligiblePoolToday.length || emptySlots.length === 0) return null
    const takenIds = new Set<number>(Array.from(takenMap.keys()))
    const minNeeded = computeMinCombinationCost(emptySlots, eligiblePoolToday, takenIds)
    const currentSpent = ORDERED_SLOTS.reduce((s, x) => s + (Number(slots[x.key]?.salary) || 0), 0)
    const remCap = cap - currentSpent
    if (minNeeded !== null && minNeeded > remCap) {
      // Find highest-salary filled slot
      let highSlot: Slot | null = null
      let maxS = -1
      for (const s of ORDERED_SLOTS) {
        const val = Number(slots[s.key]?.salary) || 0
        if (slots[s.key]?.id && val > maxS) {
          maxS = val
          highSlot = s.key
        }
      }
      return { gap: minNeeded - remCap, highSlot }
    }
    return null
  }, [eligiblePoolToday, emptySlots, takenMap, slots, cap])

  // When entered from D2 Game Detail with 2 teams filtered and current slot has 0 eligible in those 2 teams, suggest an available slot
  const suggestedGameSlot = useMemo(() => {
    if (gameTeamIds.length === 0 || selectable.length > 0 || !eligiblePoolToday.length) return null
    const inGame = eligiblePoolToday.filter((p) => gameTeamIds.includes(Number(p.team?.id || 0)) && !takenMap.has(Number(p.id)))
    for (const s of ORDERED_SLOTS) {
      if (s.key === slot) continue
      if (inGame.some((p) => playerFitsSlot(p, s.key))) return s.key
    }
    return null
  }, [gameTeamIds, selectable.length, eligiblePoolToday, takenMap, slot])

  const handlePick = (p: any) => {
    const prev = slots[slot] || null
    const next = { ...slots, [slot]: slimPlayer(p) }
    persistSlots(next)
    setUndoStack((stk) => [...stk.slice(-8), { slot, prevPlayer: prev, pickedName: fullName(p), action: mode === 'replace' ? 'replace' : 'pick' }])
    if (ctx?.source === 'game') setPickedAnyFromGame(true)

    // Replace mode: immediately return to roster
    if (mode === 'replace') {
      safeBack('/pages/lineup/index')
      return
    }

    // Continuous fill: clear search query (keep team & sort filters), jump to next empty slot
    setQuery('')
    const nextEmpty = findNextEmptySlot(next, slot)
    if (!nextEmpty) {
      // All 5 filled -> return to roster (NEVER auto-lock!)
      if (ctx?.source === 'game' && ctx.sourceGameId) {
        setFlashNotice({
          type: 'from_game',
          text: zh ? '已选满 5 人，可检查后锁阵' : '5 players selected. Review before locking.',
          actionText: zh ? '回原比赛' : 'Back to game',
          actionUrl: `/pages/game/index?id=${ctx.sourceGameId}`,
        })
        Taro.redirectTo({ url: `/pages/lineup/index?roomId=${roomId ?? 'solo'}&gameDate=${encodeURIComponent(gameDate)}` })
      } else {
        safeBack('/pages/lineup/index')
      }
    } else {
      setSlot(nextEmpty)
    }
  }

  const handleRemoveCurrent = () => {
    const prev = slots[slot]
    if (!prev) return
    const next = { ...slots }
    delete next[slot]
    persistSlots(next)
    setUndoStack((stk) => [...stk.slice(-8), { slot, prevPlayer: prev, pickedName: fullName(prev), action: 'remove' }])
    setMode('fill')
  }

  const handleUndo = () => {
    if (!undoStack.length) return
    const last = undoStack[undoStack.length - 1]
    const next = { ...slots }
    if (last.prevPlayer) next[last.slot] = last.prevPlayer
    else delete next[last.slot]
    persistSlots(next)
    setSlot(last.slot)
    setUndoStack((stk) => stk.slice(0, -1))
  }

  const handleDone = () => {
    if (ctx?.source === 'game' && pickedAnyFromGame && ctx.sourceGameId) {
      setFlashNotice({
        type: 'from_game',
        text: zh ? `已保留选人草稿（${filledCount}/5）` : `Draft saved (${filledCount}/5)`,
        actionText: zh ? '回原比赛' : 'Back to game',
        actionUrl: `/pages/game/index?id=${ctx.sourceGameId}`,
      })
      Taro.redirectTo({ url: `/pages/lineup/index?roomId=${roomId ?? 'solo'}&gameDate=${encodeURIComponent(gameDate)}` })
      return
    }
    safeBack('/pages/lineup/index')
  }

  const lastUndo = undoStack[undoStack.length - 1] || null
  const activeFilterCount = (teamFilterId ? 1 : 0) + (hideInjured ? 1 : 0) + (sortBy !== 'pts' ? 1 : 0)

  if (!ctx) {
    return (
      <View className='page' style={{ padding: '40px 16px', textAlign: 'center' }}>
        <Text className='dim' style={{ display: 'block', marginBottom: '16px' }}>
          {zh ? '请先从「每日 5 人」进入选人' : 'Open Picker from Daily 5'}
        </Text>
        <View className='btn primary' onClick={() => Taro.redirectTo({ url: '/pages/lineup/index' })}>
          <Text>{zh ? '回到每日 5 人' : 'Go to Daily 5'}</Text>
        </View>
      </View>
    )
  }

  return (
    <View className='page pk-page'>
      {/* Sticky Top Header */}
      <View className='sub-nav'>
        <View className='sub-back' onClick={() => safeBack('/pages/lineup/index')}>
          <Text>‹ {zh ? (ctx.source === 'game' ? '返回' : '五人名单') : 'Roster'}</Text>
        </View>
        <Text className='sub-title' style={{ textAlign: 'center' }}>
          {mode === 'replace'
            ? (zh ? `替换 ${slotLabel(slot, 'zh')}` : `Replace ${slot}`)
            : (zh ? `选${slotLabel(slot, 'zh')}` : `Pick ${slot}`)}
        </Text>
        <View className='sub-right' onClick={handleDone}>
          <Text>{zh ? '完成' : 'Done'}</Text>
        </View>
      </View>

      {/* Fixed Budget + Slot Progress + Search */}
      <View className='pk-top-sticky'>
        <View className='pk-meta-row'>
          <View>
            <Text className={'pk-budget' + (availableForSlot < 0 ? ' err' : budgetGapInfo ? ' warn' : '')}>
              {availableForSlot >= 0
                ? `${money(availableForSlot)} ${zh ? '可用' : 'left'}`
                : `${zh ? '超' : 'Over'} ${moneyExact(Math.abs(availableForSlot))}`}
            </Text>
            <Text className='dim small' style={{ display: 'block', marginTop: '2px' }}>
              {ctx.roomName} · {slateLocalShort(gameDate, dayGames)}
              {otherEmptyCount > 0 ? (zh ? ` · 另留 ${otherEmptyCount} 位` : ` · ${otherEmptyCount} more open`) : ''}
            </Text>
          </View>
          {mode === 'replace' && slots[slot] && (
            <View className='btn sm danger' onClick={handleRemoveCurrent}>
              <Text>{zh ? '移出此位置' : 'Remove'}</Text>
            </View>
          )}
        </View>

        {/* 5-Slot Interactive Progress Strip */}
        <View className='pk-slots-bar'>
          {ORDERED_SLOTS.map((s) => {
            const p = slots[s.key]
            const isActive = s.key === slot
            return (
              <View
                key={s.key}
                className={'pk-slot-pill' + (p ? ' filled' : '') + (isActive ? ' active' : '')}
                onClick={() => {
                  setSlot(s.key)
                  setMode(p ? 'replace' : 'fill')
                }}
              >
                <Text>{s.key}</Text>
                {p && <Text style={{ color: '#34D399' }}>✓</Text>}
              </View>
            )
          })}
        </View>

        {/* Search Input */}
        <View className='pk-search-row'>
          <View className='pk-search-wrap'>
            <Input
              className='pk-search-input'
              value={query}
              onInput={(e) => setQuery(e.detail.value)}
              placeholder={zh ? '搜索球员或球队' : 'Search player or team'}
            />
            {query ? (
              <Text className='pk-search-clear' onClick={() => setQuery('')}>✕</Text>
            ) : null}
          </View>
        </View>

        {/* Quick Filter Chips */}
        <View className='pk-chips-row'>
          <View className='pk-chips-left'>
            <View className='pk-chip on'>
              <Text>{zh ? '本日可选' : 'Eligible today'}</Text>
            </View>
            <View
              className={'pk-chip' + (onlyWithinCap ? ' on' : '')}
              onClick={() => setOnlyWithinCap((v) => !v)}
            >
              <Text>{zh ? '预算内' : 'Within cap'}</Text>
            </View>
            {gameTeamIds.length > 0 && (
              <View className='pk-chip on' onClick={() => setGameTeamIds([])}>
                <Text>{ctx.filterTeamLabel || (zh ? '本场球队' : 'Game teams')} ×</Text>
              </View>
            )}
          </View>
          <View className='pk-chip filter-btn' onClick={() => setFilterSheetOpen(true)}>
            <Text>{zh ? '筛选' : 'Filter'}{activeFilterCount ? ` (${activeFilterCount})` : ''} ⌄</Text>
          </View>
        </View>
      </View>

      {/* Budget Shortage Hint */}
      {budgetGapInfo && (
        <View className='pk-banner'>
          <View className='flex1'>
            <Text className='small' style={{ color: '#F5A623', fontWeight: 600 }}>
              {zh
                ? `剩余预算不足以凑齐其余空位（至少缺 ${moneyExact(budgetGapInfo.gap)}）`
                : `Budget short by ${moneyExact(budgetGapInfo.gap)} for remaining slots`}
            </Text>
          </View>
          {budgetGapInfo.highSlot && (
            <View
              className='btn sm secondary'
              onClick={() => {
                setSlot(budgetGapInfo.highSlot!)
                setMode('replace')
              }}
            >
              <Text>{zh ? '换下高薪球员' : 'Swap high salary'}</Text>
            </View>
          )}
        </View>
      )}

      {/* Game-origin slot suggestion when current slot has 0 eligible in these 2 teams */}
      {suggestedGameSlot && (
        <View className='pk-banner info'>
          <Text className='small flex1' style={{ color: '#56D4F0' }}>
            {zh
              ? `本场两队在 ${slotLabel(slot, 'zh')} 暂无可选球员`
              : `No eligible ${slot} players in this game`}
          </Text>
          <View
            className='btn sm secondary'
            onClick={() => {
              setSlot(suggestedGameSlot)
              setMode(slots[suggestedGameSlot] ? 'replace' : 'fill')
            }}
          >
            <Text>{zh ? `改选 ${slotLabel(suggestedGameSlot, 'zh')}` : `Switch to ${suggestedGameSlot}`}</Text>
          </View>
        </View>
      )}

      {/* Candidate List */}
      <View className='pk-list'>
        <Loader
          loading={(playersQ.loading && !allPlayers.length) || (gamesQ.loading && !gamesQ.data)}
          error={playersQ.error || gamesQ.error}
          onRetry={() => { playersQ.reload(); gamesQ.reload() }}
        >
          {selectable.length === 0 ? (
            <View className='card' style={{ padding: '24px 16px', textAlign: 'center' }}>
              <Text className='dim' style={{ display: 'block', marginBottom: '12px' }}>
                {zh ? '当前筛选下没有可选球员' : 'No eligible players match current filters'}
              </Text>
              {(query || teamFilterId || gameTeamIds.length > 0 || hideInjured || onlyWithinCap) && (
                <View
                  className='btn sm secondary'
                  onClick={() => {
                    setQuery('')
                    setTeamFilterId(null)
                    setGameTeamIds([])
                    setHideInjured(false)
                    setOnlyWithinCap(false)
                  }}
                >
                  <Text>{zh ? '清除筛选' : 'Clear filters'}</Text>
                </View>
              )}
            </View>
          ) : (
            <View className='pk-card'>
              {selectable.slice(0, 80).map(({ p, gInfo, inj }) => (
                <View key={p.id} className='pk-row'>
                  <View
                    className='pk-player-tap'
                    onClick={() => go(`/pages/player/index?id=${p.id}&fromPicker=1&slot=${slot}`)}
                  >
                    <Img src={headshotOf(p)} size={40} />
                    <View className='flex1' style={{ minWidth: 0 }}>
                      <View className='row' style={{ gap: '4px' }}>
                        <Text className='pk-pname'>{fullName(p)}</Text>
                        {inj.level !== 'none' && (
                          <Text className={'pk-inj-tag' + (inj.level === 'out' ? ' out' : '')}>{inj.text}</Text>
                        )}
                      </View>
                      <Text className='pk-psub ell'>
                        {teamName(p.team)} · {gInfo.tipoffLabel} {gInfo.matchupLabel}
                      </Text>
                    </View>
                  </View>
                  <View className='pk-right'>
                    <View className='pk-sal'>
                      <Text className='pk-sal-v'>{p.salary ? money(p.salary) : (zh ? '待核实' : 'TBD')}</Text>
                      <Text className='pk-stat-v'>{p.pts != null ? `${zh ? '场均' : 'PPG'} ${stat('pts', p.pts)}` : (p.position || p.pos_group || '')}</Text>
                    </View>
                    <View
                      className='pk-pick-btn'
                      onClick={(e) => {
                        e.stopPropagation()
                        handlePick(p)
                      }}
                    >
                      <Text>{mode === 'replace' ? (zh ? '换入' : 'Swap') : (zh ? '选入' : 'Pick')}</Text>
                    </View>
                  </View>
                </View>
              ))}
            </View>
          )}

          {/* Unavailable / Over-cap section */}
          {unavailable.length > 0 && (
            <View>
              <Text className='pk-sec-head'>{zh ? '暂不可选（点击姓名可查看资料）' : 'Unavailable (tap name for profile)'}</Text>
              <View className='pk-card'>
                {unavailable.map(({ p, gInfo, reason, reasonKind }) => (
                  <View key={p.id} className='pk-row disabled'>
                    <View
                      className='pk-player-tap'
                      onClick={() => go(`/pages/player/index?id=${p.id}&fromPicker=1&slot=${slot}`)}
                    >
                      <Img src={headshotOf(p)} size={38} />
                      <View className='flex1' style={{ minWidth: 0 }}>
                        <Text className='pk-pname'>{fullName(p)}</Text>
                        <Text className='pk-psub ell'>
                          {teamName(p.team)} {gInfo.matchupLabel ? `· ${gInfo.matchupLabel}` : ''} · {p.salary ? money(p.salary) : (zh ? '薪资待核实' : 'Salary TBD')}
                        </Text>
                      </View>
                    </View>
                    <View className={'pk-reason-tag ' + reasonKind}>
                      <Text>{reason}</Text>
                    </View>
                  </View>
                ))}
              </View>
            </View>
          )}
        </Loader>
      </View>

      {/* Bottom Status & Undo Bar */}
      <View className='pk-undo-bar'>
        <Text className='small dim ell flex1'>
          {lastUndo
            ? (lastUndo.action === 'remove'
              ? (zh ? `已移出 ${lastUndo.pickedName}` : `Removed ${lastUndo.pickedName}`)
              : (zh ? `刚选入 ${lastUndo.pickedName}` : `Picked ${lastUndo.pickedName}`))
            : (zh ? `已选 ${filledCount} / 5 人` : `Selected ${filledCount} / 5`)}
        </Text>
        {lastUndo && (
          <View className='btn sm ghost' onClick={handleUndo}>
            <Text>{zh ? '撤销' : 'Undo'}</Text>
          </View>
        )}
      </View>

      {/* Short Filter Drawer */}
      {filterSheetOpen && (
        <View className='sheet-mask' onClick={() => setFilterSheetOpen(false)}>
          <View className='sheet-box' onClick={(e) => e.stopPropagation()}>
            <View className='sheet-head'>
              <Text className='sheet-title'>{zh ? '筛选与排序' : 'Filter & Sort'}</Text>
              <Text className='sheet-close' onClick={() => setFilterSheetOpen(false)}>{zh ? '完成' : 'Done'}</Text>
            </View>

            <Text className='dim small' style={{ marginBottom: '6px' }}>{zh ? '排序方式' : 'Sort by'}</Text>
            <View className='row' style={{ gap: '8px', marginBottom: '14px', flexWrap: 'wrap' }}>
              {[
                ['pts', zh ? '场均得分' : 'PPG'],
                ['salary_asc', zh ? '薪资从低到高' : 'Salary Low'],
                ['salary_desc', zh ? '薪资从高到低' : 'Salary High'],
              ].map(([k, lbl]) => (
                <View key={k} className={'pk-chip' + (sortBy === k ? ' on' : '')} onClick={() => setSortBy(k as any)}>
                  <Text>{lbl}</Text>
                </View>
              ))}
            </View>

            <Text className='dim small' style={{ marginBottom: '6px' }}>{zh ? '伤病过滤' : 'Injury'}</Text>
            <View className='row' style={{ gap: '8px', marginBottom: '14px' }}>
              <View className={'pk-chip' + (hideInjured ? ' on' : '')} onClick={() => setHideInjured((v) => !v)}>
                <Text>{zh ? '隐藏预计缺阵' : 'Hide Out/Doubtful'}</Text>
              </View>
            </View>

            <Text className='dim small' style={{ marginBottom: '6px' }}>{zh ? '按本日球队筛选' : 'Filter by team'}</Text>
            <ScrollView scrollY style={{ maxHeight: '28vh', marginBottom: '14px' }}>
              <View className='row' style={{ gap: '6px', flexWrap: 'wrap' }}>
                <View className={'pk-chip' + (!teamFilterId ? ' on' : '')} onClick={() => setTeamFilterId(null)}>
                  <Text>{zh ? '全部球队' : 'All Teams'}</Text>
                </View>
                {playingTeams.map((tm: any) => (
                  <View
                    key={tm.id}
                    className={'pk-chip' + (teamFilterId === Number(tm.id) ? ' on' : '')}
                    onClick={() => setTeamFilterId(Number(tm.id))}
                  >
                    <Text>{teamName(tm)}</Text>
                  </View>
                ))}
              </View>
            </ScrollView>

            <View className='row' style={{ gap: '10px' }}>
              <View
                className='btn ghost flex1'
                onClick={() => {
                  setTeamFilterId(null)
                  setHideInjured(false)
                  setSortBy('pts')
                  setOnlyWithinCap(true)
                  setGameTeamIds([])
                }}
              >
                <Text>{zh ? '重置' : 'Reset'}</Text>
              </View>
              <View className='btn primary flex1' onClick={() => setFilterSheetOpen(false)}>
                <Text>{zh ? '应用' : 'Apply'}</Text>
              </View>
            </View>
          </View>
        </View>
      )}
    </View>
  )
}
