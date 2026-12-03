import { PropsWithChildren, useEffect } from 'react'
import Taro from '@tarojs/taro'
import { consumeGoogleOAuthCallback } from './lib/supabaseAuth'
import './app.less'

function App({ children }: PropsWithChildren<any>) {
  useEffect(() => {
    consumeGoogleOAuthCallback().then((res) => {
      if (res.session) {
        Taro.showToast({ title: 'Google 登录成功', icon: 'success' })
        Taro.redirectTo({ url: '/pages/more/index' })
      } else if (res.error) {
        Taro.showToast({ title: res.error, icon: 'none', duration: 3500 })
      }
    })
  }, [])
  return children
}
export default App
