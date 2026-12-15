// Legacy Matchups redirector (Section 09 backward compatibility).
// Forwards old URLs cleanly via redirectTo (zero duplicate stack):
//   ?invite=CODE   -> /pages/room-join/index?code=CODE (highest priority, never auto-joins)
//   ?tab=history   -> /pages/history/index
//   ?tab=rules     -> /pages/fantasy/index
//   ?tab=friends   -> /pages/lineup/index?focus=board
//   ?tab=my5 / def -> /pages/lineup/index
import { View, Text } from '@tarojs/components'
import Taro, { useRouter } from '@tarojs/taro'
import { useEffect } from 'react'

export default function MatchupsLegacyRedirect() {
  const router = useRouter()

  useEffect(() => {
    const p: any = router?.params || {}
    const invite = String(p.invite || '').trim().replace(/^#/, '')
    if (invite) {
      Taro.redirectTo({ url: `/pages/room-join/index?code=${encodeURIComponent(invite)}` })
      return
    }
    const tab = String(p.tab || '').toLowerCase()
    const roomQs = p.roomId ? `&roomId=${encodeURIComponent(p.roomId)}` : ''
    const dateQs = p.gameDate || p.date ? `&gameDate=${encodeURIComponent(p.gameDate || p.date)}` : ''

    if (tab === 'history') {
      Taro.redirectTo({ url: '/pages/history/index' })
      return
    }
    if (tab === 'rules') {
      Taro.redirectTo({ url: '/pages/fantasy/index' })
      return
    }
    if (tab === 'friends') {
      Taro.redirectTo({ url: `/pages/lineup/index?focus=board${roomQs}${dateQs}` })
      return
    }
    Taro.redirectTo({ url: `/pages/lineup/index?focus=my5${roomQs}${dateQs}` })
  }, [])

  return (
    <View className='page' style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <Text className='dim small'>正在跳转…</Text>
    </View>
  )
}
