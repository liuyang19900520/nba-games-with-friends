import { View, Text, Input, Switch, Image } from '@tarojs/components'
import Taro from '@tarojs/taro'
import { useEffect, useState } from 'react'
import { t, setLang } from '../../lib/i18n'
import { useTabPage, go } from '../../lib/hooks'
import {
  AuthSession, loadAuthSession, startGoogleOAuth,
  consumeGoogleOAuthCallback, signOutAuth, isSuperAdmin,
} from '../../lib/supabaseAuth'
import BottomNav from '../../components/BottomNav'
import './index.less'

const PROFILE_KEY = 'user:profile:v2'

function readProfile() {
  try {
    return Taro.getStorageSync(PROFILE_KEY) || { nickname: 'NBA 球迷', notifyTipoff: true }
  } catch (_) {
    return { nickname: 'NBA 球迷', notifyTipoff: true }
  }
}

export default function Profile() {
  const lang = useTabPage('more')
  const zh = lang === 'zh'
  const [profile, setProfile] = useState(() => readProfile())
  const [editing, setEditing] = useState(false)
  const [nameDraft, setNameDraft] = useState(profile.nickname)
  const [auth, setAuth] = useState<AuthSession | null>(() => loadAuthSession())

  useEffect(() => {
    consumeGoogleOAuthCallback().then((res) => {
      if (res.session) {
        setAuth(res.session)
        Taro.showToast({ title: zh ? 'Google 登录成功' : 'Signed in with Google', icon: 'success' })
      } else if (res.error) {
        Taro.showToast({ title: res.error, icon: 'none', duration: 3500 })
      }
    })
  }, [])

  const saveName = () => {
    const next = { ...profile, nickname: nameDraft.trim() || (zh ? 'NBA 球迷' : 'NBA Fan') }
    setProfile(next)
    setEditing(false)
    try { Taro.setStorageSync(PROFILE_KEY, next) } catch (_) {}
  }

  const toggleNotify = (val: boolean) => {
    const next = { ...profile, notifyTipoff: val }
    setProfile(next)
    try { Taro.setStorageSync(PROFILE_KEY, next) } catch (_) {}
  }

  const handleSignOut = () => {
    signOutAuth()
    setAuth(null)
    Taro.showToast({ title: zh ? '已退出登录' : 'Signed out', icon: 'none' })
  }

  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'Local'
  const displayName = auth?.user?.name || profile.nickname

  return (
    <View className='page'>
      {/* Personal Account Card */}
      <View className='pr-hero card'>
        <View className='row' style={{ justifyContent: 'space-between', alignItems: 'center' }}>
          <View className='row' style={{ gap: '12px' }}>
            <View className='pr-avatar'>
              {auth?.user?.avatar_url ? (
                <Image src={auth.user.avatar_url} style={{ width: '44px', height: '44px', borderRadius: '50%' }} />
              ) : (
                <Text>👤</Text>
              )}
            </View>
            <View>
              {editing ? (
                <View className='row' style={{ gap: '6px' }}>
                  <Input
                    className='pr-input'
                    value={nameDraft}
                    onInput={(e) => setNameDraft(e.detail.value)}
                    placeholder={zh ? '输入昵称' : 'Nickname'}
                  />
                  <View className='btn sm' onClick={saveName}><Text>{zh ? '保存' : 'Save'}</Text></View>
                </View>
              ) : (
                <View className='row' style={{ gap: '6px' }} onClick={() => { setNameDraft(displayName); setEditing(true) }}>
                  <Text className='bold' style={{ fontSize: '16px', color: '#fff' }}>{displayName}</Text>
                  <Text className='blue small'>✎</Text>
                </View>
              )}
              <Text className='dim small' style={{ display: 'block', marginTop: '3px' }}>
                {auth?.user?.email
                  ? `Google · ${auth.user.email}`
                  : (zh ? '本地访客账号 · 可用 Google 注册/登录测试' : 'Local guest · Sign in with Google')}
              </Text>
            </View>
          </View>
        </View>
      </View>

      {/* Account Binding (Supabase Google OAuth + WeChat MP + iOS Sign in with Apple) */}
      <View className='pr-section card'>
        <Text className='pr-sec-t'>{zh ? '账号与登录绑定' : 'Account & Sign-in'}</Text>
        <View className='pr-row' onClick={() => (auth ? handleSignOut() : startGoogleOAuth())}>
          <Text className='pr-row-l'>Google (Supabase Auth)</Text>
          {auth ? (
            <Text className='orange small'>{zh ? '已登录 · 点击退出' : 'Signed in · Sign out'}</Text>
          ) : (
            <View className='btn sm primary'><Text>{zh ? 'Google 注册 / 登录' : 'Sign in with Google'}</Text></View>
          )}
        </View>
        <View className='pr-row'>
          <Text className='pr-row-l'>{zh ? '微信账号' : 'WeChat'}</Text>
          <Text className='dim small'>{zh ? '待接入小程序 / 微信登录' : 'Not linked'}</Text>
        </View>
        <View className='pr-row'>
          <Text className='pr-row-l'>Apple ID</Text>
          <Text className='dim small'>{zh ? 'iOS 端可用 Sign in with Apple' : 'Available on iOS'}</Text>
        </View>
      </View>

      {isSuperAdmin(auth) && (
        <View className='pr-section card'>
          <Text className='pr-sec-t'>{zh ? '超级管理员后台' : 'Super Admin'}</Text>
          <View className='pr-row' onClick={() => go('/pages/admin/index')}>
            <Text className='pr-row-l'>{zh ? '数据同步状态监控' : 'Data Sync Monitor'}</Text>
            <Text className='blue small'>{zh ? '进入后台 ›' : 'Open ›'}</Text>
          </View>
          <View className='pr-row' onClick={() => go('/pages/fantasy/index')}>
            <Text className='pr-row-l'>{zh ? '积分规则权重设置' : 'Scoring Rules'}</Text>
            <Text className='blue small'>{zh ? '编辑规则 ›' : 'Edit ›'}</Text>
          </View>
        </View>
      )}

      {/* General Preferences */}
      <View className='pr-section card'>
        <Text className='pr-sec-t'>{zh ? '通用设置' : 'Preferences'}</Text>
        <View className='pr-row' onClick={() => setLang(zh ? 'en' : 'zh')}>
          <Text className='pr-row-l'>{zh ? '界面语言' : 'Language'}</Text>
          <View className='picker'>{t('lang')}</View>
        </View>
        <View className='pr-row'>
          <Text className='pr-row-l'>{zh ? '当前时区' : 'Time Zone'}</Text>
          <Text className='dim small'>{tz}</Text>
        </View>
        <View className='pr-row'>
          <Text className='pr-row-l'>{zh ? '赛前开赛提醒' : 'Tip-off Reminders'}</Text>
          <Switch checked={Boolean(profile.notifyTipoff)} color='#6EE2F5' onChange={(e) => toggleNotify(e.detail.value)} />
        </View>
      </View>

      {/* About & Privacy */}
      <View className='pr-section card'>
        <Text className='pr-sec-t'>{zh ? '关于与隐私' : 'About & Privacy'}</Text>
        <View className='pr-row'>
          <Text className='pr-row-l'>{zh ? '版本' : 'Version'}</Text>
          <Text className='dim small'>v2</Text>
        </View>
        <View className='pr-row'>
          <Text className='pr-row-l'>{zh ? '数据模式' : 'Data Source'}</Text>
          <Text className='dim small'>{process.env.TARO_APP_API_MODE === 'mock' ? (zh ? '离线演示' : 'Mock') : (zh ? '实时接口' : 'Live API')}</Text>
        </View>
        <View className='pr-row'>
          <Text className='pr-row-l' style={{ color: '#F87171' }}>{zh ? '清除本地缓存' : 'Clear Local Cache'}</Text>
          <Text
            className='dim small'
            onClick={() => {
              Taro.clearStorageSync()
              Taro.showToast({ title: zh ? '已清除本地缓存' : 'Cache cleared', icon: 'none' })
            }}
          >
            {zh ? '执行 ›' : 'Clear ›'}
          </Text>
        </View>
      </View>

      <View className='dim foot'>{t('about')} · v2</View>
      <BottomNav active='profile' />
    </View>
  )
}
