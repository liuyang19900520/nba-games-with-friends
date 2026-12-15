// D8 Local Score Simulator & Room Owner Rules Editor.
// Strictly separates Local Simulator (saves only locally, never affects formal rooms)
// from Room Owner Rule Editing (?roomId=X, saves via PUT /api/v1/groups/:id/rules with unsaved exit confirm).
import { Button, Input, Picker, View, Text } from '@tarojs/components'
import Taro, { useDidShow, useRouter } from '@tarojs/taro'
import { useEffect, useMemo, useState } from 'react'
import { api } from '../../lib/api'
import { useLang } from '../../lib/i18n'
import { calcFantasyScore, defaultRules, FantasyRules, normalizeRules } from '../../lib/fantasy'
import { readFantasyRules, saveFantasyRules, resetFantasyRules } from '../../lib/fantasyStorage'
import { useFetch } from '../../lib/hooks'
import { fullName } from '../../lib/names'
import { headshotOf } from '../../lib/teams'
import { addDays, etToday } from '../../lib/fmt'
import { safeBack } from '../../lib/intent'
import { Loader, Img } from '../../components/ui'
import './index.less'

const TODAY = process.env.TARO_APP_DEFAULT_DATE || etToday()
const labels: Record<string, [string, string]> = {
  ...Object.fromEntries(defaultRules.stats.map((r) => [r.key, [r.labelZh, r.labelEn]])),
  doubleDouble: ['两双奖励', 'Double-double bonus'],
  tripleDouble: ['三双奖励', 'Triple-double bonus'],
}
const validNumber = (s: string) => /^[-+]?(?:\d+\.?\d*|\.\d+)$/.test(s.trim()) && Number.isFinite(Number(s))

export default function FantasyRulesPage() {
  const lang = useLang()
  const zh = lang === 'zh'
  const params = useRouter().params as any
  const roomId = params.roomId && /^\d+$/.test(String(params.roomId)) ? Number(params.roomId) : null
  const roomName = params.roomName ? decodeURIComponent(params.roomName) : ''
  const isRoomMode = !!roomId

  const [rules, setRules] = useState<FantasyRules>(() => readFantasyRules())
  const [draft, setDraft] = useState<Record<string, string>>(() => toDraft(readFantasyRules()))
  const [dirty, setDirty] = useState(false)
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState('')
  const [isErrMsg, setIsErrMsg] = useState(false)
  const [selected, setSelected] = useState(0)
  const [side, setSide] = useState(0)

  // If editing a room's rules, load the room's current rules from server
  useEffect(() => {
    Taro.setNavigationBarTitle({
      title: isRoomMode ? (zh ? '编辑房间规则' : 'Room Rules') : (zh ? '本机计分试算' : 'Local Simulator'),
    }).catch(() => {})
    if (isRoomMode && roomId) {
      api.groupDetail(roomId).then((res) => {
        if (res?.group?.rules) {
          const norm = normalizeRules(res.group.rules)
          setRules(norm)
          setDraft(toDraft(norm))
          setDirty(false)
        }
      }).catch(() => {})
    }
  }, [isRoomMode, roomId, zh])

  useDidShow(() => {
    if (!isRoomMode && !dirty) {
      const latest = readFantasyRules()
      setRules(latest)
      setDraft(toDraft(latest))
    }
  })

  const recentGames = useFetch(() => api.gamesRange(addDays(TODAY, -14), TODAY), [])
  const sampleGameId = useMemo(() => {
    const list: any[] = recentGames.data?.games || []
    const played = list.filter((g) => g.state === 'final' || g.state === 'in' || g.status === 'final' || g.status === 'live')
    return String((played[played.length - 1] || list[0])?.id || '')
  }, [recentGames.data])
  const game = useFetch(() => (sampleGameId ? api.game(sampleGameId) : Promise.resolve(null)), [sampleGameId])

  const data = game.data || {}
  const box: any[] = data.box || []
  const teamId = side === 0 ? data.game?.away?.id : data.game?.home?.id
  const players: any[] = (box.find((x: any) => x.team_id === teamId)?.players || []).filter((p: any) => !p.dnp)
  const player = players[selected] || players[0]

  const effectiveRules = useMemo(() => normalizeRules({
    stats: rules.stats.map((r) => ({ ...r, weight: validNumber(draft[r.key] || '') ? Number(draft[r.key]) : r.weight })),
    doubleDouble: validNumber(draft.doubleDouble || '') ? Number(draft.doubleDouble) : rules.doubleDouble,
    tripleDouble: validNumber(draft.tripleDouble || '') ? Number(draft.tripleDouble) : rules.tripleDouble,
  }), [rules, draft])
  const score = calcFantasyScore(player, effectiveRules)

  function change(key: string, value: string) {
    setDraft((old) => ({ ...old, [key]: value }))
    setDirty(true)
    setMessage('')
    setIsErrMsg(false)
  }

  async function save() {
    if (saving) return
    const keys = [...rules.stats.map((r) => r.key), 'doubleDouble', 'tripleDouble']
    if (keys.some((key) => !validNumber(draft[key] ?? ''))) {
      setMessage(zh ? '请输入有效数字；权重不能为空。' : 'Enter valid numbers for all weights.')
      setIsErrMsg(true)
      return
    }
    const next = normalizeRules({
      stats: rules.stats.map((r) => ({ key: r.key, weight: Number(draft[r.key]) })),
      doubleDouble: Number(draft.doubleDouble),
      tripleDouble: Number(draft.tripleDouble),
    })

    if (isRoomMode && roomId) {
      setSaving(true)
      try {
        await api.updateGroupRules(roomId, { rules: next })
        setRules(next)
        setDraft(toDraft(next))
        setDirty(false)
        setMessage(zh ? `已保存到「${roomName || '当前房间'}」` : 'Saved to room')
        setIsErrMsg(false)
      } catch (e: any) {
        setMessage(zh ? `未生效：${e?.message || '保存失败，已保留本地草稿'}` : `Not applied: ${e?.message || 'Save failed'}`)
        setIsErrMsg(true)
      } finally {
        setSaving(false)
      }
      return
    }

    try {
      saveFantasyRules(next)
      setRules(next)
      setDraft(toDraft(next))
      setDirty(false)
      setMessage(zh ? '已保存至本机试算（不影响正式房间）' : 'Saved locally for simulator only')
      setIsErrMsg(false)
    } catch (_) {
      setMessage(zh ? '保存失败，请重试。' : 'Save failed.')
      setIsErrMsg(true)
    }
  }

  function reset() {
    const next = isRoomMode ? normalizeRules(defaultRules) : resetFantasyRules()
    setRules(next)
    setDraft(toDraft(next))
    setDirty(isRoomMode)
    setMessage(isRoomMode ? (zh ? '已重置草稿，点击保存后生效' : 'Reset draft (tap Save to apply)') : (zh ? '已恢复默认试算规则' : 'Reset to defaults'))
    setIsErrMsg(false)
  }

  const handleBack = () => {
    if (dirty) {
      Taro.showModal({
        title: zh ? '放弃未保存的修改？' : 'Discard unsaved changes?',
        content: zh ? '离开后当前规则草稿不会生效。' : 'Unsaved rule edits will be lost.',
        confirmText: zh ? '放弃离开' : 'Discard',
        cancelText: zh ? '继续编辑' : 'Keep editing',
        success: (r) => { if (r.confirm) safeBack(isRoomMode ? `/pages/room/index?id=${roomId}` : '/pages/more/index') },
      })
      return
    }
    safeBack(isRoomMode ? `/pages/room/index?id=${roomId}` : '/pages/more/index')
  }

  return (
    <View className='page fantasy-page'>
      <View className='sub-nav'>
        <View className='sub-back' onClick={handleBack}>
          <Text>‹ {zh ? '返回' : 'Back'}</Text>
        </View>
        <Text className='sub-title' style={{ textAlign: 'center' }}>
          {isRoomMode ? (zh ? '房间规则编辑' : 'Room Rules') : (zh ? '本机计分试算' : 'Local Simulator')}
        </Text>
        <View style={{ width: '44px' }} />
      </View>

      <View className='f-head'>
        <Text className='f-title'>
          {isRoomMode ? (zh ? `编辑「${roomName || '房间'}」计分规则` : `Edit "${roomName}" Rules`) : (zh ? '本机计分试算' : 'Local Score Simulator')}
        </Text>
        <Text className='f-sub'>
          {isRoomMode
            ? (zh ? '仅修改当前房间的正式计分权重，点击下方「保存房间规则」后生效。' : 'Changes apply to this room only after saving.')
            : (zh ? '仅影响本机试算预览，绝不修改个人单排或任何好友房的正式规则。' : 'Affects local simulator previews only. Does not change room or solo rules.')}
        </Text>
      </View>

      <View className='f-sheet'>
        <View className='f-row f-colhead'><Text>{zh ? '统计项' : 'Stat'}</Text><Text>{zh ? '权重' : 'Weight'}</Text></View>
        {rules.stats.map((r) => <RuleInput key={r.key} id={r.key} value={draft[r.key]} onChange={change} />)}
        <View className='f-divider' />
        <View className='f-row f-colhead'><Text>{zh ? '里程碑奖励' : 'Milestones'}</Text><Text>{zh ? '奖励分' : 'Bonus'}</Text></View>
        <RuleInput id='doubleDouble' value={draft.doubleDouble} onChange={change} />
        <RuleInput id='tripleDouble' value={draft.tripleDouble} onChange={change} />
        <Text className='f-note'>{zh ? '两双与三双奖励互斥：达成三双时只计三双奖励。' : 'Double-double and triple-double are mutually exclusive.'}</Text>
      </View>

      {message ? <Text className={'f-message' + (isErrMsg ? ' error' : '')}>{message}</Text> : null}

      <View className='f-actions'>
        <Button className='f-reset' onClick={reset}>{zh ? '恢复默认' : 'Reset'}</Button>
        <Button className='f-save' onClick={save}>
          {saving
            ? (zh ? '保存中…' : 'Saving…')
            : isRoomMode
              ? (zh ? '保存房间规则' : 'Save Room Rules')
              : (zh ? '保存至本机试算' : 'Save Locally')}
        </Button>
      </View>

      <View className='f-test-head'>
        <Text className='f-title'>{zh ? '样例比赛试算' : 'Sample Preview'}</Text>
        <Text className='f-sub'>{data.game?.date || ''} · {data.game?.away?.abbr || 'AWAY'} @ {data.game?.home?.abbr || 'HOME'}</Text>
      </View>
      <View className='f-selectors'>
        <View className='f-switch'>
          <Button className={'f-side' + (side === 0 ? ' on' : '')} onClick={() => { setSide(0); setSelected(0) }}>{data.game?.away?.abbr || 'AWAY'}</Button>
          <Button className={'f-side' + (side === 1 ? ' on' : '')} onClick={() => { setSide(1); setSelected(0) }}>{data.game?.home?.abbr || 'HOME'}</Button>
        </View>
        <Picker mode='selector' range={players.map((p) => fullName(p))} value={selected} onChange={(e) => setSelected(Number(e.detail.value))}>
          <View className='f-player-select'>{player ? fullName(player) : (zh ? '选择球员' : 'Select player')} <Text className='dim'>⌄</Text></View>
        </Picker>
      </View>

      <Loader loading={game.loading && !game.data} error={game.error} onRetry={game.reload} empty={!player}>
        {player && (
          <View className='f-result'>
            <View className='f-player'>
              <Img src={headshotOf(player)} size={42} />
              <View>
                <Text className='f-player-name'>{fullName(player)}</Text>
                <Text className='f-sub'>{player.position || ''} · {player.min} min</Text>
              </View>
              <Text className='f-total'>{score.score.toFixed(1)}</Text>
            </View>
            {score.breakdown.map((item) => (
              <View className='f-detail' key={item.key}>
                <Text>{labels[item.key]?.[zh ? 0 : 1] || item.key}<Text className='dim'> {item.value} × {item.weight}</Text></Text>
                <Text>{format(item.points)}</Text>
              </View>
            ))}
            {score.bonus && <View className='f-detail'><Text>{labels[score.bonus.key][zh ? 0 : 1]}</Text><Text>{format(score.bonus.points)}</Text></View>}
            <View className='f-detail f-sum'><Text>{zh ? '合计' : 'Total'}</Text><Text>{score.score.toFixed(1)}</Text></View>
          </View>
        )}
      </Loader>
    </View>
  )
}

function RuleInput({ id, value, onChange }: { id: string; value: string; onChange: (key: string, value: string) => void }) {
  const [zhLbl, enLbl] = labels[id]
  const bad = value == null || value === '' || !validNumber(value)
  return (
    <View className='f-row f-input-row'>
      <Text className='f-label'>{zhLbl}<Text className='f-en'>{enLbl}</Text></Text>
      <Input className={'f-input' + (bad ? ' invalid' : '')} type='text' value={value ?? ''} onInput={(e) => onChange(id, e.detail.value)} aria-label={`${zhLbl} ${enLbl} weight`} />
    </View>
  )
}
function toDraft(r: FantasyRules): Record<string, string> {
  return Object.fromEntries([...r.stats.map((x) => [x.key, String(x.weight)]), ['doubleDouble', String(r.doubleDouble)], ['tripleDouble', String(r.tripleDouble)]])
}
function format(n: number) { return `${n > 0 ? '+' : ''}${Number(n.toFixed(2))}` }
