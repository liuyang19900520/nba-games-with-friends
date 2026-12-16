// C6 Friends Management Page (reached from Me -> 好友).
// Own friend code + copy, Add friend by friend code ("输入好友码，发送申请"),
// Incoming requests (Accept/Decline in-place), Accepted friends with "一起玩" flow, Outgoing requests.
import { View, Text, Input } from '@tarojs/components'
import Taro, { useDidShow } from '@tarojs/taro'
import { useEffect, useState } from 'react'
import { api } from '../../lib/api'
import { useLang } from '../../lib/i18n'
import { go } from '../../lib/hooks'
import { loadAuthSession, subscribeAuthSession } from '../../lib/supabaseAuth'
import { openLoginWithIntent, safeBack, saveFriendPlayContext } from '../../lib/intent'
import { Loader } from '../../components/ui'

export default function FriendsPage() {
  const lang = useLang()
  const zh = lang === 'zh'
  const [auth, setAuth] = useState(() => loadAuthSession())
  const [data, setData] = useState<any>(null)
  const [groups, setGroups] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [err, setErr] = useState('')
  const [codeInput, setCodeInput] = useState('')
  const [busy, setBusy] = useState(false)
  const [playTarget, setPlayTarget] = useState<any>(null)

  useEffect(() => subscribeAuthSession((next) => {
    setAuth((prev) => (prev?.access_token === next?.access_token && prev?.user?.id === next?.user?.id ? prev : next))
  }), [])

  const load = async (curAuth = loadAuthSession()) => {
    if (!curAuth?.access_token) {
      setLoading(false)
      setData(null)
      setErr('')
      return
    }
    setLoading(true)
    setErr('')
    try {
      const [fr, me] = await Promise.all([api.friends(), api.me().catch(() => ({ groups: [] }))])
      setData(fr)
      setGroups(me?.groups || [])
    } catch (e: any) {
      if (e?.status === 401) {
        setAuth(null)
        setData(null)
        setErr('')
      } else {
        setErr(e?.message || (zh ? '好友列表加载失败' : 'Failed to load friends'))
      }
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { load(auth) }, [auth?.user?.id])
  useDidShow(() => {
    const next = loadAuthSession()
    setAuth(next)
    if (next?.access_token) load(next)
  })
  useEffect(() => { Taro.setNavigationBarTitle({ title: zh ? '好友' : 'Friends' }).catch(() => {}) }, [zh])

  const handleSendRequest = async () => {
    const clean = codeInput.trim().replace(/^#/, '').toUpperCase()
    if (!clean || busy) return
    setBusy(true)
    try {
      const res = await api.requestFriend(clean)
      setCodeInput('')
      Taro.showToast({
        title: res?.auto_accepted ? (zh ? '已互加好友' : 'Friend added') : (zh ? '已发送好友申请' : 'Request sent'),
        icon: 'success',
      })
      await load()
    } catch (e: any) {
      Taro.showToast({ title: e?.message || (zh ? '添加失败' : 'Failed'), icon: 'none' })
    } finally {
      setBusy(false)
    }
  }

  const handleRespond = async (id: number, action: 'accept' | 'decline') => {
    try {
      await api.respondFriend(id, action)
      Taro.showToast({ title: action === 'accept' ? (zh ? '已接受好友' : 'Accepted') : (zh ? '已拒绝' : 'Declined'), icon: 'success' })
      await load()
    } catch (e: any) {
      Taro.showToast({ title: e?.message || (zh ? '操作失败' : 'Failed'), icon: 'none' })
    }
  }

  const ownedRooms = groups.filter((g) => g.role === 'owner')

  const handleDirectInviteFromFriends = (g: any) => {
    if (!playTarget) return
    const target = playTarget
    setPlayTarget(null)
    Taro.showModal({
      title: zh ? '直接添加进房' : 'Add to Room',
      content: zh
        ? `把 ${target.nickname} 加入「${g.name}」？对方将直接成为成员。`
        : `Add ${target.nickname} to "${g.name}"? They will join immediately.`,
      confirmText: zh ? '确认添加' : 'Add',
      cancelText: zh ? '取消' : 'Cancel',
      success: async (r) => {
        if (!r.confirm) return
        try {
          await api.inviteFriendToGroup(g.id, target.user_id)
          Taro.showToast({ title: zh ? `已将 ${target.nickname} 加入「${g.name}」` : `Added to ${g.name}`, icon: 'success' })
        } catch (e: any) {
          Taro.showToast({ title: e?.message || (zh ? '添加失败' : 'Failed'), icon: 'none' })
        }
      },
    })
  }

  const friendsList: any[] = data?.friends || []
  const incoming: any[] = data?.incoming_requests || []
  const outgoing: any[] = data?.outgoing_requests || []

  return (
    <View className='page'>
      <View className='sub-nav'>
        <View className='sub-back' onClick={() => safeBack('/pages/more/index')}>
          <Text>‹ {zh ? '我的' : 'Me'}</Text>
        </View>
        <Text className='sub-title' style={{ textAlign: 'center' }}>{zh ? '好友' : 'Friends'}</Text>
        <View style={{ width: '44px' }} />
      </View>

      <View style={{ padding: '14px 16px 32px' }}>
        {!auth?.access_token ? (
          <View className='card' style={{ padding: '22px 16px', textAlign: 'center' }}>
            <Text className='bold' style={{ fontSize: '16px', color: '#fff', display: 'block' }}>
              {zh ? '登录后管理好友与好友码' : 'Sign in to manage friends'}
            </Text>
            <Text className='dim small' style={{ display: 'block', margin: '8px 0 16px' }}>
              {zh ? '好友码用于建立长期好友关系，方便后续一键邀约房间 PK。' : 'Friend codes connect your long-term friends across rooms.'}
            </Text>
            <View
              className='btn primary'
              onClick={() => openLoginWithIntent({
                action: 'friends',
                reasonZh: '登录后查看我的好友码和好友列表',
                reasonEn: 'Sign in to view your friends',
                returnUrl: '/pages/friends/index',
              })}
            >
              <Text>{zh ? '去登录' : 'Sign In'}</Text>
            </View>
          </View>
        ) : (
          <Loader loading={loading && !data} error={err} onRetry={() => load()}>
            {/* My Friend Code */}
            <View className='card' style={{ padding: '14px 16px', marginBottom: '12px' }}>
              <View className='row' style={{ justifyContent: 'space-between', alignItems: 'center' }}>
                <View>
                  <Text className='dim small' style={{ display: 'block' }}>{zh ? '我的好友码（用于加好友，非房间码）' : 'My Friend Code'}</Text>
                  <Text className='bold num blue' style={{ fontSize: '20px', letterSpacing: '1.5px', display: 'block', marginTop: '3px' }}>
                    {data?.my_friend_code || '—'}
                  </Text>
                </View>
                <View
                  className='btn sm secondary'
                  onClick={() => data?.my_friend_code && Taro.setClipboardData({ data: data.my_friend_code }).then(() => Taro.showToast({ title: zh ? '已复制好友码' : 'Copied', icon: 'none' })).catch(() => {})}
                >
                  <Text>{zh ? '复制' : 'Copy'}</Text>
                </View>
              </View>
            </View>

            {/* Add Friend Input */}
            <View className='card' style={{ padding: '12px 14px', marginBottom: '14px' }}>
              <Text className='dim small' style={{ display: 'block', marginBottom: '8px' }}>
                {zh ? '添加好友' : 'Add Friend'}
              </Text>
              <View className='row' style={{ gap: '8px' }}>
                <Input
                  className='flex1'
                  style={{ height: '40px', padding: '0 12px', borderRadius: '9px', background: '#090D16', border: '1px solid rgba(255,255,255,0.1)', color: '#fff', fontSize: '14px', boxSizing: 'border-box' }}
                  value={codeInput}
                  onInput={(e) => setCodeInput(e.detail.value)}
                  placeholder={zh ? '输入好友码，发送申请' : 'Enter friend code'}
                />
                <View className={'btn sm primary' + (busy ? ' disabled' : '')} onClick={handleSendRequest}>
                  <Text>{zh ? '发送申请' : 'Send'}</Text>
                </View>
              </View>
            </View>

            {/* Incoming Requests */}
            {incoming.length > 0 && (
              <View style={{ marginBottom: '14px' }}>
                <Text className='dim small bold' style={{ display: 'block', margin: '0 2px 6px' }}>
                  {zh ? `收到的申请 (${incoming.length})` : `Incoming Requests (${incoming.length})`}
                </Text>
                <View className='card kv'>
                  {incoming.map((req) => (
                    <View key={req.friendship_id} className='kv-r'>
                      <View className='flex1'>
                        <Text style={{ color: '#fff', fontWeight: 600 }}>{req.nickname}</Text>
                        <Text className='dim small' style={{ display: 'block' }}>{req.friend_code}</Text>
                      </View>
                      <View className='row' style={{ gap: '6px' }}>
                        <View className='btn sm primary' onClick={() => handleRespond(req.friendship_id, 'accept')}>
                          <Text>{zh ? '接受' : 'Accept'}</Text>
                        </View>
                        <View className='btn sm ghost' onClick={() => handleRespond(req.friendship_id, 'decline')}>
                          <Text>{zh ? '拒绝' : 'Decline'}</Text>
                        </View>
                      </View>
                    </View>
                  ))}
                </View>
              </View>
            )}

            {/* Accepted Friends */}
            <Text className='dim small bold' style={{ display: 'block', margin: '0 2px 6px' }}>
              {zh ? `已有好友 (${friendsList.length})` : `Friends (${friendsList.length})`}
            </Text>
            {friendsList.length === 0 ? (
              <View className='card' style={{ padding: '18px 16px', textAlign: 'center', marginBottom: '14px' }}>
                <Text className='dim small'>
                  {zh ? '还没有好友。复制上方好友码发给朋友，或输入对方好友码发送申请。' : 'No friends yet. Share your code above or send a request.'}
                </Text>
              </View>
            ) : (
              <View className='card kv' style={{ marginBottom: '14px' }}>
                {friendsList.map((fr) => (
                  <View key={fr.friendship_id} className='kv-r'>
                    <View className='flex1'>
                      <Text style={{ color: '#fff', fontWeight: 600 }}>{fr.nickname}</Text>
                      <Text className='dim small' style={{ display: 'block' }}>{fr.friend_code}</Text>
                    </View>
                    <View className='btn sm secondary' onClick={() => setPlayTarget(fr)}>
                      <Text>{zh ? '一起玩' : 'Play'}</Text>
                    </View>
                  </View>
                ))}
              </View>
            )}

            {/* Outgoing Requests */}
            {outgoing.length > 0 && (
              <View>
                <Text className='dim small bold' style={{ display: 'block', margin: '0 2px 6px' }}>
                  {zh ? `已发申请 (${outgoing.length})` : `Sent Requests (${outgoing.length})`}
                </Text>
                <View className='card kv'>
                  {outgoing.map((req) => (
                    <View key={req.friendship_id} className='kv-r'>
                      <Text className='dim'>{req.nickname} ({req.friend_code})</Text>
                      <Text className='dim small'>{zh ? '待确认' : 'Pending'}</Text>
                    </View>
                  ))}
                </View>
              </View>
            )}
          </Loader>
        )}
      </View>

      {/* "一起玩" Room Picker Sheet */}
      {playTarget && (
        <View className='sheet-mask' onClick={() => setPlayTarget(null)}>
          <View className='sheet-box' onClick={(e) => e.stopPropagation()}>
            <View className='sheet-head'>
              <Text className='sheet-title'>{zh ? `和 ${playTarget.nickname} 一起玩` : `Play with ${playTarget.nickname}`}</Text>
              <Text className='sheet-close' onClick={() => setPlayTarget(null)}>{zh ? '关闭' : 'Close'}</Text>
            </View>
            {ownedRooms.length > 0 ? (
              <View style={{ marginBottom: '12px' }}>
                <Text className='dim small' style={{ display: 'block', marginBottom: '8px' }}>
                  {zh ? '选择一个你管理的房间直接添加：' : 'Add directly to a room you own:'}
                </Text>
                <View className='card kv'>
                  {ownedRooms.map((g) => (
                    <View key={g.id} className='kv-r' onClick={() => handleDirectInviteFromFriends(g)}>
                      <Text style={{ color: '#fff', fontWeight: 600 }}>{g.name}</Text>
                      <Text className='blue small bold'>{zh ? '加入此房 ›' : 'Add ›'}</Text>
                    </View>
                  ))}
                </View>
              </View>
            ) : (
              <Text className='dim small' style={{ display: 'block', marginBottom: '12px' }}>
                {zh ? '你目前没有担任房主的房间，可以新建一间房并直接拉对方进房。' : 'Create a new room to invite this friend directly.'}
              </Text>
            )}
            <View
              className='btn primary'
              style={{ width: '100%' }}
              onClick={() => {
                const target = playTarget
                setPlayTarget(null)
                saveFriendPlayContext({
                  friendUserId: target.user_id,
                  friendNickname: target.nickname,
                  returnTo: 'friends',
                })
                go('/pages/room-create/index')
              }}
            >
              <Text>{zh ? '创建新房间一起玩' : 'Create New Room'}</Text>
            </View>
          </View>
        </View>
      )}
    </View>
  )
}
