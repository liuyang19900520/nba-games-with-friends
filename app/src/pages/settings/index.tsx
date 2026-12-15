// E4 Account & Settings Page (账号与设置).
// Login & WeChat binding, Language, Timezone, Local-only Reminder pref, Privacy, Support,
// Safe Cache Clear (preserves auth & drafts!), separated Sign Out & Delete Account.
import { View, Text, Switch } from '@tarojs/components'
import Taro, { useDidShow } from '@tarojs/taro'
import { useEffect, useState } from 'react'
import { api, clearApiCache } from '../../lib/api'
import { t, setLang, useLang } from '../../lib/i18n'
import {
  AuthSession, IS_WEAPP, loadAuthSession, signInWithWeChat, signOutAuth,
} from '../../lib/supabaseAuth'
import { cleanupOnSignOut } from '../../lib/sessionStore'
import { openLoginWithIntent, safeBack } from '../../lib/intent'

const PREF_KEY = 'user:profile:v2'

function readPref() {
  try { return Taro.getStorageSync(PREF_KEY) || { notifyTipoff: true } } catch (_) { return { notifyTipoff: true } }
}

function safeTimeZone() {
  try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Shanghai' } catch (_) { return 'Asia/Shanghai' }
}

export default function SettingsPage() {
  const lang = useLang()
  const zh = lang === 'zh'
  const [auth, setAuth] = useState<AuthSession | null>(() => loadAuthSession())
  const [pref, setPref] = useState(() => readPref())
  const [busy, setBusy] = useState(false)

  useDidShow(() => { setAuth(loadAuthSession()) })
  useEffect(() => { Taro.setNavigationBarTitle({ title: zh ? '账号与设置' : 'Account & Settings' }).catch(() => {}) }, [zh])

  const toggleNotify = (val: boolean) => {
    const next = { ...pref, notifyTipoff: val }
    setPref(next)
    try { Taro.setStorageSync(PREF_KEY, next) } catch (_) {}
  }

  const handleLinkWeChat = async () => {
    if (busy) return
    setBusy(true)
    try {
      const res = await signInWithWeChat()
      if (res.session) {
        setAuth(res.session)
        Taro.showToast({ title: res.bound ? (zh ? '已绑定当前微信' : 'WeChat linked') : (zh ? '微信登录成功' : 'Signed in'), icon: 'success' })
      } else if (res.error) {
        Taro.showToast({ title: res.error, icon: 'none', duration: 3000 })
      }
    } finally {
      setBusy(false)
    }
  }

  const handleClearCache = () => {
    Taro.showModal({
      title: zh ? '清除数据缓存' : 'Clear Cache',
      content: zh
        ? '仅清除可重新拉取的赛程与榜单缓存，不会删除你的登录状态、阵容草稿和偏好设置。'
        : 'Clears refetchable API cache only. Your sign-in session and lineup drafts are preserved.',
      confirmText: zh ? '清除' : 'Clear',
      cancelText: zh ? '取消' : 'Cancel',
      success: (r) => {
        if (!r.confirm) return
        clearApiCache()
        Taro.showToast({ title: zh ? '已清除缓存' : 'Cache cleared', icon: 'success' })
      },
    })
  }

  const handleSignOut = () => {
    Taro.showModal({
      title: zh ? '退出登录' : 'Sign Out',
      content: zh ? '退出后将切回访客模式，不影响已同步到云端的历史战绩。' : 'You will return to guest mode. Cloud history stays safe.',
      confirmText: zh ? '退出登录' : 'Sign Out',
      cancelText: zh ? '取消' : 'Cancel',
      success: (r) => {
        if (!r.confirm) return
        signOutAuth()
        cleanupOnSignOut()
        setAuth(null)
        Taro.showToast({ title: zh ? '已退出登录' : 'Signed out', icon: 'none' })
        safeBack('/pages/more/index')
      },
    })
  }

  const handleDeleteAccount = async () => {
    if (!auth || busy) return
    const confirm = await Taro.showModal({
      title: zh ? '永久注销账号？' : 'Permanently Delete Account?',
      content: zh
        ? '注销后将立即清除你的账号、阵容、房间成员及好友记录，且不可恢复。点击取消不做任何改动。'
        : 'Permanently deletes your account, lineups, rooms, and friends. Cannot be undone.',
      confirmText: zh ? '确认注销' : 'Delete',
      confirmColor: '#EF4444',
      cancelText: zh ? '取消' : 'Cancel',
    })
    if (!confirm.confirm) return
    setBusy(true)
    try {
      await api.deleteAccount()
      signOutAuth()
      cleanupOnSignOut()
      setAuth(null)
      Taro.showToast({ title: zh ? '账号已注销' : 'Account deleted', icon: 'success' })
      Taro.redirectTo({ url: '/pages/more/index' })
    } catch (e: any) {
      Taro.showToast({ title: e?.message || (zh ? '注销失败，请稍后重试' : 'Delete failed'), icon: 'none', duration: 3000 })
    } finally {
      setBusy(false)
    }
  }

  const openExternal = (url: string, labelZh: string) => {
    if (!IS_WEAPP && typeof window !== 'undefined') window.open(url, '_blank')
    else Taro.setClipboardData({ data: url }).then(() => Taro.showToast({ title: zh ? `已复制${labelZh}链接` : 'URL copied', icon: 'none' })).catch(() => {})
  }

  return (
    <View className='page'>
      <View className='sub-nav'>
        <View className='sub-back' onClick={() => safeBack('/pages/more/index')}>
          <Text>‹ {zh ? '我的' : 'Me'}</Text>
        </View>
        <Text className='sub-title' style={{ textAlign: 'center' }}>{zh ? '账号与设置' : 'Account & Settings'}</Text>
        <View style={{ width: '44px' }} />
      </View>

      <View style={{ padding: '14px 16px 32px' }}>
        {/* Account & Login Binding */}
        <Text className='dim small bold' style={{ display: 'block', margin: '0 2px 6px' }}>
          {zh ? '登录方式与绑定' : 'Account & Sign-in'}
        </Text>
        <View className='card kv' style={{ marginBottom: '14px' }}>
          {auth ? (
            <>
              <View className='kv-r'>
                <Text className='dim'>{zh ? '当前账号' : 'Signed in as'}</Text>
                <Text className='kv-v'>{auth.user.email || auth.user.name || auth.user.provider}</Text>
              </View>
              {IS_WEAPP && auth.user.provider !== 'wechat_mp' && (
                <View className='kv-r' onClick={handleLinkWeChat}>
                  <Text className='blue bold'>{zh ? '绑定当前微信 ID' : 'Link WeChat ID'}</Text>
                  <Text className='blue'>{busy ? '…' : '›'}</Text>
                </View>
              )}
            </>
          ) : (
            <View
              className='kv-r'
              onClick={() => openLoginWithIntent({
                action: 'generic',
                reasonZh: '登录 MVB&Kings 账号以同步阵容与好友房',
                reasonEn: 'Sign in to MVB&Kings',
                returnUrl: '/pages/settings/index',
              })}
            >
              <Text className='blue bold'>{zh ? '登录 / 注册账号' : 'Sign in / Sign up'}</Text>
              <Text className='blue'>›</Text>
            </View>
          )}
        </View>

        {/* Preferences */}
        <Text className='dim small bold' style={{ display: 'block', margin: '0 2px 6px' }}>
          {zh ? '偏好设置' : 'Preferences'}
        </Text>
        <View className='card kv' style={{ marginBottom: '14px' }}>
          <View className='kv-r' style={{ cursor: 'pointer' }} onClick={() => setLang(zh ? 'en' : 'zh')}>
            <Text>{zh ? '界面语言' : 'Language'}</Text>
            <View className='picker'>{t('lang')}</View>
          </View>
          <View className='kv-r'>
            <Text>{zh ? '显示时区' : 'Time Zone'}</Text>
            <Text className='dim small'>{safeTimeZone()}</Text>
          </View>
          <View className='kv-r'>
            <View className='flex1'>
              <Text style={{ display: 'block' }}>{zh ? '赛前提醒偏好' : 'Tip-off Reminder'}</Text>
              <Text className='dim small'>{zh ? '仅记录本机偏好，暂不发送系统推送' : 'Local preference only (no push)'}</Text>
            </View>
            <Switch checked={Boolean(pref.notifyTipoff)} color='#56D4F0' onChange={(e) => toggleNotify(e.detail.value)} />
          </View>
        </View>

        {/* Privacy, Support, Cache */}
        <Text className='dim small bold' style={{ display: 'block', margin: '0 2px 6px' }}>
          {zh ? '关于与隐私' : 'About & Privacy'}
        </Text>
        <View className='card kv' style={{ marginBottom: '18px' }}>
          <View className='kv-r' style={{ cursor: 'pointer' }} onClick={() => openExternal('https://nba-v2.vercel.app/privacy.html', '隐私政策')}>
            <Text>{zh ? '隐私政策' : 'Privacy Policy'}</Text>
            <Text className='blue small'>›</Text>
          </View>
          <View className='kv-r' style={{ cursor: 'pointer' }} onClick={() => openExternal('https://nba-v2.vercel.app/support.html', '技术支持')}>
            <Text>{zh ? '技术支持' : 'Support'}</Text>
            <Text className='blue small'>›</Text>
          </View>
          <View className='kv-r'>
            <Text>{zh ? '版本与数据来源' : 'Version & Data'}</Text>
            <Text className='dim small'>MVB&Kings v2 · {t('about')}</Text>
          </View>
          <View className='kv-r' style={{ cursor: 'pointer' }} onClick={handleClearCache}>
            <Text>{zh ? '清除数据缓存' : 'Clear Data Cache'}</Text>
            <Text className='dim small'>{zh ? '保留草稿 ›' : 'Keep drafts ›'}</Text>
          </View>
        </View>

        {/* Separated Sign Out & Permanent Account Deletion */}
        {auth && (
          <View style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
            <View className='btn ghost' style={{ width: '100%' }} onClick={handleSignOut}>
              <Text>{zh ? '退出登录' : 'Sign Out'}</Text>
            </View>
            <View className='btn danger' style={{ width: '100%' }} onClick={handleDeleteAccount}>
              <Text>{busy ? '…' : (zh ? '永久注销账号' : 'Delete Account Permanently')}</Text>
            </View>
          </View>
        )}
      </View>
    </View>
  )
}
