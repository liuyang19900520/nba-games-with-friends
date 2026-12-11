import { View, Text, ScrollView } from '@tarojs/components'
import Taro, { useDidShow, useRouter } from '@tarojs/taro'
import { useState } from 'react'
import { api } from '../../lib/api'
import { getLang } from '../../lib/i18n'
import { useFetch, useTabPage, go } from '../../lib/hooks'
import { headshotOf, teamName } from '../../lib/teams'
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

  const topScorers: any[] = leadersQ.data?.leaders || []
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
          <View>
            <Text className='home-brand'>NBA <Text className='blue'>{zh() ? '赛况中心' : 'GAMEDAY'}</Text></Text>
            <Text className='dim small' style={{ display: 'block', marginTop: '2px' }}>
              {zh() ? '实时赛程 · 每日选阵 · 好友对战' : 'Live Schedule · Daily 5 · Friends PK'}
            </Text>
          </View>
          <View className='home-season-tag'>
            <Text>{season - 1}-{String(season).slice(2)}</Text>
          </View>
        </View>

        {/* Core Gameplay Loop Banner (Home -> Lineup -> Matchups) */}
        <View
          className='home-play-card card'
          onClick={() => Taro.redirectTo({ url: isLocked ? '/pages/matchups/index' : '/pages/lineup/index' })}
        >
          <View className='flex1'>
            <View className='row' style={{ gap: '6px' }}>
              <View className={'home-dot' + (isLocked ? ' ok' : '')} />
              <Text className='bold' style={{ color: '#fff', fontSize: '14px' }}>
                {isLocked
                  ? (zh() ? '今日 5 人首发已锁定' : 'Starting 5 Locked')
                  : (zh() ? `今日选阵进度 · ${pickedCount}/5` : `Today's Lineup · ${pickedCount}/5`)}
              </Text>
            </View>
            <Text className='dim small' style={{ display: 'block', marginTop: '3px' }}>
              {isLocked
                ? (zh() ? `${roomLabel} · 查看真实比赛得分与好友 PK` : `${roomLabel} · View live scoring & PK`)
                : (zh() ? `${roomLabel} · 薪资帽内选满 5 人参与赛日计分` : `${roomLabel} · Pick 5 under the salary cap`)}
            </Text>
          </View>
          <View className={'btn sm ' + (isLocked ? 'secondary' : 'primary')}>
            <Text>{isLocked ? (zh() ? '看战况' : 'Scores') : (zh() ? '去选阵' : 'Pick 5')}</Text>
          </View>
        </View>

        {/* League Scoring Leaders Strip */}
        {topScorers.length > 0 && (
          <View className='home-status-card card'>
            <View className='row' style={{ justifyContent: 'space-between', marginBottom: '8px' }}>
              <Text className='bold' style={{ color: '#fff', fontSize: '13px' }}>
                {zh() ? '联盟得分领跑' : 'Scoring Leaders'}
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
                    <Img src={headshotOf(l.player)} size={30} />
                    <View>
                      <Text className='bold' style={{ fontSize: '12px', color: '#fff', display: 'block' }}>{tableName(l.player)}</Text>
                      <Text className='dim small num' style={{ display: 'block' }}>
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
            <View className='row' style={{ gap: '8px' }}>
              <View className='home-inj-dot' />
              <Text className='small' style={{ color: '#F1F5F9', fontSize: '12px' }}>
                {zh() ? `联盟伤病报告 · ${injCount} 名球员` : `Injury Report · ${injCount} players`}
              </Text>
            </View>
            <Text className='blue small bold'>{zh() ? '查看 ›' : 'View ›'}</Text>
          </View>
        )}
      </View>

      <Schedule initialDate={params.date} />
      <BottomNav active='home' />
    </View>
  )
}

