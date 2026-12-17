// E5 Admin Tools (管理员工具) — Strictly role-gated; non-admins see access guard and return to Me.
import { View, Text } from '@tarojs/components'
import Taro from '@tarojs/taro'
import { useEffect, useState } from 'react'
import { loadAuthSession, isSuperAdmin } from '../../lib/supabaseAuth'
import { api, requestAuth } from '../../lib/api'
import { useLang } from '../../lib/i18n'
import { openLoginWithIntent, safeBack } from '../../lib/intent'
import { localDateTimeFull, localTimeZoneLabel, localToday, slateLocalDate } from '../../lib/fmt'
import './index.less'

export default function AdminSync() {
  const lang = useLang()
  const zh = lang === 'zh'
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
      const res = await requestAuth('GET', '/api/v1/admin/sync-status')
      setData(res)
    } catch (e: any) {
      setErr(e?.message || (zh ? '请求失败' : 'Request failed'))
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
      Taro.showToast({ title: zh ? `同步完成：${res.items || 0} 条` : `Synced ${res.items || 0} items`, icon: 'success' })
      await fetchStatus()
    } catch (e: any) {
      setErr(e?.message || (zh ? '同步失败，请重试' : 'Sync failed'))
    } finally {
      setSyncing('')
    }
  }

  useEffect(() => {
    Taro.setNavigationBarTitle({ title: zh ? '管理员工具' : 'Admin Tools' }).catch(() => {})
    if (allowed) fetchStatus()
  }, [allowed, zh])

  if (!allowed) {
    return (
      <View className='page'>
        <View className='sub-nav'>
          <View className='sub-back' onClick={() => safeBack('/pages/more/index')}>
            <Text>‹ {zh ? '我的' : 'Me'}</Text>
          </View>
          <Text className='sub-title' style={{ textAlign: 'center' }}>{zh ? '管理员工具' : 'Admin'}</Text>
          <View style={{ width: '44px' }} />
        </View>
        <View className='adm-page'>
          <View className='card adm-lock'>
            <Text className='adm-lock-ico'>🔒</Text>
            <Text className='bold' style={{ fontSize: '16px', color: '#fff', display: 'block', marginTop: '8px' }}>
              {zh ? '无权访问管理员工具' : 'Admin Access Required'}
            </Text>
            <Text className='dim small' style={{ display: 'block', marginTop: '6px' }}>
              {zh ? '当前账号不是授权管理员。' : 'Your account does not have admin privileges.'}
            </Text>
            <View className='row' style={{ gap: '10px', marginTop: '14px', justifyContent: 'center' }}>
              {!session && (
                <View
                  className='btn sm primary'
                  onClick={() => openLoginWithIntent({
                    action: 'generic',
                    reasonZh: '请使用管理员账号登录',
                    reasonEn: 'Sign in with admin account',
                    returnUrl: '/pages/admin/index',
                  })}
                >
                  <Text>{zh ? '去登录' : 'Sign In'}</Text>
                </View>
              )}
              <View className='btn sm ghost' onClick={() => safeBack('/pages/more/index')}>
                <Text>{zh ? '返回我的' : 'Back to Me'}</Text>
              </View>
            </View>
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
    <View className='page'>
      <View className='sub-nav'>
        <View className='sub-back' onClick={() => safeBack('/pages/more/index')}>
          <Text>‹ {zh ? '我的' : 'Me'}</Text>
        </View>
        <Text className='sub-title' style={{ textAlign: 'center' }}>{zh ? '管理员工具' : 'Admin Tools'}</Text>
        <View className='sub-right' onClick={fetchStatus}>
          <Text>{loading ? '…' : '↻'}</Text>
        </View>
      </View>

      <View className='adm-page'>
        <View className='adm-head'>
          <View>
            <Text className='adm-title'>{zh ? '数据同步监控' : 'Sync Monitor'}</Text>
            <Text className='dim small' style={{ display: 'block', marginTop: '2px' }}>
              {session?.user?.email} · {localToday()} ({localTimeZoneLabel()})
            </Text>
          </View>
          <View className='row' style={{ gap: '6px' }}>
            <View className={'btn sm primary' + (syncing ? ' disabled' : '')} onClick={() => triggerSync('live')}>
              <Text>{syncing === 'live' ? (zh ? '同步中…' : 'Syncing…') : (zh ? '同步今日' : 'Sync Today')}</Text>
            </View>
            <View className={'btn sm ghost' + (syncing ? ' disabled' : '')} onClick={() => triggerSync('schedule')}>
              <Text>{syncing === 'schedule' ? (zh ? '同步中…' : 'Syncing…') : (zh ? '7天赛程' : '7d Sched')}</Text>
            </View>
          </View>
        </View>

        {err ? <View className='card adm-err'><Text>{err}</Text></View> : null}

        {failedRuns.length > 0 ? (
          <View className='card adm-err'>
            <Text className='bold' style={{ display: 'block' }}>
              ⚠ {zh ? `最近有 ${failedRuns.length} 次同步失败` : `${failedRuns.length} recent failed syncs`}
            </Text>
            <Text className='small' style={{ display: 'block', marginTop: '2px' }}>
              {failedRuns[0].source} ({failedRuns[0].scope || '—'}) — {failedRuns[0].error || 'Unknown error'}
            </Text>
          </View>
        ) : null}

        <View className='adm-grid'>
          <View className='card adm-stat'><Text className='dim small'>{zh ? '球队' : 'Teams'}</Text><Text className='adm-v'>{c.teams ?? '—'}</Text></View>
          <View className='card adm-stat'><Text className='dim small'>{zh ? '球员' : 'Players'}</Text><Text className='adm-v'>{c.players ?? '—'}</Text></View>
          <View className='card adm-stat'><Text className='dim small'>{zh ? '有薪资' : 'W/ Salary'}</Text><Text className='adm-v blue'>{c.players_with_salary ?? '—'}</Text></View>
          <View className='card adm-stat'><Text className='dim small'>{zh ? '未开赛' : 'Scheduled'}</Text><Text className='adm-v orange'>{c.games_scheduled ?? '—'}</Text></View>
          <View className='card adm-stat'><Text className='dim small'>{zh ? '已完赛 / Box' : 'Final / Box'}</Text><Text className='adm-v'>{c.games_final ?? '—'} / {c.player_game_stats ?? '—'}</Text></View>
          <View className='card adm-stat'><Text className='dim small'>DB</Text><Text className='adm-v blue'>{data?.db_usage ? `${data.db_usage.db_mb}MB` : '—'}</Text></View>
        </View>

        <View className='card adm-sec'>
          <Text className='adm-sec-t'>{zh ? '未来 7 天赛程覆盖' : 'Upcoming 7d Coverage'}</Text>
          {upcoming.length === 0 ? (
            <Text className='dim small'>{zh ? '暂无未来赛程数据' : 'No upcoming schedule'}</Text>
          ) : (
            upcoming.map((u) => (
              <View key={u.date} className='adm-row'>
                <Text className='bold'>{slateLocalDate(u.date, u.first_tipoff)}</Text>
                <Text className='small'>{u.total} · pre {u.scheduled} · final {u.final}</Text>
              </View>
            ))
          )}
        </View>

        <View className='card adm-sec'>
          <Text className='adm-sec-t'>{zh ? '最近同步记录' : 'Recent Sync Runs'}</Text>
          {runs.map((r) => (
            <View key={r.id} className='adm-run'>
              <View className='row' style={{ justifyContent: 'space-between' }}>
                <Text className='bold'>{r.source} · {r.job_type} ({r.scope || '—'})</Text>
                <Text className={'adm-badge ' + (r.status === 'ok' ? 'ok' : r.status === 'error' ? 'err' : 'run')}>
                  {r.status} · {r.items_synced}
                </Text>
              </View>
              <Text className='dim small' style={{ display: 'block', marginTop: '3px' }}>
                {r.started_at ? localDateTimeFull(r.started_at) : '—'}
              </Text>
              {r.error ? <Text className='err small' style={{ display: 'block', marginTop: '3px' }}>{r.error}</Text> : null}
            </View>
          ))}
        </View>
      </View>
    </View>
  )
}
