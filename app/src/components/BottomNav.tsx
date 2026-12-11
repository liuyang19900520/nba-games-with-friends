// Shared bottom navigation for WeChat Mini Program, iOS, and H5.
import { View, Image, Text } from '@tarojs/components'
import Taro from '@tarojs/taro'
import { useLang } from '../lib/i18n'
import home from '../assets/nav/home.png'; import homeOn from '../assets/nav/home-on.png'
import trophy from '../assets/nav/trophy.png'; import trophyOn from '../assets/nav/trophy-on.png'
import ball from '../assets/nav/ball.png'; import ballOn from '../assets/nav/ball-on.png'
import users from '../assets/nav/users.png'; import usersOn from '../assets/nav/users-on.png'
import user from '../assets/nav/user.png'; import userOn from '../assets/nav/user-on.png'
import './BottomNav.less'

export type NavKey = 'home' | 'leagues' | 'lineup' | 'matchups' | 'profile'
const ITEMS: { key: NavKey; zh: string; en: string; url: string; icon: [string, string]; center?: boolean }[] = [
  { key: 'home', zh: '赛程', en: 'Games', url: '/pages/index/index', icon: [home, homeOn] },
  { key: 'leagues', zh: '数据', en: 'Stats', url: '/pages/standings/index', icon: [trophy, trophyOn] },
  { key: 'lineup', zh: '选阵', en: 'Lineup', url: '/pages/lineup/index', icon: [ball, ballOn], center: true },
  { key: 'matchups', zh: '对战', en: 'Matchups', url: '/pages/matchups/index', icon: [users, usersOn] },
  { key: 'profile', zh: '我的', en: 'Profile', url: '/pages/more/index', icon: [user, userOn] },
]

export default function BottomNav({ active }: { active: NavKey }) {
  const lang = useLang()
  const isZh = lang === 'zh'
  return (
    <>
      <View className='bn-spacer' />
      <View className='bn'>
        {ITEMS.map((it) => {
          const on = it.key === active
          const label = isZh ? it.zh : it.en
          const go = () => { if (!on) Taro.redirectTo({ url: it.url }) }
          return (
            <View
              key={it.key}
              className={'bn-i' + (it.center ? ' bn-center' : '') + (on ? ' on' : '')}
              onClick={go}
            >
              <View className={'bn-ico-wrap' + (it.center ? ' center' : '') + (on ? ' on' : '')}>
                <Image src={it.icon[on ? 1 : 0]} className='bn-ico' />
              </View>
              <Text className={'bn-l' + (on ? ' on' : '')}>{label}</Text>
            </View>
          )
        })}
      </View>
    </>
  )
}

