// E1 Me (我的) — Clean, focused personal hub.
// Identity & Login -> My History -> Friends (+ pending badge) -> Account & Settings -> Admin (role-gated).
// Removed full inline friends list, all inline auth forms, and room management per Section 01 & 07.
import { View, Text, Input, Image } from '@tarojs/components'
import Taro, { useDidShow } from '@tarojs/taro'
import { useEffect, useState } from 'react'
import { api } from '../../lib/api'
import { t } from '../../lib/i18n'
import { useTabPage, go } from '../../lib/hooks'
import {
  AuthSession, IS_WEAPP, loadAuthSession, isSuperAdmin, subscribeAuthSession, updateLocalAuthUser,
} from '../../lib/supabaseAuth'
import { openLoginWithIntent } from '../../lib/intent'
import BottomNav from '../../components/BottomNav'
import './index.less'

const PROFILE_KEY = 'user:profile:v2'

function readLocalNick() {
  try { return Taro.getStorageSync(PROFILE_KEY)?.nickname || 'NBA 球迷' } catch (_) { return 'NBA 球迷' }
}

export default function MePage() {
  const lang = useTabPage('more')
  const zh = lang === 'zh'
  const [auth, setAuth] = useState<AuthSession | null>(() => loadAuthSession())
  const [localNick, setLocalNick] = useState(() => readLocalNick())
  const [editing, setEditing] = useState(false)
  const [nameDraft, setNameDraft] = useState('')
  const [savingNick, setSavingNick] = useState(false)
  const [pendingFriendCount, setPendingFriendCount] = useState(0)
  const [friendsCount, setFriendsCount] = useState(0)

  const refreshCounts = async (cur = loadAuthSession()) => {
    if (!cur?.access_token) {
      setPendingFriendCount(0)
      setFriendsCount(0)
      return
    }
    try {
      const fr = await api.friends()
      setPendingFriendCount((fr?.incoming_requests || []).length)
      setFriendsCount((fr?.friends || []).length)
    } catch (_) {}
  }

  useEffect(() => subscribeAuthSession((next) => {
    setAuth((prev) => (prev?.access_token === next?.access_token && prev?.user?.id === next?.user?.id ? prev : next))
  }), [])
  useEffect(() => { refreshCounts(auth) }, [auth?.user?.id])
  useDidShow(() => {
    const next = loadAuthSession()
    setAuth((prev) => (prev?.access_token === next?.access_token ? prev : next))
    refreshCounts(next)
  })

  const rawNick = auth?.user?.name || localNick
  const displayName = !zh && rawNick === 'NBA 球迷' ? 'NBA Fan' : rawNick

  const handleSaveNickname = async () => {
    if (savingNick) return
    const clean = nameDraft.trim()
    if (!clean) {
      setEditing(false)
      return
    }
    if (auth?.access_token) {
      setSavingNick(true)
      try {
        await api.updateProfile({ nickname: clean })
        const updated = updateLocalAuthUser({ name: clean })
        if (updated) setAuth(updated)
        setLocalNick(clean)
        try {
          const prev = Taro.getStorageSync(PROFILE_KEY) || {}
          Taro.setStorageSync(PROFILE_KEY, { ...prev, nickname: clean })
        } catch (_) {}
        setEditing(false)
        Taro.showToast({ title: zh ? '昵称已同步' : 'Nickname updated', icon: 'success' })
      } catch (e: any) {
        Taro.showToast({ title: e?.message || (zh ? '云端同步失败，未修改' : 'Failed to sync nickname'), icon: 'none' })
      } finally {
        setSavingNick(false)
      }
    } else {
      setLocalNick(clean)
      try {
        const prev = Taro.getStorageSync(PROFILE_KEY) || {}
        Taro.setStorageSync(PROFILE_KEY, { ...prev, nickname: clean })
      } catch (_) {}
      setEditing(false)
      Taro.showToast({ title: zh ? '已保存到本机' : 'Saved locally', icon: 'none' })
    }
  }

  const requireLoginThen = (destUrl: string, action: 'history' | 'friends', reasonZh: string, reasonEn: string) => {
    if (auth?.access_token) {
      go(destUrl)
      return
    }
    Taro.showModal({
      title: zh ? '需要登录' : 'Sign In Required',
      content: zh ? `${reasonZh}。取消后仍留在当前页面。` : `${reasonEn}.`,
      confirmText: zh ? '去登录' : 'Sign In',
      cancelText: zh ? '取消' : 'Cancel',
      success: (r) => {
        if (r.confirm) {
          openLoginWithIntent({ action, reasonZh, reasonEn, returnUrl: destUrl })
        }
      },
    })
  }

  return (
    <View className='page'>
      <View style={{ padding: '14px 16px 20px' }}>
        {/* Identity Card */}
        <View className='card' style={{ padding: '16px', marginBottom: '12px' }}>
          <View className='row' style={{ gap: '12px', alignItems: 'center' }}>
            <View className='pr-avatar'>
              {auth?.user?.avatar_url ? (
                <Image src={auth.user.avatar_url} style={{ width: '48px', height: '48px', borderRadius: '50%' }} />
              ) : (
                <Text style={{ fontSize: '22px' }}>👤</Text>
              )}
            </View>
            <View className='flex1' style={{ minWidth: 0 }}>
              {editing ? (
                <View className='row' style={{ gap: '6px' }}>
                  <Input
                    className='pr-input flex1'
                    type={IS_WEAPP ? 'nickname' : 'text'}
                    value={nameDraft}
                    onInput={(e) => setNameDraft(e.detail.value)}
                    placeholder={zh ? '输入昵称' : 'Nickname'}
                  />
                  <View className='btn sm primary' onClick={handleSaveNickname}>
                    <Text>{savingNick ? '…' : (zh ? '保存' : 'Save')}</Text>
                  </View>
                </View>
              ) : (
                <View className='row' style={{ gap: '6px', cursor: 'pointer' }} onClick={() => { setNameDraft(displayName); setEditing(true) }}>
                  <Text className='bold ell' style={{ fontSize: '18px', color: '#fff' }}>{displayName}</Text>
                  <Text className='blue small'>✎</Text>
                </View>
              )}
              <Text className='dim small ell' style={{ display: 'block', marginTop: '3px' }}>
                {auth
                  ? (auth.user.email || (auth.user.provider === 'wechat_mp' ? (zh ? '微信账号已登录' : 'WeChat signed in') : (zh ? '已登录' : 'Signed in')))
                  : (zh ? '访客模式 · 登录后同步战绩与好友房' : 'Guest · Sign in to sync history & rooms')}
              </Text>
            </View>
          </View>

          {!auth && (
            <View
              className='btn lg primary'
              style={{ width: '100%', marginTop: '14px' }}
              onClick={() => openLoginWithIntent({
                action: 'generic',
                reasonZh: '登录 MVB&Kings 账号以参与好友房并记录战绩',
                reasonEn: 'Sign in to join friend rooms and track history',
                returnUrl: '/pages/more/index',
              })}
            >
              <Text>{zh ? '登录 / 注册' : 'Sign In / Sign Up'}</Text>
            </View>
          )}
        </View>

        {/* Primary Entries: History, Friends, Account & Settings */}
        <View className='card kv' style={{ marginBottom: '12px' }}>
          <View
            className='kv-r'
            style={{ cursor: 'pointer' }}
            onClick={() => requireLoginThen(
              '/pages/history/index',
              'history',
              '登录后可查看你的个人历史战绩与赛后复盘',
              'Sign in to view your personal game history',
            )}
          >
            <View>
              <Text className='bold' style={{ color: '#fff', fontSize: '15px' }}>{zh ? '我的战绩' : 'My History'}</Text>
              <Text className='dim small' style={{ display: 'block' }}>{zh ? '历次锁阵得分、排名与复盘' : 'Past scores, ranks & snapshots'}</Text>
            </View>
            <Text className='blue'>›</Text>
          </View>

          <View
            className='kv-r'
            style={{ cursor: 'pointer' }}
            onClick={() => requireLoginThen(
              '/pages/friends/index',
              'friends',
              '登录后可查看好友码、处理申请并邀约一起玩',
              'Sign in to manage friends and friend codes',
            )}
          >
            <View className='flex1'>
              <View className='row' style={{ gap: '8px' }}>
                <Text className='bold' style={{ color: '#fff', fontSize: '15px' }}>{zh ? '好友' : 'Friends'}</Text>
                {pendingFriendCount > 0 && (
                  <Text className='pr-fr-badge'>{zh ? `${pendingFriendCount} 条申请` : `${pendingFriendCount} new`}</Text>
                )}
              </View>
              <Text className='dim small' style={{ display: 'block' }}>
                {auth ? (zh ? `已添加 ${friendsCount} 位好友 · 好友码与申请` : `${friendsCount} friends · code & requests`) : (zh ? '好友码、申请与邀约一起玩' : 'Friend codes & invites')}
              </Text>
            </View>
            <Text className='blue'>›</Text>
          </View>

          <View className='kv-r' style={{ cursor: 'pointer' }} onClick={() => go('/pages/settings/index')}>
            <View>
              <Text className='bold' style={{ color: '#fff', fontSize: '15px' }}>{zh ? '账号与设置' : 'Account & Settings'}</Text>
              <Text className='dim small' style={{ display: 'block' }}>{zh ? '登录绑定、语言、隐私、缓存与注销' : 'Sign-in, language, privacy & cache'}</Text>
            </View>
            <Text className='blue'>›</Text>
          </View>
        </View>

        {/* Local Simulator Tool */}
        <View className='card kv' style={{ marginBottom: '12px' }}>
          <View className='kv-r' style={{ cursor: 'pointer' }} onClick={() => go('/pages/fantasy/index')}>
            <View>
              <Text style={{ color: '#fff', fontSize: '14px', fontWeight: 600 }}>{zh ? '本机计分试算' : 'Local Score Simulator'}</Text>
              <Text className='dim small' style={{ display: 'block' }}>{zh ? '自定义权重试算单场得分（不影响正式房间）' : 'Try custom weights locally'}</Text>
            </View>
            <Text className='dim'>›</Text>
          </View>
        </View>

        {/* Role-gated Super Admin Entry (hidden from non-admins) */}
        {isSuperAdmin(auth) && (
          <View className='card kv' style={{ marginBottom: '12px' }}>
            <View className='kv-r' style={{ cursor: 'pointer' }} onClick={() => go('/pages/admin/index')}>
              <View>
                <Text className='bold' style={{ color: '#56D4F0', fontSize: '14px' }}>{zh ? '管理员工具' : 'Admin Tools'}</Text>
                <Text className='dim small' style={{ display: 'block' }}>{zh ? '数据同步状态监控与手动触发' : 'Sync monitor & triggers'}</Text>
              </View>
              <Text className='blue'>›</Text>
            </View>
          </View>
        )}

        <Text className='dim small' style={{ display: 'block', textAlign: 'center', marginTop: '14px' }}>
          MVB&Kings · {t('about')}
        </Text>
      </View>

      <BottomNav active='me' />
    </View>
  )
}
