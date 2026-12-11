import { View, Text, Input, Switch, Image } from '@tarojs/components'
import Taro from '@tarojs/taro'
import { useEffect, useState } from 'react'
import { t, setLang } from '../../lib/i18n'
import { useTabPage, go } from '../../lib/hooks'
import {
  AuthSession, loadAuthSession, startGoogleOAuth,
  consumeGoogleOAuthCallback, signInWithEmail, signUpWithEmail, signOutAuth, isSuperAdmin,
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
  const [emailOpen, setEmailOpen] = useState(false)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [authBusy, setAuthBusy] = useState(false)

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

  const handleEmailAuth = async (isSignUp: boolean) => {
    if (authBusy) return
    if (!email.trim() || password.length < 6) {
      Taro.showToast({ title: zh ? '请输入有效邮箱和至少6位密码' : 'Enter valid email & 6+ char password', icon: 'none' })
      return
    }
    setAuthBusy(true)
    try {
      if (isSignUp) {
        const res = await signUpWithEmail(email, password)
        if (res.session) {
          setAuth(res.session)
          setEmailOpen(false)
          Taro.showToast({ title: zh ? '注册并登录成功' : 'Signed up!', icon: 'success' })
        } else if (res.needConfirm) {
          Taro.showToast({ title: zh ? '验证邮件已发送，请查收邮箱后登录' : 'Check email to confirm', icon: 'none', duration: 3500 })
        } else if (res.error) {
          Taro.showToast({ title: res.error, icon: 'none', duration: 3000 })
        }
      } else {
        const res = await signInWithEmail(email, password)
        if (res.session) {
          setAuth(res.session)
          setEmailOpen(false)
          Taro.showToast({ title: zh ? '登录成功' : 'Signed in!', icon: 'success' })
        } else if (res.error) {
          Taro.showToast({ title: res.error, icon: 'none', duration: 3000 })
        }
      }
    } finally {
      setAuthBusy(false)
    }
  }

  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'Local'
  const rawNick = auth?.user?.name || profile.nickname
  const displayName = !zh && rawNick === 'NBA 球迷' ? 'NBA Fan' : rawNick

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
                  ? `${auth.user.provider || 'Auth'} · ${auth.user.email}`
                  : (zh ? '本地访客账号 · 也可直接体验单排选阵' : 'Guest · Solo lineup available')}
              </Text>
            </View>
          </View>
        </View>
      </View>

      {/* Account Binding (Supabase Google OAuth + Email + WeChat MP + iOS Sign in with Apple) */}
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
        {!auth && (
          <View style={{ padding: '8px 0' }}>
            <View className='pr-row' style={{ borderBottom: 'none', padding: '4px 0' }} onClick={() => setEmailOpen(!emailOpen)}>
              <Text className='pr-row-l'>{zh ? '邮箱密码登录 / 注册' : 'Email & Password'}</Text>
              <Text className='blue small'>{emailOpen ? (zh ? '收起 ▲' : 'Hide ▲') : (zh ? '展开 ▼' : 'Open ▼')}</Text>
            </View>
            {emailOpen && (
              <View style={{ marginTop: '8px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                <Input
                  className='pr-input'
                  placeholder={zh ? '邮箱地址' : 'Email'}
                  value={email}
                  onInput={(e) => setEmail(e.detail.value)}
                />
                <Input
                  className='pr-input'
                  password
                  placeholder={zh ? '密码（至少6位）' : 'Password (6+ chars)'}
                  value={password}
                  onInput={(e) => setPassword(e.detail.value)}
                />
                <View className='row' style={{ gap: '8px' }}>
                  <View className='btn sm primary flex1' onClick={() => handleEmailAuth(false)}>
                    <Text>{authBusy ? '...' : (zh ? '邮箱登录' : 'Sign in')}</Text>
                  </View>
                  <View className='btn sm ghost flex1' onClick={() => handleEmailAuth(true)}>
                    <Text>{authBusy ? '...' : (zh ? '新邮箱注册' : 'Sign up')}</Text>
                  </View>
                </View>
              </View>
            )}
          </View>
        )}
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
        <View className='pr-row' onClick={() => Taro.redirectTo({ url: '/pages/matchups/index?tab=history' })}>
          <Text className='pr-row-l'>{zh ? '个人历史战绩与得分记录' : 'My Game History & Scores'}</Text>
          <Text className='blue small'>{zh ? '查看 ›' : 'View ›'}</Text>
        </View>
        <View className='pr-row' onClick={() => Taro.redirectTo({ url: '/pages/matchups/index?tab=friends' })}>
          <Text className='pr-row-l'>{zh ? '我的好友与好友码' : 'Friends & Friend Code'}</Text>
          <Text className='blue small'>{zh ? '管理 ›' : 'Manage ›'}</Text>
        </View>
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
