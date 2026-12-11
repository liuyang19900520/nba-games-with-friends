// Lineup — Step 1 of core gameplay: pick 5 players (C, F1, F2, G1, G2) under the daily salary cap,
// lock lineup before tip-off, then jump to Matchups for live box-score scoring & friends PK.
import { View, Text, Input, ScrollView, Image } from '@tarojs/components'
import Taro, { useDidShow, useShareAppMessage } from '@tarojs/taro'
import { useEffect, useMemo, useState } from 'react'
import { api, asset } from '../../lib/api'
import { getLang } from '../../lib/i18n'
import { useFetch, useTabPage, go } from '../../lib/hooks'
import { addDays, etToday, localTime, money, stat } from '../../lib/fmt'
import { teamName, logoOf, headshotOf } from '../../lib/teams'
import { fullName, tableName } from '../../lib/names'
import {
  Slot, LINEUP_SLOTS, loadLineup, saveLineup, loadCap, saveCap, loadRule, loadRoom, saveRoom, RoomState,
  calcPlayerScore, buildAutoLineup,
} from '../../lib/scoring'
import { IS_WEAPP, loadAuthSession, promptSignIn } from '../../lib/supabaseAuth'
import { Loader, Img } from '../../components/ui'
import BottomNav from '../../components/BottomNav'
import RoomSwitcherSheet from '../../components/RoomSwitcherSheet'
import { SLOTS, STRATEGIES, AiStrategy, AiResult, generateAiLineup } from '../../lib/aiLineup'
import './index.less'

const TODAY = process.env.TARO_APP_DEFAULT_DATE || etToday()
const zh = () => getLang() === 'zh'
const fits = (pos: string, base: string) => String(pos || '').toUpperCase().includes(base)
const slim = (p: any) => ({
  id: p.id, name: p.name, name_zh: p.name_zh, last_name: p.last_name,
  position: p.position, position_zh: p.position_zh, headshot_url: p.headshot_url,
  team: p.team, pts: p.pts, reb: p.reb, ast: p.ast, stl: p.stl, blk: p.blk, min: p.min, salary: p.salary,
})

export default function Lineup() {
  useTabPage('lineup')
  const initSaved = useMemo(() => loadLineup(), [])
  const [auth, setAuth] = useState(() => loadAuthSession())
  const [slots, setSlots] = useState<Partial<Record<Slot, any>>>(initSaved.slots || {})
  const [locked, setLocked] = useState<boolean>(!!initSaved.locked)
  const [cap, setCap] = useState<number>(() => loadCap())
  const [room, setRoom] = useState<RoomState>(() => loadRoom())
  const [groups, setGroups] = useState<any[]>([])
  const [roomSheetOpen, setRoomSheetOpen] = useState(false)
  const [saving, setSaving] = useState(false)
  const [open, setOpen] = useState<Slot | null>(null)
  const [aiOpen, setAiOpen] = useState(false)

  useDidShow(() => {
    const nextAuth = loadAuthSession()
    setAuth((prev) => (prev?.access_token === nextAuth?.access_token ? prev : nextAuth))
    setRoom(loadRoom())
  })

  const rule = useMemo(() => loadRule(), [])
  const allPlayersQ = useFetch(() => api.allPlayers(), [])
  const games = useFetch(() => api.gamesRange(TODAY, addDays(TODAY, 13)), [])

  const pre = (games.data?.games || []).filter((g: any) => (g.state || g.status) === 'pre' || g.status === 'scheduled')
  const night = pre.length ? pre[0].date : null
  const tonight = pre.filter((g: any) => g.date === night)
  const gameDay = night || TODAY
  const startedTeamIds = useMemo(() => {
    const s = new Set<number>()
    for (const g of (games.data?.games || [])) {
      if (g.date === gameDay && g.state !== 'pre' && g.status !== 'scheduled') {
        if (g.home?.id) s.add(Number(g.home.id))
        if (g.away?.id) s.add(Number(g.away.id))
      }
    }
    return s
  }, [games.data, gameDay])

  const loadRoomLineup = async (targetRoom: RoomState) => {
    setRoom(targetRoom)
    saveRoom(targetRoom)
    if (targetRoom.salary_cap) setCap(targetRoom.salary_cap)
    if (!auth?.access_token) return
    try {
      const remote = await api.getLineup(gameDay, targetRoom.id)
      if (remote?.slots && Object.keys(remote.slots).length > 0) {
        setSlots(remote.slots)
        setLocked(!!remote.locked)
        saveLineup({ date: gameDay, locked: !!remote.locked, slots: remote.slots })
      } else {
        setSlots({})
        setLocked(false)
        saveLineup({ date: gameDay, locked: false, slots: {} })
      }
    } catch (_) { /* keep current draft on error */ }
  }

  const handleSelectRoom = async (groupId: number | null) => {
    if (groupId === null) {
      await loadRoomLineup({ id: null, code: '', name: '个人单排', salary_cap: 185_000_000 })
      return
    }
    const matched = groups.find((g) => g.id === groupId)
    if (matched) {
      await loadRoomLineup({
        id: matched.id,
        code: matched.invite_code,
        name: matched.name,
        salary_cap: Number(matched.salary_cap) || 185_000_000,
        role: matched.role,
        rules: matched.rules,
      })
    }
  }

  const handleRoomReady = async (g: any) => {
    setGroups((prev) => [g, ...prev.filter((x) => x.id !== g.id)])
    await loadRoomLineup({
      id: g.id,
      code: g.invite_code,
      name: g.name,
      salary_cap: Number(g.salary_cap) || 185_000_000,
      role: g.role,
      rules: g.rules,
    })
  }

  // Sync active room and saved lineup from backend when signed in
  useEffect(() => {
    if (!auth?.access_token) return
    let active = true
    ;(async () => {
      try {
        const me = await api.me()
        const list: any[] = me?.groups || []
        if (active) setGroups(list)
        let activeRoom = room
        if (room.id) {
          const matched = list.find((g) => g.id === room.id)
          if (matched) {
            activeRoom = {
              id: matched.id,
              code: matched.invite_code,
              name: matched.name,
              salary_cap: Number(matched.salary_cap) || cap,
              role: matched.role,
              rules: matched.rules,
            }
          } else {
            activeRoom = { id: null, code: '', name: '个人单排', salary_cap: 185_000_000 }
          }
          if (active) {
            setRoom(activeRoom)
            saveRoom(activeRoom)
            if (activeRoom.salary_cap) setCap(activeRoom.salary_cap)
          }
        }
        const remote = await api.getLineup(gameDay, activeRoom.id)
        if (active && remote?.slots && Object.keys(remote.slots).length > 0) {
          setSlots(remote.slots)
          setLocked(!!remote.locked)
          saveLineup({ date: gameDay, locked: !!remote.locked, slots: remote.slots })
        }
      } catch (_) { /* keep local draft on offline/error */ }
    })()
    return () => { active = false }
  }, [gameDay, auth?.access_token])

  useEffect(() => {
    saveLineup({ date: gameDay, locked, slots })
  }, [slots, locked, gameDay])

  useEffect(() => {
    saveCap(cap)
  }, [cap])

  const picked = SLOTS.map((s) => slots[s.key]).filter(Boolean)
  const spent = picked.reduce((s, p) => s + (Number(p.salary) || 0), 0)
  const remain = cap - spent
  const overCap = spent > cap
  const pctUsed = Math.min(100, Math.round((spent / cap) * 100))

  const estTotalScore = picked.reduce((sum, p) => {
    return sum + calcPlayerScore({
      min: Number(p.min) || 0, pts: Number(p.pts) || 0, reb: Number(p.reb) || 0,
      ast: Number(p.ast) || 0, stl: Number(p.stl) || 0, blk: Number(p.blk) || 0,
      tov: 0, fg3m: 0, fg: '0/0', status: 'final', statusText: '',
    }, rule).total
  }, 0)

  const syncToServer = async (nextSlots: Partial<Record<Slot, any>>, nextLocked: boolean) => {
    if (!auth?.access_token) return true
    const slotIds: Record<string, number> = {}
    LINEUP_SLOTS.forEach((s) => {
      const p = nextSlots[s.key]
      if (p?.id) slotIds[s.key] = Number(p.id)
    })
    setSaving(true)
    try {
      await api.saveLineup({ date: gameDay, group_id: room.id ?? null, slots: slotIds, locked: nextLocked })
      return true
    } catch (e: any) {
      Taro.showToast({ title: e?.message || '保存失败', icon: 'none', duration: 3000 })
      return false
    } finally {
      setSaving(false)
    }
  }

  const handleAutoFill = () => {
    const pool = allPlayersQ.data?.players || []
    if (!pool.length) return
    const auto = buildAutoLineup(pool, cap, 0)
    const slimmed: Partial<Record<Slot, any>> = {}
    LINEUP_SLOTS.forEach((s) => { if (auto[s.key]) slimmed[s.key] = slim(auto[s.key]) })
    setSlots(slimmed)
    setLocked(false)
    Taro.showToast({ title: zh() ? '已按薪资帽智能凑满 5 人' : 'Auto-filled 5 players under cap', icon: 'none' })
  }

  const handleLock = async () => {
    if (saving) return
    if (picked.length < 5) {
      Taro.showToast({ title: zh() ? `请先选满 5 名球员 (${picked.length}/5)` : `Pick 5 players first (${picked.length}/5)`, icon: 'none' })
      return
    }
    if (overCap) {
      Taro.showToast({ title: zh() ? `薪资超出上限 ${money(Math.abs(remain))}，请换人` : `Over cap by ${money(Math.abs(remain))}`, icon: 'none' })
      return
    }
    if (!auth?.access_token) {
      setLocked(true)
      Taro.showModal({
        title: zh() ? '已本地锁阵' : 'Saved Locally',
        content: IS_WEAPP
          ? (zh() ? '登录账号后可将阵容同步至好友房间并参与真实赛况计分。' : 'Sign in to sync your lineup to rooms.')
          : (zh() ? '登录 Google 账号后可将阵容同步至好友房间并参与真实赛况计分。' : 'Sign in with Google to sync your lineup to rooms.'),
        confirmText: zh() ? (IS_WEAPP ? '去登录' : 'Google 登录') : 'Sign in',
        cancelText: zh() ? '先看计分' : 'Later',
      }).then((r) => { if (r.confirm) promptSignIn() })
      return
    }
    const ok = await syncToServer(slots, true)
    if (ok) {
      setLocked(true)
      Taro.showToast({ title: zh() ? '已锁阵并同步云端！' : 'Lineup locked & synced!', icon: 'success' })
    }
  }

  const handleUnlock = async () => {
    if (saving) return
    const ok = await syncToServer(slots, false)
    if (ok) setLocked(false)
  }

  const share = () => {
    const txt = `${zh() ? '我的今晚阵容' : 'My lineup'} (${gameDay}) · ${money(spent)}\n` +
      SLOTS.map((s) => `${s.base}: ${slots[s.key] ? `${fullName(slots[s.key])} (${money(slots[s.key].salary)})` : '—'}`).join('\n')
    Taro.setClipboardData({ data: txt }).then(() => Taro.showToast({ title: zh() ? '已复制，可粘贴分享' : 'Copied to clipboard', icon: 'none' })).catch(() => {})
  }

  useShareAppMessage(() => ({
    title: room.id && room.code
      ? (zh() ? `我在「${room.name}」选好了今日 NBA 5人阵容，来 PK！` : `I picked my NBA Daily 5 in "${room.name}", come PK!`)
      : (zh() ? `我的今日 NBA 5人薪资帽阵容 (${picked.length}/5) · 来挑战` : `My NBA Daily 5 Lineup (${picked.length}/5)`),
    path: room.id && room.code ? `/pages/matchups/index?invite=${encodeURIComponent(room.code)}` : '/pages/lineup/index',
  }))

  return (
    <View className='page'>
      <View className='lu-h'>
        <View className='lu-top-row'>
          <Text className='lu-title'>{zh() ? <>今晚 <Text className='blue'>5 人首发</Text></> : <>Tonight's <Text className='blue'>Starting 5</Text></>}</Text>
          <View className='room-pill' onClick={() => setRoomSheetOpen(true)}>
            <Text className='room-pill-t'>{!room.id && !zh() ? 'Solo Mode' : room.name} ▾</Text>
          </View>
        </View>
        <Text className='dim small'>
          {picked.length}/5 · {gameDay} · {locked ? (zh() ? '🔒 已锁阵参与今日计分' : '🔒 Locked for scoring') : (zh() ? '赛前可随时调整' : 'Open before tip-off')}
        </Text>
      </View>

      {/* Salary Cap Dashboard */}
      <View className='cap-card card'>
        <View className='cap-row'>
          <View className='row' style={{ gap: '6px' }}>
            <Text className='dim small'>{zh() ? '薪资帽' : 'Salary Cap'}</Text>
            <View className={'cap-badge' + (overCap ? ' over' : picked.length === 5 ? ' ok' : '')}>
              <Text>{overCap ? (zh() ? '超帽' : 'OVER') : picked.length === 5 ? (zh() ? '合规' : 'VALID') : `${picked.length}/5`}</Text>
            </View>
          </View>
          <View className='row' style={{ gap: '6px' }}>
            {!room.id && (
              <View className='cap-step' onClick={() => { setCap((c) => Math.max(130_000_000, c - 10_000_000)); setLocked(false) }}>-</View>
            )}
            <Text className='cap-nums num'>
              <Text className={overCap ? 'err' : 'bold'}>{spent ? money(spent) : '$0'}</Text>
              <Text className='dim'> / {money(cap)}</Text>
            </Text>
            {!room.id && (
              <View className='cap-step' onClick={() => { setCap((c) => Math.min(240_000_000, c + 10_000_000)); setLocked(false) }}>+</View>
            )}
          </View>
        </View>
        <View className='cap-track'>
          <View className={'cap-fill' + (overCap ? ' over' : '')} style={{ width: `${pctUsed}%` }} />
        </View>
        <View className='cap-row' style={{ marginTop: '8px' }}>
          <Text className='dim small num'>
            {zh() ? '剩余空间: ' : 'Remaining: '}
            <Text className={overCap ? 'err' : 'orange'}>{overCap ? `-${money(Math.abs(remain))}` : money(remain)}</Text>
          </Text>
          <Text className='dim small num'>
            {zh() ? '场均预估: ' : 'Avg Est: '}
            <Text className='blue bold'>{picked.length ? `${estTotalScore.toFixed(1)} 分` : '—'}</Text>
          </Text>
        </View>
      </View>

      {/* Interactive Court */}
      <View className='court'>
        <Image className='court-bg' src={asset('/img/court.png')} mode='scaleToFill' />
        {SLOTS.map((s) => {
          const p = slots[s.key]
          const tipLocked = !!(p?.team?.id && startedTeamIds.has(Number(p.team.id)))
          return (
            <View key={s.key} className={'slot ' + s.cls} onClick={() => {
              if (locked) return
              if (tipLocked) {
                Taro.showToast({ title: zh() ? `${fullName(p)} 比赛已开始，无法替换` : 'Game already started', icon: 'none' })
                return
              }
              setOpen(s.key)
            }}>
              <View className={'slot-c' + (p ? ' filled' : '')}>
                {p ? <Img src={headshotOf(p)} size={44} /> : <Text className='slot-plus'>+</Text>}
                {p?.salary ? <Text className='slot-sal num'>{`$${(Number(p.salary) / 1e6).toFixed(1)}M`}</Text> : null}
              </View>
              <Text className='slot-l'>{tipLocked ? '🔒 ' : ''}{p ? tableName(p) : s.base}</Text>
            </View>
          )
        })}
      </View>

      {/* Action Bar — Single Focused Primary CTA + 2 Clean Utilities */}
      <View className='lu-actions'>
        {!locked ? (
          <>
            <View className={'btn lg primary lu-primary-cta' + (picked.length === 5 && !overCap ? '' : ' disabled')} onClick={handleLock}>
              {saving ? (zh() ? '保存中...' : 'Saving...') : (zh() ? `✓ 锁阵 (${picked.length}/5)` : `✓ Lock (${picked.length}/5)`)}
            </View>
            <View className='lu-sub-actions'>
              <View className='btn sm secondary flex1' onClick={handleAutoFill}>{zh() ? '⚡ 凑满' : '⚡ Auto'}</View>
              <View className='btn sm ai-btn flex1' onClick={() => setAiOpen(true)}>✨ {zh() ? 'AI 选阵' : 'AI Pick'}</View>
            </View>
          </>
        ) : (
          <>
            <View className='btn lg primary lu-primary-cta' onClick={() => Taro.redirectTo({ url: '/pages/matchups/index' })}>
              {zh() ? '查看今日计分 & 好友 PK ›' : 'View Scoring & Friends PK ›'}
            </View>
            <View className='lu-sub-actions'>
              <View className='btn sm ghost flex1' onClick={handleUnlock}>{saving ? '...' : (zh() ? '解锁修改' : 'Unlock')}</View>
              <View className='btn sm secondary flex1' onClick={share}>{zh() ? '复制分享' : 'Share'}</View>
            </View>
          </>
        )}
      </View>

      {/* Picked Players (Directly grouped under Court per Gestalt Proximity) */}
      {picked.length > 0 && (
        <View className='lu-sec'>
          <View className='row' style={{ justifyContent: 'space-between', marginBottom: '6px' }}>
            <Text className='lu-sec-t' style={{ margin: 0 }}>{zh() ? `已选阵容 (${picked.length}/5)` : `Selected (${picked.length}/5)`}</Text>
            {!locked && (
              <Text className='dim small' style={{ padding: '4px 6px' }} onClick={() => { setSlots({}); setLocked(false) }}>
                {zh() ? '清空' : 'Clear'}
              </Text>
            )}
          </View>
          {picked.map((p) => {
            const tipLocked = !!(p?.team?.id && startedTeamIds.has(Number(p.team.id)))
            return (
              <PickedCard key={p.id} p={p} locked={locked || tipLocked} tipLocked={tipLocked} onRemove={() => {
                if (locked || tipLocked) return
                setSlots((s) => { const n = { ...s }; (Object.keys(n) as Slot[]).forEach((k) => { if (n[k]?.id === p.id) delete n[k] }); return n })
              }} />
            )
          })}
        </View>
      )}

      {/* Tonight's Games (Reference Strip Below Roster) */}
      <View className='lu-sec'>
        <View className='row' style={{ justifyContent: 'space-between', marginBottom: '6px' }}>
          <Text className='lu-sec-t' style={{ margin: 0 }}>{zh() ? '今晚比赛' : "Tonight's games"} {night ? <Text className='dim small'>({night} ET)</Text> : null}</Text>
          <Text className='dim small'>{auth ? (zh() ? '云端同步' : 'Synced') : (zh() ? '本地草稿' : 'Local draft')}</Text>
        </View>
        <Loader loading={games.loading && !games.data} error={games.error} onRetry={games.reload} empty={!games.loading && !tonight.length}>
          <ScrollView scrollX className='tg'>
            {tonight.map((g: any) => (
              <View key={g.id} className='tg-i card' onClick={() => go(`/pages/game/index?id=${g.id}`)}>
                <View className='row'><Img src={logoOf(g.away)} size={18} round={false} /><Text className='tg-n'>{teamName(g.away)}</Text></View>
                <View className='row'><Img src={logoOf(g.home)} size={18} round={false} /><Text className='tg-n'>{teamName(g.home)}</Text></View>
                <Text className='blue small num'>{localTime(g.start_time)}</Text>
              </View>
            ))}
          </ScrollView>
        </Loader>
      </View>

      {open && (
        <Picker
          slot={open}
          base={SLOTS.find((s) => s.key === open)!.base}
          slots={slots}
          tonight={tonight}
          maxBudget={remain + (Number(slots[open]?.salary) || 0)}
          onClose={() => setOpen(null)}
          onPick={(p) => { setSlots((s) => ({ ...s, [open]: slim(p) })); setLocked(false); setOpen(null) }}
          onRemove={() => { setSlots((s) => { const n = { ...s }; delete n[open]; return n }); setLocked(false); setOpen(null) }}
        />
      )}

      {aiOpen && (
        <AiSheet
          slots={slots}
          tonight={tonight}
          cap={cap}
          onClose={() => setAiOpen(false)}
          onApply={(next) => {
            const mapped: Partial<Record<Slot, any>> = {}
            next.forEach((item) => { mapped[item.slot] = slim(item.player) })
            setSlots(mapped)
            setLocked(false)
            setAiOpen(false)
            Taro.showToast({ title: zh() ? '已应用 AI 推荐阵容' : 'AI lineup applied', icon: 'none' })
          }}
        />
      )}

      <RoomSwitcherSheet
        open={roomSheetOpen}
        auth={auth}
        room={room}
        groups={groups}
        onClose={() => setRoomSheetOpen(false)}
        onSelectRoom={handleSelectRoom}
        onRoomReady={handleRoomReady}
      />
      <BottomNav active='lineup' />
    </View>
  )
}

function PickedCard({ p, locked, tipLocked, onRemove }: { p: any; locked: boolean; tipLocked?: boolean; onRemove: () => void }) {
  return (
    <View className='pc card'>
      <Img src={headshotOf(p)} size={40} />
      <View className='flex1' onClick={() => go(`/pages/player/index?id=${p.id}`)}>
        <Text className='pc-n'>{fullName(p)}{tipLocked ? ' 🔒' : ''}</Text>
        <Text className='dim small'>{teamName(p.team)} · {(zh() && p.position_zh) || p.position}{tipLocked ? (zh() ? ' · 已开赛' : ' · Started') : ''}</Text>
      </View>
      <Stats p={p} />
      {!locked && <Text className='dim pc-x' onClick={onRemove}>✕</Text>}
    </View>
  )
}

const Stats = ({ p }: { p: any }) => (
  <View className='st'>
    {['pts', 'reb', 'ast'].map((k) => (
      <View key={k} className='st-i'>
        <Text className='st-l'>{k.toUpperCase()}</Text>
        <Text className={'st-v' + (k === 'pts' ? ' blue' : '')}>{p[k] != null ? stat(k, p[k]) : '—'}</Text>
      </View>
    ))}
    <View className='st-i sal'>
      <Text className='st-l'>{zh() ? '薪资' : 'SAL'}</Text>
      <Text className='st-v orange'>{p.salary ? money(p.salary) : '—'}</Text>
    </View>
  </View>
)

function Picker({ slot, base, slots, tonight, maxBudget, onClose, onPick, onRemove }: {
  slot: Slot; base: string; slots: any; tonight: any[]; maxBudget: number;
  onClose: () => void; onPick: (p: any) => void; onRemove: () => void
}) {
  const q = useFetch(() => api.allPlayers(), [])
  const [kw, setKw] = useState('')
  const [pos, setPos] = useState(base)
  const [onlyTonight, setOnlyTonight] = useState(tonight.length > 0)
  const [onlyAffordable, setOnlyAffordable] = useState(false)
  const [team, setTeam] = useState('')
  const [limit, setLimit] = useState(40)
  const tonightTeams = useMemo(() => tonight.flatMap((g: any) => [g.away, g.home]), [tonight])
  const taken = new Set(Object.values(slots).filter(Boolean).map((p: any) => p.id))
  const k = kw.trim().toLowerCase()

  const filtered = useMemo(() => (q.data?.players || []).filter((p: any) =>
    (!pos || fits(p.position, pos)) &&
    (!team || p.team?.abbr === team) &&
    (!onlyTonight || tonightTeams.some((x: any) => x.id === p.team?.id)) &&
    (!onlyAffordable || (Number(p.salary) || 0) <= maxBudget) &&
    (!k || String(p.name).toLowerCase().includes(k) || String(p.name_zh || '').includes(kw.trim())))
    .sort((a: any, b: any) => (b.pts ?? -1) - (a.pts ?? -1)), [q.data, pos, team, onlyTonight, onlyAffordable, maxBudget, k, kw, tonightTeams])
  const list = filtered.slice(0, limit)

  return (
    <View className='sheet-mask' onClick={onClose}>
      <View className='sheet' onClick={(e) => e.stopPropagation()}>
        <View className='sheet-h'>
          <View>
            <Text className='bold'>{zh() ? `选择 ${base} 位置球员` : `Pick a ${base}`}</Text>
            <Text className='dim small' style={{ display: 'block' }}>
              {zh() ? `可用预算: ${money(Math.max(0, maxBudget))}` : `Budget: ${money(Math.max(0, maxBudget))}`}
            </Text>
          </View>
          <View className='row' style={{ gap: '12px', alignItems: 'center' }}>
            {slots[slot] && <Text className='orange small' onClick={onRemove}>{zh() ? '移除' : 'Remove'}</Text>}
            <View style={{ padding: '6px 10px', cursor: 'pointer' }} onClick={onClose}>
              <Text className='dim' style={{ fontSize: '16px' }}>✕</Text>
            </View>
          </View>
        </View>
        <Input className='search' placeholder={zh() ? '搜索球员（中/英文）' : 'Search players'} value={kw} onInput={(e) => { setKw(e.detail.value); setLimit(40) }} />
        <ScrollView scrollX className='fchips'>
          {['', 'G', 'F', 'C'].map((x) => (
            <View key={x || 'all'} className={'chip' + (pos === x ? ' on' : '')} onClick={() => { setPos(x); setLimit(40) }}>
              {x || (zh() ? '全部位置' : 'All')}
            </View>
          ))}
          <View className={'chip' + (onlyAffordable ? ' on' : '')} onClick={() => { setOnlyAffordable(!onlyAffordable); setLimit(40) }}>
            {zh() ? '仅看买得起' : 'Affordable'}
          </View>
          {tonight.length > 0 && (
            <View className={'chip' + (onlyTonight ? ' on' : '')} onClick={() => { setOnlyTonight(!onlyTonight); setTeam(''); setLimit(40) }}>
              {zh() ? '仅今晚比赛' : 'Tonight only'}
            </View>
          )}
          {(onlyTonight ? tonightTeams : []).map((x: any) => (
            <View key={x.id} className={'chip' + (team === x.abbr ? ' on' : '')} onClick={() => { setTeam(team === x.abbr ? '' : x.abbr); setLimit(40) }}>
              {teamName(x)}
            </View>
          ))}
        </ScrollView>
        <ScrollView scrollY className='sheet-list'>
          <Loader loading={q.loading && !q.data} error={q.error} onRetry={q.reload} empty={!q.loading && !list.length}>
            {list.map((p: any) => {
              const over = (Number(p.salary) || 0) > maxBudget && !taken.has(p.id)
              return (
                <View key={p.id} className={'pk card' + (taken.has(p.id) ? ' taken' : '')} onClick={() => !taken.has(p.id) && onPick(p)}>
                  <View className='pk-img'><Img src={headshotOf(p)} size={48} /><Image className='pk-logo' src={logoOf(p.team)} /></View>
                  <View className='flex1'>
                    <View className='row' style={{ gap: '6px' }}>
                      <Text className='pc-n'>{fullName(p)}{p.injury_status ? ' 🚑' : ''}</Text>
                      {over && <Text className='over-tag'>{zh() ? '超预算' : 'Over'}</Text>}
                    </View>
                    <Text className='dim small'>{teamName(p.team)} · {(zh() && p.position_zh) || p.position}{p.gp != null ? ` · ${p.gp}${zh() ? '场' : ' GP'}` : ''}</Text>
                    <Stats p={p} />
                  </View>
                  <View className={'pk-add' + (taken.has(p.id) ? ' done' : '')}>{taken.has(p.id) ? '✓' : '+'}</View>
                </View>
              )
            })}
            {filtered.length > list.length && (
              <View className='btn sm ghost' style={{ margin: '10px auto', display: 'block', textAlign: 'center' }} onClick={() => setLimit((n) => n + 40)}>
                <Text>{zh() ? `加载更多 (${list.length}/${filtered.length})` : `Load more (${list.length}/${filtered.length})`}</Text>
              </View>
            )}
          </Loader>
        </ScrollView>
      </View>
    </View>
  )
}

function AiSheet({ slots, tonight, cap, onClose, onApply }: { slots: Partial<Record<Slot, any>>; tonight: any[]; cap: number; onClose: () => void; onApply: (picks: AiResult['picks']) => void }) {
  const q = useFetch(() => api.allPlayers(), [])
  const [strategy, setStrategy] = useState<AiStrategy>('balanced')
  const [onlyTonight, setOnlyTonight] = useState(tonight.length > 0)
  const [skipInjured, setSkipInjured] = useState(true)
  const [respectCap, setRespectCap] = useState(true)
  const [keepExisting, setKeepExisting] = useState(false)
  const [variation, setVariation] = useState(0)
  const [thinking, setThinking] = useState(false)
  const [result, setResult] = useState<AiResult | null>(null)
  const existingCount = Object.values(slots).filter(Boolean).length

  useEffect(() => {
    const players = q.data?.players
    if (!players || !players.length) return
    setThinking(true)
    const timer = setTimeout(() => {
      const res = generateAiLineup(players, tonight, slots, {
        strategy, onlyTonight, skipInjured, keepExisting, maxCap: respectCap ? cap : undefined, variation,
      })
      setResult(res)
      setThinking(false)
    }, 320)
    return () => clearTimeout(timer)
  }, [q.data, strategy, onlyTonight, skipInjured, respectCap, keepExisting, cap, variation])

  const activeStrategy = STRATEGIES.find((s) => s.key === strategy)!

  return (
    <View className='sheet-mask' onClick={onClose}>
      <View className='sheet ai-sheet' onClick={(e) => e.stopPropagation()}>
        <View className='sheet-h'>
          <View className='row' style={{ gap: '6px' }}>
            <Text className='bold ai-title'>✨ {zh() ? 'AI 智能选阵' : 'AI Lineup Assistant'}</Text>
          </View>
          <Text className='dim' onClick={onClose}>✕</Text>
        </View>

        <ScrollView scrollX className='fchips'>
          {STRATEGIES.map((s) => (
            <View key={s.key} className={'chip' + (strategy === s.key ? ' on' : '')} onClick={() => { setStrategy(s.key); setVariation(0) }}>
              {zh() ? s.zh : s.en}
            </View>
          ))}
        </ScrollView>

        <Text className='dim small ai-desc'>{zh() ? activeStrategy.descZh : activeStrategy.descEn}</Text>

        <View className='ai-opts'>
          <View className={'chip sm' + (respectCap ? ' on' : '')} onClick={() => setRespectCap(!respectCap)}>
            {respectCap ? '✓ ' : ''}{zh() ? `符合薪资帽 (${money(cap)})` : `Under ${money(cap)}`}
          </View>
          {tonight.length > 0 && (
            <View className={'chip sm' + (onlyTonight ? ' on' : '')} onClick={() => setOnlyTonight(!onlyTonight)}>
              {onlyTonight ? '✓ ' : ''}{zh() ? '仅今晚比赛' : 'Tonight only'}
            </View>
          )}
          <View className={'chip sm' + (skipInjured ? ' on' : '')} onClick={() => setSkipInjured(!skipInjured)}>
            {skipInjured ? '✓ ' : ''}{zh() ? '避开伤病' : 'Skip injured'}
          </View>
          {existingCount > 0 && (
            <View className={'chip sm' + (keepExisting ? ' on' : '')} onClick={() => setKeepExisting(!keepExisting)}>
              {keepExisting ? '✓ ' : ''}{zh() ? `保留已选(${existingCount})` : `Keep picked (${existingCount})`}
            </View>
          )}
        </View>

        <ScrollView scrollY className='sheet-list'>
          <Loader loading={(q.loading && !q.data) || thinking} error={q.error} onRetry={q.reload} empty={!q.loading && !thinking && (!result || !result.picks.length)}>
            {result && (
              <View>
                <View className='ai-sum card'>
                  <View className='ai-sum-row'>
                    <Text className='small dim'>{zh() ? '推荐阵容场均合计' : 'Combined averages'}</Text>
                    <Text className={'small ' + (result.summary.salary > cap ? 'err' : 'orange')}>
                      {result.summary.salary ? `${money(result.summary.salary)} / ${money(cap)}` : ''}
                    </Text>
                  </View>
                  <View className='ai-sum-vals'>
                    <Text className='blue bold'>{stat('pts', result.summary.pts)} {zh() ? '分' : 'PTS'}</Text>
                    <Text className='dim'>·</Text>
                    <Text className='bold'>{stat('reb', result.summary.reb)} {zh() ? '板' : 'REB'}</Text>
                    <Text className='dim'>·</Text>
                    <Text className='bold'>{stat('ast', result.summary.ast)} {zh() ? '助' : 'AST'}</Text>
                  </View>
                  {result.usedFallbackPool && (
                    <Text className='orange small ai-warn'>
                      {zh() ? '今晚比赛球队不足以填满全部位置，已自动从联盟活跃球员中补齐。' : 'Not enough tonight-game players for all slots; filled from active pool.'}
                    </Text>
                  )}
                </View>

                {result.picks.map((item) => (
                  <View key={item.slot} className='ai-pick card'>
                    <View className={'ai-badge' + (item.isExisting ? ' kept' : '')}>{item.base}</View>
                    <View className='pk-img'>
                      <Img src={headshotOf(item.player)} size={44} />
                      <Image className='pk-logo' src={logoOf(item.player.team)} />
                    </View>
                    <View className='flex1'>
                      <View className='row' style={{ gap: '6px' }}>
                        <Text className='pc-n'>{fullName(item.player)}</Text>
                        <Text className='dim small'>{teamName(item.player.team)}</Text>
                      </View>
                      <Text className='ai-reason'>{item.reason}</Text>
                      <Stats p={item.player} />
                    </View>
                  </View>
                ))}
              </View>
            )}
          </Loader>
        </ScrollView>

        <View className='ai-foot'>
          <View className='btn ghost ai-foot-btn' onClick={() => setVariation((v) => v + 1)}>
            🔄 {zh() ? '换一批' : 'Regenerate'}
          </View>
          <View className='btn ai-foot-btn ai-apply' onClick={() => result && result.picks.length && onApply(result.picks)}>
            ✓ {zh() ? '应用到球场' : 'Apply Lineup'}
          </View>
        </View>
      </View>
    </View>
  )
}

