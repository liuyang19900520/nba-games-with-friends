// C2 Create Room Page.
// Initializes cleanly with $185M & Standard scoring (never inherits previous room's cap).
// Collapsible "调整玩法" lets owner pick cap ($100M-$300M), 3 presets, or custom weights.
import { View, Text, Input } from '@tarojs/components'
import Taro, { useRouter } from '@tarojs/taro'
import { useEffect, useState } from 'react'
import { api } from '../../lib/api'
import { useLang } from '../../lib/i18n'
import { money } from '../../lib/fmt'
import { DEFAULT_SALARY_CAP, RULE_PRESETS, formatRuleFormula } from '../../lib/scoring'
import { FantasyRules, cloneDefaultRules } from '../../lib/fantasy'
import { loadAuthSession } from '../../lib/supabaseAuth'
import { saveActiveContext, loadActiveContext } from '../../lib/sessionStore'
import {
  openLoginWithIntent, setFlashNotice, safeBack, loadFriendPlayContext, clearFriendPlayContext,
} from '../../lib/intent'

const CAP_OPTIONS = [140_000_000, 165_000_000, 185_000_000, 210_000_000, 250_000_000]

export default function RoomCreatePage() {
  const lang = useLang()
  const zh = lang === 'zh'
  const router = useRouter()
  const auth = loadAuthSession()

  const defaultName = auth?.user?.name
    ? (zh ? `${auth.user.name}的球局` : `${auth.user.name}'s Room`)
    : (zh ? '好友球局' : 'Friends Room')

  const [name, setName] = useState(() => String((router?.params as any)?.name || defaultName))
  const [cap, setCap] = useState<number>(() => {
    const pCap = Number((router?.params as any)?.cap)
    return pCap >= 100_000_000 && pCap <= 300_000_000 ? pCap : DEFAULT_SALARY_CAP
  })
  const [presetKey, setPresetKey] = useState<string>('std')
  const [rules, setRules] = useState<FantasyRules>(() => cloneDefaultRules())
  const [advancedOpen, setAdvancedOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [errMsg, setErrMsg] = useState('')

  useEffect(() => {
    Taro.setNavigationBarTitle({ title: zh ? '创建房间' : 'Create Room' }).catch(() => {})
  }, [zh])

  const selectPreset = (key: string) => {
    setPresetKey(key)
    const found = RULE_PRESETS.find((p) => p.key === key)
    if (found) setRules({ ...found.rules, stats: found.rules.stats.map((s) => ({ ...s })) })
  }

  const adjustWeight = (key: string, delta: number) => {
    setPresetKey('custom')
    setRules((r) => ({
      ...r,
      stats: r.stats.map((s) => (s.key === key ? { ...s, weight: Math.round((s.weight + delta) * 10) / 10 } : s)),
    }))
  }

  const handleCreate = async () => {
    if (busy) return
    if (!auth?.access_token) {
      openLoginWithIntent({
        action: 'create_room',
        reasonZh: '登录后创建好友房并邀请朋友一起比拼',
        reasonEn: 'Sign in to create a friend room',
        returnUrl: '/pages/room-create/index',
      })
      return
    }
    const cleanName = name.trim() || defaultName
    setBusy(true)
    setErrMsg('')
    try {
      const res = await api.createGroup({ name: cleanName, salary_cap: cap, rules })
      const g = res?.group
      if (!g?.id) throw new Error(zh ? '创建失败，请重试' : 'Failed to create room')

      // Check if we came from C6 Friends "一起玩" -> offer direct add confirmation
      const friendCtx = loadFriendPlayContext()
      if (friendCtx) {
        clearFriendPlayContext()
        const conf = await Taro.showModal({
          title: zh ? '添加好友进房' : 'Add Friend to Room',
          content: zh
            ? `把 ${friendCtx.friendNickname} 加入「${g.name}」？对方将直接成为成员。`
            : `Add ${friendCtx.friendNickname} directly to "${g.name}"?`,
          confirmText: zh ? '确认添加' : 'Add',
          cancelText: zh ? '暂不' : 'Skip',
        })
        if (conf.confirm) {
          try {
            await api.inviteFriendToGroup(g.id, friendCtx.friendUserId)
          } catch (_) {}
        }
      }

      const prevCtx = loadActiveContext()
      saveActiveContext({
        roomId: g.id,
        room: {
          id: g.id,
          code: g.invite_code,
          name: g.name,
          salary_cap: Number(g.salary_cap) || cap,
          role: 'owner',
          rules: g.rules,
          member_count: g.member_count || 1,
          has_locked_history: false,
        },
        gameDate: prevCtx?.gameDate || '',
      })

      setFlashNotice({
        type: 'room_created',
        text: zh ? `房间「${g.name}」已创建` : `Room "${g.name}" created`,
        actionText: zh ? '邀请好友' : 'Invite',
        actionUrl: `/pages/room-invite/index?id=${g.id}`,
      })
      Taro.redirectTo({ url: `/pages/lineup/index?roomId=${g.id}` })
    } catch (e: any) {
      setErrMsg(e?.message || (zh ? '创建失败，请检查网络后重试' : 'Failed to create room'))
    } finally {
      setBusy(false)
    }
  }

  const activePreset = RULE_PRESETS.find((p) => p.key === presetKey)

  return (
    <View className='page'>
      <View className='sub-nav'>
        <View className='sub-back' onClick={() => safeBack('/pages/lineup/index')}>
          <Text>‹ {zh ? '返回' : 'Back'}</Text>
        </View>
        <Text className='sub-title' style={{ textAlign: 'center' }}>{zh ? '创建房间' : 'Create Room'}</Text>
        <View style={{ width: '44px' }} />
      </View>

      <View style={{ padding: '16px' }}>
        <View className='card' style={{ padding: '16px', marginBottom: '12px' }}>
          <Text className='dim small' style={{ display: 'block', marginBottom: '6px' }}>{zh ? '房间名称' : 'Room Name'}</Text>
          <Input
            style={{ height: '44px', padding: '0 12px', borderRadius: '10px', background: '#090D16', border: '1px solid rgba(255,255,255,0.1)', color: '#fff', fontSize: '15px', boxSizing: 'border-box' }}
            value={name}
            maxlength={40}
            onInput={(e) => setName(e.detail.value)}
            placeholder={zh ? '例如：周五球局' : 'e.g. Friday Hoops'}
          />

          <View className='row' style={{ justifyContent: 'space-between', marginTop: '14px', paddingTop: '12px', borderTop: '1px solid rgba(255,255,255,0.07)' }}>
            <View>
              <Text className='bold' style={{ color: '#fff', fontSize: '14px', display: 'block' }}>
                {money(cap)} · {activePreset ? (zh ? activePreset.nameZh : activePreset.nameEn) : (zh ? '自定义权重' : 'Custom')}
              </Text>
              <Text className='dim small' style={{ display: 'block', marginTop: '2px' }}>
                {formatRuleFormula(rules)}
              </Text>
            </View>
            <Text className='blue small bold' style={{ cursor: 'pointer', flexShrink: 0 }} onClick={() => setAdvancedOpen((v) => !v)}>
              {advancedOpen ? (zh ? '收起 ▲' : 'Hide ▲') : (zh ? '调整玩法 ⌄' : 'Customize ⌄')}
            </Text>
          </View>
        </View>

        {advancedOpen && (
          <View className='card' style={{ padding: '16px', marginBottom: '12px' }}>
            <Text className='bold small' style={{ color: '#fff', display: 'block', marginBottom: '8px' }}>
              {zh ? '薪资帽 ($100M – $300M)' : 'Salary Cap ($100M – $300M)'}
            </Text>
            <View className='row' style={{ gap: '8px', flexWrap: 'wrap', marginBottom: '10px' }}>
              {CAP_OPTIONS.map((c) => (
                <View
                  key={c}
                  className={'btn sm ' + (cap === c ? 'primary' : 'ghost')}
                  onClick={() => setCap(c)}
                >
                  <Text>{money(c)}</Text>
                </View>
              ))}
            </View>
            <View className='row' style={{ gap: '10px', marginBottom: '14px' }}>
              <View className='btn sm ghost' onClick={() => setCap((c) => Math.max(100_000_000, c - 5_000_000))}><Text>−$5M</Text></View>
              <Text className='bold num flex1' style={{ textAlign: 'center', color: '#fff' }}>{money(cap)}</Text>
              <View className='btn sm ghost' onClick={() => setCap((c) => Math.min(300_000_000, c + 5_000_000))}><Text>+$5M</Text></View>
            </View>

            <Text className='bold small' style={{ color: '#fff', display: 'block', marginBottom: '8px' }}>
              {zh ? '计分预设' : 'Scoring Preset'}
            </Text>
            <View className='row' style={{ gap: '8px', flexWrap: 'wrap', marginBottom: '14px' }}>
              {RULE_PRESETS.map((p) => (
                <View key={p.key} className={'btn sm ' + (presetKey === p.key ? 'primary' : 'ghost')} onClick={() => selectPreset(p.key)}>
                  <Text>{zh ? p.nameZh : p.nameEn}</Text>
                </View>
              ))}
            </View>

            <Text className='bold small' style={{ color: '#fff', display: 'block', marginBottom: '8px' }}>
              {zh ? '核心权重微调' : 'Core Weights'}
            </Text>
            {['pts', 'reb', 'ast', 'stl', 'blk', 'fg3m', 'tov'].map((k) => {
              const s = rules.stats.find((x) => x.key === k)
              if (!s) return null
              return (
                <View key={k} className='row' style={{ justifyContent: 'space-between', padding: '6px 0', borderBottom: '1px solid rgba(255,255,255,0.06)' }}>
                  <Text className='small' style={{ color: '#F1F5F9' }}>{zh ? s.labelZh : s.labelEn}</Text>
                  <View className='row' style={{ gap: '8px' }}>
                    <View className='btn sm ghost' style={{ minHeight: '28px', padding: '0 10px' }} onClick={() => adjustWeight(k, -0.5)}><Text>−</Text></View>
                    <Text className='num bold' style={{ minWidth: '36px', textAlign: 'center', color: '#56D4F0' }}>{s.weight}</Text>
                    <View className='btn sm ghost' style={{ minHeight: '28px', padding: '0 10px' }} onClick={() => adjustWeight(k, 0.5)}><Text>+</Text></View>
                  </View>
                </View>
              )
            })}
          </View>
        )}

        {errMsg ? <Text className='err small' style={{ display: 'block', marginBottom: '10px' }}>{errMsg}</Text> : null}

        <View className={'btn lg primary' + (busy ? ' disabled' : '')} style={{ width: '100%' }} onClick={handleCreate}>
          <Text>{busy ? (zh ? '创建中…' : 'Creating…') : (zh ? '创建房间' : 'Create Room')}</Text>
        </View>
      </View>
    </View>
  )
}
