// Shared 4-tab bottom navigation for WeChat Mini Program, iOS, and H5.
// Fixed order & labels: Daily 5 (每日 5 人) · Games (赛程) · Stats (数据) · Me (我的).
import { View, Image, Text } from '@tarojs/components'
import Taro from '@tarojs/taro'
import { useLang } from '../lib/i18n'
import { saveStartTabPref } from '../lib/sessionStore'
import ball from '../assets/nav/ball.png'; import ballOn from '../assets/nav/ball-on.png'
import home from '../assets/nav/home.png'; import homeOn from '../assets/nav/home-on.png'
import trophy from '../assets/nav/trophy.png'; import trophyOn from '../assets/nav/trophy-on.png'
import user from '../assets/nav/user.png'; import userOn from '../assets/nav/user-on.png'
import './BottomNav.less'

export type NavKey = 'daily5' | 'games' | 'stats' | 'me'

const ITEMS: { key: NavKey; zh: string; en: string; url: string; icon: [string, string] }[] = [
  { key: 'daily5', zh: '每日 5 人', en: 'Daily 5', url: '/pages/lineup/index', icon: [ball, ballOn] },
  { key: 'games', zh: '赛程', en: 'Games', url: '/pages/index/index', icon: [home, homeOn] },
  { key: 'stats', zh: '数据', en: 'Stats', url: '/pages/standings/index', icon: [trophy, trophyOn] },
  { key: 'me', zh: '我的', en: 'Me', url: '/pages/more/index', icon: [user, userOn] },
]

export default function BottomNav({ active, daily5LiveDot = false }: { active: NavKey; daily5LiveDot?: boolean }) {
  const lang = useLang()
  const isZh = lang === 'zh'
  return (
    <>
      <View className='bn-spacer' />
      <View className='bn' role='tablist'>
        {ITEMS.map((it) => {
          const on = it.key === active
          const label = isZh ? it.zh : it.en
          const showDot = it.key === 'daily5' && !on && daily5LiveDot
          const goTab = () => {
            if (on) {
              Taro.pageScrollTo({ scrollTop: 0, duration: 200 }).catch(() => {})
              return
            }
            if (it.key === 'daily5' || it.key === 'games' || it.key === 'stats') {
              saveStartTabPref(it.key)
            }
            Taro.redirectTo({ url: it.url })
          }
          return (
            <View
              key={it.key}
              className={'bn-i' + (on ? ' on' : '')}
              onClick={goTab}
              role='tab'
              aria-selected={on}
              aria-label={showDot ? `${label}${isZh ? '（玩法进行中）' : ' (live gameplay)'}` : label}
            >
              <View className={'bn-ico-wrap' + (on ? ' on' : '')}>
                <Image src={it.icon[on ? 1 : 0]} className='bn-ico' />
                {showDot && <View className='bn-dot' />}
              </View>
              <Text className={'bn-l' + (on ? ' on' : '')}>{label}</Text>
            </View>
          )
        })}
      </View>
    </>
  )
}
