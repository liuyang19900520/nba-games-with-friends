// C3 Invite Confirmation / Join by Room Code Page.
// Never auto-joins on open or login return — always requires explicit tap on "确认加入".
// Checks existing membership first to avoid duplicate writes; clears pending invite after completion.
import { View, Text, Input } from '@tarojs/components'
import Taro, { useDidShow, useRouter } from '@tarojs/taro'
import { useEffect, useState } from 'react'
import { api } from '../../lib/api'
import { useLang } from '../../lib/i18n'
import { loadAuthSession, subscribeAuthSession } from '../../lib/supabaseAuth'
import { DEFAULT_SALARY_CAP } from '../../lib/scoring'
import { saveActiveContext, loadActiveContext } from '../../lib/sessionStore'
import { openLoginWithIntent, clearReturnIntent, safeBack } from '../../lib/intent'

export default function RoomJoinPage() {
  const lang = useLang()
  const zh = lang === 'zh'
  const router = useRouter()
  const initCode = String((router?.params as any)?.code || (router?.params as any)?.invite || '').trim().replace(/^#/, '')

  const [auth, setAuth] = useState(() => loadAuthSession())
  const [code, setCode] = useState(initCode)
  const [alreadyRoom, setAlreadyRoom] = useState<any>(null)
  const [busy, setBusy] = useState(false)
  const [errMsg, setErrMsg] = useState('')

  useEffect(() => subscribeAuthSession((next) => {
    setAuth((prev) => (prev?.access_token === next?.access_token && prev?.user?.id === next?.user?.id ? prev : next))
  }), [])

  useEffect(() => {
    Taro.setNavigationBarTitle({ title: initCode ? (zh ? '加入房间确认' : 'Join Room') : (zh ? '输入房间码' : 'Join by Code') }).catch(() => {})
  }, [initCode, zh])

  // Check if signed-in user is already a member of the room matching `code`
  const checkMembership = async (c: string, curAuth: any) => {
    const clean = c.trim().replace(/^#/, '').toLowerCase()
    if (!clean || !curAuth?.access_token) {
      setAlreadyRoom(null)
      return
    }
    try {
      const me = await api.me()
      const found = (me?.groups || []).find((g: any) => String(g.invite_code || '').toLowerCase() === clean)
      setAlreadyRoom(found || null)
    } catch (_) {}
  }

  useEffect(() => {
    checkMembership(code, auth)
  }, [code, auth?.user?.id])

  useDidShow(() => {
    const nextAuth = loadAuthSession()
    setAuth(nextAuth)
    checkMembership(code, nextAuth)
  })

  const enterRoom = (g: any) => {
    clearReturnIntent()
    const prevCtx = loadActiveContext()
    saveActiveContext({
      roomId: g.id,
      room: {
        id: g.id,
        code: g.invite_code,
        name: g.name,
        salary_cap: Number(g.salary_cap) || DEFAULT_SALARY_CAP,
        role: g.role,
        rules: g.rules,
        member_count: g.member_count,
        has_locked_history: !!g.has_locked_history,
      },
      gameDate: prevCtx?.gameDate || '',
    })
    Taro.redirectTo({ url: `/pages/lineup/index?roomId=${g.id}` })
  }

  const handleConfirmJoin = async () => {
    if (busy) return
    const clean = code.trim().replace(/^#/, '')
    if (!clean) {
      setErrMsg(zh ? '请输入房间码' : 'Please enter a room code')
      return
    }
    if (!auth?.access_token) {
      openLoginWithIntent({
        action: 'join_room',
        inviteCode: clean,
        reasonZh: `登录后回到此页确认加入房间 #${clean}`,
        reasonEn: `Sign in to confirm joining room #${clean}`,
        returnUrl: `/pages/room-join/index?code=${encodeURIComponent(clean)}`,
      })
      return
    }
    if (alreadyRoom) {
      enterRoom(alreadyRoom)
      return
    }

    setBusy(true)
    setErrMsg('')
    try {
      const res = await api.joinGroup(clean)
      const g = res?.group
      if (!g?.id) throw new Error(zh ? '加入失败' : 'Failed to join')
      Taro.showToast({ title: zh ? `已加入「${g.name}」` : `Joined ${g.name}`, icon: 'success' })
      enterRoom(g)
    } catch (e: any) {
      setErrMsg(e?.message || (zh ? '房间码无效或已失效，请检查后重试' : 'Invalid room code'))
    } finally {
      setBusy(false)
    }
  }

  const handleCancel = () => {
    clearReturnIntent()
    safeBack('/pages/lineup/index')
  }

  return (
    <View className='page'>
      <View className='sub-nav'>
        <View className='sub-back' onClick={handleCancel}>
          <Text>{zh ? '取消' : 'Cancel'}</Text>
        </View>
        <Text className='sub-title' style={{ textAlign: 'center' }}>{zh ? '加入比赛房间' : 'Join Room'}</Text>
        <View style={{ width: '44px' }} />
      </View>

      <View style={{ padding: '20px 16px' }}>
        <View className='card' style={{ padding: '18px 16px', marginBottom: '14px' }}>
          <Text className='bold' style={{ fontSize: '17px', color: '#fff', display: 'block', marginBottom: '6px' }}>
            {initCode ? (zh ? '收到好友房间邀请' : 'Room Invitation') : (zh ? '输入房间码，加入比赛' : 'Enter room code to join')}
          </Text>
          <Text className='dim small' style={{ display: 'block', marginBottom: '14px', lineHeight: 1.5 }}>
            {zh
              ? '房间码用于进入同一好友局一起比赛（进房无需先加好友）。确认后将进入该房间查看当日阵容。'
              : 'Room codes let you compete in the same room (no friend request needed).'}
          </Text>

          <Input
            style={{ height: '46px', padding: '0 14px', borderRadius: '10px', background: '#090D16', border: '1px solid rgba(255,255,255,0.12)', color: '#fff', fontSize: '16px', fontWeight: 700, letterSpacing: '1px', boxSizing: 'border-box' }}
            value={code}
            onInput={(e) => {
              setCode(e.detail.value.replace(/^#/, ''))
              setErrMsg('')
            }}
            placeholder={zh ? '输入房间码，加入比赛' : 'Enter room code'}
          />

          {alreadyRoom && (
            <View style={{ marginTop: '12px', padding: '10px 12px', borderRadius: '10px', background: 'rgba(86, 212, 240, 0.1)', border: '1px solid rgba(86, 212, 240, 0.3)' }}>
              <Text className='small' style={{ color: '#56D4F0', fontWeight: 600 }}>
                {zh ? `你已经是「${alreadyRoom.name}」的成员` : `You are already in "${alreadyRoom.name}"`}
              </Text>
            </View>
          )}

          {errMsg ? <Text className='err small' style={{ display: 'block', marginTop: '10px', textAlign: 'left' }}>{errMsg}</Text> : null}
        </View>

        <View className={'btn lg primary' + (busy ? ' disabled' : '')} style={{ width: '100%' }} onClick={handleConfirmJoin}>
          <Text>
            {busy
              ? (zh ? '加入中…' : 'Joining…')
              : alreadyRoom
                ? (zh ? `进入「${alreadyRoom.name}」` : `Open ${alreadyRoom.name}`)
                : !auth?.access_token
                  ? (zh ? '登录后确认加入' : 'Sign in to join')
                  : (zh ? '确认加入' : 'Confirm Join')}
          </Text>
        </View>
      </View>
    </View>
  )
}
