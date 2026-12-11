import { View, Text, Input, ScrollView, Button } from '@tarojs/components'
import Taro from '@tarojs/taro'
import { useState } from 'react'
import { api } from '../lib/api'
import { getLang } from '../lib/i18n'
import { AuthSession, IS_WEAPP, startGoogleOAuth, signInWithWeChat } from '../lib/supabaseAuth'
import { RoomState } from '../lib/scoring'
import './RoomSwitcherSheet.less'

const zh = () => getLang() === 'zh'

export interface FriendsSheetProps {
  open: boolean
  auth: AuthSession | null
  room: RoomState
  roomMembers: any[]
  friendsData: any
  friendsLoading: boolean
  friendsErr: string
  onClose: () => void
  onRefreshFriends: () => Promise<void> | void
  onInviteFriend: (friendUserId: string, nickname: string) => Promise<void> | void
  onCopyInvite?: () => void
}

export default function FriendsSheet({
  open, auth, room, roomMembers, friendsData, friendsLoading, friendsErr,
  onClose, onRefreshFriends, onInviteFriend, onCopyInvite,
}: FriendsSheetProps) {
  const [codeInput, setCodeInput] = useState('')
  const [busy, setBusy] = useState(false)

  if (!open) return null

  const friends: any[] = friendsData?.friends || []
  const incoming: any[] = friendsData?.incoming_requests || []
  const outgoing: any[] = friendsData?.outgoing_requests || []

  const handleWxLogin = async () => {
    if (busy) return
    setBusy(true)
    try {
      const res = await signInWithWeChat()
      if (res.session) {
        Taro.showToast({ title: zh() ? '微信登录成功' : 'Signed in', icon: 'success' })
        onClose()
        Taro.redirectTo({ url: '/pages/matchups/index?tab=friends' })
      } else if (res.error) {
        Taro.showToast({ title: res.error, icon: 'none', duration: 3500 })
      }
    } finally {
      setBusy(false)
    }
  }

  const handleAdd = async () => {
    const code = codeInput.trim().replace(/^#/, '')
    if (!code || busy) return
    setBusy(true)
    try {
      const res = await api.requestFriend(code)
      setCodeInput('')
      Taro.showToast({
        title: res.auto_accepted ? (zh() ? '已互加好友' : 'Friend added') : (zh() ? '已发送好友申请' : 'Request sent'),
        icon: 'success',
      })
      await onRefreshFriends()
    } catch (e: any) {
      Taro.showToast({ title: e?.message || (zh() ? '添加失败' : 'Failed'), icon: 'none' })
    } finally {
      setBusy(false)
    }
  }

  const handleRespond = async (id: number, action: 'accept' | 'decline') => {
    try {
      await api.respondFriend(id, action)
      Taro.showToast({ title: action === 'accept' ? (zh() ? '已接受好友' : 'Accepted') : (zh() ? '已拒绝' : 'Declined'), icon: 'success' })
      await onRefreshFriends()
    } catch (e: any) {
      Taro.showToast({ title: e?.message || (zh() ? '操作失败' : 'Failed'), icon: 'none' })
    }
  }

  return (
    <View className='rs-mask' onClick={onClose}>
      <View className='rs-sheet' onClick={(e) => e.stopPropagation()}>
        <View className='rs-head'>
          <Text className='rs-title'>
            {zh() ? `我的好友 (${friends.length})` : `My Friends (${friends.length})`}
          </Text>
          <View className='rs-close' onClick={onClose}><Text>✕</Text></View>
        </View>

        <ScrollView scrollY className='rs-body'>
          {!auth ? (
            <View className='rs-auth'>
              <Text className='bold' style={{ color: '#fff', fontSize: '15px', display: 'block' }}>
                {zh() ? '登录后管理好友与邀请 PK' : 'Sign in to manage friends'}
              </Text>
              <Text className='dim small' style={{ display: 'block', margin: '6px 0 14px' }}>
                {zh() ? '获取你的专属好友码，互加好友后一键拉进房间对战' : 'Share your friend code and invite friends straight into rooms'}
              </Text>
              {IS_WEAPP ? (
                <View className='row' style={{ gap: '8px' }}>
                  <View className='btn lg wechat flex1' onClick={handleWxLogin}>
                    {busy ? '...' : (zh() ? '微信一键登录' : 'WeChat Sign in')}
                  </View>
                  <View className='btn lg ghost' onClick={() => { onClose(); Taro.redirectTo({ url: '/pages/more/index' }) }}>
                    {zh() ? '邮箱登录' : 'Email'}
                  </View>
                </View>
              ) : (
                <View className='row' style={{ gap: '8px' }}>
                  <View className='btn lg primary flex1' onClick={startGoogleOAuth}>
                    {zh() ? 'Google 登录' : 'Sign in with Google'}
                  </View>
                  <View className='btn lg ghost' onClick={() => { onClose(); Taro.redirectTo({ url: '/pages/more/index' }) }}>
                    {zh() ? '邮箱登录' : 'Email'}
                  </View>
                </View>
              )}
            </View>
          ) : (
            <>
              {/* Quick Room Invite Link if in a room */}
              {room.id && room.code && (onCopyInvite || IS_WEAPP) && (
                <View className='rs-form-card' style={{ marginBottom: '12px' }}>
                  <View className='row' style={{ justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
                    <View className='flex1'>
                      <Text className='bold' style={{ color: '#fff', fontSize: '13px', display: 'block' }}>
                        {zh() ? `邀请好友加入「${room.name}」` : `Invite to ${room.name}`}
                      </Text>
                      <Text className='dim small num'>#{room.code}</Text>
                    </View>
                    {IS_WEAPP && (
                      <Button openType='share' className='weapp-share-btn btn sm primary'>
                        {zh() ? '转发微信好友' : 'Share'}
                      </Button>
                    )}
                    {onCopyInvite && (
                      <View className={'btn sm ' + (IS_WEAPP ? 'ghost' : 'primary')} onClick={onCopyInvite}>
                        <Text>{zh() ? (IS_WEAPP ? '复制口令' : '复制链接') : 'Copy'}</Text>
                      </View>
                    )}
                  </View>
                </View>
              )}

              {/* My Friend Code + Add Input */}
              <View className='row' style={{ justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
                <Text className='rs-sec-t' style={{ marginBottom: 0 }}>
                  {friendsData?.my_friend_code
                    ? (zh() ? `我的好友码: ${friendsData.my_friend_code}` : `My Code: ${friendsData.my_friend_code}`)
                    : (friendsLoading ? (zh() ? '加载好友码...' : 'Loading...') : (zh() ? '添加好友' : 'Add Friend'))}
                </Text>
                {friendsData?.my_friend_code && (
                  <Text
                    className='blue small bold'
                    onClick={() => Taro.setClipboardData({ data: friendsData.my_friend_code }).then(() => Taro.showToast({ title: zh() ? '已复制好友码' : 'Copied', icon: 'none' })).catch(() => {})}
                  >
                    {zh() ? '复制好友码' : 'Copy Code'}
                  </Text>
                )}
              </View>

              <View className='rs-form-card' style={{ marginBottom: '12px' }}>
                <View className='row' style={{ gap: '8px' }}>
                  <Input
                    className='rs-input flex1'
                    placeholder={zh() ? '输入对方好友码添加好友' : 'Enter friend code'}
                    value={codeInput}
                    onInput={(e) => setCodeInput(e.detail.value)}
                  />
                  <View className='btn sm secondary' onClick={handleAdd}>
                    <Text>{busy ? '...' : (zh() ? '加好友' : 'Add')}</Text>
                  </View>
                </View>
                {friendsErr ? (
                  <View className='row' style={{ justifyContent: 'space-between', marginTop: '8px' }}>
                    <Text className='small' style={{ color: '#F87171' }}>{friendsErr}</Text>
                    <Text className='blue small' onClick={onRefreshFriends}>{zh() ? '重试' : 'Retry'}</Text>
                  </View>
                ) : null}
              </View>

              {/* Incoming Requests */}
              {incoming.length > 0 && (
                <View style={{ marginBottom: '12px' }}>
                  <Text className='rs-sec-t'>{zh() ? `待处理好友申请 (${incoming.length})` : `Incoming (${incoming.length})`}</Text>
                  <View className='rs-list'>
                    {incoming.map((req: any) => (
                      <View key={req.friendship_id} className='rs-item'>
                        <View className='flex1'>
                          <Text className='rs-item-n'>{req.nickname}</Text>
                          <Text className='dim small' style={{ display: 'block' }}>{zh() ? '请求添加你为好友' : 'Sent friend request'}</Text>
                        </View>
                        <View className='row' style={{ gap: '6px' }}>
                          <View className='btn sm primary' onClick={() => handleRespond(req.friendship_id, 'accept')}>{zh() ? '接受' : 'Accept'}</View>
                          <View className='btn sm ghost' onClick={() => handleRespond(req.friendship_id, 'decline')}>{zh() ? '拒绝' : 'Decline'}</View>
                        </View>
                      </View>
                    ))}
                  </View>
                </View>
              )}

              {/* Friends List */}
              <Text className='rs-sec-t'>{zh() ? '好友列表' : 'Friends List'}</Text>
              <View className='rs-list'>
                {friends.length > 0 ? friends.map((fr: any) => {
                  const inCurRoom = roomMembers.some((m: any) => m.user_id === fr.user_id)
                  return (
                    <View key={fr.friendship_id} className='rs-item'>
                      <View className='flex1'>
                        <Text className='rs-item-n'>{fr.nickname}</Text>
                        <Text className='dim small num' style={{ display: 'block' }}>#{fr.friend_code}</Text>
                      </View>
                      {room.id && room.role === 'owner' && !inCurRoom ? (
                        <View className='btn sm secondary' onClick={() => onInviteFriend(fr.user_id, fr.nickname)}>
                          <Text>{zh() ? '邀进本房' : 'Invite'}</Text>
                        </View>
                      ) : (
                        <Text className='dim small'>{inCurRoom ? (zh() ? '已在本房' : 'In room') : (zh() ? '已互加好友' : 'Friends')}</Text>
                      )}
                    </View>
                  )
                }) : (
                  <View style={{ padding: '16px 14px', textAlign: 'center' }}>
                    <Text className='dim small'>
                      {zh() ? '暂无好友 · 复制上方好友码发给朋友，或输入对方好友码添加' : 'No friends yet — share your code above or enter a friend code to add.'}
                    </Text>
                  </View>
                )}
              </View>

              {outgoing.length > 0 && (
                <View style={{ marginTop: '12px' }}>
                  <Text className='rs-sec-t'>{zh() ? '等待对方确认' : 'Sent Requests'}</Text>
                  <View className='rs-list'>
                    {outgoing.map((req: any) => (
                      <View key={req.friendship_id} className='rs-act-row'>
                        <Text className='dim small'>{req.nickname} ({req.friend_code})</Text>
                        <Text className='dim small'>{zh() ? '待通过' : 'Pending'}</Text>
                      </View>
                    ))}
                  </View>
                </View>
              )}
            </>
          )}
        </ScrollView>
      </View>
    </View>
  )
}
