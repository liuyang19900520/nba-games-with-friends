// D6 Team Detail Page (球队) — Consolidated into 3 tabs: Roster (with PPG/Salary sort) | Schedule | Team Stats,
// plus collapsible Team Info modal/drawer for coaches, front office, and splits.
import { View, Text } from '@tarojs/components'
import Taro, { useRouter } from '@tarojs/taro'
import { useEffect, useMemo, useState } from 'react'
import { api } from '../../lib/api'
import { t, getLang, useLang } from '../../lib/i18n'
import { useFetch, go } from '../../lib/hooks'
import { teamName, teamColor, logoOf, headshotOf } from '../../lib/teams'
import { localDateTime, money, num, slateLocalDate, stat } from '../../lib/fmt'
import { autoCols, label } from '../../lib/stats'
import { tableName, dupeLastNames } from '../../lib/names'
import { safeBack } from '../../lib/intent'
import { Loader, Img, Tabs, Table, KV, Section, Seg } from '../../components/ui'
import './index.less'

const wl = (r: any) => (r && (r.wins != null || r.losses != null) ? `${r.wins ?? '-'}-${r.losses ?? '-'}` : '-')

export default function TeamPage() {
  const params = useRouter().params as any
  const id = String(params.id || '')
  const lang = useLang()
  const zh = lang === 'zh'
  const initSalary = params.tab === 'salary'
  const [tab, setTab] = useState<'players' | 'schedule' | 'stats'>(
    params.tab === 'schedule' || params.tab === 'stats' ? params.tab : 'players',
  )
  const [rosterSort, setRosterSort] = useState<'pts' | 'salary'>(initSalary ? 'salary' : 'pts')
  const [infoOpen, setInfoOpen] = useState(false)

  const q = useFetch(() => api.team(id), [id])
  const tm = q.data?.team
  useEffect(() => { if (tm) Taro.setNavigationBarTitle({ title: teamName(tm, true) }).catch(() => {}) }, [tm, lang])

  const roster = useMemo(() => {
    const list: any[] = (q.data?.roster || []).map((p: any) => ({
      ...p,
      ...(p.averages || {}),
      salary: p.salary,
      gp_gs: p.averages?.gp != null ? `${p.averages.gp}/${p.averages.gs ?? 0}` : '-',
    }))
    if (rosterSort === 'salary') list.sort((a, b) => (Number(b.salary) || 0) - (Number(a.salary) || 0))
    else list.sort((a, b) => (Number(b.pts) || -1) - (Number(a.pts) || -1))
    return list
  }, [q.data?.roster, rosterSort])

  const dupes = useMemo(() => dupeLastNames(roster), [roster])
  const rec = tm?.record || {}
  const st = tm?.standing || {}
  const color = teamColor(tm)
  const schedule: any[] = q.data?.schedule || []
  const nextGame = useMemo(() => schedule.find((g) => g.state === 'pre' && g.status !== 'postponed' && g.status !== 'canceled'), [schedule])
  const totalKnownSalary = useMemo(() => roster.reduce((s, p) => s + (Number(p.salary) || 0), 0), [roster])

  return (
    <View className='page'>
      <View className='sub-nav'>
        <View className='sub-back' onClick={() => safeBack('/pages/standings/index')}>
          <Text>‹ {zh ? '返回' : 'Back'}</Text>
        </View>
        <Text className='sub-title' style={{ textAlign: 'center' }}>{tm ? teamName(tm, true) : (zh ? '球队' : 'Team')}</Text>
        {tm && (
          <View className='sub-right' onClick={() => setInfoOpen(true)}>
            <Text>{zh ? '资料' : 'Info'}</Text>
          </View>
        )}
      </View>

      <Loader loading={q.loading && !q.data} error={q.error} onRetry={q.reload}>
        {tm && (
          <View className='thead' style={{ background: `linear-gradient(160deg, ${color}bb 0%, ${color}66 45%, #0D121D 100%)` }}>
            <View className='row'>
              <Img src={logoOf(tm)} size={56} round={false} />
              <View className='flex1' style={{ marginLeft: '12px' }}>
                <Text className='th-name'>{teamName(tm, true)}</Text>
                <Text className='th-sub'>
                  {[
                    zh ? tm.conference_zh : tm.conference,
                    st.conf_rank ? `#${st.conf_rank}` : null,
                    wl(rec.overall || st) !== '-' ? wl(rec.overall || st) : null,
                  ].filter(Boolean).join(' · ')}
                </Text>
                {nextGame && (
                  <Text
                    className='th-sub blue'
                    style={{ cursor: 'pointer', marginTop: '3px' }}
                    onClick={() => go(`/pages/game/index?id=${nextGame.id}`)}
                  >
                    {zh ? '下一场：' : 'Next: '}{nextGame.home_away === 'home' ? 'vs' : '@'} {teamName(nextGame.opponent)} · {localDateTime(nextGame.start_time)} ›
                  </Text>
                )}
              </View>
            </View>
          </View>
        )}

        <Tabs
          sticky
          value={tab}
          onChange={(k) => setTab(k as any)}
          items={[['players', t('players')], ['schedule', t('games')], ['stats', t('stats')]]}
        />

        {tab === 'players' && (
          <View className='pad'>
            <View className='row' style={{ justifyContent: 'space-between', marginBottom: '10px', gap: '8px' }}>
              <Seg
                items={[['pts', zh ? '按场均得分' : 'By PPG'], ['salary', zh ? '按薪资' : 'By Salary']]}
                value={rosterSort}
                onChange={(v) => setRosterSort(v as any)}
              />
              {rosterSort === 'salary' && totalKnownSalary > 0 && (
                <Text className='dim small num'>{zh ? `已知合计 ${money(totalKnownSalary)}` : `Total ${money(totalKnownSalary)}`}</Text>
              )}
            </View>
            <Table
              rows={roster}
              firstWidth={124}
              rowHeight={48}
              fmt={(k, v) => (k === 'salary' ? money(v) : k === 'gp_gs' ? String(v) : stat(k, v))}
              firstHead={t('players')}
              cols={rosterSort === 'salary'
                ? ['salary', 'pts', 'reb', 'ast', 'gp_gs', 'age']
                : ['pts', 'reb', 'ast', 'salary', 'gp_gs', ...autoCols(roster, ['min', 'stl', 'blk', 'fg_pct', 'fg3_pct']).filter((c) => !['pts', 'reb', 'ast', 'salary'].includes(c))]}
              onRow={(p) => go(`/pages/player/index?id=${p.id}`)}
              first={(p) => (<>
                <Img src={headshotOf(p)} size={30} />
                <View className='flex1'>
                  <Text className='nm' style={{ display: 'block' }}>{tableName(p, dupes)}{p.injury ? ' 🚑' : ''}</Text>
                  <Text className='nm-sub'>{zh ? `${p.jersey ?? '-'}号·${p.position_zh || p.position || ''}` : `#${p.jersey ?? '-'} · ${p.position || ''}`}</Text>
                </View>
              </>)}
            />
          </View>
        )}

        {tab === 'schedule' && (
          <View className='pad'>
            <Loader empty={!schedule.length}>
              <View className='card'>
                {schedule.map((g: any) => {
                  const st = String(g.state || g.status || '').toLowerCase()
                  const raw = String(g.status || '').toLowerCase()
                  const rightTxt = raw === 'postponed' || st === 'postponed'
                    ? (zh ? '延期' : 'PPD')
                    : raw === 'canceled' || st === 'canceled'
                      ? (zh ? '取消' : 'CXL')
                      : st === 'in' || st === 'live' || st === 'in_progress'
                        ? (g.status_detail || (zh ? '进行中' : 'Live'))
                        : st === 'final' || st === 'post'
                          ? (zh ? '已结束' : 'Final')
                          : (zh ? '未开始' : 'Scheduled')
                  return (
                    <View key={g.id} className='sch' onClick={() => go(`/pages/game/index?id=${g.id}`)}>
                      <Text className='dim sch-d'>{localDateTime(g.start_time) || slateLocalDate(g.date)}</Text>
                      <Text className='dim sch-ha'>{g.home_away === 'home' ? 'vs' : '@'}</Text>
                      <Img src={logoOf(g.opponent)} size={20} round={false} />
                      <Text className='flex1 ell'>{teamName(g.opponent)}</Text>
                      {g.result ? <Text className={g.result === 'W' ? 'win' : 'loss'}>{g.result} {g.team_score}-{g.opp_score}</Text> : <Text className='dim'>{rightTxt}</Text>}
                    </View>
                  )
                })}
              </View>
            </Loader>
          </View>
        )}

        {tab === 'stats' && <TeamStats ts={q.data?.team_stats} />}
      </Loader>

      {/* Team Info Sheet (Coaches, Front Office, Record Splits) */}
      {infoOpen && tm && (
        <View className='sheet-mask' onClick={() => setInfoOpen(false)}>
          <View className='sheet-box' onClick={(e) => e.stopPropagation()}>
            <View className='sheet-head'>
              <Text className='sheet-title'>{teamName(tm, true)} · {zh ? '球队资料' : 'Team Info'}</Text>
              <Text className='sheet-close' onClick={() => setInfoOpen(false)}>{zh ? '关闭' : 'Close'}</Text>
            </View>
            <View style={{ overflowY: 'auto', maxHeight: '62vh' }}>
              <KV items={[
                [t('venue'), tm.venue && [tm.venue.name, tm.venue.city, tm.venue.state].filter(Boolean).join(', ')],
                [zh ? '赛区' : 'Division', [zh ? tm.conference_zh : tm.conference, zh ? tm.division_zh : tm.division].filter(Boolean).join(' · ')],
                [t('home'), rec.home ? wl(rec.home) : st.home],
                [t('away'), rec.road ? wl(rec.road) : st.away],
                ...(tm.coaches || []).map((c: any) => [c.role || 'Coach', c.name] as [string, any]),
                ...(q.data?.executives || []).map((e: any) => [e.role || e.title || 'Exec', e.name] as [string, any]),
              ]} />
            </View>
          </View>
        </View>
      )}
    </View>
  )
}

function TeamStats({ ts }: { ts: any }) {
  const s = ts?.espn?.stats || ts?.stats || {}
  const keys = Object.keys(s)
  const bx = ts?.from_box_scores || {}
  const bkeys = Object.keys(bx).filter((k) => k !== 'gp' && bx[k] != null)
  return (
    <View>
      {bkeys.length > 0 && (
        <Section title={(getLang() === 'zh' ? '球队场均数据' : 'Team Per Game') + (bx.gp ? ` · ${bx.gp}${getLang() === 'zh' ? '场' : ' GP'}` : '')}>
          <View className='sgrid card'>
            {bkeys.map((k) => (<View key={k} className='sg'><Text className='sg-v'>{stat(k, bx[k])}</Text><Text className='sg-l'>{label(k)}</Text></View>))}
          </View>
        </Section>
      )}
      {keys.length > 0 && (
        <Section title={getLang() === 'zh' ? '联盟排名指标' : 'League Ranks'}>
          <View className='sgrid card'>
            {keys.map((k) => (
              <View key={k} className='sg'>
                <Text className='sg-v'>{s[k]?.display ?? num(s[k]?.value ?? s[k])}</Text>
                <Text className='sg-l'>{label(k.split('.').pop() as string)}</Text>
                {s[k]?.rank != null && <Text className='chip-red'>{getLang() === 'zh' ? `第${s[k].rank}` : `#${s[k].rank}`}</Text>}
              </View>
            ))}
          </View>
        </Section>
      )}
      {!bkeys.length && !keys.length && <Loader empty />}
    </View>
  )
}
