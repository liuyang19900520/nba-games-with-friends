import { View, Text, Input, ScrollView, Button } from '@tarojs/components'
import Taro from '@tarojs/taro'
import { useState } from 'react'
import { api } from '../lib/api'
import { getLang } from '../lib/i18n'
import { AuthSession, IS_WEAPP, startGoogleOAuth, signInWithWeChat } from '../lib/supabaseAuth'
import { RoomState, loadCap } from '../lib/scoring'
import './RoomSwitcherSheet.less'

const zh = () => getLang() === 'zh'

export interface RoomSwitcherSheetProps {
  open: boolean
  auth: AuthSession | null
  room: RoomState
  groups: any[]
  onClose: () => void
  onSelectRoom: (groupId: number | null) => Promise<void> | void
  onRoomReady: (group: any) => Promise<void> | void
  onCopyInvite?: () => void
  onOpenRules?: () => void
  onOpenFriends?: () => void
  onLeaveRoom?: () => void
  onDisbandRoom?: () => void
}

export default function RoomSwitcherSheet({
  open, auth, room, groups, onClose, onSelectRoom, onRoomReady,
  onCopyInvite, onOpenRules, onOpenFriends, onLeaveRoom, onDisbandRoom,
}: RoomSwitcherSheetProps) {
  const [formMode, setFormMode] = useState<'join' | 'create'>('join')
  const [joinCode, setJoinCode] = useState('')
  const [newName, setNewName] = useState('')
  const [busy, setBusy] = useState(false)

  if (!open) return null

  const handleWxLogin = async () => {
    if (busy) return
    setBusy(true)
    try {
      const res = await signInWithWeChat()
      if (res.session) {
        Taro.showToast({ title: zh() ? '微信登录成功' : 'Signed in', icon: 'success' })
        onClose()
        Taro.redirectTo({ url: '/pages/matchups/index' })
      } else if (res.error) {
        Taro.showToast({ title: res.error, icon: 'none', duration: 3500 })
      }
    } finally {
      setBusy(false)
    }
  }

  const handleJoin = async () => {
    const code = joinCode.trim().replace(/^#/, '')
    if (!code || busy) return
    setBusy(true)
    try {
      const res = await api.joinGroup(code)
      if (res?.group) {
        setJoinCode('')
        Taro.showToast({ title: zh() ? `已加入「${res.group.name}」` : `Joined ${res.group.name}`, icon: 'success' })
        await onRoomReady(res.group)
        onClose()
      }
    } catch (e: any) {
      Taro.showToast({ title: e?.message || (zh() ? '加入失败' : 'Join failed'), icon: 'none' })
    } finally {
      setBusy(false)
    }
  }

  const handleCreate = async () => {
    const name = newName.trim()
    if (!name || busy) return
    setBusy(true)
    try {
      const res = await api.createGroup({ name, salary_cap: loadCap() })
      if (res?.group) {
        setNewName('')
        Taro.showToast({ title: zh() ? `已创建「${res.group.name}」` : `Created ${res.group.name}`, icon: 'success' })
        await onRoomReady(res.group)
        onClose()
      }
    } catch (e: any) {
      Taro.showToast({ title: e?.message || (zh() ? '创建失败' : 'Create failed'), icon: 'none' })
    } finally {
      setBusy(false)
    }
  }

  return (
    <View className='rs-mask' onClick={onClose}>
      <View className='rs-sheet' onClick={(e) => e.stopPropagation()}>
        <View className='rs-head'>
          <Text className='rs-title'>{zh() ? '切换房间与老友局' : 'Rooms & Mode'}</Text>
          <View className='rs-close' onClick={onClose}><Text>✕</Text></View>
        </View>

        <ScrollView scrollY className='rs-body'>
          {!auth ? (
            <View className='rs-auth'>
              <Text className='bold' style={{ color: '#fff', fontSize: '15px', display: 'block' }}>
                {zh() ? '登录后开启好友房间 PK' : 'Sign in for Friends Rooms'}
              </Text>
              <Text className='dim small' style={{ display: 'block', margin: '6px 0 14px' }}>
                {zh() ? '与好友共用同一套薪资帽和计分规则，按真实赛况自动排名' : 'Compete with friends using shared rules and live NBA box scores'}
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
              {/* 1. Room Switcher List */}
              <Text className='rs-sec-t'>{zh() ? '选择当前参与的对局' : 'Active Contest'}</Text>
              <View className='rs-list'>
                <View
                  className={'rs-item' + (!room.id ? ' on' : '')}
                  onClick={async () => { await onSelectRoom(null); onClose() }}
                >
                  <View className='flex1'>
                    <Text className='rs-item-n'>{zh() ? '个人单排' : 'Solo Mode'}</Text>
                    <Text className='dim small' style={{ display: 'block' }}>
                      {zh() ? '自由调整薪资帽 · 独立计分' : 'Flexible cap · Personal scoring'}
                    </Text>
                  </View>
                  {!room.id && <Text className='rs-check'>✓</Text>}
                </View>

                {groups.map((g) => {
                  const active = g.id === room.id
                  return (
                    <View
                      key={g.id}
                      className={'rs-item' + (active ? ' on' : '')}
                      onClick={async () => { await onSelectRoom(g.id); onClose() }}
                    >
                      <View className='flex1'>
                        <View className='row' style={{ gap: '6px' }}>
                          <Text className='rs-item-n'>{g.name}</Text>
                          {g.role === 'owner' && <Text className='rs-role'>{zh() ? '房主' : 'Owner'}</Text>}
                        </View>
                        <Text className='dim small num' style={{ display: 'block' }}>
                          #{g.invite_code}{g.member_count ? ` · ${g.member_count}${zh() ? ' 人' : ' members'}` : ''}
                        </Text>
                      </View>
                      {active && <Text className='rs-check'>✓</Text>}
                    </View>
                  )
                })}
              </View>

              {/* 2. Progressive Disclosure: Single Focused Form (Join | Create) */}
              <Text className='rs-sec-t' style={{ marginTop: '14px' }}>{zh() ? '加入或新建房间' : 'Join or Create Room'}</Text>
              <View className='rs-form-card'>
                <View className='rs-seg'>
                  <View className={'rs-seg-i' + (formMode === 'join' ? ' on' : '')} onClick={() => setFormMode('join')}>
                    <Text>{zh() ? '口令加入' : 'Join by Code'}</Text>
                  </View>
                  <View className={'rs-seg-i' + (formMode === 'create' ? ' on' : '')} onClick={() => setFormMode('create')}>
                    <Text>{zh() ? '创建老友局' : 'Create Room'}</Text>
                  </View>
                </View>

                {formMode === 'join' ? (
                  <View className='row' style={{ gap: '8px', marginTop: '10px' }}>
                    <Input
                      className='rs-input flex1'
                      placeholder={zh() ? '输入房间口令（如 a1b2c3d4）' : 'Enter room invite code'}
                      value={joinCode}
                      onInput={(e) => setJoinCode(e.detail.value)}
                    />
                    <View className='btn sm primary' onClick={handleJoin}>
                      <Text>{busy ? '...' : (zh() ? '加入房间' : 'Join')}</Text>
                    </View>
                  </View>
                ) : (
                  <View className='row' style={{ gap: '8px', marginTop: '10px' }}>
                    <Input
                      className='rs-input flex1'
                      placeholder={zh() ? '输入新房间名称' : 'Enter new room name'}
                      value={newName}
                      onInput={(e) => setNewName(e.detail.value)}
                    />
                    <View className='btn sm primary' onClick={handleCreate}>
                      <Text>{busy ? '...' : (zh() ? '创建房间' : 'Create')}</Text>
                    </View>
                  </View>
                )}
              </View>

              {/* 3. Active Room Management (Destructive actions isolated at bottom per Apple HIG) */}
              {room.id ? (
                <View style={{ marginTop: '14px' }}>
                  <Text className='rs-sec-t'>{zh() ? `管理当前房间 · ${room.name}` : `Manage ${room.name}`}</Text>
                  <View className='rs-list'>
                    {IS_WEAPP && room.code && (
                      <Button openType='share' className='weapp-share-btn rs-act-row' style={{ width: '100%' }}>
                        <Text className='rs-act-l'>{zh() ? `转发给微信好友 (#${room.code})` : `Share to WeChat (#${room.code})`}</Text>
                        <Text className='blue small'>{zh() ? '转发 ›' : 'Share ›'}</Text>
                      </Button>
                    )}
                    {onCopyInvite && (
                      <View className='rs-act-row' onClick={() => { onCopyInvite(); onClose() }}>
                        <Text className='rs-act-l'>{zh() ? `复制邀请口令 (#${room.code})` : `Copy Invite (#${room.code})`}</Text>
                        <Text className='blue small'>{zh() ? '复制' : 'Copy'}</Text>
                      </View>
                    )}
                    {onOpenFriends && (
                      <View className='rs-act-row' onClick={() => { onClose(); onOpenFriends() }}>
                        <Text className='rs-act-l'>{zh() ? '从好友列表直接邀人进房' : 'Invite from Friends List'}</Text>
                        <Text className='blue small'>›</Text>
                      </View>
                    )}
                    {onOpenRules && (
                      <View className='rs-act-row' onClick={() => { onClose(); onOpenRules() }}>
                        <Text className='rs-act-l'>{zh() ? '计分规则设置' : 'Scoring Rules'}</Text>
                        <Text className='blue small'>›</Text>
                      </View>
                    )}
                  </View>

                  <View className='rs-danger-zone'>
                    {room.role === 'owner' && onDisbandRoom ? (
                      <View className='btn lg danger' style={{ width: '100%' }} onClick={() => { onClose(); onDisbandRoom() }}>
                        <Text>{zh() ? '解散当前房间' : 'Disband Room'}</Text>
                      </View>
                    ) : onLeaveRoom ? (
                      <View className='btn lg danger' style={{ width: '100%' }} onClick={() => { onClose(); onLeaveRoom() }}>
                        <Text>{zh() ? '退出当前房间' : 'Leave Room'}</Text>
                      </View>
                    ) : null}
                  </View>
                </View>
              ) : null}
            </>
          )}
        </ScrollView>
      </View>
    </View>
  )
}
