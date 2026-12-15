import { View, Text, Input, Switch, Image } from '@tarojs/components'
import Taro, { useDidShow } from '@tarojs/taro'
import { useEffect, useState } from 'react'
import { api } from '../../lib/api'
import { t, setLang } from '../../lib/i18n'
import { useTabPage, go } from '../../lib/hooks'
import {
  AuthSession, IS_WEAPP, isCapacitorIOS, loadAuthSession, startGoogleOAuth, signInWithWeChat, signInWithApple,
  consumeGoogleOAuthCallback, signInWithEmail, signUpWithEmail, signOutAuth, isSuperAdmin, updateLocalAuthUser,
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

function safeTimeZone() {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Shanghai'
  } catch (_) {
    return 'Asia/Shanghai'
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
  const [friendsData, setFriendsData] = useState<any>(null)
  const [friendsLoading, setFriendsLoading] = useState(false)
  const [friendsErr, setFriendsErr] = useState('')
  const [friendCodeInput, setFriendCodeInput] = useState('')
  const [addFriendOpen, setAddFriendOpen] = useState(false)

  const loadFriends = async () => {
    const cur = loadAuthSession()
    if (!cur?.access_token) {
      setFriendsData(null)
      setFriendsErr('')
      return
    }
    setFriendsLoading(true)
    setFriendsErr('')
    try {
      const fr = await api.friends()
      setFriendsData(fr)
    } catch (e: any) {
      setFriendsErr(e?.message || (zh ? '好友列表加载失败' : 'Failed to load friends'))
    } finally {
      setFriendsLoading(false)
    }
  }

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

  useEffect(() => {
    if (auth?.access_token) {
      loadFriends()
    } else {
      setFriendsData(null)
      setFriendsErr('')
    }
  }, [auth?.access_token])

  useDidShow(() => {
    const cur = loadAuthSession()
    setAuth((prev) => (prev?.access_token === cur?.access_token ? prev : cur))
    if (cur?.access_token) loadFriends()
  })

  const handleWeChatAuth = async () => {
    if (authBusy) return
    setAuthBusy(true)
    try {
      const nick = profile.nickname && profile.nickname !== 'NBA 球迷' ? profile.nickname : undefined
      const res = await signInWithWeChat(nick)
      if (res.session) {
        setAuth(res.session)
        setEmailOpen(false)
        Taro.showToast({
          title: res.bound ? (zh ? '已绑定微信 ID' : 'WeChat linked') : (zh ? '微信登录成功' : 'Signed in with WeChat'),
          icon: 'success',
        })
      } else if (res.error) {
        Taro.showToast({ title: res.error, icon: 'none', duration: 3500 })
      }
    } finally {
      setAuthBusy(false)
    }
  }

  const handleRequestFriend = async () => {
    const code = friendCodeInput.trim().replace(/^#/, '')
    if (!code) return
    try {
      const res = await api.requestFriend(code)
      setFriendCodeInput('')
      Taro.showToast({ title: res.auto_accepted ? (zh ? '已互加好友' : 'Friend added') : (zh ? '已发送好友申请' : 'Request sent'), icon: 'success' })
      await loadFriends()
    } catch (e: any) {
      Taro.showToast({ title: e?.message || (zh ? '添加失败' : 'Failed'), icon: 'none' })
    }
  }

  const handleRespondFriend = async (id: number, action: 'accept' | 'decline') => {
    try {
      await api.respondFriend(id, action)
      Taro.showToast({ title: action === 'accept' ? (zh ? '已接受好友' : 'Accepted') : (zh ? '已拒绝' : 'Declined'), icon: 'success' })
      await loadFriends()
    } catch (e: any) {
      Taro.showToast({ title: e?.message || (zh ? '操作失败' : 'Failed'), icon: 'none' })
    }
  }

  const saveName = async () => {
    const clean = nameDraft.trim() || (zh ? 'NBA 球迷' : 'NBA Fan')
    const next = { ...profile, nickname: clean }
    setProfile(next)
    setEditing(false)
    try { Taro.setStorageSync(PROFILE_KEY, next) } catch (_) {}
    if (auth?.access_token) {
      try {
        await api.updateProfile({ nickname: clean })
        const updated = updateLocalAuthUser({ name: clean })
        if (updated) setAuth(updated)
        Taro.showToast({ title: zh ? '昵称已同步' : 'Nickname saved', icon: 'success' })
      } catch (_) {}
    }
  }

  const toggleNotify = (val: boolean) => {
    const next = { ...profile, notifyTipoff: val }
    setProfile(next)
    try { Taro.setStorageSync(PROFILE_KEY, next) } catch (_) {}
  }

  const handleSignOut = () => {
    signOutAuth()
    setAuth(null)
    setFriendsData(null)
    setFriendsErr('')
    Taro.showToast({ title: zh ? '已退出登录' : 'Signed out', icon: 'none' })
  }

  const handleAppleAuth = async () => {
    if (authBusy) return
    setAuthBusy(true)
    try {
      const res = await signInWithApple()
      if (res.session) {
        setAuth(res.session)
        setEmailOpen(false)
        Taro.showToast({ title: zh ? 'Apple 登录成功' : 'Signed in with Apple', icon: 'success' })
      } else if (res.error) {
        Taro.showModal({
          title: zh ? 'Apple 登录未完成' : 'Apple Sign-In Error',
          content: res.error,
          showCancel: false,
          confirmText: zh ? '知道了' : 'OK',
        })
      }
    } finally {
      setAuthBusy(false)
    }
  }

  const handleDeleteAccount = async () => {
    if (!auth || authBusy) return
    const confirm = await Taro.showModal({
      title: zh ? '确认注销账号？' : 'Delete Account?',
      content: zh
        ? '注销后将立即清除你的账号、阵容、房间成员及好友记录，且不可恢复。'
        : 'This will permanently delete your account, lineups, rooms, and friends data. This cannot be undone.',
      confirmText: zh ? '确认注销' : 'Delete',
      confirmColor: '#EF4444',
      cancelText: zh ? '取消' : 'Cancel',
    })
    if (!confirm.confirm) return
    setAuthBusy(true)
    try {
      await api.deleteAccount()
      signOutAuth()
      setAuth(null)
      setFriendsData(null)
      setFriendsErr('')
      Taro.showToast({ title: zh ? '账号已注销' : 'Account deleted', icon: 'success' })
    } catch (e: any) {
      Taro.showToast({ title: e?.message || (zh ? '注销失败，请稍后重试' : 'Failed to delete account'), icon: 'none', duration: 3000 })
    } finally {
      setAuthBusy(false)
    }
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

  const isIOSApp = isCapacitorIOS()
  const tz = safeTimeZone()
  const rawNick = auth?.user?.name || profile.nickname
  const displayName = !zh && rawNick === 'NBA 球迷' ? 'NBA Fan' : rawNick
  const friendsList: any[] = friendsData?.friends || []
  const incomingReqs: any[] = friendsData?.incoming_requests || []
  const outgoingReqs: any[] = friendsData?.outgoing_requests || []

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
                    type={IS_WEAPP ? 'nickname' : 'text'}
                    value={nameDraft}
                    onInput={(e) => setNameDraft(e.detail.value)}
                    onBlur={(e) => { if (e?.detail?.value) setNameDraft(e.detail.value) }}
                    placeholder={zh ? (IS_WEAPP ? '点击获取微信昵称' : '输入昵称') : 'Nickname'}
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
                {auth?.user?.provider === 'wechat_mp'
                  ? (zh ? `微信 ID 已登录${auth.user.email ? ` · ${auth.user.email}` : ''}` : `WeChat ID${auth.user.email ? ` · ${auth.user.email}` : ''}`)
                  : auth?.user?.email
                    ? `${auth.user.provider || 'Auth'} · ${auth.user.email}`
                    : (zh ? '本地访客账号 · 也可直接体验单排选阵' : 'Guest · Solo lineup available')}
              </Text>
            </View>
          </View>
        </View>
      </View>

      {/* Prominent My Friends & Friend Code Card */}
      <View className='pr-section card'>
        <View className='row' style={{ justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
          <View className='row' style={{ alignItems: 'center' }}>
            <Text className='bold' style={{ color: '#fff', fontSize: '14px' }}>
              👥 {zh ? `我的好友 (${friendsList.length})` : `My Friends (${friendsList.length})`}
            </Text>
            {incomingReqs.length > 0 && (
              <Text className='pr-fr-badge'>
                {zh ? `${incomingReqs.length} 条新申请` : `${incomingReqs.length} new`}
              </Text>
            )}
          </View>
          <Text className='blue small' onClick={() => Taro.redirectTo({ url: '/pages/matchups/index?tab=friends' })}>
            {zh ? '好友 PK ›' : 'Friends PK ›'}
          </Text>
        </View>

        {!auth ? (
          <View className='row' style={{ justifyContent: 'space-between', alignItems: 'center', padding: '4px 0' }}>
            <Text className='dim small' style={{ flex: 1, marginRight: '8px' }}>
              {zh ? '登录后查看你的好友码、好友列表并邀约房间 PK' : 'Sign in to view your friend code, friends list & room PK'}
            </Text>
            <View
              className={'btn sm ' + (IS_WEAPP ? 'wechat' : 'primary')}
              onClick={() => (IS_WEAPP ? handleWeChatAuth() : isIOSApp ? handleAppleAuth() : startGoogleOAuth())}
            >
              <Text>{authBusy ? '...' : (zh ? (IS_WEAPP ? '微信登录' : isIOSApp ? 'Apple 登录' : '去登录') : (isIOSApp ? 'Sign in with Apple' : 'Sign in'))}</Text>
            </View>
          </View>
        ) : (
          <View>
            <View className='row' style={{ justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px', gap: '8px' }}>
              <Text
                className='dim small num flex1'
                onClick={() => friendsData?.my_friend_code && Taro.setClipboardData({ data: friendsData.my_friend_code }).then(() => Taro.showToast({ title: zh ? '已复制好友码' : 'Copied', icon: 'none' })).catch(() => {})}
              >
                {friendsData?.my_friend_code
                  ? (zh ? `我的好友码: ${friendsData.my_friend_code} (点按复制)` : `My Code: ${friendsData.my_friend_code} (tap to copy)`)
                  : (friendsLoading ? (zh ? '正在加载好友码...' : 'Loading code...') : (zh ? '我的好友码暂不可用' : 'Friend code unavailable'))}
              </Text>
              <View className='btn sm secondary' onClick={() => setAddFriendOpen(!addFriendOpen)}>
                <Text>{addFriendOpen ? (zh ? '收起' : 'Close') : (zh ? '+ 加好友' : '+ Add')}</Text>
              </View>
            </View>

            {addFriendOpen && (
              <View className='row' style={{ gap: '8px', marginBottom: '8px', marginTop: '6px' }}>
                <Input
                  className='pr-fr-input flex1'
                  placeholder={zh ? '输入对方好友码添加好友' : 'Enter friend code'}
                  value={friendCodeInput}
                  onInput={(e) => setFriendCodeInput(e.detail.value)}
                />
                <View className='btn sm primary' onClick={async () => { await handleRequestFriend(); setAddFriendOpen(false) }}>
                  <Text>{zh ? '发送' : 'Send'}</Text>
                </View>
              </View>
            )}

            {friendsErr ? (
              <View className='row' style={{ justifyContent: 'space-between', padding: '6px 0' }}>
                <Text className='small' style={{ color: '#F87171' }}>{friendsErr}</Text>
                <Text className='blue small' onClick={loadFriends}>{zh ? '重试' : 'Retry'}</Text>
              </View>
            ) : null}

            {incomingReqs.map((req: any) => (
              <View key={req.friendship_id} className='pr-fr-row'>
                <View className='flex1'>
                  <Text className='bold' style={{ color: '#fff', fontSize: '12px' }}>{req.nickname}</Text>
                  <Text className='dim small' style={{ display: 'block' }}>{zh ? '请求添加你为好友' : 'Sent friend request'}</Text>
                </View>
                <View className='row' style={{ gap: '6px' }}>
                  <View className='btn sm primary' onClick={() => handleRespondFriend(req.friendship_id, 'accept')}>
                    <Text>{zh ? '接受' : 'Accept'}</Text>
                  </View>
                  <View className='btn sm ghost' onClick={() => handleRespondFriend(req.friendship_id, 'decline')}>
                    <Text>{zh ? '拒绝' : 'Decline'}</Text>
                  </View>
                </View>
              </View>
            ))}

            {outgoingReqs.map((req: any) => (
              <View key={req.friendship_id} className='pr-fr-row'>
                <Text className='dim small'>{req.nickname} ({req.friend_code})</Text>
                <Text className='dim small'>{zh ? '等待对方确认' : 'Pending'}</Text>
              </View>
            ))}

            {friendsList.length > 0 ? (
              friendsList.map((fr: any) => (
                <View key={fr.friendship_id} className='pr-fr-row'>
                  <Text style={{ color: '#e2e8f0', fontSize: '12px' }}>
                    🤝 {fr.nickname} <Text className='dim small'>({fr.friend_code})</Text>
                  </Text>
                  <Text className='blue small' onClick={() => Taro.redirectTo({ url: '/pages/matchups/index?tab=friends' })}>
                    {zh ? '去 PK ›' : 'PK ›'}
                  </Text>
                </View>
              ))
            ) : (!friendsLoading && !friendsErr && incomingReqs.length === 0 && outgoingReqs.length === 0 ? (
              <Text className='dim small' style={{ display: 'block', padding: '6px 2px 2px' }}>
                {zh ? '暂无好友 · 复制上方好友码发给朋友，或输入对方好友码添加' : 'No friends yet — share your code above or enter a friend code to add.'}
              </Text>
            ) : null)}
          </View>
        )}
      </View>

      {/* Account Binding (H5: Google + Email; WeChat Mini Program: WeChat 1-tap + Email bind) */}
      <View className='pr-section card'>
        <Text className='pr-sec-t'>{zh ? '账号与登录绑定' : 'Account & Sign-in'}</Text>
        {IS_WEAPP ? (
          <>
            <View className='pr-row' onClick={() => (auth?.user?.provider === 'wechat_mp' ? handleSignOut() : handleWeChatAuth())}>
              <Text className='pr-row-l'>{zh ? '微信 ID 登录' : 'WeChat ID'}</Text>
              {auth?.user?.provider === 'wechat_mp' ? (
                <Text className='orange small'>{zh ? '已登录 · 点击退出' : 'Signed in · Sign out'}</Text>
              ) : (
                <View className='btn sm wechat'>
                  <Text>{authBusy ? '...' : (auth ? (zh ? '绑定当前微信 ID' : 'Link WeChat') : (zh ? '微信一键登录' : 'WeChat Sign in'))}</Text>
                </View>
              )}
            </View>
            {auth && auth.user.provider !== 'wechat_mp' && (
              <View className='pr-row' onClick={handleSignOut}>
                <Text className='pr-row-l'>{auth.user.email || (zh ? '邮箱账号' : 'Email Account')}</Text>
                <Text className='orange small'>{zh ? '点击退出登录' : 'Sign out'}</Text>
              </View>
            )}
          </>
        ) : isIOSApp ? (
          <View className='pr-row' onClick={() => (auth ? handleSignOut() : handleAppleAuth())}>
            <Text className='pr-row-l'>{zh ? 'Apple 登录' : 'Sign in with Apple'}</Text>
            {auth ? (
              <Text className='orange small'>{zh ? '已登录 · 点击退出' : 'Signed in · Sign out'}</Text>
            ) : (
              <View className='btn sm primary' style={{ background: '#000', borderColor: '#334155' }}>
                <Text>{authBusy ? '...' : (zh ? '通过 Apple 登录' : 'Sign in with Apple')}</Text>
              </View>
            )}
          </View>
        ) : (
          <View className='pr-row' onClick={() => (auth ? handleSignOut() : startGoogleOAuth())}>
            <Text className='pr-row-l'>Google (Supabase Auth)</Text>
            {auth ? (
              <Text className='orange small'>{zh ? '已登录 · 点击退出' : 'Signed in · Sign out'}</Text>
            ) : (
              <View className='btn sm primary'><Text>{zh ? 'Google 注册 / 登录' : 'Sign in with Google'}</Text></View>
            )}
          </View>
        )}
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
        <Text className='dim small' style={{ display: 'block', paddingTop: '6px' }}>
          {IS_WEAPP
            ? (zh ? '支持微信 ID 一键登录；若已有网页版邮箱账号，可先邮箱登录后再点击「绑定当前微信 ID」实现双端数据互通' : 'Supports 1-tap WeChat ID login; sign in with Email first to link your existing Web account')
            : (zh ? '微信小程序端支持微信 ID 一键登录与邮箱账号绑定互通' : 'WeChat Mini Program supports 1-tap WeChat ID login & account linking')}
        </Text>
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
          <Switch checked={Boolean(profile.notifyTipoff)} color='#56D4F0' onChange={(e) => toggleNotify(e.detail.value)} />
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
        <View
          className='pr-row'
          onClick={() => {
            const url = 'https://nba-v2.vercel.app/privacy.html'
            if (!IS_WEAPP && typeof window !== 'undefined') window.open(url, '_blank')
            else Taro.setClipboardData({ data: url }).then(() => Taro.showToast({ title: zh ? '已复制隐私政策链接' : 'Privacy URL copied', icon: 'none' })).catch(() => {})
          }}
        >
          <Text className='pr-row-l'>{zh ? '隐私政策' : 'Privacy Policy'}</Text>
          <Text className='blue small'>{zh ? '查看 ›' : 'View ›'}</Text>
        </View>
        <View
          className='pr-row'
          onClick={() => {
            const url = 'https://nba-v2.vercel.app/support.html'
            if (!IS_WEAPP && typeof window !== 'undefined') window.open(url, '_blank')
            else Taro.setClipboardData({ data: url }).then(() => Taro.showToast({ title: zh ? '已复制支持页链接' : 'Support URL copied', icon: 'none' })).catch(() => {})
          }}
        >
          <Text className='pr-row-l'>{zh ? '技术支持' : 'Support'}</Text>
          <Text className='blue small'>{zh ? '查看 ›' : 'View ›'}</Text>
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
        {auth && (
          <View className='pr-row' onClick={handleDeleteAccount}>
            <Text className='pr-row-l' style={{ color: '#EF4444' }}>{zh ? '注销账号' : 'Delete Account'}</Text>
            <Text className='small' style={{ color: '#EF4444' }}>{authBusy ? '...' : (zh ? '永久删除 ›' : 'Delete ›')}</Text>
          </View>
        )}
      </View>

      <View className='dim foot'>{t('about')} · v2</View>
      <BottomNav active='profile' />
    </View>
  )
}
