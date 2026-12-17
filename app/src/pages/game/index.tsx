// D2 Single Game Detail Page.
// Stage-aware:
//  - Pre-game: matchup header + "从本场选人" CTA + injuries/info (no empty box-score table!)
//  - Live / Final: Box Score (auto-selects side & highlights player when opened from Daily 5; real stats by default with opt-in local simulator column) + Compare + Info (hiding empty blocks).
import { View, Text } from '@tarojs/components'
import Taro, { useDidShow, useRouter } from '@tarojs/taro'
import { useEffect, useState } from 'react'
import { api } from '../../lib/api'
import { t, getLang, useLang } from '../../lib/i18n'
import { useFetch, go } from '../../lib/hooks'
import { teamName, logoOf, teamColor } from '../../lib/teams'
import { localDateTime, localDateTimeFull, localDayOfIso, num, shortMd, slateLocalDate } from '../../lib/fmt'
import { autoCols, seasonTypeLabel, label } from '../../lib/stats'
import { status } from '../../components/game'
import { fullName, tableName, dupeLastNames } from '../../lib/names'
import { calcFantasyScore } from '../../lib/fantasy'
import { readFantasyRules } from '../../lib/fantasyStorage'
import { DEFAULT_SALARY_CAP } from '../../lib/scoring'
import { ORDERED_SLOTS } from '../../lib/eligibility'
import { loadActiveContext, loadScopedDraft, saveActiveContext, soloRoomState } from '../../lib/sessionStore'
import { savePickerContext, safeBack } from '../../lib/intent'
import { Loader, Img, Tabs, Table, KV, Section, Seg } from '../../components/ui'
import './index.less'

const BOX = ['min', 'minutes', 'pts', 'reb', 'oreb', 'dreb', 'ast', 'stl', 'blk', 'tov', 'pf', 'fgm', 'fga', 'fg3m', 'fg3a', 'ftm', 'fta', 'plus_minus']
const ls = (x: any) => (typeof x === 'object' && x ? x.points ?? x.value : x)

export default function GamePage() {
  const params = useRouter().params as any
  const id = String(params.id || '')
  const initSide = params.side === 'home' ? 'home' : 'away'
  const focusPlayerId = params.playerId ? Number(params.playerId) : null
  const fromDaily5 = params.fromDaily5 === '1'

  const lang = useLang()
  const zh = lang === 'zh'
  const [tab, setTab] = useState<'box' | 'compare' | 'info'>('box')
  const [showSimCol, setShowSimCol] = useState(false)
  const [fantasyRules, setFantasyRules] = useState(readFantasyRules)
  const [polled, setPolled] = useState<any>(null)
  useDidShow(() => setFantasyRules(readFantasyRules()))

  const q = useFetch(() => api.game(id), [id])
  useEffect(() => { setPolled(null) }, [id])
  const d = polled || q.data || {}
  const g = d.game
  const [gState] = g ? status(g) : ['pre', '']
  const isPre = gState === 'pre'
  const isCanceled = g && (String(g.status || '').toLowerCase() === 'postponed' || String(g.status || '').toLowerCase() === 'canceled')
  const hasBoxPlayers = (d.box || []).some((b: any) => (b.players || []).length > 0)

  // Default to Info tab when pre-game (so no empty box-score table!)
  useEffect(() => {
    if (g && isPre && !hasBoxPlayers) setTab('info')
    else if (g && !isPre) setTab('box')
  }, [g?.id, isPre, hasBoxPlayers])

  const shouldPoll = !!g && !isCanceled && (g.state === 'in' || (g.state === 'final' && !hasBoxPlayers) || (g.state === 'pre' && g.start_time && Date.parse(g.start_time) <= Date.now()))
  useEffect(() => {
    if (!shouldPoll || !id) return
    const timer = setInterval(async () => {
      try { setPolled(await api.game(id, true)) } catch (_) {}
    }, 60_000)
    return () => clearInterval(timer)
  }, [shouldPoll, id])

  useEffect(() => {
    if (g) Taro.setNavigationBarTitle({ title: `${teamName(g.away)} vs ${teamName(g.home)}` }).catch(() => {})
  }, [g, lang])

  const handlePickFromGame = () => {
    if (!g) return
    const gDate = String(g.date || '').slice(0, 10)
    const activeCtx = loadActiveContext()
    const targetRoom = activeCtx?.room || soloRoomState()
    const targetRoomId = targetRoom.id ?? null
    const targetCap = targetRoom.id ? (Number(targetRoom.salary_cap) || DEFAULT_SALARY_CAP) : DEFAULT_SALARY_CAP
    const roomName = targetRoom.id ? targetRoom.name : (zh ? '个人单排' : 'Solo')

    const openPickerNow = () => {
      const draft = loadScopedDraft(targetRoomId, gDate)
      const firstEmpty = ORDERED_SLOTS.find((s) => !draft.slots?.[s.key]?.id)?.key || 'C'
      const mode: 'fill' | 'replace' = draft.slots?.[firstEmpty]?.id ? 'replace' : 'fill'
      saveActiveContext({ roomId: targetRoomId, room: targetRoom, gameDate: gDate })
      savePickerContext({
        roomId: targetRoomId,
        roomName,
        gameDate: gDate,
        cap: targetCap,
        slot: firstEmpty,
        mode,
        source: 'game',
        sourceGameId: String(g.id),
        filterTeamIds: [Number(g.away?.id), Number(g.home?.id)].filter(Boolean),
        filterTeamLabel: `${teamName(g.away)} / ${teamName(g.home)}`,
      })
      go('/pages/picker/index')
    }

    if (activeCtx?.gameDate && activeCtx.gameDate !== gDate) {
      const targetLocal = shortMd(localDayOfIso(g.start_time, slateLocalDate(gDate)))
      const prevLocal = shortMd(slateLocalDate(activeCtx.gameDate))
      Taro.showModal({
        title: zh ? '切换比赛日选人' : 'Switch Game Day',
        content: zh
          ? `本场属于 ${targetLocal} 比赛日，将为「${roomName} · ${targetLocal}」选人（不影响 ${prevLocal} 的草稿）。`
          : `This game is on ${targetLocal}. Pick players for ${roomName} (${targetLocal})?`,
        confirmText: zh ? '继续选人' : 'Continue',
        cancelText: zh ? '取消' : 'Cancel',
        success: (r) => { if (r.confirm) openPickerNow() },
      })
      return
    }
    openPickerNow()
  }

  return (
    <View className='page'>
      <View className='sub-nav'>
        <View className='sub-back' onClick={() => safeBack(fromDaily5 ? '/pages/lineup/index' : '/pages/index/index')}>
          <Text>‹ {fromDaily5 ? (zh ? '回本局' : 'Back to Daily 5') : (zh ? '赛程' : 'Games')}</Text>
        </View>
        <Text className='sub-title' style={{ textAlign: 'center' }}>
          {g ? `${teamName(g.away)} vs ${teamName(g.home)}` : (zh ? '比赛详情' : 'Game')}
        </Text>
        <View style={{ width: '44px' }} />
      </View>

      <Loader loading={q.loading && !q.data} error={q.error} onRetry={q.reload}>
        {g && <Header g={g} />}

        {/* Pre-game Pick-from-Game CTA (only when scheduled & not started/canceled) */}
        {g && isPre && !isCanceled && (!g.start_time || Date.parse(g.start_time) > Date.now()) && (
          <View style={{ padding: '10px 16px 4px' }}>
            <View className='btn primary' style={{ width: '100%' }} onClick={handlePickFromGame}>
              <Text>{zh ? '从本场选人进入每日 5 人 ›' : 'Pick Players from This Game ›'}</Text>
            </View>
          </View>
        )}

        <Tabs
          sticky
          value={tab}
          onChange={(k) => setTab(k as any)}
          items={isPre && !hasBoxPlayers
            ? [['info', t('info')], ['compare', t('compare')]]
            : [['box', t('boxscore')], ['compare', t('compare')], ['info', t('info')]]}
        />

        {g && tab === 'box' && (
          <Box
            d={d}
            rules={fantasyRules}
            initSide={initSide}
            focusPlayerId={focusPlayerId}
            showSimCol={showSimCol}
            onToggleSim={() => setShowSimCol((v) => !v)}
          />
        )}
        {g && tab === 'compare' && <Compare d={d} />}
        {g && tab === 'info' && <Info d={d} />}
      </Loader>
    </View>
  )
}

function Header({ g }: { g: any }) {
  const [k, txt] = status(g)
  const hs = g.home?.score ?? g.home_score
  const as = g.away?.score ?? g.away_score
  const al: any[] = g.away?.linescores || []
  const hl: any[] = g.home?.linescores || []
  const n = Math.max(al.length, hl.length)
  return (
    <View className='ghead' style={{ background: `linear-gradient(110deg, ${teamColor(g.away)}88 0%, #0D121D 46%, #0D121D 54%, ${teamColor(g.home)}88 100%)` }}>
      <View className='gh-type'>{[seasonTypeLabel(g.season_type), localDateTime(g.start_time)].filter(Boolean).join(' · ')}</View>
      <View className='gh-row'>
        <View className='gh-team' onClick={() => go(`/pages/team/index?id=${g.away.id}`)}>
          <Img src={logoOf(g.away)} size={48} round={false} />
          <Text className='gh-n'>{teamName(g.away)}</Text>
          <Text className='dim small'>{g.away?.record || ''}</Text>
        </View>
        <Text className='gh-s num'>{k === 'pre' ? '' : as}</Text>
        <View className='gh-mid'>
          <Text className={'g-st ' + k}>{k === 'live' ? (g.status_detail || txt) : txt}</Text>
          {k === 'live' && g.clock && <Text className='orange small num'>{g.clock}</Text>}
        </View>
        <Text className='gh-s num'>{k === 'pre' ? '' : hs}</Text>
        <View className='gh-team' onClick={() => go(`/pages/team/index?id=${g.home.id}`)}>
          <Img src={logoOf(g.home)} size={48} round={false} />
          <Text className='gh-n'>{teamName(g.home)}</Text>
          <Text className='dim small'>{g.home?.record || ''}</Text>
        </View>
      </View>
      {n > 0 && (
        <View className='qs'>
          <View className='qs-r dim'>
            <Text className='qs-t' />
            {Array.from({ length: n }, (_, i) => <Text key={i} className='qs-c'>{i < 4 ? `Q${i + 1}` : `OT${i - 3}`}</Text>)}
            <Text className='qs-c'>{getLang() === 'zh' ? '总' : 'T'}</Text>
          </View>
          {[[g.away, al, as], [g.home, hl, hs]].map(([tm, l, s]: any, i) => (
            <View key={i} className='qs-r'>
              <Text className='qs-t'>{tm.abbr}</Text>
              {Array.from({ length: n }, (_, j) => <Text key={j} className='qs-c num'>{ls(l[j]) ?? '-'}</Text>)}
              <Text className='qs-c bold num'>{s}</Text>
            </View>
          ))}
        </View>
      )}
    </View>
  )
}

function Box({ d, rules, initSide, focusPlayerId, showSimCol, onToggleSim }: {
  d: any
  rules: ReturnType<typeof readFantasyRules>
  initSide: 'away' | 'home'
  focusPlayerId: number | null
  showSimCol: boolean
  onToggleSim: () => void
}) {
  const g = d.game
  const zh = getLang() === 'zh'
  const [side, setSide] = useState<'away' | 'home'>(initSide)
  const [dnpOpen, setDnpOpen] = useState(false)
  const boxes: any[] = d.box || []
  let tb = boxes.find((b) => b.team_id === g[side].id)
  if (!tb && d.players) tb = { players: d.players.filter((p: any) => p.team_id === g[side].id) }
  const ps: any[] = tb?.players || []
  const played = ps.filter((p) => !p.dnp).map((p) => ({
    ...p,
    ...(showSimCol ? { fantasy: calcFantasyScore(p, rules).score } : {}),
  }))
  const starters = played.filter((p) => p.starter)
  const bench = played.filter((p) => !p.starter)
  const dnp = ps.filter((p) => p.dnp)
  const cols = Array.from(new Set([
    ...autoCols(played.length ? played : ps, BOX).filter((c) => !['starter', 'dnp', 'jersey'].includes(c)),
    ...(showSimCol && played.length ? ['fantasy'] : []),
  ]))
  const dupes = dupeLastNames(ps)
  const first = (p: any) => (
    <View>
      <Text className='nm' style={{ display: 'block', color: focusPlayerId && Number(p.player_id) === focusPlayerId ? '#56D4F0' : '#fff' }}>
        {tableName(p, dupes)}
      </Text>
      <Text className='nm-sub'>{[p.jersey && `#${p.jersey}`, p.position].filter(Boolean).join(' · ')}</Text>
    </View>
  )
  const rows = [...starters, ...(bench.length ? [{ _h: t('bench') }] : []), ...bench]
  const totals = tb?.totals ? [{ ...tb.totals, _t: true }] : []

  return (
    <View className='pad'>
      <View className='row' style={{ justifyContent: 'space-between', marginBottom: '10px', gap: '8px' }}>
        <Seg items={[['away', teamName(g.away)], ['home', teamName(g.home)]]} value={side} onChange={(v) => setSide(v as any)} />
        <Text className='small blue' style={{ cursor: 'pointer', flexShrink: 0 }} onClick={onToggleSim}>
          {showSimCol ? (zh ? '隐藏试算列' : 'Hide Sim') : (zh ? '显示试算分' : 'Show Sim')}
        </Text>
      </View>

      {!ps.length ? (
        <View className='card' style={{ padding: '20px 14px', textAlign: 'center' }}>
          <Text className='dim small'>
            {g.state === 'final' ? (zh ? '技术统计更新中，请稍候刷新' : 'Box score syncing…') : (zh ? '暂无技术统计' : 'No box score yet')}
          </Text>
        </View>
      ) : (
        <>
          <Table
            rows={[...rows, ...totals]}
            cols={cols}
            firstWidth={112}
            rowHeight={44}
            firstHead={t('starters')}
            onRow={(p) => p.player_id && go(`/pages/player/index?id=${p.player_id}`)}
            first={(p) => (p._h ? <Text className='blue small'>{p._h}</Text> : p._t ? <Text className='bold'>{zh ? '合计' : 'Totals'}</Text> : first(p))}
          />
          {dnp.length > 0 && (
            <View style={{ marginTop: '12px' }}>
              <View className='row' style={{ justifyContent: 'space-between', padding: '6px 2px', cursor: 'pointer' }} onClick={() => setDnpOpen((v) => !v)}>
                <Text className='dim small bold'>{zh ? `未出场名单 (${dnp.length})` : `DNP (${dnp.length})`}</Text>
                <Text className='blue small'>{dnpOpen ? (zh ? '收起 ▲' : 'Hide ▲') : (zh ? '展开 ⌄' : 'Show ⌄')}</Text>
              </View>
              {dnpOpen && (
                <View className='card'>
                  {dnp.map((p) => (
                    <View key={p.player_id} className='dnp' onClick={() => go(`/pages/player/index?id=${p.player_id}`)}>
                      <Text>{fullName(p)}</Text>
                      <Text className='dim small'>{p.dnp_reason || 'DNP'}</Text>
                    </View>
                  ))}
                </View>
              )}
            </View>
          )}
        </>
      )}
    </View>
  )
}

function Compare({ d }: { d: any }) {
  const g = d.game
  const ts: any[] = d.team_stats || []
  const a = ts.find((x) => x.team_id === g.away.id)?.stats || {}
  const h = ts.find((x) => x.team_id === g.home.id)?.stats || {}
  const keys = Array.from(new Set([...Object.keys(a), ...Object.keys(h)]))
  const leaders: any[] = d.leaders || []
  return (
    <View>
      <Section title={t('compare')}>
        <Loader empty={!keys.length}>
          <View className='card cmp'>
            <View className='cmp-r head'><Text className='cmp-v'>{teamName(g.away)}</Text><Text className='cmp-k' /><Text className='cmp-v'>{teamName(g.home)}</Text></View>
            {keys.map((k) => {
              const av = parseFloat(a[k]), hv = parseFloat(h[k])
              const tot = (av || 0) + (hv || 0)
              return (
                <View key={k} className='cmp-r'>
                  <Text className={'cmp-v' + (av > hv ? ' blue bold' : '')}>{a[k] ?? '-'}</Text>
                  <View className='cmp-k'>
                    <Text className='dim small'>{label(k)}</Text>
                    {tot > 0 && !String(a[k]).includes('-') && (
                      <View className='bar'>
                        <View className='bar-a' style={{ width: `${(av / tot) * 100}%`, background: teamColor(g.away) }} />
                        <View className='bar-h' style={{ width: `${(hv / tot) * 100}%`, background: teamColor(g.home) }} />
                      </View>
                    )}
                  </View>
                  <Text className={'cmp-v' + (hv > av ? ' blue bold' : '')}>{h[k] ?? '-'}</Text>
                </View>
              )
            })}
          </View>
        </Loader>
      </Section>
      {leaders.length > 0 && (
        <Section title={getLang() === 'zh' ? '本场领先球员' : 'Game Leaders'}>
          <View className='card'>
            {leaders.flatMap((L) => (L.categories || []).map((c: any, i: number) => (
              <View key={L.team_id + '-' + i} className='dnp' onClick={() => c.player_id && go(`/pages/player/index?id=${c.player_id}`)}>
                <Text className='dim small'>{L.team_id === g.home.id ? g.home.abbr : g.away.abbr} · {(getLang() === 'zh' && c.zh) || c.name}</Text>
                <Text>{fullName({ name: c.player_name, name_zh: c.name_zh }) || ''} <Text className='blue bold'>{c.value || c.display}</Text></Text>
              </View>
            )))}
          </View>
        </Section>
      )}
    </View>
  )
}

function Info({ d }: { d: any }) {
  const g = d.game
  const odds: any[] = Array.isArray(g.odds) ? g.odds : g.odds ? [g.odds] : []
  const broadcasts: any[] = g.broadcasts || []
  const officials: any[] = g.officials || []
  const injuries: any[] = d.injuries || []
  const zh = getLang() === 'zh'
  const [k, statusTxt] = status(g)
  const cleanStatus = k === 'pre'
    ? (String(g.status || '').toLowerCase() === 'postponed' ? (zh ? '延期' : 'Postponed') : String(g.status || '').toLowerCase() === 'canceled' ? (zh ? '取消' : 'Canceled') : (zh ? '未开始' : 'Scheduled'))
    : k === 'live'
      ? (g.status_detail || statusTxt)
      : statusTxt
  return (
    <View>
      <Section title={t('info')}>
        <KV items={[
          [zh ? '开球时间（当地）' : 'Tip-off (Local)', localDateTimeFull(g.start_time) || slateLocalDate(g.date)],
          [t('venue'), g.venue && [g.venue.name, g.venue.city, g.venue.state].filter(Boolean).join(', ')],
          [t('attendance'), g.attendance],
          [zh ? '状态' : 'Status', cleanStatus],
          [zh ? '系列赛' : 'Series', (g.season_series || []).map((s: any) => s.summary).join(' / ')],
        ]} />
      </Section>
      {injuries.length > 0 && (
        <Section title={t('injuries')}>
          <KV items={injuries.map((x: any) => [`${x.team_id === g.home.id ? g.home.abbr : g.away.abbr} ${x.name || ''}`, [x.status, x.detail, x.date].filter(Boolean).join(' · ')])} />
        </Section>
      )}
      {broadcasts.length > 0 && (
        <Section title={t('broadcast')}>
          <KV items={broadcasts.map((b: any, i: number) => [typeof b === 'string' ? `#${i + 1}` : `${b.type || ''} ${b.market || ''}`, typeof b === 'string' ? b : b.station])} />
        </Section>
      )}
      {officials.length > 0 && (
        <Section title={t('officials')}>
          <KV items={officials.map((o: any) => [o.position || 'Official', o.name])} />
        </Section>
      )}
      {odds.length > 0 && (
        <Section title={t('odds')}>
          {odds.map((o, i) => <KV key={i} items={[['Provider', o.provider], ['Line', o.details], ['Spread', o.spread], ['O/U', o.over_under]]} />)}
        </Section>
      )}
    </View>
  )
}
