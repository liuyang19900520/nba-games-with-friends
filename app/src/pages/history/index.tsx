// E2 My History (我的战绩) — Filterable by All / Solo / Room (+ specific room),
// collapsible summary stating 60-record scope, never alters active Daily 5 room!
import { View, Text, ScrollView } from '@tarojs/components'
import Taro, { useDidShow } from '@tarojs/taro'
import { useEffect, useMemo, useState } from 'react'
import { api } from '../../lib/api'
import { useLang } from '../../lib/i18n'
import { go } from '../../lib/hooks'
import { slateLocalDate } from '../../lib/fmt'
import { loadAuthSession, subscribeAuthSession } from '../../lib/supabaseAuth'
import { openLoginWithIntent, safeBack } from '../../lib/intent'
import { Loader, Seg } from '../../components/ui'

const CACHE_KEY_REC = 'd5:history_detail_rec:v1'

export default function HistoryPage() {
  const lang = useLang()
  const zh = lang === 'zh'
  const [auth, setAuth] = useState(() => loadAuthSession())
  const [data, setData] = useState<any>(null)
  const [loading, setLoading] = useState(true)
  const [err, setErr] = useState('')
  const [modeFilter, setModeFilter] = useState<'all' | 'solo' | 'room'>('all')
  const [roomFilterId, setRoomFilterId] = useState<number | null>(null)
  const [summaryOpen, setSummaryOpen] = useState(false)

  useEffect(() => subscribeAuthSession((next) => {
    setAuth((prev) => (prev?.access_token === next?.access_token && prev?.user?.id === next?.user?.id ? prev : next))
  }), [])

  const load = async (curAuth = loadAuthSession()) => {
    if (!curAuth?.access_token) {
      setLoading(false)
      setData(null)
      setErr('')
      return
    }
    setLoading(true)
    setErr('')
    try {
      const res = await api.history()
      setData(res)
    } catch (e: any) {
      if (e?.status === 401) {
        setAuth(null)
        setData(null)
        setErr('')
      } else {
        setErr(e?.message || (zh ? '战绩加载失败' : 'Failed to load history'))
      }
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { load(auth) }, [auth?.user?.id])
  useDidShow(() => {
    const next = loadAuthSession()
    setAuth(next)
    if (next?.access_token) load(next)
  })
  useEffect(() => { Taro.setNavigationBarTitle({ title: zh ? '我的战绩' : 'My History' }).catch(() => {}) }, [zh])

  const records: any[] = data?.records || []

  // Refresh while unsettled items exist
  const hasUnsettled = records.some((r) => !r.is_final)
  useEffect(() => {
    if (!hasUnsettled || !auth?.access_token) return
    const timer = setInterval(() => { api.history().then(setData).catch(() => {}) }, 60_000)
    return () => clearInterval(timer)
  }, [hasUnsettled, auth?.user?.id])

  const roomOptions = useMemo(() => {
    const map = new Map<number, string>()
    for (const r of records) {
      if (r.group_id) map.set(Number(r.group_id), r.group_name || `Room #${r.group_id}`)
    }
    return Array.from(map.entries())
  }, [records])

  const filtered = useMemo(() => {
    return records.filter((r) => {
      if (modeFilter === 'solo') return r.mode === 'solo'
      if (modeFilter === 'room') {
        if (r.mode !== 'room') return false
        if (roomFilterId && Number(r.group_id) !== roomFilterId) return false
      }
      return true
    })
  }, [records, modeFilter, roomFilterId])

  const statusLabel = (r: any) => {
    if (r.is_final) return zh ? '已结算' : 'Final'
    if (r.status === 'missing_stats') return zh ? '待补统计' : 'Missing stats'
    if (r.status === 'live') return zh ? '进行中' : 'Live'
    return zh ? '待开赛' : 'Pending'
  }

  const openDetail = (r: any) => {
    try { Taro.setStorageSync(CACHE_KEY_REC, r) } catch (_) {}
    go(`/pages/history-detail/index?id=${r.id}`)
  }

  const s = data?.summary || {}

  return (
    <View className='page'>
      <View className='sub-nav'>
        <View className='sub-back' onClick={() => safeBack('/pages/more/index')}>
          <Text>‹ {zh ? '我的' : 'Me'}</Text>
        </View>
        <Text className='sub-title' style={{ textAlign: 'center' }}>{zh ? '我的战绩' : 'My History'}</Text>
        <View className='sub-right' onClick={() => setSummaryOpen((v) => !v)}>
          <Text>{summaryOpen ? (zh ? '收起' : 'Hide') : (zh ? '汇总' : 'Summary')}</Text>
        </View>
      </View>

      <View style={{ padding: '12px 16px 32px' }}>
        {!auth?.access_token ? (
          <View className='card' style={{ padding: '22px 16px', textAlign: 'center' }}>
            <Text className='bold' style={{ fontSize: '16px', color: '#fff', display: 'block' }}>
              {zh ? '登录后查看个人战绩' : 'Sign in to view your history'}
            </Text>
            <Text className='dim small' style={{ display: 'block', margin: '8px 0 16px' }}>
              {zh ? '仅已锁阵并结算的正式参赛局会写入个人历史战绩。' : 'Only locked lineups are recorded in your personal history.'}
            </Text>
            <View
              className='btn primary'
              onClick={() => openLoginWithIntent({
                action: 'history',
                reasonZh: '登录后查看个人历史战绩与复盘',
                reasonEn: 'Sign in to view history',
                returnUrl: '/pages/history/index',
              })}
            >
              <Text>{zh ? '去登录' : 'Sign In'}</Text>
            </View>
          </View>
        ) : (
          <Loader loading={loading && !data} error={err} onRetry={() => load()}>
            {/* Collapsible Summary */}
            {summaryOpen && (
              <View className='card' style={{ padding: '12px 14px', marginBottom: '12px' }}>
                <View className='sgrid'>
                  <View className='sg'><Text className='sg-v'>{s.settled_games ?? 0}</Text><Text className='sg-l'>{zh ? '已结算场次' : 'Settled'}</Text></View>
                  <View className='sg'><Text className='sg-v blue'>{s.avg_score ?? 0}</Text><Text className='sg-l'>{zh ? '场均分' : 'Avg'}</Text></View>
                  <View className='sg'><Text className='sg-v'>{s.best_score ?? 0}</Text><Text className='sg-l'>{zh ? '最高分' : 'Best'}</Text></View>
                  <View className='sg'><Text className='sg-v orange'>{s.wins ?? 0}</Text><Text className='sg-l'>{zh ? '房间夺冠' : 'Wins'}</Text></View>
                </View>
                <Text className='dim small' style={{ display: 'block', textAlign: 'center', marginTop: '4px' }}>
                  {zh ? `统计范围：最近 ${records.length} 条记录（最多 60 条）` : `Based on recent ${records.length} records (up to 60)`}
                </Text>
              </View>
            )}

            {/* Mode & Room Filters (isolated from active Daily 5 room!) */}
            <View style={{ marginBottom: '10px' }}>
              <Seg
                items={[
                  ['all', zh ? '全部' : 'All'],
                  ['solo', zh ? '单排' : 'Solo'],
                  ['room', zh ? '房间' : 'Rooms'],
                ]}
                value={modeFilter}
                onChange={(v) => { setModeFilter(v as any); if (v !== 'room') setRoomFilterId(null) }}
              />
            </View>

            {modeFilter === 'room' && roomOptions.length > 0 && (
              <ScrollView scrollX style={{ whiteSpace: 'nowrap', marginBottom: '10px' }}>
                <View style={{ display: 'inline-flex', gap: '6px' }}>
                  <View
                    className={'btn sm ' + (roomFilterId === null ? 'primary' : 'ghost')}
                    onClick={() => setRoomFilterId(null)}
                  >
                    <Text>{zh ? '全部房间' : 'All Rooms'}</Text>
                  </View>
                  {roomOptions.map(([gid, gname]) => (
                    <View
                      key={gid}
                      className={'btn sm ' + (roomFilterId === gid ? 'primary' : 'ghost')}
                      onClick={() => setRoomFilterId(gid)}
                    >
                      <Text>{gname}</Text>
                    </View>
                  ))}
                </View>
              </ScrollView>
            )}

            {filtered.length === 0 ? (
              <View className='card' style={{ padding: '26px 16px', textAlign: 'center' }}>
                <Text className='dim' style={{ display: 'block', marginBottom: '14px' }}>
                  {zh ? '暂无符合条件的参赛记录' : 'No recorded games yet'}
                </Text>
                <View className='btn primary' onClick={() => Taro.redirectTo({ url: '/pages/lineup/index' })}>
                  <Text>{zh ? '去选第一套阵容' : 'Build your first lineup'}</Text>
                </View>
              </View>
            ) : (
              <View className='card kv'>
                {filtered.map((r) => (
                  <View key={r.id} className='kv-r' style={{ cursor: 'pointer' }} onClick={() => openDetail(r)}>
                    <View className='flex1' style={{ minWidth: 0 }}>
                      <View className='row' style={{ gap: '8px' }}>
                        <Text className='bold' style={{ color: '#fff', fontSize: '14px' }}>{slateLocalDate(r.date, r.first_tipoff)}</Text>
                        <Text className='dim small ell'>{r.mode === 'solo' ? (zh ? '个人单排' : 'Solo') : r.group_name}</Text>
                      </View>
                      <Text className='dim small' style={{ display: 'block', marginTop: '2px' }}>
                        {statusLabel(r)}
                        {r.is_final && r.mode === 'room' && r.rank ? (zh ? ` · 最终第 ${r.rank}/${r.total_entries}` : ` · #${r.rank}/${r.total_entries}`) : ''}
                      </Text>
                    </View>
                    <View className='row' style={{ gap: '6px', flexShrink: 0 }}>
                      <Text className='blue bold num' style={{ fontSize: '16px' }}>{Number(r.score || 0).toFixed(1)}</Text>
                      <Text className='dim small'>›</Text>
                    </View>
                  </View>
                ))}
              </View>
            )}
          </Loader>
        )}
      </View>
    </View>
  )
}
