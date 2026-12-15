// Shared Scoring Breakdown Sheet used by Daily 5 (B1/B3) and Head-to-Head (B2).
// Displays only active formula items for the room's rules, plus jumps to Player Detail & Game Detail.
import { View, Text } from '@tarojs/components'
import { getLang } from '../lib/i18n'
import { go } from '../lib/hooks'
import { fullName } from '../lib/names'
import { headshotOf, teamName } from '../lib/teams'
import { FantasyRules, calcFantasyScore, normalizeRules } from '../lib/fantasy'
import { Img } from './ui'

interface Props {
  open: boolean
  slotLabelText: string
  player: any
  box: any
  serverScore?: any
  rules?: any
  gameDate?: string
  onClose: () => void
}

const STAT_LABELS: Record<string, [string, string]> = {
  pts: ['得分', 'PTS'],
  reb: ['篮板', 'REB'],
  oreb: ['前板', 'OREB'],
  dreb: ['后板', 'DREB'],
  ast: ['助攻', 'AST'],
  stl: ['抢断', 'STL'],
  blk: ['盖帽', 'BLK'],
  tov: ['失误', 'TOV'],
  pf: ['犯规', 'PF'],
  fgm: ['命中', 'FGM'],
  fga: ['出手', 'FGA'],
  fg3m: ['三分', '3PM'],
  fg3a: ['三分出手', '3PA'],
  ftm: ['罚中', 'FTM'],
  fta: ['罚球出手', 'FTA'],
  plus_minus: ['正负值', '+/-'],
  min: ['分钟', 'MIN'],
}

export default function ScoreBreakdownSheet({ open, slotLabelText, player, box, serverScore, rules, gameDate, onClose }: Props) {
  if (!open || !player) return null
  const zh = getLang() === 'zh'
  const normRules: FantasyRules = normalizeRules(rules)
  const isDnp = !!box?.dnp
  const isMissing = box?.box_readiness === 'missing_stats'
  const isPre = !box || box.game_state === 'pre' || box.game_state === 'none'

  const calc = calcFantasyScore(box || {}, normRules)
  const activeItems = calc.breakdown.filter((x) => x.weight !== 0 && x.value !== 0)
  const serverTotal = serverScore?.total != null ? Number(serverScore.total) : calc.score
  const diffMismatch = Math.abs(serverTotal - calc.score) > 0.15

  const formulaParts = activeItems.map((it) => {
    const nm = STAT_LABELS[it.key]?.[zh ? 0 : 1] || it.key.toUpperCase()
    const sign = it.points < 0 ? '− ' : '+ '
    const absW = Math.abs(it.weight)
    return {
      text: `${it.value} ${nm} × ${absW}`,
      points: it.points,
      prefix: sign,
    }
  })

  return (
    <View className='sheet-mask' onClick={onClose}>
      <View className='sheet-box' onClick={(e) => e.stopPropagation()}>
        <View className='sheet-head'>
          <View className='row' style={{ gap: '10px', minWidth: 0, flex: 1 }}>
            <Img src={headshotOf(player)} size={40} />
            <View className='flex1' style={{ minWidth: 0 }}>
              <Text className='sheet-title ell' style={{ display: 'block' }}>{fullName(player)}</Text>
              <Text className='dim small' style={{ display: 'block', marginTop: '2px' }}>
                {slotLabelText} · {teamName(player.team)} {box?.opponent ? `${zh ? '对' : 'vs'} ${teamName(box.opponent)}` : ''}
              </Text>
            </View>
          </View>
          <Text className='sheet-close' onClick={onClose}>{zh ? '关闭' : 'Close'}</Text>
        </View>

        <View className='card' style={{ padding: '12px 14px', marginBottom: '12px' }}>
          <View className='row' style={{ justifyContent: 'space-between', marginBottom: '8px' }}>
            <Text className='dim small'>{zh ? '当场阵容得分' : 'Lineup Score'}</Text>
            <Text className='blue bold num' style={{ fontSize: '24px' }}>
              {isMissing ? (zh ? '待统计' : 'Pending stats') : isPre ? '—' : isDnp ? (zh ? '未出场 · 0' : 'DNP · 0') : serverTotal.toFixed(1)}
            </Text>
          </View>

          {isMissing ? (
            <Text className='dim small'>
              {zh ? '该场比赛已结束，技术统计尚在补齐，暂不计最终分。' : 'Game finished; box score stats are being synced.'}
            </Text>
          ) : isPre ? (
            <Text className='dim small'>
              {zh ? '比赛尚未开始，开赛后将自动更新实时技术统计。' : 'Game has not tipped off yet.'}
            </Text>
          ) : isDnp ? (
            <Text className='dim small'>
              {zh ? `本场确定未出场（${box?.dnp_reason || 'DNP'}），计 0.0 分。` : `Did not play (${box?.dnp_reason || 'DNP'}), scores 0.0.`}
            </Text>
          ) : (
            <View>
              {formulaParts.length > 0 ? (
                <View style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                  {activeItems.map((it) => {
                    const nm = STAT_LABELS[it.key]?.[zh ? 0 : 1] || it.key
                    return (
                      <View key={it.key} className='row' style={{ justifyContent: 'space-between', fontSize: '13px' }}>
                        <Text className='dim'>
                          {it.value} {nm} × {it.weight}
                        </Text>
                        <Text className='num' style={{ color: it.points < 0 ? '#F87171' : '#F1F5F9', fontWeight: 600 }}>
                          {it.points >= 0 ? `+${it.points.toFixed(1)}` : it.points.toFixed(1)}
                        </Text>
                      </View>
                    )
                  })}
                  {calc.bonus && (
                    <View className='row' style={{ justifyContent: 'space-between', fontSize: '13px' }}>
                      <Text style={{ color: '#56D4F0' }}>
                        {calc.bonus.key === 'tripleDouble' ? (zh ? '三双奖励' : 'Triple-Double') : (zh ? '两双奖励' : 'Double-Double')}
                      </Text>
                      <Text className='num blue bold'>+{calc.bonus.points.toFixed(1)}</Text>
                    </View>
                  )}
                  <View className='row' style={{ justifyContent: 'space-between', paddingTop: '8px', borderTop: '1px solid rgba(255,255,255,0.08)', fontSize: '14px' }}>
                    <Text className='bold' style={{ color: '#fff' }}>{zh ? '合计' : 'Total'}</Text>
                    <Text className='bold blue num'>{serverTotal.toFixed(1)}</Text>
                  </View>
                  {diffMismatch && (
                    <Text className='dim small' style={{ marginTop: '4px' }}>
                      {zh ? '部分自定义规则项未逐条列出，总分以服务端规则为准。' : 'Some custom rule items are omitted; total reflects server rules.'}
                    </Text>
                  )}
                </View>
              ) : (
                <Text className='dim small'>
                  {zh ? `已出场 ${box?.min || 0} 分钟，暂未产生有效计分项（0.0 分）。` : `Played ${box?.min || 0} min with 0.0 fantasy points so far.`}
                </Text>
              )}
            </View>
          )}
        </View>

        <View className='row' style={{ gap: '10px' }}>
          <View
            className='btn secondary flex1'
            onClick={() => {
              onClose()
              go(`/pages/player/index?id=${player.id}`)
            }}
          >
            <Text>{zh ? '球员资料' : 'Player Profile'}</Text>
          </View>
          {box?.game_id ? (
            <View
              className='btn primary flex1'
              onClick={() => {
                onClose()
                const sideParam = box.home_away ? `&side=${box.home_away}` : ''
                const dateParam = gameDate ? `&fromDaily5=1&gameDate=${encodeURIComponent(gameDate)}` : '&fromDaily5=1'
                go(`/pages/game/index?id=${box.game_id}&playerId=${player.id}${sideParam}${dateParam}`)
              }}
            >
              <Text>{zh ? '对应单场' : 'View Game'}</Text>
            </View>
          ) : null}
        </View>
      </View>
    </View>
  )
}
