// C4 Room Detail Page — Room info, rules summary, invite entry, members & lock status,
// and role-separated danger actions (Leave vs Disband with room-name confirmation).
import { View, Text, Input } from '@tarojs/components'
import Taro, { useDidShow, useRouter } from '@tarojs/taro'
import { useEffect, useState } from 'react'
import { api } from '../../lib/api'
import { useLang } from '../../lib/i18n'
import { go } from '../../lib/hooks'
import { etToday, money, slateLocalDate } from '../../lib/fmt'
import { formatRuleFormula } from '../../lib/scoring'
import { normalizeRules } from '../../lib/fantasy'
import { loadAuthSession } from '../../lib/supabaseAuth'
import { saveActiveContext, soloRoomState, loadActiveContext } from '../../lib/sessionStore'
import { safeBack } from '../../lib/intent'
import { Loader } from '../../components/ui'

export default function RoomDetailPage() {
  const lang = useLang()
  const zh = lang === 'zh'
  const params = useRouter().params as any
  const roomId = params.id ? Number(params.id) : null
  const date = params.date || loadActiveContext()?.gameDate || etToday()
  const auth = loadAuthSession()

  const [data, setData] = useState<any>(null)
  const [loading, setLoading] = useState(true)
  const [err, setErr] = useState('')
  const [disbandOpen, setDisbandOpen] = useState(false)
  const [disbandInput, setDisbandInput] = useState('')
  const [busy, setBusy] = useState(false)

  const load = async () => {
    if (!roomId) {
      setErr(zh ? '缺少房间 ID' : 'Missing room ID')
      setLoading(false)
      return
    }
    setLoading(true)
    setErr('')
    try {
      const res = await api.groupDetail(roomId, date)
      setData(res)
    } catch (e: any) {
      setErr(e?.message || (zh ? '无法读取房间详情' : 'Failed to load room'))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { load() }, [roomId, date])
  useDidShow(() => { if (roomId) load() })
  useEffect(() => { Taro.setNavigationBarTitle({ title: zh ? '房间详情' : 'Room Details' }).catch(() => {}) }, [zh])

  const g = data?.group
  const members: any[] = data?.members || []
  const isOwner = g?.role === 'owner'
  const rules = normalizeRules(g?.rules)
  const hasLockedHistory = !!g?.has_locked_history
  const earliestOtherMember = members.find((m) => m.user_id !== auth?.user?.id)

  const resetToSoloAndReturn = (toastMsg: string) => {
    saveActiveContext({ roomId: null, room: soloRoomState(), gameDate: date })
    Taro.showToast({ title: toastMsg, icon: 'success' })
    Taro.redirectTo({ url: '/pages/lineup/index?roomId=solo' })
  }

  const handleLeave = () => {
    if (!g || busy) return
    const content = isOwner
      ? earliestOtherMember
        ? (zh
          ? `你是房主。退出后房主将自动转交给最早加入的成员「${earliestOtherMember.nickname}」，房间继续保留。确认退出？`
          : `You are the owner. Leaving transfers ownership to ${earliestOtherMember.nickname}. Continue?`)
        : (zh
          ? '当前房间仅剩你一人，退出后将自动删除该房间及其关联记录。确认退出？'
          : 'You are the last member. Leaving will delete this room.')
      : (zh ? `确认退出「${g.name}」？退出后将不再参与该房排名。` : `Leave "${g.name}"?`)

    Taro.showModal({
      title: zh ? '退出房间' : 'Leave Room',
      content,
      confirmText: zh ? '确认退出' : 'Leave',
      cancelText: zh ? '取消' : 'Cancel',
      success: async (r) => {
        if (!r.confirm) return
        setBusy(true)
        try {
          const res = await api.leaveGroup(g.id)
          resetToSoloAndReturn(
            res?.deleted
              ? (zh ? '已退出并删除空房间' : 'Left and deleted room')
              : (zh ? '已退出房间，切回个人单排' : 'Left room'),
          )
        } catch (e: any) {
          Taro.showToast({ title: e?.message || (zh ? '退出失败' : 'Failed'), icon: 'none' })
        } finally {
          setBusy(false)
        }
      },
    })
  }

  const handleConfirmDisband = async () => {
    if (!g || busy) return
    if (disbandInput.trim() !== String(g.name).trim()) {
      Taro.showToast({ title: zh ? '请输入完整房间名确认解散' : 'Type exact room name to confirm', icon: 'none' })
      return
    }
    setBusy(true)
    try {
      await api.deleteGroup(g.id)
      setDisbandOpen(false)
      resetToSoloAndReturn(zh ? '房间已解散，切回个人单排' : 'Room disbanded')
    } catch (e: any) {
      Taro.showToast({ title: e?.message || (zh ? '解散失败' : 'Failed'), icon: 'none' })
    } finally {
      setBusy(false)
    }
  }

  return (
    <View className='page'>
      <View className='sub-nav'>
        <View className='sub-back' onClick={() => safeBack('/pages/lineup/index')}>
          <Text>‹ {zh ? '返回' : 'Back'}</Text>
        </View>
        <Text className='sub-title' style={{ textAlign: 'center' }}>{zh ? '房间详情' : 'Room Details'}</Text>
        <View style={{ width: '44px' }} />
      </View>

      <View style={{ padding: '14px 16px 32px' }}>
        <Loader loading={loading && !g} error={err} onRetry={load}>
          {g && (
            <>
              {/* Header & Invite */}
              <View className='card' style={{ padding: '16px', marginBottom: '12px' }}>
                <View className='row' style={{ justifyContent: 'space-between', alignItems: 'flex-start', gap: '10px' }}>
                  <View className='flex1'>
                    <Text className='bold' style={{ fontSize: '19px', color: '#fff', display: 'block' }}>{g.name}</Text>
                    <Text className='dim small' style={{ display: 'block', marginTop: '4px' }}>
                      {zh ? `${members.length} 名成员 · 房间码 #${g.invite_code}` : `${members.length} members · Code #${g.invite_code}`}
                    </Text>
                  </View>
                  <View className='btn sm primary' onClick={() => go(`/pages/room-invite/index?id=${g.id}`)}>
                    <Text>{zh ? '邀请好友' : 'Invite'}</Text>
                  </View>
                </View>
              </View>

              {/* Rules & Cap Summary */}
              <View className='card kv' style={{ marginBottom: '12px' }}>
                <View className='kv-r'>
                  <Text className='dim' style={{ whiteSpace: 'nowrap', flexShrink: 0, marginRight: '12px' }}>{zh ? '薪资帽' : 'Salary Cap'}</Text>
                  <Text className='kv-v bold'>{money(g.salary_cap)}</Text>
                </View>
                <View className='kv-r' style={{ alignItems: 'flex-start' }}>
                  <Text className='dim' style={{ whiteSpace: 'nowrap', flexShrink: 0, marginRight: '12px' }}>{zh ? '计分规则' : 'Scoring'}</Text>
                  <Text className='kv-v small' style={{ textAlign: 'right', wordBreak: 'keep-all', lineHeight: 1.45 }}>{formatRuleFormula(rules)}</Text>
                </View>
                <View className='kv-r'>
                  <Text className='dim' style={{ whiteSpace: 'nowrap', flexShrink: 0, marginRight: '12px' }}>{zh ? '奖励加分' : 'Bonuses'}</Text>
                  <Text className='kv-v small'>DD +{rules.doubleDouble} · TD +{rules.tripleDouble}</Text>
                </View>
                {isOwner ? (
                  hasLockedHistory ? (
                    <View className='kv-r' style={{ flexDirection: 'column', alignItems: 'flex-start', gap: '8px' }}>
                      <Text className='dim small'>
                        {zh ? '该房间已有参赛记录，为保障历史战绩一致，原房间规则设为只读。' : 'Rules are locked once lineups have been submitted.'}
                      </Text>
                      <View
                        className='btn sm secondary'
                        onClick={() => go(`/pages/room-create/index?name=${encodeURIComponent(g.name + ' 2')}&cap=${g.salary_cap}`)}
                      >
                        <Text>{zh ? '用新规则创建房间' : 'Create Room with New Rules'}</Text>
                      </View>
                    </View>
                  ) : (
                    <View className='kv-r' onClick={() => go(`/pages/fantasy/index?roomId=${g.id}&roomName=${encodeURIComponent(g.name)}`)}>
                      <Text className='blue bold'>{zh ? '编辑房间规则' : 'Edit Room Rules'}</Text>
                      <Text className='blue'>›</Text>
                    </View>
                  )
                ) : (
                  <View className='kv-r'>
                    <Text className='dim small'>{zh ? '规则由房主设定（成员只读）' : 'Rules set by room owner (read-only)'}</Text>
                  </View>
                )}
              </View>

              {/* Members List */}
              <Text className='dim small bold' style={{ display: 'block', margin: '14px 2px 6px' }}>
                {zh ? `成员与本日锁阵情况 (${slateLocalDate(date, data?.first_tipoff)})` : `Members (${slateLocalDate(date, data?.first_tipoff)})`}
              </Text>
              <View className='card kv' style={{ marginBottom: '18px' }}>
                {members.map((m) => (
                  <View
                    key={m.user_id}
                    className='kv-r'
                    onClick={() => {
                      if (m.has_lineup && m.user_id !== auth?.user?.id) {
                        go(`/pages/h2h/index?roomId=${g.id}&gameDate=${encodeURIComponent(date)}&opponentId=${encodeURIComponent(m.user_id)}`)
                      }
                    }}
                  >
                    <View className='row' style={{ gap: '8px' }}>
                      <Text style={{ color: '#fff', fontWeight: 600 }}>{m.nickname}</Text>
                      {m.role === 'owner' && (
                        <Text className='small' style={{ color: '#56D4F0', background: 'rgba(86,212,240,0.14)', padding: '1px 6px', borderRadius: '5px' }}>
                          {zh ? '房主' : 'Owner'}
                        </Text>
                      )}
                    </View>
                    <Text className='small' style={{ color: m.has_lineup ? '#34D399' : '#94A3B8' }}>
                      {m.has_lineup ? (zh ? '已锁阵 ›' : 'Locked ›') : (zh ? '未锁阵' : 'Not locked')}
                    </Text>
                  </View>
                ))}
              </View>

              {/* Separated Role Danger Actions */}
              <View style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                <View className='btn ghost' style={{ width: '100%' }} onClick={handleLeave}>
                  <Text>{zh ? '退出房间' : 'Leave Room'}</Text>
                </View>
                {isOwner && (
                  <View className='btn danger' style={{ width: '100%' }} onClick={() => { setDisbandInput(''); setDisbandOpen(true) }}>
                    <Text>{zh ? '解散房间' : 'Disband Room'}</Text>
                  </View>
                )}
              </View>
            </>
          )}
        </Loader>
      </View>

      {/* Disband 2nd Confirmation Modal Sheet (requires typing room name) */}
      {disbandOpen && g && (
        <View className='sheet-mask' onClick={() => setDisbandOpen(false)}>
          <View className='sheet-box' onClick={(e) => e.stopPropagation()}>
            <View className='sheet-head'>
              <Text className='sheet-title' style={{ color: '#F87171' }}>{zh ? '确认解散房间？' : 'Disband Room?'}</Text>
              <Text className='sheet-close' onClick={() => setDisbandOpen(false)}>{zh ? '取消' : 'Cancel'}</Text>
            </View>
            <Text className='dim small' style={{ display: 'block', lineHeight: 1.5, marginBottom: '12px' }}>
              {zh
                ? `解散「${g.name}」不可撤销。受现有数据结构约束，解散会连带删除该房间的全部历史阵容与关联战绩记录。请输入房间名称「${g.name}」确认：`
                : `Disbanding "${g.name}" cannot be undone and deletes room lineups and associated records. Type "${g.name}" to confirm:`}
            </Text>
            <Input
              style={{ height: '42px', padding: '0 12px', borderRadius: '10px', background: '#090D16', border: '1px solid rgba(248,113,113,0.4)', color: '#fff', fontSize: '14px', marginBottom: '14px', boxSizing: 'border-box' }}
              value={disbandInput}
              onInput={(e) => setDisbandInput(e.detail.value)}
              placeholder={g.name}
            />
            <View className='row' style={{ gap: '10px' }}>
              <View className='btn ghost flex1' onClick={() => setDisbandOpen(false)}>
                <Text>{zh ? '取消' : 'Cancel'}</Text>
              </View>
              <View
                className={'btn danger flex1' + (disbandInput.trim() !== String(g.name).trim() || busy ? ' disabled' : '')}
                onClick={handleConfirmDisband}
              >
                <Text>{busy ? '…' : (zh ? '永久解散' : 'Disband')}</Text>
              </View>
            </View>
          </View>
        </View>
      )}
    </View>
  )
}
