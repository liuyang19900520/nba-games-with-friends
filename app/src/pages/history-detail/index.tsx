// E3 Single Game Record Detail Page (本局记录).
// Shows settled snapshot (own final rank + 5-player contributions), or links to live progress if provisional.
// Never mutates the active Daily 5 room when browsing past records!
import { View, Text } from '@tarojs/components'
import Taro, { useRouter } from '@tarojs/taro'
import { useEffect, useState } from 'react'
import { api } from '../../lib/api'
import { useLang } from '../../lib/i18n'
import { go } from '../../lib/hooks'
import { money, slateLocalDate } from '../../lib/fmt'
import { ORDERED_SLOTS } from '../../lib/eligibility'
import { safeBack } from '../../lib/intent'
import { Loader } from '../../components/ui'

const CACHE_KEY_REC = 'd5:history_detail_rec:v1'

export default function HistoryDetailPage() {
  const lang = useLang()
  const zh = lang === 'zh'
  const params = useRouter().params as any
  const recId = Number(params.id || 0)

  const [record, setRecord] = useState<any>(() => {
    try {
      const c = Taro.getStorageSync(CACHE_KEY_REC)
      if (c && (!recId || Number(c.id) === recId)) return c
    } catch (_) {}
    return null
  })
  const [loading, setLoading] = useState(!record)
  const [err, setErr] = useState('')

  useEffect(() => {
    Taro.setNavigationBarTitle({ title: zh ? '本局记录' : 'Game Record' }).catch(() => {})
    if (!record && recId) {
      api.history()
        .then((res) => {
          const found = (res?.records || []).find((x: any) => Number(x.id) === recId)
          if (found) setRecord(found)
          else setErr(zh ? '该条记录已不可用（可能因房间已解散）' : 'This record is no longer available')
        })
        .catch((e: any) => setErr(e?.message || (zh ? '加载失败' : 'Failed to load')))
        .finally(() => setLoading(false))
    }
  }, [recId, zh])

  return (
    <View className='page'>
      <View className='sub-nav'>
        <View className='sub-back' onClick={() => safeBack('/pages/history/index')}>
          <Text>‹ {zh ? '我的战绩' : 'History'}</Text>
        </View>
        <Text className='sub-title' style={{ textAlign: 'center' }}>{zh ? '本局记录' : 'Record'}</Text>
        <View style={{ width: '44px' }} />
      </View>

      <View style={{ padding: '16px' }}>
        <Loader loading={loading} error={err}>
          {record ? (
            <>
              <View className='card' style={{ padding: '16px', marginBottom: '12px' }}>
                <Text className='dim small' style={{ display: 'block' }}>
                  {slateLocalDate(record.date, record.first_tipoff)} · {record.mode === 'solo' ? (zh ? '个人单排' : 'Solo') : record.group_name}
                </Text>
                <View className='row' style={{ alignItems: 'baseline', gap: '10px', marginTop: '6px' }}>
                  <Text className='bold num' style={{ fontSize: '34px', color: '#fff' }}>
                    {Number(record.score || 0).toFixed(1)}
                  </Text>
                  <Text className='blue bold' style={{ fontSize: '14px' }}>
                    {record.is_final
                      ? (record.mode === 'room' && record.rank ? (zh ? `最终第 ${record.rank} / ${record.total_entries}` : `Final #${record.rank} / ${record.total_entries}`) : (zh ? '已结算' : 'Final'))
                      : (zh ? '暂计分（未结算）' : 'Provisional')}
                  </Text>
                </View>
                {record.total_salary ? (
                  <Text className='dim small num' style={{ display: 'block', marginTop: '4px' }}>
                    {zh ? `总薪资 ${money(record.total_salary)}` : `Salary ${money(record.total_salary)}`}
                  </Text>
                ) : null}
              </View>

              {!record.is_final && (
                <View
                  className='btn secondary'
                  style={{ width: '100%', marginBottom: '12px' }}
                  onClick={() => Taro.redirectTo({ url: `/pages/lineup/index?roomId=${record.group_id ?? 'solo'}&gameDate=${encodeURIComponent(record.date)}` })}
                >
                  <Text>{zh ? '看最新进度 ›' : 'View Live Progress ›'}</Text>
                </View>
              )}

              <Text className='dim small bold' style={{ display: 'block', margin: '6px 2px 8px' }}>
                {zh ? '当日五人快照' : 'Lineup Snapshot'}
              </Text>
              <View className='card kv'>
                {ORDERED_SLOTS.map((s) => {
                  const p = record.slots?.[s.key]
                  if (!p) return null
                  return (
                    <View
                      key={s.key}
                      className='kv-r'
                      style={{ cursor: 'pointer' }}
                      onClick={() => p.player_id && go(`/pages/player/index?id=${p.player_id}`)}
                    >
                      <View className='row' style={{ gap: '10px', flex: 1, minWidth: 0 }}>
                        <Text className='dim small bold' style={{ width: '28px', fontFamily: 'ui-monospace, monospace' }}>{s.key}</Text>
                        <View className='flex1' style={{ minWidth: 0 }}>
                          <Text className='bold ell' style={{ color: '#fff', display: 'block' }}>{(zh && p.name_zh) || p.name || `#${p.player_id}`}</Text>
                          <Text className='dim small' style={{ display: 'block' }}>
                            {p.dnp ? (zh ? '未出场' : 'DNP') : `${p.pts ?? 0}分 ${p.reb ?? 0}板 ${p.ast ?? 0}助`}
                          </Text>
                        </View>
                      </View>
                      <Text className='blue bold num' style={{ fontSize: '15px' }}>{Number(p.score || 0).toFixed(1)}</Text>
                    </View>
                  )
                })}
              </View>

              <Text className='dim small' style={{ display: 'block', marginTop: '12px', textAlign: 'center' }}>
                {zh ? '此页面为只读历史快照，不会改动当前正在进行的比赛局。' : 'Read-only historical snapshot.'}
              </Text>
            </>
          ) : (
            <View className='card' style={{ padding: '24px 16px', textAlign: 'center' }}>
              <Text className='dim' style={{ display: 'block', marginBottom: '12px' }}>
                {zh ? '记录不可用' : 'Record unavailable'}
              </Text>
              <View className='btn secondary' onClick={() => safeBack('/pages/history/index')}>
                <Text>{zh ? '返回战绩列表' : 'Back to History'}</Text>
              </View>
            </View>
          )}
        </Loader>
      </View>
    </View>
  )
}
