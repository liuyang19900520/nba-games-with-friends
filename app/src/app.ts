import { PropsWithChildren, useEffect } from 'react'
import Taro, { useLaunch } from '@tarojs/taro'
import { consumeGoogleOAuthCallback } from './lib/supabaseAuth'
import './app.less'

function App({ children }: PropsWithChildren<any>) {
  useLaunch((options) => {
    const inv = options?.query?.invite
    if (inv) {
      try { Taro.setStorageSync('pending:invite:v1', String(inv).trim()) } catch (_) {}
    }
  })

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const cap = (window as any).Capacitor
      if (cap?.isNativePlatform?.() && cap?.Plugins?.StatusBar) {
        try {
          cap.Plugins.StatusBar.setStyle({ style: 'DARK' }).catch?.(() => {})
          cap.Plugins.StatusBar.setOverlaysWebView({ overlay: true }).catch?.(() => {})
        } catch (_) {}
      }
      const searchParams = new URLSearchParams(window.location.search)
      const hashQuery = window.location.hash.includes('?') ? window.location.hash.split('?')[1] : ''
      const hashParams = new URLSearchParams(hashQuery)
      const inv = searchParams.get('invite') || hashParams.get('invite')
      if (inv) {
        try { Taro.setStorageSync('pending:invite:v1', inv.trim()) } catch (_) {}
      }
    }
    consumeGoogleOAuthCallback().then((res) => {
      if (res.session) {
        Taro.showToast({ title: 'Google 登录成功', icon: 'success' })
        let hasInvite = false
        try { hasInvite = !!Taro.getStorageSync('pending:invite:v1') } catch (_) {}
        Taro.redirectTo({ url: hasInvite ? '/pages/matchups/index' : '/pages/more/index' })
      } else if (res.error) {
        Taro.showToast({ title: res.error, icon: 'none', duration: 3500 })
      }
    })
  }, [])
  return children
}
export default App
