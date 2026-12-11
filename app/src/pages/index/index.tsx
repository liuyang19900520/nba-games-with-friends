import { View, Text } from '@tarojs/components'
import Taro, { useDidShow, useRouter, useShareAppMessage } from '@tarojs/taro'
import { useState } from 'react'
import { api } from '../../lib/api'
import { getLang } from '../../lib/i18n'
import { useFetch, useTabPage } from '../../lib/hooks'
import { headshotOf } from '../../lib/teams'
import { tableName } from '../../lib/names'
import { loadLineup, loadRoom, LINEUP_SLOTS } from '../../lib/scoring'
import { Img } from '../../components/ui'
import Schedule from '../../components/Schedule'
import BottomNav from '../../components/BottomNav'
import './index.less'

const zh = () => getLang() === 'zh'

export default function Index() {
  useTabPage('schedule')
  const params = useRouter().params as any
  const [saved, setSaved] = useState(() => loadLineup())
  const [room, setRoom] = useState(() => loadRoom())
  const metaQ = useFetch(() => api.meta(), [])
  const season = metaQ.data?.current_season || 2027
  const leadersQ = useFetch(() => api.leaders(season, 2, 'pts', 5), [season])
  const injQ = useFetch(() => api.injuries(), [])

  useDidShow(() => {
    setSaved(loadLineup())
    setRoom(loadRoom())
  })

  useShareAppMessage(() => ({
    title: zh() ? 'NBA 好友选阵 · 每日 5 人薪资帽实时对战' : 'NBA Daily 5 · Pick your lineup & PK friends',
    path: '/pages/index/index',
  }))

  const topScorer = leadersQ.data?.leaders?.[0] || null
  const injTeams: any[] = injQ.data?.teams || []
  const injCount = injTeams.reduce((sum, g) => sum + (g.injuries?.length || 0), 0)
  const pickedCount = LINEUP_SLOTS.filter((s) => saved.slots?.[s.key]).length
  const isLocked = !!saved.locked && pickedCount === 5
  const roomLabel = !room.id && !zh() ? 'Solo Mode' : room.name

  return (
    <View className='page'>
      <View className='home-hero'>
        {/* Compact Brand Header */}
        <View className='home-brand-row'>
          <Text className='home-brand'>NBA <Text className='blue'>{zh() ? '赛况' : 'GAMES'}</Text></Text>
          <View className='home-season-tag'>
            <Text>{season - 1}-{String(season).slice(2)}</Text>
          </View>
        </View>

        {/* Compact Daily-5 Core Loop Strip (Home -> Lineup -> Matchups) */}
        <View
          className='home-play-card card'
          onClick={() => Taro.redirectTo({ url: isLocked ? '/pages/matchups/index' : '/pages/lineup/index' })}
        >
          <View className='flex1'>
            <View className='row' style={{ gap: '6px' }}>
              <View className={'home-dot' + (isLocked ? ' ok' : '')} />
              <Text className='bold' style={{ color: '#fff', fontSize: '13px' }}>
                {isLocked
                  ? (zh() ? '今日 5 人首发已锁定' : 'Starting 5 Locked')
                  : (zh() ? `今日选阵 · ${pickedCount}/5` : `Today's 5 · ${pickedCount}/5`)}
              </Text>
              <Text className='dim small'>· {roomLabel}</Text>
            </View>
          </View>
          <View className={'btn sm ' + (isLocked ? 'secondary' : 'primary')}>
            <Text>{isLocked ? (zh() ? '看战况' : 'Scores') : (zh() ? '去选阵' : 'Pick 5')}</Text>
          </View>
        </View>

        {/* Single Compact Quick-Access Strip (Leaders + Injuries -> Stats tab) */}
        {(topScorer || injCount > 0) && (
          <View className='home-quick-row'>
            {topScorer && (
              <View className='home-quick-pill flex1' onClick={() => Taro.redirectTo({ url: '/pages/standings/index?tab=players' })}>
                <Img src={headshotOf(topScorer.player)} size={22} />
                <Text className='ell' style={{ fontSize: '12px', color: '#F1F5F9', flex: 1 }}>
                  {tableName(topScorer.player)} <Text className='blue bold num'>{topScorer.value}</Text>{zh() ? '分' : ' PPG'}
                </Text>
                <Text className='dim small'>›</Text>
              </View>
            )}
            {injCount > 0 && (
              <View className='home-quick-pill inj' onClick={() => Taro.redirectTo({ url: '/pages/standings/index?tab=injuries' })}>
                <View className='home-inj-dot' />
                <Text style={{ fontSize: '12px', color: '#F1F5F9', whiteSpace: 'nowrap' }}>
                  {zh() ? `伤病 ${injCount}` : `Injuries ${injCount}`}
                </Text>
                <Text className='dim small'>›</Text>
              </View>
            )}
          </View>
        )}
      </View>

      <Schedule initialDate={params.date} />
      <BottomNav active='home' />
    </View>
  )
}

