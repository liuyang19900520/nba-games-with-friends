// D1 Schedule Page (赛程) — Clean local-date schedule view without lineup cards, top scorer, or injury counters.
import { View } from '@tarojs/components'
import { useRouter, useShareAppMessage } from '@tarojs/taro'
import { getLang } from '../../lib/i18n'
import { useTabPage } from '../../lib/hooks'
import Schedule from '../../components/Schedule'
import BottomNav from '../../components/BottomNav'
import './index.less'

const zh = () => getLang() === 'zh'

export default function GamesPage() {
  useTabPage('schedule')
  const params = useRouter().params as any

  useShareAppMessage(() => ({
    title: zh() ? 'MVB&Kings · NBA 每日赛程与实时比分' : 'MVB&Kings · NBA Games & Live Scores',
    path: '/pages/index/index',
  }))

  return (
    <View className='page'>
      <Schedule initialLocalDate={params.localDate} legacyEtDate={params.date} />
      <BottomNav active='games' />
    </View>
  )
}
