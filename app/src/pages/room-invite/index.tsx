// C5 Invite Friends Page.
// Share link / WeChat native share + copy room code; Owner also gets direct-add existing friends with explicit confirmation.
import { View, Text, Button } from '@tarojs/components'
import Taro, { useRouter, useShareAppMessage } from '@tarojs/taro'
import { useEffect, useState } from 'react'
import { api } from '../../lib/api'
import { useLang } from '../../lib/i18n'
import { IS_WEAPP } from '../../lib/supabaseAuth'
import { safeBack } from '../../lib/intent'
import { Loader } from '../../components/ui'

export default function RoomInvitePage() {
  const lang = useLang()
  const zh = lang === 'zh'
  const params = useRouter().params as any
  const roomId = params.id ? Number(params.id) : null

  const [detail, setDetail] = useState<any>(null)
  const [friends, setFriends] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [err, setErr] = useState('')
  const [addedIds, setAddedIds] = useState<Set<string>>(new Set())

  const load = async () => {
    if (!roomId) {
      setErr(zh ? '缺少房间 ID' : 'Missing room ID')
      setLoading(false)
      return
    }
    setLoading(true)
    setErr('')
    try {
      const [det, fr] = await Promise.all([
        api.groupDetail(roomId),
        api.friends().catch(() => ({ friends: [] })),
      ])
      setDetail(det)
      setFriends(fr?.friends || [])
    } catch (e: any) {
      setErr(e?.message || (zh ? '加载失败' : 'Failed to load'))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { load() }, [roomId])
  useEffect(() => { Taro.setNavigationBarTitle({ title: zh ? '邀请好友' : 'Invite Friends' }).catch(() => {}) }, [zh])

  const g = detail?.group
  const memberIds = new Set<string>((detail?.members || []).map((m: any) => String(m.user_id)))
  const isOwner = g?.role === 'owner'

  useShareAppMessage(() => ({
    title: g ? (zh ? `来「${g.name}」和我比拼 NBA 每日 5 人！` : `Join "${g.name}" on MVB&Kings!`) : 'MVB&Kings',
    path: g?.invite_code ? `/pages/room-join/index?code=${encodeURIComponent(g.invite_code)}` : '/pages/lineup/index',
  }))

  const copyCode = () => {
    if (!g?.invite_code) return
    Taro.setClipboardData({ data: g.invite_code })
      .then(() => Taro.showToast({ title: zh ? `已复制房间码 #${g.invite_code}` : `Copied #${g.invite_code}`, icon: 'none' }))
      .catch(() => {})
  }

  const copyShareLink = () => {
    if (!g?.invite_code) return
    const rawOrigin = typeof window !== 'undefined' ? window.location.origin : ''
    const origin = rawOrigin.startsWith('http://') || rawOrigin.startsWith('https://') ? rawOrigin : 'https://nbagames.liuyang19900520.com'
    const link = `${origin}/#/pages/room-join/index?code=${encodeURIComponent(g.invite_code)}`
    const txt = zh ? `来「${g.name}」和我比拼今日 NBA 每日 5 人！房间码：#${g.invite_code}\n${link}` : `Join "${g.name}" (#${g.invite_code}): ${link}`
    Taro.setClipboardData({ data: txt })
      .then(() => Taro.showToast({ title: zh ? '已复制邀请链接' : 'Invite link copied', icon: 'success' }))
      .catch(() => {})
  }

  const handleDirectAdd = (fr: any) => {
    if (!g || !isOwner) return
    Taro.showModal({
      title: zh ? '直接添加进房' : 'Add Directly to Room',
      content: zh
        ? `把 ${fr.nickname} 加入「${g.name}」？对方将直接成为成员。`
        : `Add ${fr.nickname} to "${g.name}"? They will become a member immediately.`,
      confirmText: zh ? '确认添加' : 'Add',
      cancelText: zh ? '取消' : 'Cancel',
      success: async (r) => {
        if (!r.confirm) return
        try {
          await api.inviteFriendToGroup(g.id, fr.user_id)
          setAddedIds((prev) => new Set([...Array.from(prev), String(fr.user_id)]))
          Taro.showToast({ title: zh ? `已将 ${fr.nickname} 加入房间` : `Added ${fr.nickname}`, icon: 'success' })
        } catch (e: any) {
          Taro.showToast({ title: e?.message || (zh ? '添加失败' : 'Failed'), icon: 'none' })
        }
      },
    })
  }

  return (
    <View className='page'>
      <View className='sub-nav'>
        <View className='sub-back' onClick={() => safeBack('/pages/lineup/index')}>
          <Text>‹ {zh ? '返回' : 'Back'}</Text>
        </View>
        <Text className='sub-title' style={{ textAlign: 'center' }}>{zh ? '邀请好友' : 'Invite'}</Text>
        <View style={{ width: '44px' }} />
      </View>

      <View style={{ padding: '16px' }}>
        <Loader loading={loading && !g} error={err} onRetry={load}>
          {g && (
            <>
              <View className='card' style={{ padding: '18px 16px', marginBottom: '14px', textAlign: 'center' }}>
                <Text className='dim small' style={{ display: 'block' }}>{g.name}</Text>
                <Text className='bold num' style={{ fontSize: '28px', color: '#56D4F0', letterSpacing: '2px', display: 'block', margin: '8px 0' }}>
                  #{g.invite_code}
                </Text>
                <Text className='dim small' style={{ display: 'block', marginBottom: '14px' }}>
                  {zh ? '好友收到链接或房间码后，确认即可加入比赛' : 'Friends can join by opening the link or entering this room code'}
                </Text>
                <View className='row' style={{ gap: '10px' }}>
                  {IS_WEAPP ? (
                    <Button openType='share' className='weapp-share-btn btn primary flex1' style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                      <Text>{zh ? '微信转发邀请' : 'Share in WeChat'}</Text>
                    </Button>
                  ) : (
                    <View className='btn primary flex1' onClick={copyShareLink}>
                      <Text>{zh ? '复制邀请链接' : 'Copy Invite Link'}</Text>
                    </View>
                  )}
                  <View className='btn secondary flex1' onClick={copyCode}>
                    <Text>{zh ? '复制房间码' : 'Copy Code'}</Text>
                  </View>
                </View>
              </View>

              {isOwner && (
                <View>
                  <Text className='dim small bold' style={{ display: 'block', margin: '6px 2px 8px' }}>
                    {zh ? '直接添加已有好友（仅房主可用）' : 'Add Existing Friends (Owner only)'}
                  </Text>
                  {friends.length === 0 ? (
                    <View className='card' style={{ padding: '16px', textAlign: 'center' }}>
                      <Text className='dim small'>
                        {zh ? '暂无已添加的好友，可先发上方房间码，或去「我的 → 好友」添加。' : 'No friends yet. Share the room code above or add friends in Me -> Friends.'}
                      </Text>
                    </View>
                  ) : (
                    <View className='card kv'>
                      {friends.map((fr) => {
                        const already = memberIds.has(String(fr.user_id)) || addedIds.has(String(fr.user_id))
                        return (
                          <View key={fr.user_id} className='kv-r'>
                            <View>
                              <Text style={{ color: already ? '#94A3B8' : '#fff', fontWeight: 600 }}>{fr.nickname}</Text>
                              <Text className='dim small' style={{ display: 'block' }}>{fr.friend_code}</Text>
                            </View>
                            {already ? (
                              <Text className='small dim'>{addedIds.has(String(fr.user_id)) ? (zh ? '已加入' : 'Added') : (zh ? '已在房内' : 'In room')}</Text>
                            ) : (
                              <View className='btn sm secondary' onClick={() => handleDirectAdd(fr)}>
                                <Text>{zh ? '直接添加' : 'Add'}</Text>
                              </View>
                            )}
                          </View>
                        )
                      })}
                    </View>
                  )}
                </View>
              )}
            </>
          )}
        </Loader>
      </View>
    </View>
  )
}
