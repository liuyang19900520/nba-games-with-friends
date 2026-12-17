// D7 Player Detail Page (球员).
// Supports:
//  - Picker-origin flow (`fromPicker=1&slot=...`): sticky "选入 F2" CTA returning to next slot / roster
//  - Browse-origin flow: "加入阵容" with room/date/slot & cap-diff confirmation (stays on player page!)
//  - Collapsible Advanced / Career / Raw stats; Game Log defaults to real basketball stats with opt-in simulator column.
import { View, Text } from '@tarojs/components'
import Taro, { useDidShow, useRouter } from '@tarojs/taro'
import { useEffect, useMemo, useState } from 'react'
import { api } from '../../lib/api'
import { t, getLang, useLang } from '../../lib/i18n'
import { useFetch, go } from '../../lib/hooks'
import { teamName, teamColor, logoOf, headshotOf } from '../../lib/teams'
import { localDayOfIso, localToday, money, moneyExact, shortMd, slateLocalDate, slateLocalShort, smartLocalTipoff, stat } from '../../lib/fmt'
import { autoCols, label } from '../../lib/stats'
import { fullName } from '../../lib/names'
import { calcFantasyScore } from '../../lib/fantasy'
import { readFantasyRules } from '../../lib/fantasyStorage'
import { DEFAULT_SALARY_CAP, Slot } from '../../lib/scoring'
import {
  ORDERED_SLOTS, slotLabel, playerFitsSlot, getPlayerGameInfo, findNextEmptySlot,
} from '../../lib/eligibility'
import {
  loadActiveContext, loadScopedDraft, saveScopedDraft, loadEditCopy, saveEditCopy, slimPlayer, soloRoomState,
} from '../../lib/sessionStore'
import { loadPickerContext, patchPickerContext, safeBack } from '../../lib/intent'
import { Loader, Img, Tabs, Table, KV, Section, Seg } from '../../components/ui'
import './index.less'

const BASIC = ['pts', 'reb', 'ast', 'stl', 'blk', 'min', 'fg_pct', 'fg3_pct', 'ft_pct', 'tov', 'gp', 'gs']

function StatGrid({ obj, order }: { obj: any; order: string[] }) {
  const keys = Object.keys(obj || {})
  const sorted = [...order.filter((k) => keys.includes(k)), ...keys.filter((k) => !order.includes(k))]
  if (!sorted.length) return <Loader empty />
  return (
    <View className='sgrid card'>
      {sorted.map((k) => {
        const s = obj[k]
        const v = s && typeof s === 'object' ? s.value : s
        const r = s && typeof s === 'object' ? s.rank : null
        return (
          <View key={k} className='sg'>
            <Text className='sg-v'>{stat(k, v)}</Text>
            <Text className='sg-l'>{label(k)}</Text>
            {r != null && <Text className='chip-red'>{getLang() === 'zh' ? `第${r}` : `#${r}`}</Text>}
          </View>
        )
      })}
    </View>
  )
}

export default function PlayerPage() {
  const params = useRouter().params as any
  const id = String(params.id || '')
  const fromPicker = params.fromPicker === '1'
  const pickerSlotParam = (params.slot as Slot) || undefined

  const lang = useLang()
  const zh = lang === 'zh'
  const [tab, setTab] = useState<'stats' | 'games' | 'info'>('stats')
  const [stype, setStype] = useState('2')
  const [advOpen, setAdvOpen] = useState(false)
  const [careerOpen, setCareerOpen] = useState(false)
  const [showSimCol, setShowSimCol] = useState(false)
  const [fantasyRules, setFantasyRules] = useState(readFantasyRules)
  const [addSheetOpen, setAddSheetOpen] = useState(false)
  const [addedBanner, setAddedBanner] = useState('')

  useDidShow(() => setFantasyRules(readFantasyRules()))

  const base = useFetch(() => api.player(id), [id])
  const cur = base.data?.season
  const q = useFetch(() => (stype === String(base.data?.season_type ?? 2) || !cur ? Promise.resolve(base.data) : api.player(id, cur, +stype)), [id, stype, cur])
  const glog = useFetch(() => (cur ? api.gamelog(id, cur, +stype).catch(() => null) : Promise.resolve(null)), [id, stype, cur])
  const d = q.data || base.data || {}
  const p = d.player

  // Load games for the active/picker gameDate to verify eligibility for picking
  const pickerCtx = useMemo(() => (fromPicker ? loadPickerContext() : null), [fromPicker])
  const activeCtx = useMemo(() => loadActiveContext(), [])
  const targetGameDate = pickerCtx?.gameDate || activeCtx?.gameDate || ''
  const targetRoomId = pickerCtx ? pickerCtx.roomId : (activeCtx?.roomId ?? null)
  const targetRoomName = pickerCtx ? pickerCtx.roomName : (activeCtx?.room?.id ? activeCtx.room.name : (zh ? '个人单排' : 'Solo'))
  const targetCap = pickerCtx ? pickerCtx.cap : (activeCtx?.room?.id ? (Number(activeCtx.room.salary_cap) || DEFAULT_SALARY_CAP) : DEFAULT_SALARY_CAP)

  const dayGamesQ = useFetch(() => (targetGameDate ? api.games(targetGameDate) : Promise.resolve({ games: [] })), [targetGameDate])
  const dayGames: any[] = dayGamesQ.data?.games || []

  useEffect(() => {
    if (p) Taro.setNavigationBarTitle({ title: (lang === 'zh' && p.name_zh) || p.name }).catch(() => {})
  }, [p, lang])

  const pWithStats = useMemo(() => {
    if (!p) return null
    const avg = d.averages || {}
    const val = (x: any) => (x && typeof x === 'object' ? x.value : x)
    return {
      ...p,
      pts: val(avg.pts),
      reb: val(avg.reb),
      ast: val(avg.ast),
      stl: val(avg.stl),
      blk: val(avg.blk),
      min: val(avg.min),
      gp: val(avg.gp),
    }
  }, [p, d.averages])

  const gInfo = useMemo(
    () => (pWithStats && targetGameDate ? getPlayerGameInfo(pWithStats, dayGames, targetGameDate) : null),
    [pWithStats, dayGames, targetGameDate],
  )

  // Evaluate picker-origin eligibility
  const pickerSlot: Slot = pickerSlotParam || pickerCtx?.slot || 'C'
  const pickerEval = useMemo(() => {
    if (!fromPicker || !pickerCtx || !pWithStats) return null
    const curSlots = pickerCtx.editingLocked
      ? (loadEditCopy(pickerCtx.roomId, pickerCtx.gameDate) || {})
      : (loadScopedDraft(pickerCtx.roomId, pickerCtx.gameDate).slots || {})
    const existingSlot = ORDERED_SLOTS.find((s) => Number(curSlots[s.key]?.id || 0) === Number(pWithStats.id))
    if (existingSlot) return { ok: false, reason: zh ? `已在 ${slotLabel(existingSlot.key, 'zh')}` : `Already in ${existingSlot.key}` }
    if (!playerFitsSlot(pWithStats, pickerSlot)) return { ok: false, reason: zh ? `位置不符 (${pWithStats.position || '-'})` : 'Position mismatch' }
    if (gInfo && gInfo.status !== 'eligible') {
      return { ok: false, reason: gInfo.status === 'started' ? (zh ? '比赛已开赛' : 'Game started') : (zh ? '本日无可选比赛' : 'No eligible game') }
    }
    const otherSpent = ORDERED_SLOTS.reduce((sum, s) => (s.key === pickerSlot ? sum : sum + (Number(curSlots[s.key]?.salary) || 0)), 0)
    const avail = targetCap - otherSpent
    const sal = Number(pWithStats.salary) || 0
    if (sal > avail) return { ok: false, reason: zh ? `超预算 ${moneyExact(sal - avail)}` : `Over cap ${moneyExact(sal - avail)}` }
    return { ok: true, reason: '', curSlots }
  }, [fromPicker, pickerCtx, pWithStats, pickerSlot, gInfo, targetCap, zh])

  const handleConfirmPickerSelect = () => {
    if (!pickerEval?.ok || !pickerCtx || !pWithStats) return
    const next = { ...pickerEval.curSlots, [pickerSlot]: slimPlayer(pWithStats) }
    if (pickerCtx.editingLocked) saveEditCopy(pickerCtx.roomId, pickerCtx.gameDate, next)
    else saveScopedDraft(pickerCtx.roomId, pickerCtx.gameDate, next)

    if (pickerCtx.mode === 'replace') {
      Taro.navigateBack({ delta: 2 }).catch(() => Taro.redirectTo({ url: '/pages/lineup/index' }))
      return
    }
    const nextEmpty = findNextEmptySlot(next, pickerSlot)
    if (!nextEmpty) {
      Taro.navigateBack({ delta: 2 }).catch(() => Taro.redirectTo({ url: '/pages/lineup/index' }))
    } else {
      patchPickerContext({ slot: nextEmpty, searchQuery: '' })
      safeBack('/pages/picker/index')
    }
  }

  // Browse-origin eligible slots
  const compatibleSlots = useMemo(() => {
    if (!pWithStats || !gInfo || gInfo.status !== 'eligible') return []
    return ORDERED_SLOTS.filter((s) => playerFitsSlot(pWithStats, s.key))
  }, [pWithStats, gInfo])

  const handleBrowseAddToSlot = (slotKey: Slot) => {
    if (!pWithStats || !targetGameDate) return
    const curSlots = loadScopedDraft(targetRoomId, targetGameDate).slots || {}
    const alreadyIn = ORDERED_SLOTS.find((s) => Number(curSlots[s.key]?.id || 0) === Number(pWithStats.id))
    if (alreadyIn) {
      Taro.showToast({ title: zh ? `已在 ${slotLabel(alreadyIn.key, 'zh')}` : `Already in ${alreadyIn.key}`, icon: 'none' })
      return
    }
    const oldPlayer = curSlots[slotKey]
    const otherSpent = ORDERED_SLOTS.reduce((sum, s) => (s.key === slotKey ? sum : sum + (Number(curSlots[s.key]?.salary) || 0)), 0)
    const nextTotal = otherSpent + (Number(pWithStats.salary) || 0)
    if (nextTotal > targetCap) {
      Taro.showToast({ title: zh ? `将超出薪资帽 ${moneyExact(nextTotal - targetCap)}` : `Exceeds cap by ${moneyExact(nextTotal - targetCap)}`, icon: 'none' })
      return
    }

    const doWrite = () => {
      const next = { ...curSlots, [slotKey]: slimPlayer(pWithStats) }
      saveScopedDraft(targetRoomId, targetGameDate, next)
      setAddSheetOpen(false)
      setAddedBanner(zh ? `已加入「${targetRoomName} · ${slateLocalShort(targetGameDate, dayGames)}」${slotLabel(slotKey, 'zh')}` : `Added to ${targetRoomName} (${slotKey})`)
    }

    if (oldPlayer) {
      const diff = (Number(pWithStats.salary) || 0) - (Number(oldPlayer.salary) || 0)
      Taro.showModal({
        title: zh ? `替换 ${slotLabel(slotKey, 'zh')}？` : `Replace ${slotKey}?`,
        content: zh
          ? `换出 ${fullName(oldPlayer)}（${money(oldPlayer.salary)}），换入 ${fullName(pWithStats)}（${money(pWithStats.salary)}），薪资变化 ${diff >= 0 ? `+${moneyExact(diff)}` : `−${moneyExact(Math.abs(diff))}`}。`
          : `Swap out ${fullName(oldPlayer)} for ${fullName(pWithStats)}?`,
        confirmText: zh ? '确认替换' : 'Swap',
        cancelText: zh ? '取消' : 'Cancel',
        success: (r) => { if (r.confirm) doWrite() },
      })
    } else {
      doWrite()
    }
  }

  const color = teamColor(p?.team)
  const games: any[] = (glog.data?.game_log || glog.data?.games || d.game_log || []).map((g: any) => ({
    ...g,
    ...(showSimCol ? { fantasy: g.dnp || g.minutes === 'DNP' ? undefined : calcFantasyScore(g, fantasyRules).score } : {}),
    ha: g.home_away === 'home' ? (zh ? '主' : 'H') : (zh ? '客' : 'A'),
  }))
  const seasons: any[] = d.seasons || []
  const inj = p?.injury

  return (
    <View className='page' style={{ paddingBottom: fromPicker ? 'calc(96px + env(safe-area-inset-bottom, 0px))' : 'calc(24px + env(safe-area-inset-bottom, 0px))' }}>
      <View className='sub-nav'>
        <View className='sub-back' onClick={() => safeBack(fromPicker ? '/pages/picker/index' : '/pages/standings/index')}>
          <Text>‹ {fromPicker ? (zh ? '返回选人' : 'Picker') : (zh ? '返回' : 'Back')}</Text>
        </View>
        <Text className='sub-title' style={{ textAlign: 'center' }}>{p ? fullName(p) : (zh ? '球员资料' : 'Player')}</Text>
        {!fromPicker && compatibleSlots.length > 0 && (
          <View className='sub-right' onClick={() => setAddSheetOpen(true)}>
            <Text>{zh ? '加入阵容' : 'Add'}</Text>
          </View>
        )}
      </View>

      {addedBanner && (
        <View style={{ margin: '10px 16px 0', padding: '10px 12px', borderRadius: '10px', background: 'rgba(52,211,153,0.12)', border: '1px solid rgba(52,211,153,0.35)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
          <Text className='small' style={{ color: '#34D399', fontWeight: 600 }}>{addedBanner}</Text>
          <Text className='small blue bold' style={{ cursor: 'pointer', flexShrink: 0 }} onClick={() => Taro.redirectTo({ url: '/pages/lineup/index' })}>
            {zh ? '查看阵容 ›' : 'View ›'}
          </Text>
        </View>
      )}

      <Loader loading={base.loading && !base.data} error={base.error} onRetry={base.reload}>
        {p && (
          <View className='phead' style={{ background: `linear-gradient(160deg, ${color}bb 0%, ${color}55 48%, #0D121D 100%)` }}>
            <View className='row'>
              <Img src={headshotOf(p)} size={76} className='ph-img' />
              <View className='flex1' style={{ marginLeft: '12px' }}>
                <Text className='ph-name'>{fullName(p)}</Text>
                <Text className='ph-sub'>{p.name}</Text>
                {p.team && (
                  <View className='ph-team' onClick={() => go(`/pages/team/index?id=${p.team.id}`)}>
                    <Img src={logoOf(p.team)} size={16} round={false} />
                    <Text>{teamName(p.team, true)} ›</Text>
                  </View>
                )}
              </View>
            </View>
            <View className='th-bar'>
              <View className='th-i'><Text className='th-v'>{(zh && p.position_zh) || p.position || '-'}</Text><Text className='th-l'>#{p.jersey ?? '-'}</Text></View>
              <View className='th-i'><Text className='th-v'>{p.salary ? money(p.salary) : '-'}</Text><Text className='th-l'>{t('salary')}</Text></View>
              <View className='th-i'><Text className='th-v'>{p.age ?? '-'}</Text><Text className='th-l'>{t('age')}</Text></View>
              <View className='th-i'><Text className='th-v'>{gInfo?.startTime ? smartLocalTipoff(gInfo.startTime, localToday()) : (gInfo?.tipoffLabel || '-')}</Text><Text className='th-l'>{zh ? '下场开球' : 'Next Tip'}</Text></View>
            </View>
            {inj && (
              <View className='ph-inj'>
                🚑 {typeof inj === 'string' ? inj : [inj.status_zh && zh ? inj.status_zh : inj.status, inj.type, inj.detail, inj.return_date].filter(Boolean).join(' · ')}
              </View>
            )}
          </View>
        )}

        <Tabs sticky value={tab} onChange={(k) => setTab(k as any)} items={[['stats', t('stats')], ['games', zh ? '逐场' : 'Log'], ['info', t('info')]]} />

        {tab !== 'info' && (
          <View className='pad row' style={{ justifyContent: 'space-between', gap: '8px' }}>
            <Seg items={[['2', t('regular')], ['3', t('postseason')], ['1', t('preseason')]]} value={stype} onChange={setStype} />
            <Text className='dim small'>{d.season ? `${d.season - 1}-${String(d.season).slice(2)}` : ''}</Text>
          </View>
        )}

        {tab === 'stats' && (
          <Loader loading={q.loading && !q.data} error={q.error} onRetry={q.reload}>
            <Section title={t('basicStats')}><StatGrid obj={d.averages} order={BASIC} /></Section>

            {/* Collapsible Advanced Stats */}
            {d.advanced && Object.keys(d.advanced).length > 0 && (
              <Section
                title={t('advStats')}
                extra={<Text className='blue small' onClick={() => setAdvOpen((v) => !v)}>{advOpen ? (zh ? '收起 ▲' : 'Hide ▲') : (zh ? '展开 ⌄' : 'Show ⌄')}</Text>}
              >
                {advOpen && <StatGrid obj={d.advanced} order={['per', 'nba_rating', 'ts_pct', 'efg_pct', 'usage_rate', 'vorp']} />}
              </Section>
            )}

            {/* Collapsible Career Seasons */}
            {seasons.length > 0 && (
              <Section
                title={t('career')}
                extra={<Text className='blue small' onClick={() => setCareerOpen((v) => !v)}>{careerOpen ? (zh ? '收起 ▲' : 'Hide ▲') : (zh ? '展开 ⌄' : 'Show ⌄')}</Text>}
              >
                {careerOpen && (
                  <Table
                    rows={seasons}
                    firstWidth={86}
                    firstHead={t('season')}
                    cols={autoCols(seasons, ['gp', 'min', 'pts', 'reb', 'ast', 'stl', 'blk', 'fg_pct', 'fg3_pct', 'ft_pct'])}
                    first={(s) => <Text className='small'>{s.label || s.season} {s.team_abbr || ''}</Text>}
                  />
                )}
              </Section>
            )}
          </Loader>
        )}

        {tab === 'games' && (
          <View className='pad'>
            <View className='row' style={{ justifyContent: 'flex-end', marginBottom: '8px' }}>
              <Text className='small blue' style={{ cursor: 'pointer' }} onClick={() => setShowSimCol((v) => !v)}>
                {showSimCol ? (zh ? '隐藏本机试算列' : 'Hide Sim') : (zh ? '显示本机试算分' : 'Show Sim Score')}
              </Text>
            </View>
            <Loader loading={glog.loading} empty={!games.length}>
              <Table
                rows={games}
                firstWidth={96}
                firstHead={zh ? '比赛' : 'Game'}
                onRow={(g) => g.game_id && go(`/pages/game/index?id=${g.game_id}`)}
                cols={Array.from(new Set([
                  'ha', 'result', 'score',
                  ...(showSimCol ? ['fantasy'] : []),
                  ...autoCols(games, ['min', 'pts', 'reb', 'ast', 'stl', 'blk', 'tov', 'fgm', 'fga', 'fg3m', 'fg3a', 'plus_minus']),
                ]))}
                first={(g) => <Text className='small'>{shortMd(localDayOfIso(g.start_time, slateLocalDate(g.date)))} {g.home_away === 'home' ? 'vs' : '@'} {teamName(g.opponent) || g.opp}</Text>}
              />
            </Loader>
          </View>
        )}

        {tab === 'info' && p && (
          <View>
            <Section title={t('info')}>
              <KV items={[
                ['Name', p.name],
                ['中文名', p.name_zh],
                [t('team'), teamName(p.team, true)],
                [zh ? '位置' : 'Position', [p.position, p.position_zh].filter(Boolean).join(' / ')],
                ['#', p.jersey],
                [t('salary'), p.salary ? money(p.salary) : null],
                [t('age'), p.age],
                [t('height'), p.height],
                [t('weight'), p.weight],
                [t('college'), p.college],
                [t('draft'), p.draft?.display || (p.draft ? `${p.draft.year} R${p.draft.round} #${p.draft.pick}` : null)],
              ]} />
            </Section>
            {(p.contracts || p.salary_history) && (
              <Section title={t('salary')}>
                <Table
                  rows={p.contracts || p.salary_history}
                  firstWidth={70}
                  firstHead={t('season')}
                  cols={autoCols(p.contracts || p.salary_history, ['salary'])}
                  first={(r) => <Text>{r.season}</Text>}
                />
              </Section>
            )}
          </View>
        )}
      </Loader>

      {/* Picker-Origin Sticky Action Bar */}
      {fromPicker && pickerEval && (
        <View style={{ position: 'fixed', left: 0, right: 0, bottom: 0, zIndex: 40, background: '#090D16', borderTop: '1px solid rgba(255,255,255,0.1)', padding: '10px 16px calc(10px + env(safe-area-inset-bottom, 0px))' }}>
          <View
            className={'btn lg ' + (pickerEval.ok ? 'primary' : 'ghost disabled')}
            style={{ width: '100%' }}
            onClick={handleConfirmPickerSelect}
          >
            <Text>
              {pickerEval.ok
                ? (pickerCtx?.mode === 'replace' ? (zh ? `换入 ${slotLabel(pickerSlot, 'zh')}` : `Swap into ${pickerSlot}`) : (zh ? `选入 ${slotLabel(pickerSlot, 'zh')}` : `Pick for ${pickerSlot}`))
                : `${zh ? '暂不可选：' : 'Unavailable: '}${pickerEval.reason}`}
            </Text>
          </View>
        </View>
      )}

      {/* Browse-Origin Add-to-Lineup Slot Picker Sheet */}
      {addSheetOpen && pWithStats && (
        <View className='sheet-mask' onClick={() => setAddSheetOpen(false)}>
          <View className='sheet-box' onClick={(e) => e.stopPropagation()}>
            <View className='sheet-head'>
              <Text className='sheet-title'>{zh ? `加入「${targetRoomName}」(${slateLocalShort(targetGameDate, dayGames)})` : `Add to ${targetRoomName}`}</Text>
              <Text className='sheet-close' onClick={() => setAddSheetOpen(false)}>{zh ? '取消' : 'Cancel'}</Text>
            </View>
            <View className='card kv'>
              {compatibleSlots.map((s) => {
                const curDraft = loadScopedDraft(targetRoomId, targetGameDate).slots || {}
                const occupant = curDraft[s.key]
                return (
                  <View key={s.key} className='kv-r' style={{ cursor: 'pointer' }} onClick={() => handleBrowseAddToSlot(s.key)}>
                    <View>
                      <Text className='bold' style={{ color: '#fff' }}>{zh ? s.zh : s.en} ({s.key})</Text>
                      <Text className='dim small' style={{ display: 'block' }}>
                        {occupant ? (zh ? `当前：${fullName(occupant)} (${money(occupant.salary)})` : `Current: ${fullName(occupant)}`) : (zh ? '空位' : 'Open slot')}
                      </Text>
                    </View>
                    <Text className='blue small bold'>{occupant ? (zh ? '替换 ›' : 'Swap ›') : (zh ? '放入 ›' : 'Pick ›')}</Text>
                  </View>
                )
              })}
            </View>
          </View>
        </View>
      )}
    </View>
  )
}
