// Legacy Leaders redirector -> Stats (Players tab)
import { View, Text } from '@tarojs/components'
import Taro from '@tarojs/taro'
import { useEffect } from 'react'

export default function LeadersLegacyRedirect() {
  useEffect(() => {
    Taro.redirectTo({ url: '/pages/standings/index?tab=players' })
  }, [])
  return (
    <View className='page' style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <Text className='dim small'>正在跳转…</Text>
    </View>
  )
}
