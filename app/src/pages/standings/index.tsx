// D3 Stats Page (数据): Teams | Players | Injuries.
// Preserves sub-tab & filter state, adds team/status/"只看我的球员" filters on Injuries, and hides fake 0-0 records.
import { View, Text, ScrollView } from '@tarojs/components'
import { useRouter } from '@tarojs/taro'
import { useEffect, useMemo, useState } from 'react'
import { api } from '../../lib/api'
import { t, getLang, useLang } from '../../lib/i18n'
import { useFetch, useTabPage, go } from '../../lib/hooks'
import { teamName, logoOf, headshotOf } from '../../lib/teams'
import { fullName } from '../../lib/names'
import { stat } from '../../lib/fmt'
import { loadMeta, fallbackMeta } from '../../lib/meta'
import { loadActiveContext, loadScopedDraft, loadTabUiState, saveTabUiState } from '../../lib/sessionStore'
import { ORDERED_SLOTS } from '../../lib/eligibility'
import { Loader, Img, Table } from '../../components/ui'
import PlayerLeaders from '../../components/PlayerLeaders'
import BottomNav from '../../components/BottomNav'
import './index.less'

const COLS = ['wins', 'losses', 'win_pct', 'games_behind', 'home', 'away', 'conf', 'div', 'last10', 'streak', 'ppg', 'opp_ppg', 'diff']
const zh = () => getLang() === 'zh'

function Chips({ items, value, onChange }: { items: [string, string][]; value: string; onChange: (k: string) => void }) {
  return (
    <ScrollView scrollX className='chips'>
      {items.map(([k, l]) => (
        <View key={k} className={'chip' + (k === value ? ' on' : '')} onClick={() => onChange(k)}>
          <Text>{l}</Text>
        </View>
      ))}
    </ScrollView>
  )
}

function TeamStandings({ filter }: { filter: string }) {
  const q = useFetch(() => api.standings(), [])
  const tl = useFetch(() => api.teams(), [])
  const div: Record<number, string> = {}
  ;(tl.data?.teams || []).forEach((x: any) => (div[x.id] = (zh() ? x.division_zh : x.division) || x.division))
  const conferences = (q.data?.conferences || []).filter((x: any) => filter === 'div' || x.abbr === filter)
  const normalize = (teams: any[]) => teams.map((r: any) => {
    const hasRec = (Number(r.wins) || 0) + (Number(r.losses) || 0) > 0
    return {
      ...r,
      wins: hasRec ? r.wins : '-',
      losses: hasRec ? r.losses : '-',
      win_pct: hasRec && r.win_pct != null ? +(r.win_pct * (r.win_pct <= 1 ? 100 : 1)).toFixed(1) : '-',
    }
  })
  const rows = conferences.flatMap((c: any) => normalize(c.teams || []))
  const groups: [string, any[]][] = filter !== 'div' ? [['', rows]] : conferences.flatMap((c: any) => {
    const conference = c.abbr === 'East' ? t('east') : t('west')
    return Object.entries(normalize(c.teams || []).reduce((m: Record<string, any[]>, r: any) => {
      const name = `${conference} · ${div[r.team.id] || (zh() ? '其他赛区' : 'Other division')}`
      ;(m[name] = m[name] || []).push(r)
      return m
    }, {}))
  })
  const cols = COLS.filter((k) => rows.some((r: any) => r[k] != null && r[k] !== ''))
  return (
    <View>
      <Loader loading={q.loading && !q.data} error={q.error} onRetry={q.reload} empty={!q.loading && !rows.length}>
        {groups.map(([g, rs]) => (
          <View key={g} className='grp'>
            {g && <Text className='grp-t'>{g}</Text>}
            <Table
              rows={rs}
              cols={cols}
              firstWidth={124}
              firstHead={t('team')}
              onRow={(r) => go(`/pages/team/index?id=${r.team.id}`)}
              first={(r) => (<>
                <Text className={r.rank <= 6 ? 'blue bold' : r.rank <= 10 ? 'orange bold' : 'dim'} style={{ width: '18px' }}>{r.rank}</Text>
                <Img src={logoOf(r.team)} size={22} round={false} />
                <Text className='nm'>{teamName(r.team)}</Text>
              </>)}
            />
          </View>
        ))}
        <View className='note dim'>
          {filter === 'div' && (zh() ? '名次为东/西部排名 · ' : 'Conference ranks · ')}
          {zh() ? '1–6 季后赛直通区 · 7–10 附加赛区' : '1–6 Playoffs · 7–10 Play-In'}
        </View>
      </Loader>
    </View>
  )
}

function TeamStatRanks({ season }: { season: number }) {
  const q = useFetch(() => api.teamStats(season), [season])
  const cats: any[] = q.data?.categories || []
  const [cat, setCat] = useState('pts')
  const c = cats.find((x) => x.key === cat) || cats[0]
  const rows = (c?.teams || []).map((r: any) => ({ ...r, [c.key]: r.value }))
  return (
    <Loader loading={q.loading && !q.data} error={q.error} onRetry={q.reload} empty={!q.loading && !cats.length}>
      <Chips items={cats.map((x) => [x.key, zh() ? x.zh : x.en])} value={c?.key} onChange={setCat} />
      {c && (
        <View className='grp'>
          <Table
            rows={rows}
            cols={[c.key, 'gp']}
            firstWidth={184}
            firstHead={t('team')}
            fmt={(k, v) => stat(k, v)}
            onRow={(r) => go(`/pages/team/index?id=${r.team.id}`)}
            first={(r) => (<>
              <Text className={r.rank <= 3 ? 'orange bold' : 'dim'} style={{ width: '20px' }}>{r.rank}</Text>
              <Img src={logoOf(r.team)} size={22} round={false} />
              <Text className='nm'>{teamName(r.team, true)}</Text>
            </>)}
          />
          <View className='note dim'>{c.order === 'asc' ? (zh() ? '数值越低排名越高 · ' : 'lower is better · ') : ''}{zh() ? '场均统计' : 'per game'}</View>
        </View>
      )}
    </Loader>
  )
}

function LeagueInjuries() {
  const lang = useLang()
  const isZh = lang === 'zh'
  const inj = useFetch(() => api.injuries(), [])
  const [teamFilter, setTeamFilter] = useState<number | null>(null)
  const [statusFilter, setStatusFilter] = useState<'all' | 'out' | 'warn'>('all')
  const [onlyMine, setOnlyMine] = useState(false)

  const myPlayerIds = useMemo(() => {
    const ids = new Set<number>()
    const ctx = loadActiveContext()
    if (ctx?.gameDate) {
      const d = loadScopedDraft(ctx.roomId ?? null, ctx.gameDate)
      for (const s of ORDERED_SLOTS) {
        if (d.slots?.[s.key]?.id) ids.add(Number(d.slots[s.key].id))
      }
    }
    return ids
  }, [])

  const teamsList: any[] = inj.data?.teams || []
  const filteredTeams = useMemo(() => {
    return teamsList
      .filter((g) => !teamFilter || Number(g.team?.id) === teamFilter)
      .map((g) => ({
        ...g,
        injuries: (g.injuries || []).filter((i: any) => {
          if (onlyMine && !myPlayerIds.has(Number(i.player?.id || 0))) return false
          const st = String(i.status || '').toLowerCase()
          if (statusFilter === 'out') return st.includes('out') || st.includes('doubt')
          if (statusFilter === 'warn') return !st.includes('out') && !st.includes('doubt')
          return true
        }),
      }))
      .filter((g) => g.injuries.length > 0)
  }, [teamsList, teamFilter, statusFilter, onlyMine, myPlayerIds])

  return (
    <View style={{ padding: '10px 16px 16px' }}>
      <View className='row' style={{ gap: '6px', flexWrap: 'wrap', marginBottom: '10px' }}>
        {[
          ['all', isZh ? '全部状态' : 'All'],
          ['out', isZh ? '预计缺阵' : 'Out'],
          ['warn', isZh ? '出战成疑' : 'Day-to-Day'],
        ].map(([k, lbl]) => (
          <View key={k} className={'btn sm ' + (statusFilter === k ? 'primary' : 'ghost')} onClick={() => setStatusFilter(k as any)}>
            <Text>{lbl}</Text>
          </View>
        ))}
        {myPlayerIds.size > 0 && (
          <View className={'btn sm ' + (onlyMine ? 'primary' : 'secondary')} onClick={() => setOnlyMine((v) => !v)}>
            <Text>{isZh ? '只看我的球员' : 'My Picks Only'}</Text>
          </View>
        )}
      </View>

      {teamsList.length > 0 && (
        <ScrollView scrollX style={{ whiteSpace: 'nowrap', marginBottom: '10px' }}>
          <View style={{ display: 'inline-flex', gap: '6px' }}>
            <View className={'btn sm ' + (teamFilter === null ? 'primary' : 'ghost')} onClick={() => setTeamFilter(null)}>
              <Text>{isZh ? '全部球队' : 'All Teams'}</Text>
            </View>
            {teamsList.map((g) => (
              <View key={g.team?.id} className={'btn sm ' + (teamFilter === Number(g.team?.id) ? 'primary' : 'ghost')} onClick={() => setTeamFilter(Number(g.team?.id))}>
                <Text>{teamName(g.team)}</Text>
              </View>
            ))}
          </View>
        </ScrollView>
      )}

      <Loader loading={inj.loading && !inj.data} error={inj.error} onRetry={inj.reload}>
        {teamsList.length === 0 ? (
          <View className='card' style={{ padding: '22px 16px', textAlign: 'center' }}>
            <Text className='dim small'>{isZh ? '伤病报告暂未更新' : 'Injury report not updated yet'}</Text>
          </View>
        ) : filteredTeams.length === 0 ? (
          <View className='card' style={{ padding: '22px 16px', textAlign: 'center' }}>
            <Text className='dim small'>{onlyMine ? (isZh ? '你当前阵容中没有伤病球员' : 'No injured players in your lineup') : (isZh ? '当前筛选下无相关伤员' : 'No matching injuries')}</Text>
          </View>
        ) : (
          filteredTeams.map((g: any) => (
            <View key={g.team?.id} className='grp'>
              <Text className='grp-t'>{teamName(g.team, true)}</Text>
              <View className='card'>
                {g.injuries.map((i: any, k: number) => (
                  <View
                    key={k}
                    className='row'
                    style={{ gap: '8px', padding: '10px 12px', borderBottom: '1px solid rgba(255,255,255,.06)', cursor: i.player?.id ? 'pointer' : 'default' }}
                    onClick={() => i.player?.id && go(`/pages/player/index?id=${i.player.id}`)}
                  >
                    <Img src={headshotOf(i.player)} size={32} />
                    <View className='flex1' style={{ minWidth: 0 }}>
                      <Text style={{ fontSize: '14px', color: '#fff', display: 'block', fontWeight: 600 }}>
                        {fullName(i.player)} <Text className='dim small'>{i.player?.position}</Text>
                      </Text>
                      <Text className='dim small' style={{ display: 'block' }}>
                        {[i.type, i.side, i.detail, `${isZh ? '复出' : 'Return'}: ${i.return_date || (isZh ? '待定' : 'TBD')}`].filter(Boolean).join(' · ')}
                      </Text>
                    </View>
                    <Text style={{ color: '#F87171', fontSize: '12px', fontWeight: 700, flexShrink: 0 }}>
                      {(isZh && i.status_zh) || i.status}
                    </Text>
                  </View>
                ))}
              </View>
            </View>
          ))
        )}
      </Loader>
    </View>
  )
}

export default function StatsPage() {
  useTabPage('standings')
  const params = useRouter().params as any
  const savedUi = useMemo(() => loadTabUiState('stats', { top: 'teams', teamView: 'East' }), [])
  const [meta, setMeta] = useState<any>(fallbackMeta)
  useEffect(() => { loadMeta().then(setMeta) }, [])

  const [top, setTop] = useState<string>(
    params.tab === 'injuries' || params.tab === 'players' || params.tab === 'teams' ? params.tab : savedUi.top,
  )
  const [teamView, setTeamView] = useState<string>(savedUi.teamView || 'East')

  useEffect(() => {
    saveTabUiState('stats', { top, teamView })
  }, [top, teamView])

  const season = meta.current_season || 2027

  return (
    <View className='page league-page'>
      <View className='lg-header'>
        <View className='lg-tabs'>
          {[
            ['teams', zh() ? '球队' : 'Teams'],
            ['players', zh() ? '球员' : 'Players'],
            ['injuries', zh() ? '伤病' : 'Injuries'],
          ].map(([k, label]) => (
            <View key={k} className={'lg-tab' + (top === k ? ' on' : '')} onClick={() => setTop(k)}>
              <Text className='lg-tab-t'>{label}</Text>
              {top === k && <View className='lg-tab-bar' />}
            </View>
          ))}
        </View>
        <View className='lg-season'>
          <Text>{season - 1}-{String(season).slice(2)}</Text>
        </View>
      </View>

      {top === 'teams' && (
        <View>
          <View className='lg-subwrap'>
            <View className='lg-subtrack'>
              {[
                ['East', t('east')],
                ['West', t('west')],
                ['div', zh() ? '赛区' : 'Divisions'],
                ['stats', zh() ? '数据榜' : 'Stats'],
              ].map(([key, label]) => (
                <View key={key} className={'lg-subpill' + (key === teamView ? ' on' : '')} onClick={() => setTeamView(key)}>
                  <Text>{label}</Text>
                </View>
              ))}
            </View>
          </View>

          <View className='team-context'>
            <Text className='dim small'>
              {teamView === 'stats'
                ? (zh() ? '30 队场均技术统计排行' : 'Team stat leaders')
                : teamView === 'div'
                  ? (zh() ? '六大赛区分组' : 'By division')
                  : `${teamView === 'East' ? t('east') : t('west')} ${zh() ? '战绩排名' : 'standings'}`}
            </Text>
            <View className='teams-link' onClick={() => go('/pages/teams/index')}>
              <Text>{t('allTeams')} ›</Text>
            </View>
          </View>

          {teamView === 'stats' ? <TeamStatRanks season={season} /> : <TeamStandings filter={teamView} />}
        </View>
      )}
      {top === 'players' && <PlayerLeaders />}
      {top === 'injuries' && <LeagueInjuries />}
      <BottomNav active='stats' />
    </View>
  )
}
