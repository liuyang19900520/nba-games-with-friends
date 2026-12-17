// B2 Friends Head-to-Head Matchup Page.
// Me fixed on left, opponent on right, center shows exact delta (me - opp) per slot.
// Opponent switcher in top-right (no need to go back to board); tap any player for scoring breakdown.
// If current user has NOT locked a lineup, displays opponent's public single-team view without fake 0-vs-X duel.
import { View, Text } from '@tarojs/components'
import Taro, { useRouter } from '@tarojs/taro'
import { useEffect, useMemo, useState } from 'react'
import { api } from '../../lib/api'
import { useLang } from '../../lib/i18n'
import { slateLocalDate, slateLocalShort, smartLocalTipoff } from '../../lib/fmt'
import { fullName, tableName } from '../../lib/names'
import { ORDERED_SLOTS, slotLabel } from '../../lib/eligibility'
import { safeBack } from '../../lib/intent'
import { Loader } from '../../components/ui'
import ScoreBreakdownSheet from '../../components/ScoreBreakdownSheet'
import './index.less'

export default function H2HPage() {
  const lang = useLang()
  const zh = lang === 'zh'
  const params = useRouter().params as any
  const roomId = params.roomId && /^\d+$/.test(String(params.roomId)) ? Number(params.roomId) : null
  const gameDate = String(params.gameDate || params.date || '')

  const [data, setData] = useState<any>(null)
  const [loading, setLoading] = useState(true)
  const [err, setErr] = useState('')
  const [oppId, setOppId] = useState<string>(String(params.opponentId || ''))
  const [oppSheetOpen, setOppSheetOpen] = useState(false)
  const [statsOpen, setStatsOpen] = useState(false)
  const [inspect, setInspect] = useState<{ slotLabelText: string; player: any; box: any; score: any } | null>(null)

  const load = async () => {
    if (!roomId || !gameDate) {
      setErr(zh ? '缺少房间或比赛日信息' : 'Missing room or game date')
      setLoading(false)
      return
    }
    setLoading(true)
    setErr('')
    try {
      const res = await api.matchups(gameDate, roomId)
      setData(res)
    } catch (e: any) {
      setErr(e?.message || (zh ? '加载对位失败' : 'Failed to load matchup'))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { load() }, [roomId, gameDate])

  useEffect(() => {
    Taro.setNavigationBarTitle({ title: zh ? '好友对位' : 'Head-to-Head' }).catch(() => {})
  }, [zh])

  const entries: any[] = data?.entries || []
  const myEntry = entries.find((e) => e.is_me && e.locked) || null
  const opponents = entries.filter((e) => !e.is_me && e.locked)
  const oppEntry = opponents.find((e) => String(e.user_id) === oppId) || opponents[0] || null

  const slateGamesHint = useMemo(() => {
    const games: Array<{ start_time?: string | null }> = []
    if (data?.first_tipoff) games.push({ start_time: data.first_tipoff })
    for (const e of entries) {
      for (const s of ORDERED_SLOTS) {
        const st = e?.slot_items?.[s.key]?.box?.start_time
        if (st) games.push({ start_time: st })
      }
    }
    return games.length ? games : null
  }, [data?.first_tipoff, entries])
  const localSlateDate = useMemo(() => slateLocalDate(gameDate, slateGamesHint), [gameDate, slateGamesHint])
  const localSlateLabel = useMemo(() => slateLocalShort(gameDate, slateGamesHint), [gameDate, slateGamesHint])

  const statusText = useMemo(() => {
    const st = data?.settlement_status
    if (data?.is_final) return zh ? '已结算' : 'Final'
    if (st === 'missing_stats') return zh ? '待补统计' : 'Missing stats'
    if (st === 'live') return zh ? '进行中' : 'Live'
    return zh ? '待开赛' : 'Pending'
  }, [data, zh])

  const slotRows = useMemo(() => {
    return ORDERED_SLOTS.map((s) => {
      const mItem = myEntry?.slot_items?.[s.key] || null
      const oItem = oppEntry?.slot_items?.[s.key] || null
      const mScore = mItem ? Number(mItem.score?.total || 0) : 0
      const oScore = oItem ? Number(oItem.score?.total || 0) : 0
      const delta = Math.round((mScore - oScore) * 10) / 10
      const samePlayer = !!(mItem?.player?.id && oItem?.player?.id && Number(mItem.player.id) === Number(oItem.player.id))
      return { slot: s, mItem, oItem, mScore, oScore, delta, samePlayer }
    })
  }, [myEntry, oppEntry])

  const hasMissingStats = slotRows.some(
    (r) => r.mItem?.box?.box_readiness === 'missing_stats' || r.oItem?.box?.box_readiness === 'missing_stats',
  )

  const biggestGap = useMemo(() => {
    if (!myEntry || !oppEntry || hasMissingStats) return null
    let best: (typeof slotRows)[0] | null = null
    for (const r of slotRows) {
      if (r.delta === 0) continue
      if (!best || Math.abs(r.delta) > Math.abs(best.delta)) best = r
    }
    return best
  }, [slotRows, myEntry, oppEntry, hasMissingStats])

  const totalDiff = myEntry && oppEntry ? Math.round(((Number(myEntry.score) || 0) - (Number(oppEntry.score) || 0)) * 10) / 10 : 0

  const renderSlotValue = (item: any) => {
    if (!item) return '—'
    const b = item.box
    if (b?.box_readiness === 'missing_stats') return zh ? '待统计' : 'TBD'
    if (b?.game_state === 'pre') return smartLocalTipoff(b.start_time, localSlateDate) || (zh ? '未开赛' : 'Pre')
    if (b?.dnp) return zh ? '未出场' : 'DNP'
    return Number(item.score?.total || 0).toFixed(1)
  }

  return (
    <View className='page'>
      <View className='sub-nav'>
        <View className='sub-back' onClick={() => safeBack(`/pages/lineup/index?roomId=${roomId ?? 'solo'}&gameDate=${encodeURIComponent(gameDate)}`)}>
          <Text>‹ {data?.group?.name || (zh ? '返回' : 'Back')}</Text>
        </View>
        {oppEntry && opponents.length > 1 ? (
          <View className='sub-right' onClick={() => setOppSheetOpen(true)}>
            <Text>{oppEntry.nickname} ▾</Text>
          </View>
        ) : oppEntry ? (
          <Text className='dim small'>{oppEntry.nickname}</Text>
        ) : null}
      </View>

      <View className='h2h-body'>
        <Loader loading={loading && !data} error={err} onRetry={load}>
          {!oppEntry ? (
            <View className='card' style={{ padding: '24px 16px', textAlign: 'center' }}>
              <Text className='dim'>{zh ? '该房间本比赛日暂无其他已锁阵对手' : 'No other locked opponents on this game day'}</Text>
            </View>
          ) : !myEntry ? (
            /* Spectator mode: user has not locked a lineup -> show opponent's public single-team view */
            <View>
              <View className='h2h-meta'>
                <Text className='dim small'>{data?.group?.name} · {localSlateLabel}</Text>
                <Text className='blue small bold'>{statusText}</Text>
              </View>
              <View className='card' style={{ padding: '12px 14px', marginBottom: '12px' }}>
                <Text className='small' style={{ color: '#F5A623' }}>
                  {zh ? '你本局尚未锁阵参赛，当前仅查看对手公开阵容。' : 'You have not locked a lineup for this game day. Viewing opponent roster only.'}
                </Text>
              </View>
              <View className='card' style={{ padding: '14px' }}>
                <View className='row' style={{ justifyContent: 'space-between', marginBottom: '10px' }}>
                  <Text className='bold' style={{ fontSize: '16px', color: '#fff' }}>{oppEntry.nickname}</Text>
                  <Text className='blue bold num' style={{ fontSize: '24px' }}>{Number(oppEntry.score || 0).toFixed(1)}</Text>
                </View>
                {slotRows.map(({ slot, oItem }) => (
                  <View
                    key={slot.key}
                    className='h2h-row'
                    style={{ padding: '10px 0' }}
                    onClick={() => oItem && setInspect({ slotLabelText: slotLabel(slot.key, lang), player: oItem.player, box: oItem.box, score: oItem.score })}
                  >
                    <Text className='h2h-slot' style={{ width: '34px' }}>{slot.key}</Text>
                    <Text className='h2h-pname flex1'>{oItem ? fullName(oItem.player) : '—'}</Text>
                    <Text className='h2h-pscore'>{renderSlotValue(oItem)}</Text>
                  </View>
                ))}
              </View>
            </View>
          ) : (
            /* Full 5v5 Head-to-Head Duel */
            <View>
              <View className='h2h-meta'>
                <Text className='dim small'>{data?.group?.name} · {localSlateLabel}</Text>
                <Text className='blue small bold'>{statusText}</Text>
              </View>

              <View className='card h2h-duo'>
                <View className='h2h-side'>
                  <Text className='h2h-side-name'>{zh ? '我' : 'Me'}</Text>
                  <Text className='h2h-side-score'>{Number(myEntry.score || 0).toFixed(1)}</Text>
                </View>
                <View className={'h2h-mid-diff' + (totalDiff < 0 ? ' behind' : totalDiff === 0 ? ' tied' : '')}>
                  <Text
                    className='bold num'
                    style={{ fontSize: '13px', color: totalDiff > 0 ? '#34D399' : totalDiff < 0 ? '#F87171' : '#94A3B8' }}
                  >
                    {totalDiff > 0
                      ? (zh ? `领先 ${totalDiff.toFixed(1)}` : `+${totalDiff.toFixed(1)}`)
                      : totalDiff < 0
                        ? (zh ? `落后 ${Math.abs(totalDiff).toFixed(1)}` : `${totalDiff.toFixed(1)}`)
                        : (zh ? '平分 0.0' : 'Tied')}
                  </Text>
                </View>
                <View className='h2h-side right'>
                  <Text className='h2h-side-name ell'>{oppEntry.nickname}</Text>
                  <Text className='h2h-side-score'>{Number(oppEntry.score || 0).toFixed(1)}</Text>
                </View>
              </View>

              <View className='card h2h-table'>
                {slotRows.map(({ slot, mItem, oItem, delta, samePlayer }) => (
                  <View key={slot.key} className='h2h-row'>
                    <View
                      className='h2h-cell'
                      onClick={() => mItem && setInspect({ slotLabelText: slotLabel(slot.key, lang), player: mItem.player, box: mItem.box, score: mItem.score })}
                    >
                      <Text className='h2h-pname'>{mItem ? tableName(mItem.player) : '—'}</Text>
                      <Text className='h2h-pscore'>{renderSlotValue(mItem)}</Text>
                    </View>
                    <View className='h2h-center'>
                      <Text className='h2h-slot'>{slot.key}</Text>
                      {samePlayer ? (
                        <Text className='h2h-same'>{zh ? '相同选人' : 'Same'}</Text>
                      ) : (
                        <Text className={'h2h-delta ' + (delta > 0 ? 'pos' : delta < 0 ? 'neg' : 'zero')}>
                          {delta > 0 ? `+${delta.toFixed(1)}` : delta < 0 ? `−${Math.abs(delta).toFixed(1)}` : '0.0'}
                        </Text>
                      )}
                    </View>
                    <View
                      className='h2h-cell right'
                      onClick={() => oItem && setInspect({ slotLabelText: slotLabel(slot.key, lang), player: oItem.player, box: oItem.box, score: oItem.score })}
                    >
                      <Text className='h2h-pname'>{oItem ? tableName(oItem.player) : '—'}</Text>
                      <Text className='h2h-pscore'>{renderSlotValue(oItem)}</Text>
                    </View>
                  </View>
                ))}
              </View>

              <View className='h2h-foot-row'>
                <Text className='dim small flex1'>
                  {hasMissingStats
                    ? (zh ? '有比赛待补统计，暂不推断最大差距' : 'Stats pending for some games')
                    : biggestGap
                      ? (zh
                        ? `最大差距在${slotLabel(biggestGap.slot.key, 'zh')}，${biggestGap.delta > 0 ? '领先' : '落后'} ${Math.abs(biggestGap.delta).toFixed(1)} 分`
                        : `Biggest swing at ${biggestGap.slot.key} (${biggestGap.delta > 0 ? '+' : ''}${biggestGap.delta.toFixed(1)})`)
                      : (zh ? '双方各位置暂未拉开差距' : 'Even across all slots')}
                </Text>
                <Text className='blue small bold' style={{ flexShrink: 0, cursor: 'pointer' }} onClick={() => setStatsOpen((v) => !v)}>
                  {statsOpen ? (zh ? '收起统计 ▲' : 'Hide stats ▲') : (zh ? '展开统计 ⌄' : 'Stats ⌄')}
                </Text>
              </View>

              {statsOpen && (
                <View className='card h2h-cat-card'>
                  {[
                    ['pts', zh ? '得分' : 'PTS'],
                    ['reb', zh ? '篮板' : 'REB'],
                    ['ast', zh ? '助攻' : 'AST'],
                    ['stl', zh ? '抢断' : 'STL'],
                    ['blk', zh ? '盖帽' : 'BLK'],
                    ['tov', zh ? '失误' : 'TOV'],
                  ].map(([k, lbl]) => {
                    const mv = Number(myEntry.agg?.[k] || 0)
                    const ov = Number(oppEntry.agg?.[k] || 0)
                    const diff = mv - ov
                    return (
                      <View key={k} className='h2h-cat-row'>
                        <Text className={mv > ov && k !== 'tov' ? 'blue bold' : ''} style={{ width: '64px' }}>{mv}</Text>
                        <Text className='dim'>{lbl} ({diff > 0 ? `+${diff}` : diff})</Text>
                        <Text className={ov > mv && k !== 'tov' ? 'blue bold' : ''} style={{ width: '64px', textAlign: 'right' }}>{ov}</Text>
                      </View>
                    )
                  })}
                </View>
              )}
            </View>
          )}
        </Loader>
      </View>

      {/* Opponent Switcher Sheet */}
      {oppSheetOpen && (
        <View className='sheet-mask' onClick={() => setOppSheetOpen(false)}>
          <View className='sheet-box' onClick={(e) => e.stopPropagation()}>
            <View className='sheet-head'>
              <Text className='sheet-title'>{zh ? '切换对手' : 'Switch Opponent'}</Text>
              <Text className='sheet-close' onClick={() => setOppSheetOpen(false)}>{zh ? '关闭' : 'Close'}</Text>
            </View>
            {opponents.map((o) => (
              <View
                key={o.user_id}
                className={'rsw-item' + (String(o.user_id) === String(oppEntry?.user_id) ? ' on' : '')}
                style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '12px', marginBottom: '8px', borderRadius: '10px', background: '#131A26', border: '1px solid rgba(255,255,255,0.08)' }}
                onClick={() => {
                  setOppId(String(o.user_id))
                  setOppSheetOpen(false)
                }}
              >
                <Text style={{ color: '#fff', fontWeight: 600 }}>{o.nickname}</Text>
                <Text className='blue bold num'>{Number(o.score || 0).toFixed(1)}</Text>
              </View>
            ))}
          </View>
        </View>
      )}

      <ScoreBreakdownSheet
        open={!!inspect}
        slotLabelText={inspect?.slotLabelText || ''}
        player={inspect?.player}
        box={inspect?.box}
        serverScore={inspect?.score}
        rules={data?.rules}
        gameDate={gameDate}
        onClose={() => setInspect(null)}
      />
    </View>
  )
}
