// D3 Stats · Players — Clean single-column leaderboard replacing the old split left-rail + multi-card scroll.
// Quick chips (PTS / REB / AST) + single "更多筛选" sheet (category, season, season type, basic/advanced).
import { View, Text, ScrollView } from '@tarojs/components'
import { useEffect, useMemo, useState } from 'react'
import { api } from '../lib/api'
import { t, getLang, useLang } from '../lib/i18n'
import { useFetch, go } from '../lib/hooks'
import { loadMeta, fallbackMeta } from '../lib/meta'
import { seasonTypeLabel } from '../lib/stats'
import { loadTabUiState, saveTabUiState } from '../lib/sessionStore'
import { Loader, Seg } from './ui'
import { LeaderRow, catName } from './leader'

const QUICK_CATS = ['pts', 'reb', 'ast']

export default function PlayerLeaders() {
  const lang = useLang()
  const zh = lang === 'zh'
  const [meta, setMeta] = useState<any>(fallbackMeta)
  useEffect(() => { loadMeta().then(setMeta) }, [])

  const saved = useMemo(() => loadTabUiState('stats_players', {
    kind: 'basic',
    season: fallbackMeta.current_season,
    stype: 2,
    cat: 'pts',
  }), [])

  const [kind, setKind] = useState<string>(saved.kind)
  const [season, setSeason] = useState<number>(saved.season)
  const [stype, setStype] = useState<number>(saved.stype)
  const [cat, setCat] = useState<string>(saved.cat)
  const [filterOpen, setFilterOpen] = useState(false)

  useEffect(() => {
    saveTabUiState('stats_players', { kind, season, stype, cat })
  }, [kind, season, stype, cat])

  const seasons: any[] = meta.seasons || []
  const types: number[] = (seasons.find((s: any) => s.season === season)?.types) || [2]
  useEffect(() => {
    if (!types.includes(stype)) setStype(types.includes(2) ? 2 : types[0])
  }, [season, meta])

  const allCats: any[] = meta.leader_categories?.[kind] || []
  const activeCatObj = allCats.find((c) => c.key === cat) || allCats[0] || { key: 'pts', zh: '得分', en: 'PTS' }
  const effectiveCat = activeCatObj.key

  const q = useFetch(() => api.leaders(season, stype, effectiveCat, 20), [season, stype, effectiveCat])
  const rows: any[] = q.data?.leaders || []
  const seasonObj = seasons.find((s: any) => s.season === season)

  return (
    <View style={{ padding: '10px 16px 16px' }}>
      {/* Quick Category Chips + Single Filter Trigger */}
      <View className='row' style={{ justifyContent: 'space-between', gap: '8px', marginBottom: '10px', flexWrap: 'wrap' }}>
        <View className='row' style={{ gap: '6px', flexWrap: 'wrap' }}>
          {QUICK_CATS.map((k) => {
            const cObj = (meta.leader_categories?.basic || []).find((x: any) => x.key === k) || { key: k, zh: k === 'pts' ? '得分' : k === 'reb' ? '篮板' : '助攻', en: k.toUpperCase() }
            const on = kind === 'basic' && effectiveCat === k
            return (
              <View
                key={k}
                className={'btn sm ' + (on ? 'primary' : 'ghost')}
                onClick={() => { setKind('basic'); setCat(k) }}
              >
                <Text>{catName(cObj)}</Text>
              </View>
            )
          })}
          {!QUICK_CATS.includes(effectiveCat) && (
            <View className='btn sm primary' onClick={() => setFilterOpen(true)}>
              <Text>{catName(activeCatObj)}</Text>
            </View>
          )}
        </View>
        <View className='btn sm secondary' onClick={() => setFilterOpen(true)}>
          <Text>{zh ? '筛选 ⌄' : 'Filter ⌄'}</Text>
        </View>
      </View>

      {/* Active Filter Summary */}
      <View className='row' style={{ justifyContent: 'space-between', marginBottom: '8px' }}>
        <Text className='dim small'>
          {seasonObj?.label || `${season - 1}-${String(season).slice(2)}`} · {seasonTypeLabel(stype)} · {catName(activeCatObj)}
        </Text>
        <Text
          className='blue small bold'
          style={{ cursor: 'pointer' }}
          onClick={() => go(`/pages/leaderlist/index?cat=${effectiveCat}&season=${season}&type=${stype}&name=${encodeURIComponent(catName(activeCatObj))}`)}
        >
          {t('viewAll')} ›
        </Text>
      </View>

      <Loader loading={q.loading && !q.data} error={q.error} onRetry={q.reload}>
        {rows.length === 0 ? (
          <View className='card' style={{ padding: '24px 16px', textAlign: 'center' }}>
            <Text className='dim' style={{ display: 'block', marginBottom: '12px' }}>
              {zh ? '该赛季与筛选条件下暂无榜单数据' : 'No player rankings for this filter'}
            </Text>
            <View
              className='btn sm secondary'
              onClick={() => {
                setKind('basic')
                setCat('pts')
                setSeason(meta.current_season || fallbackMeta.current_season)
                setStype(2)
              }}
            >
              <Text>{zh ? '重置默认赛季' : 'Reset Season'}</Text>
            </View>
          </View>
        ) : (
          <View className='card' style={{ overflow: 'hidden' }}>
            {rows.map((l, i) => <LeaderRow key={l.player?.id || i} l={l} cat={effectiveCat} />)}
          </View>
        )}
      </Loader>

      {/* Unified Filter Drawer */}
      {filterOpen && (
        <View className='sheet-mask' onClick={() => setFilterOpen(false)}>
          <View className='sheet-box' onClick={(e) => e.stopPropagation()}>
            <View className='sheet-head'>
              <Text className='sheet-title'>{zh ? '榜单筛选' : 'Player Stats Filter'}</Text>
              <Text className='sheet-close' onClick={() => setFilterOpen(false)}>{zh ? '完成' : 'Done'}</Text>
            </View>

            <Text className='dim small' style={{ marginBottom: '6px' }}>{zh ? '指标类型' : 'Category Type'}</Text>
            <View style={{ marginBottom: '12px' }}>
              <Seg
                items={[['basic', t('basic')], ['advanced', t('advanced')]]}
                value={kind}
                onChange={(k) => {
                  setKind(k)
                  const first = (meta.leader_categories?.[k] || [])[0]
                  if (first) setCat(first.key)
                }}
              />
            </View>

            <Text className='dim small' style={{ marginBottom: '6px' }}>{zh ? '赛季与类型' : 'Season'}</Text>
            <View className='row' style={{ gap: '6px', flexWrap: 'wrap', marginBottom: '10px' }}>
              {seasons.map((s: any) => (
                <View key={s.season} className={'btn sm ' + (season === s.season ? 'primary' : 'ghost')} onClick={() => setSeason(s.season)}>
                  <Text>{s.label}</Text>
                </View>
              ))}
            </View>
            <View className='row' style={{ gap: '6px', flexWrap: 'wrap', marginBottom: '12px' }}>
              {types.map((tp) => (
                <View key={tp} className={'btn sm ' + (stype === tp ? 'primary' : 'ghost')} onClick={() => setStype(tp)}>
                  <Text>{seasonTypeLabel(tp)}</Text>
                </View>
              ))}
            </View>

            <Text className='dim small' style={{ marginBottom: '6px' }}>{zh ? '选择统计项' : 'Stat Category'}</Text>
            <ScrollView scrollY style={{ maxHeight: '28vh', marginBottom: '12px' }}>
              <View className='row' style={{ gap: '6px', flexWrap: 'wrap' }}>
                {allCats.map((c) => (
                  <View
                    key={c.key}
                    className={'btn sm ' + (effectiveCat === c.key ? 'primary' : 'ghost')}
                    onClick={() => setCat(c.key)}
                  >
                    <Text>{catName(c)}</Text>
                  </View>
                ))}
              </View>
            </ScrollView>

            <View className='btn primary' style={{ width: '100%' }} onClick={() => setFilterOpen(false)}>
              <Text>{zh ? '查看榜单' : 'Apply'}</Text>
            </View>
          </View>
        </View>
      )}
    </View>
  )
}
