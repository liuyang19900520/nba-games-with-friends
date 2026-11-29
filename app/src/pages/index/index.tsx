import { View, Text, ScrollView } from '@tarojs/components'
import Taro, { useRouter } from '@tarojs/taro'
import { api } from '../../lib/api'
import { getLang } from '../../lib/i18n'
import { useFetch, useTabPage, go } from '../../lib/hooks'
import { headshotOf, teamName } from '../../lib/teams'
import { tableName } from '../../lib/names'
import { Img } from '../../components/ui'
import Schedule from '../../components/Schedule'
import BottomNav from '../../components/BottomNav'
import './index.less'

const zh = () => getLang() === 'zh'

export default function Index() {
  useTabPage('schedule')
  const params = useRouter().params as any
  const metaQ = useFetch(() => api.meta(), [])
  const season = metaQ.data?.current_season || 2027
  const leadersQ = useFetch(() => api.leaders(season, 2, 'pts', 5), [season])
  const injQ = useFetch(() => api.injuries(), [])

  const topScorers: any[] = leadersQ.data?.leaders || []
  const injTeams: any[] = injQ.data?.teams || []
  const injCount = injTeams.reduce((sum, g) => sum + (g.injuries?.length || 0), 0)

  return (
    <View className='page'>
      {/* NBA Match Center Header */}
      <View className='home-hero'>
        <View className='home-brand-row'>
          <View>
            <Text className='home-brand'>NBA <Text className='blue'>{zh() ? '赛况中心' : 'GAMEDAY'}</Text></Text>
            <Text className='dim small' style={{ display: 'block' }}>
              {season - 1}-{String(season).slice(2)} {zh() ? '实时赛程 · 伤病速递 · 联盟领跑' : 'Schedule · Injuries · League Leaders'}
            </Text>
          </View>
          <View className='home-room-chip' onClick={() => Taro.redirectTo({ url: '/pages/standings/index' })}>
            <Text>{zh() ? '数据榜 ›' : 'Leagues ›'}</Text>
          </View>
        </View>

        {/* League Scoring Leaders Strip */}
        {topScorers.length > 0 && (
          <View className='home-status-card card' style={{ marginBottom: '8px' }}>
            <View className='row' style={{ justifyContent: 'space-between', marginBottom: '6px' }}>
              <Text className='bold' style={{ color: '#fff', fontSize: '12px' }}>
                🔥 {zh() ? '联盟得分领跑' : 'Scoring Leaders'}
              </Text>
              <Text className='blue small' onClick={() => Taro.redirectTo({ url: '/pages/standings/index' })}>
                {zh() ? '完整榜单 ›' : 'All Stats ›'}
              </Text>
            </View>
            <ScrollView scrollX className='home-leaders-scroll'>
              <View className='row' style={{ gap: '8px' }}>
                {topScorers.map((l: any) => (
                  <View
                    key={l.player?.id}
                    className='home-leader-pill'
                    onClick={() => l.player?.id && go(`/pages/player/index?id=${l.player.id}`)}
                  >
                    <Img src={headshotOf(l.player)} size={28} />
                    <View>
                      <Text className='bold' style={{ fontSize: '11px', color: '#fff', display: 'block' }}>{tableName(l.player)}</Text>
                      <Text className='dim' style={{ fontSize: '10px', display: 'block' }}>
                        {teamName(l.team)} · <Text className='blue bold'>{l.value}</Text>{zh() ? '分' : ' PPG'}
                      </Text>
                    </View>
                  </View>
                ))}
              </View>
            </ScrollView>
          </View>
        )}

        {/* Compact Injury Alert Bar -> Leagues Injuries */}
        {injCount > 0 && (
          <View
            className='home-inj-bar card row'
            style={{ justifyContent: 'space-between' }}
            onClick={() => Taro.redirectTo({ url: '/pages/standings/index?tab=injuries' })}
          >
            <Text className='small' style={{ color: '#fff' }}>
              🚑 {zh() ? `联盟伤病报告：当前 ${injCount} 名球员有伤病状态` : `Injury Report: ${injCount} players listed`}
            </Text>
            <Text className='blue small bold'>{zh() ? '查看 ›' : 'View ›'}</Text>
          </View>
        )}
      </View>

      <Schedule initialDate={params.date} />
      <BottomNav active='home' />
    </View>
  )
}
