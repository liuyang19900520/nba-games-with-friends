// D5 All Teams Index Page (全部球队) — Search by name + East/West conference & division directory.
import { View, Text, Input } from '@tarojs/components'
import { useMemo, useState } from 'react'
import { api } from '../../lib/api'
import { t, useLang } from '../../lib/i18n'
import { useFetch, useTabPage, go } from '../../lib/hooks'
import { teamName, logoOf } from '../../lib/teams'
import { safeBack } from '../../lib/intent'
import { Loader, Img, Seg, Section } from '../../components/ui'
import '../more/index.less'

export default function TeamsPage() {
  const lang = useTabPage('allTeams')
  const zh = lang === 'zh'
  const [conf, setConf] = useState('East')
  const [query, setQuery] = useState('')
  const q = useFetch(() => api.teams(), [])
  const all: any[] = q.data?.teams || []

  const filtered = useMemo(() => {
    const s = query.trim().toLowerCase()
    if (!s) return all.filter((x) => x.conference === conf)
    return all.filter((x) => {
      const hay = `${x.name || ''} ${x.name_zh || ''} ${x.short_name || ''} ${x.short_name_zh || ''} ${x.abbr || ''}`.toLowerCase()
      return hay.includes(s)
    })
  }, [all, conf, query])

  const divs = useMemo(() => {
    const map: Record<string, any[]> = {}
    filtered.forEach((x) => {
      const k = (zh ? x.division_zh : x.division) || x.division || '-'
      ;(map[k] = map[k] || []).push(x)
    })
    return map
  }, [filtered, zh])

  return (
    <View className='page'>
      <View className='sub-nav'>
        <View className='sub-back' onClick={() => safeBack('/pages/standings/index')}>
          <Text>‹ {zh ? '数据' : 'Stats'}</Text>
        </View>
        <Text className='sub-title' style={{ textAlign: 'center' }}>{t('allTeams')}</Text>
        <View style={{ width: '44px' }} />
      </View>

      <View style={{ padding: '12px 16px 0' }}>
        <View className='row' style={{ gap: '8px', marginBottom: '10px' }}>
          <Input
            className='flex1'
            style={{ height: '40px', padding: '0 12px', borderRadius: '10px', background: '#131A26', border: '1px solid rgba(255,255,255,0.08)', color: '#fff', fontSize: '14px', boxSizing: 'border-box' }}
            value={query}
            onInput={(e) => setQuery(e.detail.value)}
            placeholder={zh ? '搜索球队名称或缩写' : 'Search team name or abbr'}
          />
          {query && (
            <View className='btn sm ghost' onClick={() => setQuery('')}>
              <Text>{zh ? '清除' : 'Clear'}</Text>
            </View>
          )}
        </View>

        {!query && (
          <View className='row' style={{ justifyContent: 'space-between', marginBottom: '4px' }}>
            <Seg items={[['East', t('east')], ['West', t('west')]]} value={conf} onChange={setConf} />
            <Text className='dim small'>{all.length} {zh ? '支球队' : 'teams'}</Text>
          </View>
        )}
      </View>

      <Loader loading={q.loading && !q.data} error={q.error} onRetry={q.reload}>
        {filtered.length === 0 ? (
          <View style={{ padding: '24px 16px', textAlign: 'center' }}>
            <Text className='dim' style={{ display: 'block', marginBottom: '12px' }}>
              {zh ? '没有找到匹配的球队' : 'No matching teams'}
            </Text>
            <View className='btn sm secondary' onClick={() => setQuery('')}>
              <Text>{zh ? '清除搜索' : 'Clear search'}</Text>
            </View>
          </View>
        ) : (
          Object.keys(divs).map((d) => (
            <Section key={d} title={d}>
              <View className='grid' style={{ padding: 0 }}>
                {divs[d]
                  .sort((a, b) => (a.standing?.conf_rank ?? 99) - (b.standing?.conf_rank ?? 99))
                  .map((tm) => (
                    <View key={tm.id} className='cell card' onClick={() => go(`/pages/team/index?id=${tm.id}`)}>
                      <Img src={logoOf(tm)} size={40} round={false} />
                      <Text className='cell-n'>{teamName(tm)}</Text>
                      {tm.standing && (Number(tm.standing.wins) + Number(tm.standing.losses) > 0) && (
                        <Text className='dim cell-r'>{tm.standing.wins}-{tm.standing.losses} · #{tm.standing.conf_rank}</Text>
                      )}
                    </View>
                  ))}
              </View>
            </Section>
          ))
        )}
      </Loader>
    </View>
  )
}
