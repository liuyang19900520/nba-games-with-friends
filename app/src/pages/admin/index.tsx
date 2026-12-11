import { View, Text } from '@tarojs/components'
import Taro from '@tarojs/taro'
import { useEffect, useState } from 'react'
import { loadAuthSession, isSuperAdmin, startGoogleOAuth } from '../../lib/supabaseAuth'
import { go } from '../../lib/hooks'
import { api } from '../../lib/api'
import './index.less'

const API_BASE = (typeof process !== 'undefined' && process.env.TARO_APP_API_BASE) || ''

export default function AdminSync() {
  const [session] = useState(() => loadAuthSession())
  const [loading, setLoading] = useState(false)
  const [syncing, setSyncing] = useState('')
  const [err, setErr] = useState('')
  const [data, setData] = useState<any>(null)

  const allowed = isSuperAdmin(session)

  const fetchStatus = async () => {
    if (!session?.access_token || !allowed) return
    setLoading(true)
    setErr('')
    try {
      const r = await Taro.request({
        url: `${API_BASE}/api/v1/admin/sync-status`,
        method: 'GET',
        header: { Authorization: `Bearer ${session.access_token}` },
      })
      if (r.statusCode >= 400) {
        setErr(r.data?.error?.message || `HTTP ${r.statusCode}`)
      } else {
        setData(r.data)
      }
    } catch (e: any) {
      setErr(e?.errMsg || e?.message || '请求失败')
    } finally {
      setLoading(false)
    }
  }

  const triggerSync = async (mode: 'live' | 'schedule') => {
    if (syncing) return
    setSyncing(mode)
    setErr('')
    try {
      const res = await api.adminSync(mode)
      Taro.showToast({ title: `同步完成：${res.items || 0} 条 (${res.scope})`, icon: 'success' })
      await fetchStatus()
    } catch (e: any) {
      setErr(e?.message || '同步失败')
    } finally {
      setSyncing('')
    }
  }

  useEffect(() => {
    if (allowed) fetchStatus()
  }, [allowed])

  if (!allowed) {
    return (
      <View className='page adm-page'>
        <View className='card adm-lock'>
          <Text className='adm-lock-ico'>🔒</Text>
          <Text className='bold' style={{ fontSize: '16px', color: '#fff', display: 'block', marginTop: '8px' }}>
            仅超级管理员可访问
          </Text>
          <Text className='dim small' style={{ display: 'block', marginTop: '6px' }}>
            当前页面为数据同步监控后台，请使用超级管理员账号登录后查看。
          </Text>
          <View className='row' style={{ gap: '10px', marginTop: '14px', justifyContent: 'center' }}>
            {!session && (
              <View className='btn sm primary' onClick={startGoogleOAuth}><Text>Google 登录</Text></View>
            )}
            <View className='btn sm ghost' onClick={() => Taro.navigateBack().catch(() => Taro.redirectTo({ url: '/pages/more/index' }))}><Text>返回个人中心</Text></View>
          </View>
        </View>
      </View>
    )
  }

  const c = data?.counts || {}
  const upcoming: any[] = data?.upcoming_by_date || []
  const runs: any[] = data?.recent_runs || []
  const failedRuns = runs.filter((r) => r.status === 'error')

  return (
    <View className='page adm-page'>
      <View className='adm-head'>
        <View>
          <Text className='adm-title'>后台管理 · 数据同步监控</Text>
          <Text className='dim small' style={{ display: 'block', marginTop: '2px' }}>
            管理员：{session?.user?.email} · 美东今日：{data?.today_et || '—'}
          </Text>
        </View>
        <View className='row' style={{ gap: '6px' }}>
          <View className='btn sm primary' onClick={() => triggerSync('live')}>
            <Text>{syncing === 'live' ? '同步中...' : '⚡ 同步今日'}</Text>
          </View>
          <View className='btn sm ghost' onClick={() => triggerSync('schedule')}>
            <Text>{syncing === 'schedule' ? '同步中...' : '7天赛程'}</Text>
          </View>
          <View className='btn sm ghost' onClick={fetchStatus}>
            <Text>{loading ? '...' : '↻'}</Text>
          </View>
        </View>
      </View>

      {err ? (
        <View className='card adm-err'><Text>{err}</Text></View>
      ) : null}

      {failedRuns.length > 0 ? (
        <View className='card adm-err'>
          <Text className='bold' style={{ display: 'block' }}>
            ⚠ 最近有 {failedRuns.length} 次同步失败
          </Text>
          <Text className='small' style={{ display: 'block', marginTop: '2px' }}>
            最新失败：{failedRuns[0].source} ({failedRuns[0].scope || '—'}) — {failedRuns[0].error || '未知错误'}
          </Text>
        </View>
      ) : null}

      <View className='adm-grid'>
        <View className='card adm-stat'><Text className='dim small'>球队</Text><Text className='adm-v'>{c.teams ?? '—'}</Text></View>
        <View className='card adm-stat'><Text className='dim small'>球员总数</Text><Text className='adm-v'>{c.players ?? '—'}</Text></View>
        <View className='card adm-stat'><Text className='dim small'>有薪资球员</Text><Text className='adm-v blue'>{c.players_with_salary ?? '—'}</Text></View>
        <View className='card adm-stat'><Text className='dim small'>有场均数据</Text><Text className='adm-v blue'>{c.players_with_stats ?? '—'}</Text></View>
        <View className='card adm-stat'><Text className='dim small'>未开赛赛程</Text><Text className='adm-v orange'>{c.games_scheduled ?? '—'}</Text></View>
        <View className='card adm-stat'><Text className='dim small'>已完赛 / Box</Text><Text className='adm-v'>{c.games_final ?? '—'} / {c.player_game_stats ?? '—'}</Text></View>
        <View className='card adm-stat'>
          <Text className='dim small'>Supabase 容量</Text>
          <Text className='adm-v blue'>{data?.db_usage ? `${data.db_usage.db_mb} / 500 MB` : '—'}</Text>
        </View>
        <View className='card adm-stat'>
          <Text className='dim small'>比赛/统计表</Text>
          <Text className='adm-v'>{data?.db_usage ? `${data.db_usage.games_mb}M / ${data.db_usage.player_game_stats_mb}M` : '—'}</Text>
        </View>
      </View>

      <View className='card adm-sec'>
        <Text className='adm-sec-t'>未来 7 天赛程覆盖检查</Text>
        {upcoming.length === 0 ? (
          <Text className='dim small'>暂无未来赛程数据（需运行同步脚本补齐）</Text>
        ) : (
          upcoming.map((u) => (
            <View key={u.date} className='adm-row'>
              <Text className='bold'>{u.date} (ET)</Text>
              <Text className='small'>共 {u.total} 场 · 未开赛 {u.scheduled} · 已结束 {u.final}</Text>
            </View>
          ))
        )}
      </View>

      <View className='card adm-sec'>
        <Text className='adm-sec-t'>最近 30 次同步记录 (sync_runs)</Text>
        {runs.map((r) => (
          <View key={r.id} className='adm-run'>
            <View className='row' style={{ justifyContent: 'space-between' }}>
              <Text className='bold'>{r.source} · {r.job_type} ({r.scope || '—'})</Text>
              <Text className={'adm-badge ' + (r.status === 'ok' ? 'ok' : r.status === 'error' ? 'err' : 'run')}>
                {r.status} · {r.items_synced}条
              </Text>
            </View>
            <Text className='dim small' style={{ display: 'block', marginTop: '3px' }}>
              开始: {r.started_at ? String(r.started_at).slice(0, 19).replace('T', ' ') : '—'}
              {r.finished_at ? ` · 结束: ${String(r.finished_at).slice(11, 19)}` : ''}
            </Text>
            {r.error ? <Text className='err small' style={{ display: 'block', marginTop: '3px' }}>{r.error}</Text> : null}
          </View>
        ))}
      </View>
    </View>
  )
}
