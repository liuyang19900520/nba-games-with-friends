// D1 Schedule Component — Local calendar date strip, ET-range DST-safe fetch,
// grouped Live -> Scheduled -> Final, overnight live game retention, and contextual "我的阵容 N 人" badge.
import { View, Text, Picker, ScrollView } from '@tarojs/components'
import Taro, { useDidShow } from '@tarojs/taro'
import { useEffect, useMemo, useState } from 'react'
import { api } from '../lib/api'
import { getLang, t, useLang } from '../lib/i18n'
import { go } from '../lib/hooks'
import {
  addDays, localDateToEtRange, localDayOfIso, localTime, localToday, shortMd, shortWeekday,
} from '../lib/fmt'
import { teamName, logoOf } from '../lib/teams'
import { loadActiveContext, loadScopedDraft, loadTabUiState, saveTabUiState } from '../lib/sessionStore'
import { ORDERED_SLOTS } from '../lib/eligibility'
import { Loader, Img } from './ui'
import './Schedule.less'

type ScheduleProps = { initialLocalDate?: string; legacyEtDate?: string }

function classifyGame(g: any): { group: 'live' | 'pre' | 'final'; canceled: boolean; statusText: string } {
  const zh = getLang() === 'zh'
  const st = String(g.state || g.status || '').toLowerCase()
  const raw = String(g.status || '').toLowerCase()
  if (raw === 'postponed' || st === 'postponed') return { group: 'pre', canceled: true, statusText: zh ? '延期' : 'PPD' }
  if (raw === 'canceled' || st === 'canceled') return { group: 'pre', canceled: true, statusText: zh ? '取消' : 'CXL' }
  if (st === 'in' || st === 'live' || st === 'in_progress') {
    const detail = g.status_detail || (g.period ? `${zh ? `第${g.period}节` : `Q${g.period}`} ${g.clock || ''}`.trim() : t('live'))
    return { group: 'live', canceled: false, statusText: detail }
  }
  if (st === 'final' || st === 'post') {
    return { group: 'final', canceled: false, statusText: g.box_status === 'missing_stats' ? (zh ? '终场 · 待统计' : 'Final · Stats TBD') : (zh ? '终场' : 'Final') }
  }
  return { group: 'pre', canceled: false, statusText: localTime(g.start_time) || (zh ? '待定' : 'TBD') }
}

export default function Schedule({ initialLocalDate, legacyEtDate }: ScheduleProps) {
  const lang = useLang()
  const zh = lang === 'zh'
  const todayLocal = localToday()
  const savedUi = useMemo(() => loadTabUiState('games', { localDate: todayLocal }), [])

  const [useLegacyEt, setUseLegacyEt] = useState(Boolean(legacyEtDate && !initialLocalDate))
  const [selectedDate, setSelectedDate] = useState<string>(initialLocalDate || legacyEtDate || savedUi.localDate || todayLocal)
  const [games, setGames] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [err, setErr] = useState('')
  const [nextGameDay, setNextGameDay] = useState<string | null>(null)
  const [myTeamIdsByDate, setMyTeamIdsByDate] = useState<Record<string, Map<number, number>>>({})

  // Remember selected local date across tab switches (not for legacy ET deep link)
  useEffect(() => {
    if (!useLegacyEt) saveTabUiState('games', { localDate: selectedDate })
  }, [selectedDate, useLegacyEt])

  const loadMyLineupBadges = () => {
    const ctx = loadActiveContext()
    const map: Record<string, Map<number, number>> = {}
    if (ctx?.gameDate) {
      const draft = loadScopedDraft(ctx.roomId ?? null, ctx.gameDate)
      const counts = new Map<number, number>()
      for (const s of ORDERED_SLOTS) {
        const tid = Number(draft.slots?.[s.key]?.team?.id || 0)
        if (tid) counts.set(tid, (counts.get(tid) || 0) + 1)
      }
      if (counts.size > 0) map[ctx.gameDate] = counts
    }
    setMyTeamIdsByDate(map)
  }

  useDidShow(() => { loadMyLineupBadges() })

  const fetchGames = async (silent = false) => {
    if (!silent) {
      setLoading(true)
      setErr('')
    }
    try {
      let list: any[] = []
      if (useLegacyEt) {
        const res = await api.games(selectedDate, silent)
        list = res?.games || []
      } else {
        const isToday = selectedDate === todayLocal
        const range = localDateToEtRange(selectedDate, isToday)
        const res = await api.gamesRange(range.from, range.to, silent)
        const raw: any[] = res?.games || []
        // Deduplicate by game.id and filter to localDate (plus overnight live games on today)
        const seen = new Set<number>()
        for (const g of raw) {
          const gid = Number(g.id)
          if (seen.has(gid)) continue
          const gLocal = localDayOfIso(g.start_time, g.date)
          const st = String(g.state || g.status || '').toLowerCase()
          const isOvernightLive = isToday && (st === 'in' || st === 'live') && gLocal < selectedDate
          if (gLocal === selectedDate || isOvernightLive) {
            seen.add(gid)
            list.push({ ...g, _overnightFrom: isOvernightLive ? gLocal : null })
          }
        }
      }
      setGames(list)
      loadMyLineupBadges()

      // If no games on selected date, find next upcoming game day
      if (list.length === 0 && !silent) {
        const range = localDateToEtRange(selectedDate, false)
        const ahead = await api.gamesRange(range.to, addDays(range.to, 14)).catch(() => ({ games: [] }))
        const nextG = (ahead?.games || []).find((g: any) => localDayOfIso(g.start_time, g.date) > selectedDate)
        setNextGameDay(nextG ? localDayOfIso(nextG.start_time, nextG.date) : null)
      } else {
        setNextGameDay(null)
      }
    } catch (e: any) {
      if (!silent) setErr(e?.message || (zh ? '赛程加载失败' : 'Failed to load schedule'))
    } finally {
      if (!silent) setLoading(false)
    }
  }

  useEffect(() => { fetchGames(false) }, [selectedDate, useLegacyEt])

  // Auto-poll every 60s when live / missing_stats / past-tipoff games exist without disrupting scroll
  const shouldPoll = games.some((g) => {
    const c = classifyGame(g)
    if (c.group === 'live' || g.box_status === 'missing_stats') return true
    if (c.group === 'pre' && !c.canceled && g.start_time && Date.parse(g.start_time) <= Date.now()) return true
    return false
  })
  useEffect(() => {
    if (!shouldPoll) return
    const timer = setInterval(() => { fetchGames(true) }, 60_000)
    return () => clearInterval(timer)
  }, [shouldPoll, selectedDate, useLegacyEt])

  // 7-day horizontal date strip centered on selectedDate
  const dateStrip = useMemo(() => {
    return [-3, -2, -1, 0, 1, 2, 3].map((offset) => addDays(selectedDate, offset))
  }, [selectedDate])

  // Group into Live -> Scheduled -> Final
  const grouped = useMemo(() => {
    const live: any[] = []
    const pre: any[] = []
    const final: any[] = []
    for (const g of games) {
      const c = classifyGame(g)
      if (c.group === 'live') live.push({ g, c })
      else if (c.group === 'final') final.push({ g, c })
      else pre.push({ g, c })
    }
    return [
      { key: 'live', title: zh ? '进行中' : 'Live', items: live },
      { key: 'pre', title: zh ? '未开始' : 'Upcoming', items: pre },
      { key: 'final', title: zh ? '已结束' : 'Final', items: final },
    ].filter((sec) => sec.items.length > 0)
  }, [games, zh])

  const myPlayersInGame = (g: any): number => {
    const m = myTeamIdsByDate[String(g.date || '').slice(0, 10)]
    if (!m) return 0
    return (m.get(Number(g.home?.id)) || 0) + (m.get(Number(g.away?.id)) || 0)
  }

  return (
    <View className='sch-wrap'>
      {/* Compact Header: 赛程 | 回今天 | 日历 */}
      <View className='sch-head'>
        <Text className='h-title'>{zh ? '赛程' : 'Games'}</Text>
        <View className='row' style={{ gap: '8px' }}>
          {(selectedDate !== todayLocal || useLegacyEt) && (
            <View
              className='btn sm ghost'
              onClick={() => { setUseLegacyEt(false); setSelectedDate(todayLocal) }}
            >
              <Text>{zh ? '回今天' : 'Today'}</Text>
            </View>
          )}
          <Picker
            mode='date'
            value={selectedDate}
            onChange={(e) => { setUseLegacyEt(false); setSelectedDate(e.detail.value) }}
          >
            <View className='picker'>📅 {zh ? '日历' : 'Calendar'}</View>
          </Picker>
        </View>
      </View>

      {/* Legacy ET Compatibility Banner */}
      {useLegacyEt && (
        <View className='sch-tz-note'>
          <Text className='small blue'>
            {zh ? `正在查看美东比赛日 ${selectedDate}（兼容旧链接）` : `Viewing US Eastern date ${selectedDate}`}
          </Text>
        </View>
      )}

      {/* Horizontal Local Date Strip */}
      <ScrollView scrollX className='sch-strip' enableFlex>
        <View className='sch-strip-inner'>
          {dateStrip.map((d) => {
            const on = d === selectedDate
            const isT = d === todayLocal && !useLegacyEt
            return (
              <View
                key={d}
                className={'sch-day-pill' + (on ? ' on' : '')}
                onClick={() => { setUseLegacyEt(false); setSelectedDate(d) }}
              >
                <Text className='sch-day-wk'>{isT ? (zh ? '今天' : 'Today') : shortWeekday(d)}</Text>
                <Text className='sch-day-md num'>{shortMd(d)}</Text>
              </View>
            )
          })}
        </View>
      </ScrollView>

      <View className='sch-body'>
        <Loader loading={loading && !games.length} error={err} onRetry={() => fetchGames(false)}>
          {grouped.length === 0 ? (
            <View className='card' style={{ padding: '26px 16px', textAlign: 'center', marginTop: '8px' }}>
              <Text className='dim' style={{ display: 'block', marginBottom: '12px' }}>
                {zh ? `${shortMd(selectedDate)} 没有 NBA 比赛` : `No NBA games on ${shortMd(selectedDate)}`}
              </Text>
              <View className='row' style={{ gap: '10px', justifyContent: 'center' }}>
                {nextGameDay && (
                  <View className='btn primary' onClick={() => { setUseLegacyEt(false); setSelectedDate(nextGameDay) }}>
                    <Text>{zh ? `下一比赛日 (${shortMd(nextGameDay)})` : `Next Games (${shortMd(nextGameDay)})`}</Text>
                  </View>
                )}
              </View>
            </View>
          ) : (
            grouped.map((sec) => (
              <View key={sec.key} className='sch-group'>
                <View className='sch-group-h'>
                  <Text className={'sch-group-t' + (sec.key === 'live' ? ' live' : '')}>
                    {sec.key === 'live' ? '● ' : ''}{sec.title}
                  </Text>
                  <Text className='dim small'>{zh ? '当地时间' : 'Local time'}</Text>
                </View>

                <View className='card sch-card'>
                  {sec.items.map(({ g, c }) => {
                    const hs = g.home?.score ?? g.home_score
                    const as = g.away?.score ?? g.away_score
                    const done = c.group !== 'pre'
                    const aw = done && Number(as) > Number(hs)
                    const hw = done && Number(hs) > Number(as)
                    const myCnt = myPlayersInGame(g)

                    return (
                      <View
                        key={g.id}
                        className='sch-row'
                        onClick={() => go(`/pages/game/index?id=${g.id}`)}
                      >
                        <View className='sch-teams'>
                          <View className='sch-team-line'>
                            <Img src={logoOf(g.away)} size={22} round={false} />
                            <Text className={'sch-tname ell' + (aw ? ' win-t' : '')}>{teamName(g.away)}</Text>
                            {done && <Text className={'sch-score num' + (aw ? ' win-t' : '')}>{as ?? '-'}</Text>}
                          </View>
                          <View className='sch-team-line'>
                            <Img src={logoOf(g.home)} size={22} round={false} />
                            <Text className={'sch-tname ell' + (hw ? ' win-t' : '')}>{teamName(g.home)}</Text>
                            {done && <Text className={'sch-score num' + (hw ? ' win-t' : '')}>{hs ?? '-'}</Text>}
                          </View>
                        </View>

                        <View className='sch-meta'>
                          <Text className={'sch-st ' + (c.canceled ? 'err' : c.group)}>
                            {c.statusText}
                          </Text>
                          {g._overnightFrom && (
                            <Text className='dim small'>{shortMd(g._overnightFrom)} {zh ? '开球' : 'tip'}</Text>
                          )}
                          {myCnt > 0 && (
                            <Text className='sch-my-tag'>
                              {zh ? `我的阵容 ${myCnt} 人` : `My 5 · ${myCnt}`}
                            </Text>
                          )}
                        </View>
                      </View>
                    )
                  })}
                </View>
              </View>
            ))
          )}
        </Loader>
      </View>
    </View>
  )
}
