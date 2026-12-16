import { PropsWithChildren, useEffect } from 'react'
import Taro, { useDidShow, useLaunch } from '@tarojs/taro'
import { consumeGoogleOAuthCallback, ensureFreshAuthSession } from './lib/supabaseAuth'
import { loadMeta } from './lib/meta'
import { consumeReturnIntent, peekReturnIntent, saveReturnIntent } from './lib/intent'
import { loadStartTabPref } from './lib/sessionStore'
import { bindWeappUpdateManager, ensureWeappCloudInit } from './lib/weappCloud'
import './app.less'

let coldStartHandled = false

function extractInviteFromUrl(): string {
  if (typeof window === 'undefined') return ''
  try {
    const searchParams = new URLSearchParams(window.location.search)
    const hash = window.location.hash || ''
    const hashQuery = hash.includes('?') ? hash.split('?')[1] : ''
    const hashParams = new URLSearchParams(hashQuery)
    return (searchParams.get('invite') || hashParams.get('invite') || '').trim().replace(/^#/, '')
  } catch (_) {
    return ''
  }
}

function isDefaultEntryHash(): boolean {
  if (typeof window === 'undefined') return true
  const hash = (window.location.hash || '').replace(/^#/, '')
  const path = hash.split('?')[0]
  return !path || path === '/' || path === '/pages/lineup/index'
}

function App({ children }: PropsWithChildren<any>) {
  useLaunch((options) => {
    ensureWeappCloudInit()
    bindWeappUpdateManager()
    loadMeta(true)
    const inv = String(options?.query?.invite || '').trim().replace(/^#/, '')
    if (inv) {
      coldStartHandled = true
      Taro.redirectTo({ url: `/pages/room-join/index?code=${encodeURIComponent(inv)}` })
      return
    }
    // Cold start preference: if user prefers Games or Stats and opened default entry with no explicit query/intent
    const path = String(options?.path || '').replace(/^\/+/, '')
    const hasQuery = options?.query && Object.keys(options.query).length > 0
    if (!coldStartHandled && (!path || path === 'pages/lineup/index') && !hasQuery && !peekReturnIntent()) {
      coldStartHandled = true
      const pref = loadStartTabPref()
      if (pref === 'games') {
        Taro.redirectTo({ url: '/pages/index/index' })
      } else if (pref === 'stats') {
        Taro.redirectTo({ url: '/pages/standings/index' })
      }
    }
  })

  useDidShow(() => {
    // Refresh authoritative /meta.today_et and keep Supabase token fresh when returning to foreground
    loadMeta(true)
    ensureFreshAuthSession(false).catch(() => {})
  })

  useEffect(() => {
    loadMeta(false)
    ensureFreshAuthSession(false).catch(() => {})
    if (typeof window !== 'undefined') {
      const cap = (window as any).Capacitor
      if (cap?.isNativePlatform?.() && cap?.Plugins?.StatusBar) {
        try {
          cap.Plugins.StatusBar.setStyle({ style: 'DARK' }).catch?.(() => {})
          cap.Plugins.StatusBar.setOverlaysWebView({ overlay: true }).catch?.(() => {})
        } catch (_) {}
      }

      // Handle H5 invite link on any entry (?invite=CODE or #/...?invite=CODE) -> always go to Confirmation Page C3 (never auto-join!)
      const inv = extractInviteFromUrl()
      const hashPath = (window.location.hash || '').split('?')[0]
      if (inv && !hashPath.includes('/pages/room-join/index')) {
        coldStartHandled = true
        const cleanUrl = `/pages/room-join/index?code=${encodeURIComponent(inv)}`
        saveReturnIntent({
          action: 'join_room',
          inviteCode: inv,
          reasonZh: `登录后确认加入房间 #${inv}`,
          reasonEn: `Sign in to confirm joining room #${inv}`,
          returnUrl: cleanUrl,
        })
        // Clean query param so refresh doesn't replay invite
        try {
          if (window.location.search.includes('invite=')) {
            window.history.replaceState(null, '', window.location.pathname + '#/pages/room-join/index?code=' + encodeURIComponent(inv))
          }
        } catch (_) {}
        Taro.redirectTo({ url: cleanUrl })
        return
      }
    }

    consumeGoogleOAuthCallback().then((res) => {
      if (res.session) {
        Taro.showToast({ title: '登录成功', icon: 'success' })
        const intent = consumeReturnIntent()
        if (intent?.returnUrl) {
          Taro.redirectTo({ url: intent.returnUrl })
        } else {
          Taro.redirectTo({ url: '/pages/lineup/index' })
        }
      } else if (res.error) {
        Taro.showToast({ title: res.error, icon: 'none', duration: 3500 })
      } else if (!coldStartHandled && isDefaultEntryHash() && !peekReturnIntent()) {
        coldStartHandled = true
        const pref = loadStartTabPref()
        if (pref === 'games') {
          Taro.redirectTo({ url: '/pages/index/index' })
        } else if (pref === 'stats') {
          Taro.redirectTo({ url: '/pages/standings/index' })
        }
      }
    })
  }, [])

  return children
}

export default App
