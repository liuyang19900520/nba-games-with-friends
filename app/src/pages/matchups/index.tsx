// Matchups — Step 2 & Step 3 of core gameplay:
//  - My Starting 5: real daily box-score stats from player_game_stats + FantasyRules breakdown
//  - Friends Room PK: real room leaderboard + 5v5 slot-by-slot head-to-head comparison
//  - Rules Tab: switch presets or tweak weights (persisted to room when owner)
import { View, Text, Input } from '@tarojs/components'
import Taro, { useDidShow } from '@tarojs/taro'
import { useEffect, useMemo, useState } from 'react'
import { api } from '../../lib/api'
import { getLang } from '../../lib/i18n'
import { useTabPage, go } from '../../lib/hooks'
import { addDays, etToday, money } from '../../lib/fmt'
import { headshotOf } from '../../lib/teams'
import { fullName, tableName } from '../../lib/names'
import { FantasyRules, normalizeRules } from '../../lib/fantasy'
import { loadAuthSession, startGoogleOAuth } from '../../lib/supabaseAuth'
import {
  LINEUP_SLOTS, RULE_PRESETS,
  loadLineup, loadCap, loadRule, saveRule, loadRoom, saveRoom, RoomState,
  formatRuleFormula, calcPlayerScore,
} from '../../lib/scoring'
import { Loader, Seg, Img } from '../../components/ui'
import BottomNav from '../../components/BottomNav'
import './index.less'

const TODAY = process.env.TARO_APP_DEFAULT_DATE || etToday()
const zh = () => getLang() === 'zh'

export default function Matchups() {
  useTabPage('matchups')
  const [auth, setAuth] = useState(() => loadAuthSession())
  const initTab = (Taro.getCurrentInstance().router?.params?.tab as any) || 'my5'
  const [tab, setTab] = useState<'my5' | 'friends' | 'history' | 'rules'>(['my5', 'friends', 'history', 'rules'].includes(initTab) ? initTab : 'my5')
  const [saved, setSaved] = useState(() => loadLineup())
  const [cap] = useState(() => loadCap())
  const [rule, setRule] = useState<FantasyRules>(() => loadRule())
  const [room, setRoom] = useState<RoomState>(() => loadRoom())
  const [groups, setGroups] = useState<any[]>([])
  const [gameDate, setGameDate] = useState<string>(() => loadLineup().date || TODAY)
  const [matchupData, setMatchupData] = useState<any>(null)
  const [friendsData, setFriendsData] = useState<any>(null)
  const [friendsLoading, setFriendsLoading] = useState(false)
  const [friendsErr, setFriendsErr] = useState('')
  const [historyData, setHistoryData] = useState<any>(null)
  const [friendCodeInput, setFriendCodeInput] = useState('')
  const [loading, setLoading] = useState(false)
  const [err, setErr] = useState('')
  const [joinCode, setJoinCode] = useState('')
  const [newRoomName, setNewRoomName] = useState('')
  const [selectedUserId, setSelectedUserId] = useState('')

  const buildSlotsQs = (s: Record<string, any>) =>
    LINEUP_SLOTS.map((k) => (s[k.key]?.id ? `${k.key}:${s[k.key].id}` : '')).filter(Boolean).join(',')

  const loadFriendsOnly = async () => {
    const curAuth = loadAuthSession()
    if (!curAuth?.access_token) {
      setFriendsData(null)
      setFriendsErr('')
      return
    }
    setFriendsLoading(true)
    setFriendsErr('')
    try {
      const fr = await api.friends()
      setFriendsData(fr)
    } catch (e: any) {
      setFriendsErr(e?.message || (zh() ? '好友列表加载失败' : 'Failed to load friends'))
    } finally {
      setFriendsLoading(false)
    }
  }

  const loadFriendsAndHistory = async () => {
    const curAuth = loadAuthSession()
    if (!curAuth?.access_token) return
    await Promise.all([
      loadFriendsOnly(),
      api.history().then((hi) => setHistoryData(hi)).catch(() => { /* keep existing */ }),
    ])
  }

  const loadAll = async (targetRoomId?: number | null, silent = false) => {
    if (!silent) {
      setLoading(true)
      setErr('')
    }
    try {
      let activeRoomId = targetRoomId !== undefined ? targetRoomId : room.id
      if (auth?.access_token) {
        const me = await api.me()
        const list: any[] = me?.groups || []
        setGroups(list)

        let pendingInvite = ''
        try { pendingInvite = String(Taro.getStorageSync('pending:invite:v1') || '') } catch (_) {}
        const inviteParam = Taro.getCurrentInstance().router?.params?.invite || pendingInvite
        if (inviteParam) {
          try { Taro.removeStorageSync('pending:invite:v1') } catch (_) {}
          if (!list.some((g) => g.invite_code?.toLowerCase() === inviteParam.toLowerCase())) {
            try {
              const joined = await api.joinGroup(inviteParam)
              if (joined?.group) {
                list.unshift(joined.group)
                setGroups([...list])
                activeRoomId = joined.group.id
                Taro.showToast({ title: zh() ? `已通过邀请加入「${joined.group.name}」` : `Joined ${joined.group.name}`, icon: 'success' })
              }
            } catch (_) { /* ignore invalid invite */ }
          }
        }

        if (targetRoomId === null) {
          const soloRoom: RoomState = { id: null, code: '', name: '个人单排' }
          setRoom(soloRoom)
          saveRoom(soloRoom)
          activeRoomId = null
        } else if (activeRoomId) {
          const matched = list.find((g) => g.id === activeRoomId)
          if (matched) {
            const nextRoom: RoomState = {
              id: matched.id,
              code: matched.invite_code,
              name: matched.name,
              salary_cap: Number(matched.salary_cap) || cap,
              role: matched.role,
              rules: matched.rules,
            }
            setRoom(nextRoom)
            saveRoom(nextRoom)
            if (matched.rules && Array.isArray(matched.rules.stats)) {
              const norm = normalizeRules(matched.rules)
              setRule(norm)
              saveRule(norm)
            }
          } else {
            const soloRoom: RoomState = { id: null, code: '', name: '个人单排' }
            setRoom(soloRoom)
            saveRoom(soloRoom)
            activeRoomId = null
          }
        }
      }

      const slotsQs = !activeRoomId ? buildSlotsQs(saved.slots || {}) : ''
      const data = await api.matchups(gameDate, activeRoomId || null, slotsQs)
      setMatchupData(data)
      if (!silent) {
        await loadFriendsAndHistory()
      } else if (auth?.access_token) {
        api.history().then((hi) => setHistoryData(hi)).catch(() => {})
      }
    } catch (e: any) {
      if (!silent) setErr(e?.message || '加载失败')
    } finally {
      if (!silent) setLoading(false)
    }
  }

  useEffect(() => {
    loadAll()
  }, [gameDate, auth?.access_token])

  const settlementStatus: 'pending' | 'live' | 'missing_stats' | 'final' = matchupData?.settlement_status || 'pending'
  const isFinal = !!matchupData?.is_final
  const hasLiveGames = (matchupData?.entries || []).some((e: any) => (e.live_count || 0) > 0) || settlementStatus === 'live'
  const hasPendingLocked = settlementStatus === 'pending' && (matchupData?.entries || []).some((e: any) => e.locked) && gameDate === TODAY
  const shouldAutoPoll = !isFinal && (hasLiveGames || settlementStatus === 'missing_stats' || hasPendingLocked)
  useEffect(() => {
    if (!shouldAutoPoll) return
    const timer = setInterval(() => { loadAll(undefined, true) }, 60000)
    return () => clearInterval(timer)
  }, [shouldAutoPoll, gameDate, room.id, auth?.access_token])

  useDidShow(() => {
    const nextAuth = loadAuthSession()
    setAuth((prev) => (prev?.access_token === nextAuth?.access_token ? prev : nextAuth))
    const pTab = Taro.getCurrentInstance().router?.params?.tab as any
    if (['my5', 'friends', 'history', 'rules'].includes(pTab)) {
      setTab(pTab)
    }
    const nextSaved = loadLineup()
    setSaved(nextSaved)
    setRule(loadRule())
    setRoom(loadRoom())
  })

  const entries: any[] = matchupData?.entries || []
  const myEntry = entries.find((e) => e.is_me) || null
  const oppEntry = entries.find((e) => e.user_id === selectedUserId && !e.is_me) || entries.find((e) => !e.is_me) || null

  const localSlots = saved.slots || {}
  const localPicked = LINEUP_SLOTS.map((s) => localSlots[s.key]).filter(Boolean)
  const hasLineup = !!myEntry || localPicked.length > 0

  const myRows = useMemo(() => {
    if (myEntry) {
      return LINEUP_SLOTS.map((s) => {
        const item = myEntry.slot_items?.[s.key]
        if (!item) return { slot: s, player: null, box: null, score: null }
        return { slot: s, player: item.player, box: item.box, score: item.score }
      })
    }
    return LINEUP_SLOTS.map((s) => {
      const p = localSlots[s.key]
      if (!p) return { slot: s, player: null, box: null, score: null }
      const box = {
        min: 0, pts: 0, reb: 0, ast: 0, stl: 0, blk: 0, tov: 0, fg3m: 0, fg: '0/0',
        status: 'pre' as const, statusText: auth ? '未锁阵同步' : '本地草稿（登录后实时计分）',
      }
      return { slot: s, player: p, box, score: calcPlayerScore(box, rule) }
    })
  }, [myEntry, localSlots, rule, auth])

  const myTotalScore = myEntry ? Number(myEntry.score) || 0 : 0
  const myTotalSalary = myEntry ? Number(myEntry.salary) || 0 : localPicked.reduce((acc, p) => acc + (Number(p?.salary) || 0), 0)
  const myAgg = myEntry?.agg || { pts: 0, reb: 0, ast: 0, stl: 0, blk: 0, tov: 0 }
  const myRank = myEntry ? (isFinal ? myEntry.rank : myEntry.provisional_rank) || 1 : 1

  const statusMeta = (st: string) => {
    if (st === 'final') return { cls: 'final', label: zh() ? '已结算 · 最终名次' : 'Final · Settled' }
    if (st === 'missing_stats') return { cls: 'missing', label: zh() ? '待补统计 · 临时分' : 'Provisional · Missing Stats' }
    if (st === 'live') return { cls: 'live', label: zh() ? '进行中 · 临时分' : 'Live · Provisional' }
    return { cls: 'pending', label: zh() ? '待开赛' : 'Pending' }
  }
  const curStatus = statusMeta(settlementStatus)

  const handleRequestFriend = async () => {
    const code = friendCodeInput.trim().replace(/^#/, '')
    if (!code) return
    try {
      const res = await api.requestFriend(code)
      setFriendCodeInput('')
      Taro.showToast({ title: res.auto_accepted ? (zh() ? '已互加好友' : 'Friend added') : (zh() ? '已发送好友申请' : 'Request sent'), icon: 'success' })
      await loadFriendsAndHistory()
    } catch (e: any) {
      Taro.showToast({ title: e?.message || '添加失败', icon: 'none' })
    }
  }

  const handleRespondFriend = async (id: number, action: 'accept' | 'decline') => {
    try {
      await api.respondFriend(id, action)
      Taro.showToast({ title: action === 'accept' ? (zh() ? '已接受好友' : 'Accepted') : (zh() ? '已拒绝' : 'Declined'), icon: 'success' })
      await loadFriendsAndHistory()
    } catch (e: any) {
      Taro.showToast({ title: e?.message || '操作失败', icon: 'none' })
    }
  }

  const handleInviteFriendToRoom = async (friendUserId: string, nickname: string) => {
    if (!room.id) return
    try {
      await api.inviteFriendToGroup(room.id, friendUserId)
      Taro.showToast({ title: zh() ? `已将 ${nickname} 加入当前房间` : `Invited ${nickname}`, icon: 'success' })
      await loadAll(room.id)
    } catch (e: any) {
      Taro.showToast({ title: e?.message || '邀请失败', icon: 'none' })
    }
  }

  const applyRule = async (r: FantasyRules) => {
    setRule(r)
    saveRule(r)
    if (room.id && room.role === 'owner' && auth?.access_token) {
      try {
        await api.updateGroupRules(room.id, { rules: r })
        Taro.showToast({ title: zh() ? '已同步房间计分规则' : 'Room rules updated', icon: 'success' })
        await loadAll(room.id)
      } catch (e: any) {
        Taro.showToast({ title: e?.message || '规则保存失败', icon: 'none' })
      }
    }
  }

  const getWeight = (key: string) => rule.stats.find((s) => s.key === key)?.weight ?? 0

  const updateWeight = (key: string, delta: number) => {
    const next: FantasyRules = {
      ...rule,
      stats: rule.stats.map((s) => (s.key === key ? { ...s, weight: Math.round((s.weight + delta) * 10) / 10 } : s)),
    }
    applyRule(next)
  }

  const activePreset = RULE_PRESETS.find((p) => formatRuleFormula(p.rules) === formatRuleFormula(rule))

  const handleCopyInvite = () => {
    if (!room.code) return
    const origin = typeof window !== 'undefined' ? window.location.origin : 'https://nba-v2.vercel.app'
    const link = `${origin}/#/pages/matchups/index?invite=${room.code}`
    const txt = zh()
      ? `来「${room.name}」和我比拼今日 NBA 5人阵容！房间口令：#${room.code}\n${link}`
      : `Join my NBA room #${room.code}: ${link}`
    Taro.setClipboardData({ data: txt }).then(() => Taro.showToast({ title: zh() ? '已复制邀请口令与链接' : 'Invite copied', icon: 'none' })).catch(() => {})
  }

  const handleCreateRoom = async () => {
    if (!auth?.access_token) {
      startGoogleOAuth()
      return
    }
    try {
      const res = await api.createGroup({ name: newRoomName.trim() || `${auth.user.name || 'NBA'} 的老友局`, salary_cap: cap, rules: rule })
      const g = res.group
      const nextRoom: RoomState = { id: g.id, code: g.invite_code, name: g.name, salary_cap: Number(g.salary_cap), role: 'owner', rules: g.rules }
      setRoom(nextRoom)
      saveRoom(nextRoom)
      setNewRoomName('')
      Taro.showToast({ title: zh() ? `已创建房间 #${g.invite_code}` : `Created #${g.invite_code}`, icon: 'success' })
      await loadAll(g.id)
    } catch (e: any) {
      Taro.showToast({ title: e?.message || '创建失败', icon: 'none' })
    }
  }

  const handleJoinRoom = async () => {
    if (!auth?.access_token) {
      startGoogleOAuth()
      return
    }
    const code = joinCode.trim().replace(/^#/, '')
    if (!code) return
    try {
      const res = await api.joinGroup(code)
      const g = res.group
      const nextRoom: RoomState = { id: g.id, code: g.invite_code, name: g.name, salary_cap: Number(g.salary_cap), role: g.role, rules: g.rules }
      setRoom(nextRoom)
      saveRoom(nextRoom)
      setJoinCode('')
      Taro.showToast({ title: zh() ? `已加入房间「${g.name}」` : `Joined ${g.name}`, icon: 'success' })
      await loadAll(g.id)
    } catch (e: any) {
      Taro.showToast({ title: e?.message || '加入失败', icon: 'none' })
    }
  }

  const handleLeaveRoom = () => {
    if (!room.id || !auth?.access_token) return
    Taro.showModal({
      title: zh() ? '退出房间' : 'Leave Room',
      content: zh()
        ? (room.role === 'owner' ? '你是房主，退出后将自动转让房主给最早加入的成员（若无其他成员则自动解散）。确认退出？' : `确认退出「${room.name}」？`)
        : `Leave "${room.name}"?`,
      success: async (res) => {
        if (!res.confirm) return
        try {
          await api.leaveGroup(room.id!)
          const solo: RoomState = { id: null, code: '', name: '个人单排', salary_cap: 185_000_000 }
          setRoom(solo)
          saveRoom(solo)
          Taro.showToast({ title: zh() ? '已退出房间' : 'Left room', icon: 'success' })
          await loadAll(null)
        } catch (e: any) {
          Taro.showToast({ title: e?.message || '操作失败', icon: 'none' })
        }
      },
    })
  }

  const handleDisbandRoom = () => {
    if (!room.id || room.role !== 'owner' || !auth?.access_token) return
    Taro.showModal({
      title: zh() ? '解散房间' : 'Disband Room',
      content: zh() ? `确认解散「${room.name}」？解散后所有成员和该房间历史阵容将被清除。` : `Disband "${room.name}"? This cannot be undone.`,
      success: async (res) => {
        if (!res.confirm) return
        try {
          await api.deleteGroup(room.id!)
          const solo: RoomState = { id: null, code: '', name: '个人单排', salary_cap: 185_000_000 }
          setRoom(solo)
          saveRoom(solo)
          Taro.showToast({ title: zh() ? '已解散房间' : 'Room disbanded', icon: 'success' })
          await loadAll(null)
        } catch (e: any) {
          Taro.showToast({ title: e?.message || '解散失败', icon: 'none' })
        }
      },
    })
  }

  return (
    <View className='page'>
      <View className='mu-h'>
        <View className='mu-top'>
          <View className='flex1' style={{ minWidth: 0 }}>
            <Text className='h-title'>{zh() ? '赛日计分与好友对战' : 'Matchups & Scoring'}</Text>
            <View className='mu-meta-row'>
              <Text className='dim small'>{!room.id && !zh() ? 'Solo Mode' : room.name}{room.code ? ` #${room.code}` : ''}</Text>
              <View className='mu-date-nav'>
                <View className='mu-date-btn' onClick={() => setGameDate(addDays(gameDate, -1))}><Text>‹</Text></View>
                <Text className='small mu-date-txt'>{gameDate}</Text>
                <View className='mu-date-btn' onClick={() => setGameDate(addDays(gameDate, 1))}><Text>›</Text></View>
              </View>
              {hasLiveGames && <Text className='live-t' style={{ fontSize: '11px', whiteSpace: 'nowrap' }}>● LIVE</Text>}
            </View>
          </View>
          <View className='btn sm ghost' style={{ flexShrink: 0, whiteSpace: 'nowrap' }} onClick={() => loadAll()}>
            {loading ? (zh() ? '刷新中...' : '...') : (zh() ? '↻ 刷新赛况' : '↻ Refresh')}
          </View>
        </View>
        <View className='mu-seg'>
          <Seg
            items={[
              ['my5', zh() ? '我的计分' : 'My 5'],
              ['friends', zh() ? '好友 PK' : 'Friends'],
              ['history', zh() ? '战绩' : 'History'],
              ['rules', zh() ? '计分规则' : 'Rules'],
            ]}
            value={tab}
            onChange={(v) => setTab(v as any)}
          />
        </View>
      </View>

      <Loader loading={loading && !matchupData} error={err} onRetry={() => loadAll()}>
        {!hasLineup && tab === 'my5' ? (
          <View className='card mu-empty'>
            <Text className='bold' style={{ fontSize: '15px', color: '#fff', display: 'block' }}>
              {zh() ? '你还没有锁定今日 5 人首发阵容' : 'No 5-player lineup locked yet'}
            </Text>
            <Text className='dim small' style={{ display: 'block', margin: '8px 0 14px' }}>
              {zh() ? '前往 Lineup 球场按薪资帽选满 5 名球员并锁阵，即可参与真实比赛 Box Score 实时计分。' : 'Pick 5 players under the salary cap on Lineup to join live scoring.'}
            </Text>
            <View className='row' style={{ gap: '10px', justifyContent: 'center' }}>
              <View className='btn sm primary' onClick={() => Taro.redirectTo({ url: '/pages/lineup/index' })}>
                {zh() ? '去选 5 名球员 ›' : 'Pick Lineup ›'}
              </View>
              {!auth && (
                <View className='btn sm ghost' onClick={startGoogleOAuth}>
                  {zh() ? 'Google 登录' : 'Sign in'}
                </View>
              )}
            </View>
          </View>
        ) : null}

        {/* TAB 1: MY STARTING 5 SCORING */}
        {tab === 'my5' && hasLineup && (
          <View className='mu-sec'>
            <View className='hero-card card'>
              <View className='hero-top'>
                <View>
                  <View className='row' style={{ gap: '6px', alignItems: 'center' }}>
                    <Text className='dim small'>{zh() ? (isFinal ? '最终 5 人总得分' : '今日 5 人临时得分') : (isFinal ? 'FINAL SCORE' : 'PROVISIONAL SCORE')}</Text>
                    <Text className={'mu-status-pill ' + curStatus.cls}>{curStatus.label}</Text>
                  </View>
                  <View className='row' style={{ alignItems: 'baseline', gap: '6px', marginTop: '2px' }}>
                    <Text className='hero-score'>{myTotalScore.toFixed(1)}</Text>
                    <Text className='orange bold'>{zh() ? '分' : 'PTS'}</Text>
                  </View>
                </View>
                <View style={{ textAlign: 'right' }}>
                  <Text className='dim small'>{zh() ? (isFinal ? '最终排名' : '临时排名') : (isFinal ? 'Final Rank' : 'Provisional')}</Text>
                  <Text className='hero-rank' style={{ display: 'block' }}>
                    {isFinal ? `🏆 #${myRank}` : `临时 #${myRank}`} / {Math.max(1, entries.length)}
                  </Text>
                  <Text className='dim small'>
                    {myTotalSalary ? `${money(myTotalSalary)}${myTotalScore > 0 ? ` · ${(myTotalScore / (myTotalSalary / 1e6)).toFixed(2)} 分/$M` : ''}` : ''}
                  </Text>
                </View>
              </View>

              <View className='agg-grid'>
                {[
                  [zh() ? '得分' : 'PTS', myAgg.pts, 'blue'],
                  [zh() ? '篮板' : 'REB', myAgg.reb, ''],
                  [zh() ? '助攻' : 'AST', myAgg.ast, ''],
                  [zh() ? '抢断' : 'STL', myAgg.stl, 'green'],
                  [zh() ? '盖帽' : 'BLK', myAgg.blk, 'green'],
                  [zh() ? '失误' : 'TOV', myAgg.tov, 'err'],
                ].map(([l, v, cls]) => (
                  <View key={String(l)} className='agg-cell'>
                    <Text className={'agg-v ' + cls}>{v}</Text>
                    <Text className='agg-l'>{l}</Text>
                  </View>
                ))}
              </View>

              <View className='formula-bar' onClick={() => setTab('rules')}>
                <Text className='dim small'>{zh() ? '当前规则：' : 'Rule: '}{activePreset ? (zh() ? activePreset.nameZh : activePreset.nameEn) : (zh() ? '自定义规则' : 'Custom')}</Text>
                <Text className='blue small'>{zh() ? '调整规则 ›' : 'Edit ›'}</Text>
              </View>
            </View>

            <View className='row' style={{ justifyContent: 'space-between', margin: '10px 2px 6px' }}>
              <Text className='dim small'>{zh() ? '球员真实赛况 & 得分拆解' : 'Real Box Score & Breakdown'}</Text>
              <Text className='blue small' onClick={() => Taro.redirectTo({ url: '/pages/lineup/index' })}>
                {zh() ? '调整阵容 ›' : 'Edit Lineup ›'}
              </Text>
            </View>

            {myRows.map(({ slot, player, box, score }) => {
              if (!player || !box || !score) {
                return (
                  <View key={slot.key} className='pcard card' onClick={() => Taro.redirectTo({ url: '/pages/lineup/index' })}>
                    <Text className='dim small'>{slot.key} ({zh() ? slot.labelZh : slot.labelEn}) — {zh() ? '空缺，点击前往补齐' : 'Empty slot'}</Text>
                  </View>
                )
              }
              return (
                <View key={slot.key} className='pcard card'>
                  <View className='pcard-h' onClick={() => go(`/pages/player/index?id=${player.id}`)}>
                    <Img src={headshotOf(player)} size={40} />
                    <View className='flex1' style={{ marginLeft: '8px' }}>
                      <View className='row' style={{ gap: '6px' }}>
                        <Text className='slot-tag'>{slot.key}</Text>
                        <Text className='bold' style={{ color: '#fff', fontSize: '13px' }}>{fullName(player)}</Text>
                        <Text className='orange small'>{money(player.salary)}</Text>
                      </View>
                      <Text className={box.status === 'live' ? 'live-t' : 'dim small'}>{box.statusText}{box.min ? ` · ${box.min} MIN` : ''}</Text>
                    </View>
                    <View style={{ textAlign: 'right' }}>
                      <Text className='blue bold' style={{ fontSize: '17px' }}>{score.total.toFixed(1)}</Text>
                      <Text className='dim small' style={{ display: 'block' }}>{zh() ? '判定得分' : 'PTS'}</Text>
                    </View>
                  </View>

                  <View className='box-grid'>
                    {[
                      ['PTS', box.pts], ['REB', box.reb], ['AST', box.ast],
                      ['STL', box.stl], ['BLK', box.blk], ['TOV', box.tov], ['FG', box.fg],
                    ].map(([k, v]) => (
                      <View key={String(k)} className='box-cell'>
                        <Text className='box-k'>{k}</Text>
                        <Text className='box-v'>{v}</Text>
                      </View>
                    ))}
                  </View>

                  <View className='bd-bar'>
                    <Text className='dim small'>{zh() ? '计分拆解:' : 'Breakdown:'}</Text>
                    <Text className='small' style={{ color: '#cbd5e1' }}>
                      {zh() ? '得分' : 'PTS'}<Text className='blue'>+{score.breakdown.pts}</Text>
                      {' · '}{zh() ? '板' : 'REB'}<Text className='blue'>+{score.breakdown.reb}</Text>
                      {' · '}{zh() ? '助' : 'AST'}<Text className='blue'>+{score.breakdown.ast}</Text>
                      {' · '}{zh() ? '防' : 'DEF'}<Text className='green'>+{score.breakdown.def}</Text>
                      {score.bonusPoints ? <> {' · '}{score.bonusKey === 'tripleDouble' ? '三双' : '两双'}<Text className='orange'>+{score.bonusPoints}</Text></> : null}
                      {' · '}{zh() ? '失' : 'TOV'}<Text className='err'>{score.breakdown.tov}</Text>
                    </Text>
                  </View>
                </View>
              )
            })}
          </View>
        )}

        {/* TAB 2: FRIENDS LEADERBOARD & 5v5 HEAD-TO-HEAD PK */}
        {tab === 'friends' && (
          <View className='mu-sec'>
            {/* Friends List Card (always visible at the top of Friends tab) */}
            <View className='card room-bar'>
              <View className='row' style={{ justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                <Text className='bold' style={{ color: '#fff', fontSize: '14px' }}>
                  👥 {zh() ? `我的好友 (${(friendsData?.friends || []).length})` : `My Friends (${(friendsData?.friends || []).length})`}
                </Text>
                {auth ? (
                  friendsData?.my_friend_code ? (
                    <Text
                      className='blue small'
                      onClick={() => Taro.setClipboardData({ data: friendsData.my_friend_code }).then(() => Taro.showToast({ title: zh() ? '已复制好友码' : 'Copied', icon: 'none' })).catch(() => {})}
                    >
                      {zh() ? `我的好友码: ${friendsData.my_friend_code}` : `Code: ${friendsData.my_friend_code}`}
                    </Text>
                  ) : (
                    <Text className='blue small' onClick={loadFriendsOnly}>
                      {friendsLoading ? (zh() ? '加载中...' : 'Loading...') : (zh() ? '↻ 刷新好友码' : '↻ Refresh')}
                    </Text>
                  )
                ) : (
                  <Text className='blue small' onClick={() => Taro.redirectTo({ url: '/pages/more/index' })}>
                    {zh() ? '去登录 ›' : 'Sign in ›'}
                  </Text>
                )}
              </View>

              {!auth ? (
                <View style={{ padding: '4px 0' }}>
                  <Text className='dim small' style={{ display: 'block', marginBottom: '8px' }}>
                    {zh() ? '登录后可查看你的专属好友码、好友列表，并直接邀好友进房 PK' : 'Sign in to view your friend code, friends list, and invite friends to PK rooms'}
                  </Text>
                  <View className='row' style={{ gap: '8px' }}>
                    <View className='btn sm primary flex1' onClick={startGoogleOAuth}>{zh() ? 'Google 登录' : 'Sign in with Google'}</View>
                    <View className='btn sm ghost' onClick={() => Taro.redirectTo({ url: '/pages/more/index' })}>{zh() ? '邮箱登录' : 'Email Sign in'}</View>
                  </View>
                </View>
              ) : (
                <>
                  <View className='row' style={{ gap: '8px', marginBottom: '6px' }}>
                    <Input
                      className='room-input flex1'
                      placeholder={zh() ? '输入对方好友码添加好友' : 'Enter friend code'}
                      value={friendCodeInput}
                      onInput={(e) => setFriendCodeInput(e.detail.value)}
                    />
                    <View className='btn sm secondary' onClick={handleRequestFriend}>{zh() ? '加好友' : 'Add'}</View>
                  </View>

                  {friendsErr ? (
                    <View className='row' style={{ justifyContent: 'space-between', padding: '6px 2px' }}>
                      <Text className='small' style={{ color: '#F87171' }}>{friendsErr}</Text>
                      <Text className='blue small' onClick={loadFriendsOnly}>{zh() ? '重试' : 'Retry'}</Text>
                    </View>
                  ) : null}

                  {(friendsData?.incoming_requests || []).map((req: any) => (
                    <View key={req.friendship_id} className='lb-row' style={{ marginTop: '6px' }}>
                      <View className='flex1'>
                        <Text className='bold' style={{ color: '#fff', fontSize: '12px' }}>{req.nickname}</Text>
                        <Text className='dim small' style={{ display: 'block' }}>{zh() ? '请求添加你为好友' : 'Sent friend request'}</Text>
                      </View>
                      <View className='row' style={{ gap: '6px' }}>
                        <View className='btn sm primary' onClick={() => handleRespondFriend(req.friendship_id, 'accept')}>{zh() ? '接受' : 'Accept'}</View>
                        <View className='btn sm ghost' onClick={() => handleRespondFriend(req.friendship_id, 'decline')}>{zh() ? '拒绝' : 'Decline'}</View>
                      </View>
                    </View>
                  ))}

                  {(friendsData?.outgoing_requests || []).map((req: any) => (
                    <View key={req.friendship_id} className='row' style={{ justifyContent: 'space-between', padding: '4px 2px' }}>
                      <Text className='dim small'>{req.nickname} ({req.friend_code})</Text>
                      <Text className='dim small'>{zh() ? '等待对方确认' : 'Pending'}</Text>
                    </View>
                  ))}

                  {(friendsData?.friends || []).length > 0 ? (
                    <View style={{ marginTop: '6px' }}>
                      {(friendsData.friends || []).map((fr: any) => {
                        const inCurRoom = (matchupData?.members || []).some((m: any) => m.user_id === fr.user_id)
                        return (
                          <View key={fr.friendship_id} className='row' style={{ justifyContent: 'space-between', padding: '6px 2px' }}>
                            <Text style={{ color: '#F1F5F9', fontSize: '13px' }}>🤝 {fr.nickname} <Text className='dim small'>({fr.friend_code})</Text></Text>
                            {room.id && room.role === 'owner' && !inCurRoom ? (
                              <View className='btn sm secondary' onClick={() => handleInviteFriendToRoom(fr.user_id, fr.nickname)}>
                                {zh() ? '邀进本房' : 'Invite'}
                              </View>
                            ) : (
                              <Text className='dim small'>{inCurRoom ? (zh() ? '已在本房' : 'In room') : (zh() ? '已互加好友' : 'Friends')}</Text>
                            )}
                          </View>
                        )
                      })}
                    </View>
                  ) : (!friendsLoading && !friendsErr && (friendsData?.incoming_requests || []).length === 0 && (friendsData?.outgoing_requests || []).length === 0 ? (
                    <Text className='dim small' style={{ display: 'block', padding: '6px 2px 2px' }}>
                      {zh() ? '暂无好友 · 点击上方好友码复制发给朋友，或输入对方好友码添加' : 'No friends yet — tap your code above to share or enter a friend code to add.'}
                    </Text>
                  ) : null)}
                </>
              )}
            </View>

            {/* Friends Room Card */}
            <View className='card room-bar'>
              {!auth ? (
                <View style={{ textAlign: 'center', padding: '6px 0' }}>
                  <Text className='bold' style={{ color: '#fff', fontSize: '14px', display: 'block' }}>
                    {zh() ? '登录后创建或加入好友房间 PK' : 'Sign in to create or join a room'}
                  </Text>
                  <Text className='dim small' style={{ display: 'block', margin: '4px 0 10px' }}>
                    {zh() ? '与好友使用同一套薪资帽和计分规则，按真实比赛数据实时排行' : 'Compete with friends using real NBA box scores'}
                  </Text>
                  <View className='btn sm primary' onClick={startGoogleOAuth}>{zh() ? 'Google 登录' : 'Sign in with Google'}</View>
                </View>
              ) : (
                <>
                  <View style={{ marginBottom: '8px' }}>
                    <Text className='bold' style={{ color: '#fff', fontSize: '15px', display: 'block' }}>
                      🏀 {!room.id && !zh() ? 'Solo Mode' : room.name}
                    </Text>
                    <Text className='dim small' style={{ display: 'block', marginTop: '3px' }}>
                      {room.code
                        ? (zh() ? `房间口令 #${room.code} · 成员 ${(matchupData?.members || []).length || entries.length} 人 · 已出阵 ${entries.length} 人` : `Room #${room.code} · ${(matchupData?.members || []).length || entries.length} members · ${entries.length} lineups`)
                        : (zh() ? '当前为个人单排，可创建或加入老友局' : 'Solo mode — create or join a room')}
                    </Text>
                  </View>

                  {room.code ? (
                    <View className='room-actions-row'>
                      <View className='btn sm primary flex1' onClick={handleCopyInvite}>{zh() ? '+ 邀请好友' : '+ Invite'}</View>
                      {room.id ? (
                        <View className='btn sm ghost' onClick={handleLeaveRoom}>{zh() ? '退出' : 'Leave'}</View>
                      ) : null}
                      {room.id && room.role === 'owner' ? (
                        <View className='btn sm danger' onClick={handleDisbandRoom}>{zh() ? '解散' : 'Disband'}</View>
                      ) : null}
                    </View>
                  ) : null}

                  {groups.length > 0 && (
                    <View className='row' style={{ gap: '6px', flexWrap: 'wrap', marginBottom: '10px' }}>
                      <View
                        className={'btn sm ' + (!room.id ? 'secondary' : 'ghost')}
                        onClick={() => loadAll(null)}
                      >
                        <Text>{zh() ? '个人单排' : 'Solo'}</Text>
                      </View>
                      {groups.map((g) => (
                        <View
                          key={g.id}
                          className={'btn sm ' + (g.id === room.id ? 'secondary' : 'ghost')}
                          onClick={() => loadAll(g.id)}
                        >
                          <Text>{g.name}</Text>
                        </View>
                      ))}
                    </View>
                  )}

                  <View className='row' style={{ gap: '8px', marginBottom: '8px' }}>
                    <Input
                      className='room-input flex1'
                      placeholder={zh() ? '输入房间口令加入（如 a1b2c3d4）' : 'Enter invite code to join'}
                      value={joinCode}
                      onInput={(e) => setJoinCode(e.detail.value)}
                    />
                    <View className='btn sm ghost' onClick={handleJoinRoom}>{zh() ? '加入房间' : 'Join'}</View>
                  </View>

                  <View className='row' style={{ gap: '8px' }}>
                    <Input
                      className='room-input flex1'
                      placeholder={zh() ? '或输入新房间名称创建老友局' : 'New room name'}
                      value={newRoomName}
                      onInput={(e) => setNewRoomName(e.detail.value)}
                    />
                    <View className='btn sm secondary' onClick={handleCreateRoom}>{zh() ? '创建房间' : 'Create'}</View>
                  </View>
                </>
              )}
            </View>

            <View className='card lb-card'>
              <View className='row' style={{ justifyContent: 'space-between', marginBottom: '8px' }}>
                <Text className='bold' style={{ color: '#fff', fontSize: '13px' }}>
                  {zh() ? '今日好友积分榜（点击查看 5v5）' : 'Friends Leaderboard (Tap for 5v5)'}
                </Text>
                <Text className={'mu-status-pill ' + curStatus.cls}>{curStatus.label}</Text>
              </View>
              {entries.length === 0 ? (
                <Text className='dim small'>{zh() ? '该房间今日暂无已提交阵容，先去 Lineup 选阵吧！' : 'No lineups submitted for today yet.'}</Text>
              ) : (
                entries.map((e) => {
                  const isSel = !e.is_me && oppEntry?.user_id === e.user_id
                  const displayRank = isFinal ? e.rank : e.provisional_rank
                  return (
                    <View
                      key={e.user_id}
                      className={'lb-row' + (e.is_me ? ' me' : '') + (isSel ? ' sel' : '')}
                      onClick={() => !e.is_me && setSelectedUserId(e.user_id)}
                    >
                      <Text className={'lb-rank' + (isFinal && displayRank === 1 ? ' gold' : '')}>
                        {isFinal ? `#${displayRank}` : `~${displayRank}`}
                      </Text>
                      <View className='flex1'>
                        <View className='row' style={{ gap: '6px' }}>
                          <Text className='bold' style={{ color: e.is_me ? '#6EE2F5' : '#fff', fontSize: '13px' }}>
                            {e.is_me ? `${e.nickname} (${zh() ? '我' : 'You'})` : e.nickname}
                          </Text>
                          <Text className='lb-badge'>{e.locked ? (zh() ? '已锁阵' : 'Locked') : (zh() ? '草稿' : 'Draft')}</Text>
                          {isSel && <Text className='pk-badge'>PK</Text>}
                        </View>
                        <View className='row' style={{ gap: '6px', marginTop: '3px' }}>
                          <View className='row'>
                            {LINEUP_SLOTS.map((s) => {
                              const p = e.slot_items?.[s.key]?.player
                              return p ? <Img key={s.key} src={headshotOf(p)} size={18} className='mini-av' /> : null
                            })}
                          </View>
                          <Text className='dim small'>{money(e.salary)}</Text>
                        </View>
                      </View>
                      <View style={{ textAlign: 'right' }}>
                        <Text className={e.is_me ? 'blue bold' : 'bold'} style={{ fontSize: '15px', color: e.is_me ? '#6EE2F5' : '#fff' }}>
                          {Number(e.score || 0).toFixed(1)}
                        </Text>
                        {e.live_count > 0 && <Text className='live-t' style={{ display: 'block' }}>{e.live_count} LIVE</Text>}
                        {!isFinal && e.live_count === 0 && <Text className='dim' style={{ fontSize: '9px', display: 'block' }}>{zh() ? '临时分' : 'Prov.'}</Text>}
                      </View>
                    </View>
                  )
                })
              )}
              {(matchupData?.members || []).filter((m: any) => !m.has_lineup).map((m: any) => (
                <View key={m.user_id} className='lb-row' style={{ opacity: 0.65 }}>
                  <Text className='lb-rank'>—</Text>
                  <View className='flex1'>
                    <Text className='bold' style={{ color: '#cbd5e1', fontSize: '13px' }}>{m.nickname}</Text>
                    <Text className='dim small' style={{ display: 'block' }}>{m.role === 'owner' ? (zh() ? '房主 · 待选阵' : 'Owner · Pending') : (zh() ? '成员 · 待选阵' : 'Member · Pending')}</Text>
                  </View>
                  <Text className='dim small'>{zh() ? '未选阵' : 'Pending'}</Text>
                </View>
              ))}
            </View>

            {myEntry && oppEntry && (
              <View className='card pk-card'>
                <View className='pk-head'>
                  <View>
                    <Text className='dim small'>{zh() ? '我的首发' : 'You'}</Text>
                    <Text className='blue bold' style={{ fontSize: '18px', display: 'block' }}>{Number(myEntry.score).toFixed(1)}</Text>
                  </View>
                  <View style={{ textAlign: 'center' }}>
                    {(() => {
                      const diff = Math.round((myEntry.score - oppEntry.score) * 10) / 10
                      return (
                        <View className={'diff-pill ' + (diff >= 0 ? 'win' : 'lose')}>
                          <Text>{diff >= 0 ? `${zh() ? '领先' : 'UP'} +${diff.toFixed(1)}` : `${zh() ? '落后' : 'DOWN'} ${diff.toFixed(1)}`}</Text>
                        </View>
                      )
                    })()}
                    <Text className='dim small' style={{ display: 'block', marginTop: '3px' }}>{zh() ? '5v5 对位对比' : '5v5 Head-to-Head'}</Text>
                  </View>
                  <View style={{ textAlign: 'right' }}>
                    <Text className='dim small'>{oppEntry.nickname}</Text>
                    <Text className='orange bold' style={{ fontSize: '18px', display: 'block' }}>{Number(oppEntry.score).toFixed(1)}</Text>
                  </View>
                </View>

                <View className='pk-cats'>
                  {[
                    [zh() ? '得分' : 'PTS', 'pts'],
                    [zh() ? '篮板' : 'REB', 'reb'],
                    [zh() ? '助攻' : 'AST', 'ast'],
                    [zh() ? '抢断' : 'STL', 'stl'],
                    [zh() ? '盖帽' : 'BLK', 'blk'],
                  ].map(([l, k]) => {
                    const mv = (myEntry.agg as any)[k] || 0
                    const ov = (oppEntry.agg as any)[k] || 0
                    return (
                      <View key={String(k)} className='pk-cat'>
                        <Text className='dim small'>{l}</Text>
                        <Text className='small bold' style={{ display: 'block', marginTop: '2px' }}>
                          <Text className={mv >= ov ? 'blue' : 'dim'}>{mv}</Text>
                          <Text className='dim'> : </Text>
                          <Text className={ov > mv ? 'orange' : 'dim'}>{ov}</Text>
                        </Text>
                      </View>
                    )
                  })}
                </View>

                {LINEUP_SLOTS.map((s) => {
                  const m = myEntry.slot_items?.[s.key]
                  const o = oppEntry.slot_items?.[s.key]
                  const ms = m?.score?.total || 0
                  const os = o?.score?.total || 0
                  const myWin = ms >= os
                  return (
                    <View key={s.key} className='pk-slot'>
                      <View className='pk-side'>
                        {m?.player ? <Img src={headshotOf(m.player)} size={28} /> : null}
                        <View className='flex1' style={{ marginLeft: '6px', minWidth: 0 }}>
                          <Text className='ell bold' style={{ fontSize: '11px', color: '#fff', display: 'block' }}>
                            {m?.player ? tableName(m.player) : '—'}
                          </Text>
                          <Text className='dim' style={{ fontSize: '10px' }}>
                            {m?.box ? `${m.box.pts}/${m.box.reb}/${m.box.ast}` : '—'}
                          </Text>
                        </View>
                      </View>

                      <View className='pk-mid'>
                        <Text className='slot-tag'>{s.key}</Text>
                        <Text className='small bold' style={{ display: 'block', marginTop: '3px' }}>
                          <Text className={myWin ? 'blue' : 'dim'}>{ms.toFixed(1)}</Text>
                          <Text className='dim'> - </Text>
                          <Text className={!myWin ? 'orange' : 'dim'}>{os.toFixed(1)}</Text>
                        </Text>
                      </View>

                      <View className='pk-side right'>
                        <View className='flex1' style={{ marginRight: '6px', minWidth: 0, textAlign: 'right' }}>
                          <Text className='ell bold' style={{ fontSize: '11px', color: '#fff', display: 'block' }}>
                            {o?.player ? tableName(o.player) : '—'}
                          </Text>
                          <Text className='dim' style={{ fontSize: '10px' }}>
                            {o?.box ? `${o.box.pts}/${o.box.reb}/${o.box.ast}` : '—'}
                          </Text>
                        </View>
                        {o?.player ? <Img src={headshotOf(o.player)} size={28} /> : null}
                      </View>
                    </View>
                  )
                })}
              </View>
            )}
          </View>
        )}

        {/* TAB 3: PRIVATE PERSONAL GAME HISTORY */}
        {tab === 'history' && (
          <View className='mu-sec'>
            {!auth ? (
              <View className='card mu-empty'>
                <Text className='bold' style={{ color: '#fff', fontSize: '14px', display: 'block' }}>
                  {zh() ? '登录后查看个人历史战绩与得分记录' : 'Sign in to view your private game history'}
                </Text>
                <View className='btn sm primary' style={{ marginTop: '10px', display: 'inline-block' }} onClick={startGoogleOAuth}>
                  {zh() ? 'Google 登录' : 'Sign in'}
                </View>
              </View>
            ) : (
              <>
                <View className='card hero-card' style={{ marginBottom: '8px' }}>
                  <Text className='bold' style={{ color: '#fff', fontSize: '13px', display: 'block', marginBottom: '8px' }}>
                    📊 {zh() ? '个人历史总览（仅自己可见）' : 'My History Summary (Private)'}
                  </Text>
                  <View className='agg-grid' style={{ gridTemplateColumns: 'repeat(4, 1fr)' }}>
                    {[
                      [zh() ? '总参赛' : 'Played', historyData?.summary?.total_games ?? 0, ''],
                      [zh() ? '已结算' : 'Final', historyData?.summary?.settled_games ?? 0, 'green'],
                      [zh() ? '场均分' : 'Avg', Number(historyData?.summary?.avg_score || 0).toFixed(1), 'blue'],
                      [zh() ? '最高分' : 'Best', Number(historyData?.summary?.best_score || 0).toFixed(1), 'blue'],
                    ].map(([l, v, cls]) => (
                      <View key={String(l)} className='agg-cell'>
                        <Text className={'agg-v ' + cls}>{v}</Text>
                        <Text className='agg-l'>{l}</Text>
                      </View>
                    ))}
                  </View>
                </View>

                {(historyData?.records || []).length === 0 ? (
                  <View className='card mu-empty'>
                    <Text className='dim small'>{zh() ? '暂无历史锁阵记录，前往 Lineup 锁定一套阵容即可记入战绩。' : 'No locked lineups recorded yet.'}</Text>
                  </View>
                ) : (
                  (historyData.records || []).map((rec: any) => {
                    const sm = statusMeta(rec.status)
                    return (
                      <View key={rec.id} className='card pcard'>
                        <View className='row' style={{ justifyContent: 'space-between', marginBottom: '6px' }}>
                          <View>
                            <Text className='bold' style={{ color: '#fff', fontSize: '13px' }}>{rec.date} · {rec.group_name}</Text>
                            <Text className={'mu-status-pill ' + sm.cls} style={{ marginLeft: '6px' }}>{sm.label}</Text>
                          </View>
                          <View style={{ textAlign: 'right' }}>
                            <Text className='blue bold' style={{ fontSize: '16px' }}>{Number(rec.score || 0).toFixed(1)}</Text>
                            <Text className='dim small' style={{ display: 'block' }}>
                              {rec.is_final && rec.rank != null
                                ? (zh() ? `最终 #${rec.rank}/${rec.total_entries}` : `Final #${rec.rank}/${rec.total_entries}`)
                                : (zh() ? '待结算' : 'Pending')}
                            </Text>
                          </View>
                        </View>
                        <View className='row' style={{ gap: '4px', flexWrap: 'wrap' }}>
                          {LINEUP_SLOTS.map((s) => {
                            const sl = rec.slots?.[s.key]
                            if (!sl) return null
                            return (
                              <Text key={s.key} className='lb-badge' style={{ padding: '2px 6px' }}>
                                {s.key}:{sl.name_zh || sl.name} {sl.dnp ? 'DNP' : Number(sl.score || 0).toFixed(1)}
                              </Text>
                            )
                          })}
                        </View>
                      </View>
                    )
                  })
                )}
              </>
            )}
          </View>
        )}

        {/* TAB 4: SCORING RULES */}
        {tab === 'rules' && (
          <View className='mu-sec'>
            <View className='card rule-card'>
              <View className='row' style={{ justifyContent: 'space-between', marginBottom: '8px' }}>
                <Text className='bold' style={{ color: '#fff', fontSize: '14px' }}>
                  {zh() ? '预设技术统计计分规则' : 'Scoring Rule Presets'}
                </Text>
                <Text className='blue small' onClick={() => go('/pages/fantasy/index')}>
                  {zh() ? '完整 17 项规则编辑器 ›' : 'Full 17-Stat Editor ›'}
                </Text>
              </View>
              <View className='rule-presets'>
                {RULE_PRESETS.map((p) => {
                  const isOn = activePreset?.key === p.key
                  return (
                    <View key={p.key} className={'preset-item' + (isOn ? ' on' : '')} onClick={() => applyRule(p.rules)}>
                      <Text className='bold' style={{ color: isOn ? '#6EE2F5' : '#fff', fontSize: '13px', display: 'block' }}>
                        {zh() ? p.nameZh : p.nameEn}
                      </Text>
                      <Text className='dim small'>{formatRuleFormula(p.rules)}</Text>
                    </View>
                  )
                })}
              </View>
            </View>

            <View className='card rule-card'>
              <Text className='bold' style={{ color: '#fff', fontSize: '14px', display: 'block', marginBottom: '6px' }}>
                {room.id && room.role === 'owner'
                  ? (zh() ? '快捷微调核心权重（房主保存后全房间生效）' : 'Quick Weight Adjustments (Room Owner)')
                  : (zh() ? '快捷微调核心权重（本地预览）' : 'Quick Weight Adjustments')}
              </Text>
              {([
                ['pts', zh() ? '得分 (PTS)' : 'Points (PTS)', 0.5],
                ['reb', zh() ? '篮板 (REB)' : 'Rebounds (REB)', 0.2],
                ['ast', zh() ? '助攻 (AST)' : 'Assists (AST)', 0.5],
                ['stl', zh() ? '抢断 (STL)' : 'Steals (STL)', 0.5],
                ['blk', zh() ? '盖帽 (BLK)' : 'Blocks (BLK)', 0.5],
                ['fg3m', zh() ? '三分命中 (3PM)' : '3-Pointers (3PM)', 0.5],
                ['tov', zh() ? '失误 (TOV)' : 'Turnovers (TOV)', 0.5],
              ] as [string, string, number][]).map(([field, label, step]) => (
                <View key={field} className='w-row'>
                  <Text style={{ color: '#E0EFFF', fontSize: '13px' }}>{label}</Text>
                  <View className='row' style={{ gap: '10px' }}>
                    <View className='cap-step' onClick={() => updateWeight(field, -step)}>-</View>
                    <Text className='w-val'>{getWeight(field)}</Text>
                    <View className='cap-step' onClick={() => updateWeight(field, step)}>+</View>
                  </View>
                </View>
              ))}
            </View>
          </View>
        )}
      </Loader>

      <BottomNav active='matchups' />
    </View>
  )
}
