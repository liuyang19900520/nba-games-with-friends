// C1 Room Switcher Sheet — short bottom drawer opened from Daily 5 top room selector.
// Shows Solo -> Joined Rooms (with active checkmark, role, member count) -> Join by Code / Create Room.
// Closes drawer BEFORE navigating to full-page tasks (never stacks overlays).
import { View, Text, Input, ScrollView } from '@tarojs/components'
import Taro from '@tarojs/taro'
import { useMemo, useState } from 'react'
import { getLang } from '../lib/i18n'
import { money } from '../lib/fmt'
import './RoomSwitcherSheet.less'

interface Props {
  open: boolean
  groups: any[]
  activeRoomId: number | null
  isSignedIn: boolean
  onClose: () => void
  onSelect: (groupId: number | null) => void
  onGoJoin: () => void
  onGoCreate: () => void
}

export default function RoomSwitcherSheet({
  open,
  groups,
  activeRoomId,
  isSignedIn,
  onClose,
  onSelect,
  onGoJoin,
  onGoCreate,
}: Props) {
  const [query, setQuery] = useState('')
  const zh = getLang() === 'zh'

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    const list = q
      ? groups.filter((g) => String(g.name || '').toLowerCase().includes(q) || String(g.invite_code || '').toLowerCase().includes(q))
      : groups
    // Keep active room or rooms with activity near top
    return [...list].sort((a, b) => {
      if (a.id === activeRoomId) return -1
      if (b.id === activeRoomId) return 1
      return 0
    })
  }, [groups, query, activeRoomId])

  if (!open) return null

  return (
    <View className='sheet-mask' onClick={onClose}>
      <View className='sheet-box rsw-box' onClick={(e) => e.stopPropagation()}>
        <View className='sheet-head'>
          <Text className='sheet-title'>{zh ? '切换房间' : 'Switch Room'}</Text>
          <Text className='sheet-close' onClick={onClose}>{zh ? '关闭' : 'Close'}</Text>
        </View>

        {groups.length > 4 && (
          <View className='rsw-search-wrap'>
            <Input
              className='rsw-search'
              value={query}
              onInput={(e) => setQuery(e.detail.value)}
              placeholder={zh ? '搜索已加入的房间' : 'Search rooms'}
            />
          </View>
        )}

        <ScrollView scrollY className='rsw-list'>
          <View
            className={'rsw-item' + (activeRoomId === null ? ' on' : '')}
            onClick={() => {
              onSelect(null)
              onClose()
            }}
          >
            <View className='flex1' style={{ minWidth: 0 }}>
              <Text className='rsw-name'>{zh ? '个人单排' : 'Solo Mode'}</Text>
              <Text className='dim small' style={{ display: 'block', marginTop: '2px' }}>
                {zh ? '$185M 薪资帽 · 独立计分与战绩' : '$185M cap · personal scoring & history'}
              </Text>
            </View>
            {activeRoomId === null && <Text className='rsw-check'>✓</Text>}
          </View>

          {filtered.length > 0 && (
            <Text className='rsw-sec-label'>
              {zh ? `我的好友房 (${groups.length})` : `My Rooms (${groups.length})`}
            </Text>
          )}

          {filtered.map((g) => {
            const isActive = activeRoomId === g.id
            return (
              <View
                key={g.id}
                className={'rsw-item' + (isActive ? ' on' : '')}
                onClick={() => {
                  onSelect(g.id)
                  onClose()
                }}
              >
                <View className='flex1' style={{ minWidth: 0 }}>
                  <View className='row' style={{ gap: '6px' }}>
                    <Text className='rsw-name ell'>{g.name}</Text>
                    <Text className='rsw-role'>
                      {g.role === 'owner' ? (zh ? '房主' : 'Owner') : (zh ? '成员' : 'Member')}
                    </Text>
                  </View>
                  <Text className='dim small num' style={{ display: 'block', marginTop: '2px' }}>
                    {zh ? `${g.member_count || 1} 人 · 上限 ${money(g.salary_cap || 185_000_000)}` : `${g.member_count || 1} members · ${money(g.salary_cap || 185_000_000)} cap`}
                  </Text>
                </View>
                {isActive && <Text className='rsw-check'>✓</Text>}
              </View>
            )
          })}

          {!isSignedIn && (
            <View className='rsw-guest-note'>
              <Text className='dim small'>
                {zh ? '登录后可创建好友房、输入房间码参赛并与好友实时比拼。' : 'Sign in to create or join friend rooms for live head-to-head matchups.'}
              </Text>
            </View>
          )}
        </ScrollView>

        <View className='rsw-actions'>
          <View
            className='btn secondary flex1'
            onClick={() => {
              onClose()
              onGoJoin()
            }}
          >
            <Text>{zh ? '输入房间码' : 'Join by Code'}</Text>
          </View>
          <View
            className='btn primary flex1'
            onClick={() => {
              onClose()
              onGoCreate()
            }}
          >
            <Text>{zh ? '创建房间' : 'Create Room'}</Text>
          </View>
        </View>
      </View>
    </View>
  )
}
