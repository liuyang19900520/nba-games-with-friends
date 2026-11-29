// Leagues tab: All NBA data & statistics (Teams | Players | Injuries)
import { View, Text, ScrollView } from '@tarojs/components'
import { useRouter } from '@tarojs/taro'
import { useEffect, useState } from 'react'
import { api } from '../../lib/api'
import { t, getLang } from '../../lib/i18n'
import { useFetch, useTabPage, go } from '../../lib/hooks'
import { teamName, logoOf, headshotOf } from '../../lib/teams'
import { fullName } from '../../lib/names'
import { stat } from '../../lib/fmt'
import { loadMeta, fallbackMeta } from '../../lib/meta'
import { Loader, Img, Table } from '../../components/ui'
import PlayerLeaders from '../../components/PlayerLeaders'
import BottomNav from '../../components/BottomNav'
import './index.less'

const COLS = ['wins', 'losses', 'win_pct', 'games_behind', 'home', 'away', 'conf', 'div', 'last10', 'streak', 'ppg', 'opp_ppg', 'diff', 'seed']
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
  const normalize = (teams: any[]) => teams.map((r: any) => ({ ...r, win_pct: r.win_pct != null ? +(r.win_pct * (r.win_pct <= 1 ? 100 : 1)).toFixed(1) : null }))
  const rows = conferences.flatMap((c: any) => normalize(c.teams || []))
  const groups: [string, any[]][] = filter !== 'div' ? [['', rows]] : conferences.flatMap((c: any) => {
    const conference = c.abbr === 'East' ? t('east') : t('west')
    return Object.entries(normalize(c.teams || []).reduce((m: Record<string, any[]>, r: any) => {
      const name = `${conference} · ${div[r.team.id] || (zh() ? '其他赛区' : 'Other division')}`
      ;(m[name] = m[name] || []).push(r)
      return m
    }, {}))
  })
  const cols = COLS.filter((k) => rows.some((r: any) => r[k] != null))
  return (
    <View>
      <Loader loading={q.loading && !q.data} error={q.error} onRetry={q.reload} empty={!q.loading && !rows.length}>
        {groups.map(([g, rs]) => (
          <View key={g} className='grp'>
            {g && <Text className='grp-t'>{g}</Text>}
            <Table rows={rs} cols={cols} firstWidth={124} firstHead={t('team')} onRow={(r) => go(`/pages/team/index?id=${r.team.id}`)}
              first={(r) => (<>
                <Text className={r.rank <= 6 ? 'blue bold' : r.rank <= 10 ? 'orange bold' : 'dim'} style={{ width: '18px' }}>{r.rank}</Text>
                <Img src={logoOf(r.team)} size={22} round={false} />
                <Text className='nm'>{teamName(r.team)}</Text>
              </>)} />
          </View>
        ))}
        <View className='note dim'>{filter === 'div' && (zh() ? '名次为东/西部排名 · ' : 'Ranks within each conference · ')}{zh() ? '蓝色 1-6 直接晋级季后赛 · 橙色 7-10 附加赛' : 'Blue 1-6 playoffs · Orange 7-10 play-in'}</View>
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
          <Table rows={rows} cols={[c.key, 'gp']} firstWidth={200} firstHead={t('team')} fmt={(k, v) => stat(k, v)} onRow={(r) => go(`/pages/team/index?id=${r.team.id}`)}
            first={(r) => (<>
              <Text className={r.rank <= 3 ? 'orange bold' : 'dim'} style={{ width: '20px' }}>{r.rank}</Text>
              <Img src={logoOf(r.team)} size={22} round={false} />
              <Text className='nm'>{teamName(r.team, true)}</Text>
            </>)} />
          <View className='note dim'>{c.order === 'asc' ? (zh() ? '数值越低排名越高 · ' : 'lower is better · ') : ''}{zh() ? '场均，来自比赛数据' : 'per game, from box scores'}</View>
        </View>
      )}
    </Loader>
  )
}

function LeagueInjuries() {
  const inj = useFetch(() => api.injuries(), [])
  return (
    <View style={{ padding: '0 12px 12px' }}>
      <Loader loading={inj.loading && !inj.data} error={inj.error} onRetry={inj.reload} empty={!inj.loading && !(inj.data?.teams || []).length}>
        {(inj.data?.teams || []).map((g: any) => (
          <View key={g.team?.id} className='grp'>
            <Text className='grp-t'>{teamName(g.team, true)}</Text>
            <View className='card'>
              {g.injuries.map((i: any, k: number) => (
                <View key={k} className='row' style={{ gap: '8px', padding: '10px 12px', borderBottom: '1px solid rgba(255,255,255,.06)' }}
                  onClick={() => i.player?.id && go(`/pages/player/index?id=${i.player.id}`)}>
                  <Img src={headshotOf(i.player)} size={32} />
                  <View className='flex1'>
                    <Text style={{ fontSize: '13px', color: '#fff', display: 'block' }}>{fullName(i.player)} <Text className='dim'>{i.player?.position}</Text></Text>
                    <Text className='dim small' style={{ display: 'block' }}>{[i.type, i.side, i.detail, i.return_date && `→ ${i.return_date}`].filter(Boolean).join(' · ')}</Text>
                    {i.short_comment && <Text className='dim small' style={{ display: 'block' }}>{i.short_comment}</Text>}
                  </View>
                  <Text style={{ color: '#F87171', fontSize: '12px', fontWeight: 700 }}>{(zh() && i.status_zh) || i.status}</Text>
                </View>
              ))}
            </View>
          </View>
        ))}
      </Loader>
    </View>
  )
}

export default function Leagues() {
  useTabPage('standings')
  const params = useRouter().params as any
  const [meta, setMeta] = useState<any>(fallbackMeta)
  useEffect(() => { loadMeta().then(setMeta) }, [])
  const [top, setTop] = useState(params.tab === 'injuries' || params.tab === 'players' ? params.tab : 'teams')
  const [teamView, setTeamView] = useState('East')
  const season = meta.current_season || 2027
  return (
    <View className={'page league-page' + (top === 'players' ? ' league-players' : '')}>
      <View className='lg-header'>
        <View className='lg-tabs'>
          {[
            ['teams', zh() ? '球队榜' : 'Teams'],
            ['players', zh() ? '球员榜' : 'Players'],
            ['injuries', zh() ? '伤病' : 'Injuries'],
          ].map(([k, label]) => (
            <View key={k} className={'lg-tab' + (top === k ? ' on' : '')} onClick={() => setTop(k)}>
              <Text className='lg-tab-t'>{label}</Text>
              {top === k && <View className='lg-tab-bar' />}
            </View>
          ))}
        </View>
        <View className='lg-season'>
          <Text>{season - 1}-{String(season).slice(2)} {zh() ? '常规赛' : 'REG'}</Text>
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
                  ? (zh() ? '六大赛区分组 · 东/西部排名' : 'By division · conference ranks')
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
      <BottomNav active='leagues' />
    </View>
  )
}
