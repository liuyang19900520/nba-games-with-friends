// D4 Single Stat Leaderboard Page (单项榜).
// Preserves cat, season, type, name; explicitly states displayed count (e.g. 前 30 / 已显示 N 人) without claiming full league.
import { View, Text } from '@tarojs/components'
import Taro, { useRouter } from '@tarojs/taro'
import { useEffect } from 'react'
import { api } from '../../lib/api'
import { useLang } from '../../lib/i18n'
import { useFetch } from '../../lib/hooks'
import { seasonLabel } from '../../lib/fmt'
import { seasonTypeLabel } from '../../lib/stats'
import { safeBack } from '../../lib/intent'
import { Loader } from '../../components/ui'
import { LeaderRow } from '../../components/leader'
import '../leaders/index.less'

export default function LeaderList() {
  const lang = useLang()
  const zh = lang === 'zh'
  const { cat = 'pts', season = '2027', type = '2', name = '' } = useRouter().params as any
  const decodedName = decodeURIComponent(name || '') || cat

  useEffect(() => {
    Taro.setNavigationBarTitle({ title: decodedName }).catch(() => {})
  }, [decodedName])

  const q = useFetch(() => api.leaders(+season, +type, cat, 30), [cat, season, type])
  const rows: any[] = q.data?.leaders || []

  return (
    <View className='page'>
      <View className='sub-nav'>
        <View className='sub-back' onClick={() => safeBack('/pages/standings/index?tab=players')}>
          <Text>‹ {zh ? '球员榜' : 'Players'}</Text>
        </View>
        <Text className='sub-title' style={{ textAlign: 'center' }}>{decodedName}</Text>
        <View style={{ width: '44px' }} />
      </View>

      <View style={{ padding: '10px 16px 24px' }}>
        <View className='row' style={{ justifyContent: 'space-between', marginBottom: '10px' }}>
          <Text className='dim small'>
            {seasonLabel(+season)} {seasonTypeLabel(+type)}{q.data?.qualified_min_gp ? ` · GP≥${q.data.qualified_min_gp}` : ''}
          </Text>
          {rows.length > 0 && (
            <Text className='dim small'>
              {zh ? `已显示前 ${rows.length} 人` : `Top ${rows.length} shown`}
            </Text>
          )}
        </View>

        <Loader loading={q.loading && !q.data} error={q.error} onRetry={q.reload} empty={!q.loading && !rows.length}>
          <View className='card' style={{ overflow: 'hidden' }}>
            {rows.map((l, i) => <LeaderRow key={l.player?.id || i} l={l} cat={cat} />)}
          </View>
        </Loader>
      </View>
    </View>
  )
}
