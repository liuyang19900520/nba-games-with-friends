// Thin JSON API client. Two transport modes (config TARO_APP_API_MODE):
//  - "request": Taro.request -> TARO_APP_API_BASE (H5 + mini program with a legal ICP-filed request domain)
//  - "cloud":   wx.cloud.callFunction({name:'api', data:{path}}) proxy (mini program w/o ICP domain)
//  - "mock":    bundled fake data = static JSON fixtures at <STATIC_BASE>/mock/<snapshotPath>.json (no backend)
//               H5: same origin (lazy-loaded per path). weapp: fetched from the deployed H5 site (2MB package limit).
// Cache: in-memory + Taro storage (stale-while-revalidate-ish TTL).
import Taro from '@tarojs/taro'
import { clearAuthIfTokenMatches, ensureFreshAuthSession, refreshAuthSession } from './supabaseAuth'

const BASE = (process.env.TARO_APP_API_BASE || (process.env.TARO_ENV === 'h5' ? '' : 'https://nba-v2.vercel.app')).replace(/\/$/, '')
const MODE = process.env.TARO_APP_API_MODE || 'request'
const mem = new Map<string, { t: number; v: any }>()
let cloudInited = false
/** where /mock and /img live: same origin for H5, the deployed H5 site for the mini program */
export const STATIC_BASE = (process.env.TARO_APP_STATIC_BASE || (process.env.TARO_ENV === 'h5' ? '' : 'https://nba-v2.vercel.app')).replace(/\/$/, '')
export const asset = (u?: string | null) => {
  if (!u) return ''
  if (!u.startsWith('/')) return u
  // In weapp, court.png and /img/teams/* are bundled directly inside dist/weapp/img/ for instant offline load
  if (process.env.TARO_ENV === 'weapp' && (u === '/img/court.png' || u.startsWith('/img/teams/'))) {
    return u
  }
  return STATIC_BASE + u
}
export const IS_MOCK = MODE === 'mock'
/** same rule as nba-web/scripts/export-snapshot.ts */
export function snapshotPath(path: string) {
  const [p, qs = ''] = path.split('?')
  const q = URLSearchParamsLite(qs)
  return [p.replace(/^\/+/, ''), ...Object.keys(q).sort().flatMap((k) => [k, encodeURIComponent(q[k])])].join('/') + '.json'
}
function URLSearchParamsLite(qs: string): any {
  const o: Record<string, string> = {}
  qs.split('&').filter(Boolean).forEach((kv) => { const [k, v = ''] = kv.split('='); o[decodeURIComponent(k)] = decodeURIComponent(v) })
  return o
}

export class ApiError extends Error { constructor(public status: number, msg: string) { super(msg) } }

function ensureCloudInit() {
  if (!cloudInited) {
    wx.cloud.init({ env: process.env.TARO_APP_CLOUD_ENV || undefined })
    cloudInited = true
  }
}

async function transport(path: string, fresh = false): Promise<any> {
  if (MODE === 'mock') {
    const r = await Taro.request({ url: `${STATIC_BASE}/mock/${snapshotPath(path)}`, method: 'GET', timeout: 15000 })
    if (r.statusCode >= 400 || typeof r.data !== 'object') throw new ApiError(404, '演示数据中没有该内容 (not in mock data)')
    return r.data
  }
  if (MODE === 'cloud' && process.env.TARO_ENV === 'weapp') {
    ensureCloudInit()
    const r: any = await wx.cloud.callFunction({
      name: 'api',
      data: { target: 'api', method: 'GET', path, headers: fresh ? { 'cache-control': 'no-cache' } : undefined },
    })
    const res = r.result || {}
    if (res.status && res.status >= 400) throw new ApiError(res.status, res.body?.error?.message || 'error')
    return res.body ?? res
  }
  const r = await Taro.request({
    url: BASE + path,
    method: 'GET',
    ...(fresh ? { header: { 'cache-control': 'no-cache' } } : {}),
    timeout: 15000,
  })
  if (r.statusCode >= 400) throw new ApiError(r.statusCode, (r.data as any)?.error?.message || `HTTP ${r.statusCode}`)
  return r.data
}

async function sendAuthOnce<T = any>(
  method: 'GET' | 'POST' | 'PUT' | 'DELETE',
  path: string,
  accessToken?: string,
  data?: any,
): Promise<{ status: number; body: any; errorMsg?: string }> {
  const header: Record<string, string> = { 'content-type': 'application/json' }
  if (method === 'GET') header['cache-control'] = 'no-cache'
  if (accessToken) header.Authorization = `Bearer ${accessToken}`

  if (MODE === 'cloud' && process.env.TARO_ENV === 'weapp') {
    ensureCloudInit()
    const r: any = await wx.cloud.callFunction({
      name: 'api',
      data: { target: 'api', method, path, headers: header, body: data },
    })
    const res = r.result || {}
    const status = Number(res.status) || 200
    const body = (res.body ?? res) as T
    return { status, body, errorMsg: status >= 400 ? (res.body?.error?.message || `HTTP ${status}`) : undefined }
  }

  const r = await Taro.request({
    url: BASE + path,
    method,
    data,
    header,
    timeout: 30000,
  })
  return {
    status: r.statusCode,
    body: r.data as T,
    errorMsg: r.statusCode >= 400 ? ((r.data as any)?.error?.message || `HTTP ${r.statusCode}`) : undefined,
  }
}

/** Authenticated request (no local cache). Auto-refreshes Supabase JWT before expiry & retries once on 401. */
export async function requestAuth<T = any>(method: 'GET' | 'POST' | 'PUT' | 'DELETE', path: string, data?: any): Promise<T> {
  const session = await ensureFreshAuthSession(false)
  const firstToken = session?.access_token
  const res = await sendAuthOnce<T>(method, path, firstToken, data)
  if (res.status < 400) return res.body as T

  if (res.status === 401 && firstToken) {
    if (!firstToken.startsWith('wx.') && session?.refresh_token) {
      const refreshed = await refreshAuthSession()
      if (refreshed?.access_token && refreshed.access_token !== firstToken) {
        const retry = await sendAuthOnce<T>(method, path, refreshed.access_token, data)
        if (retry.status < 400) return retry.body as T
        if (retry.status === 401) {
          clearAuthIfTokenMatches(refreshed.access_token)
        }
        throw new ApiError(retry.status, retry.errorMsg || `HTTP ${retry.status}`)
      }
    } else {
      // Unrefreshable expired session (e.g. legacy token without refresh_token, or invalid wx token)
      clearAuthIfTokenMatches(firstToken)
    }
  }

  throw new ApiError(res.status, res.errorMsg || `HTTP ${res.status}`)
}

/** GET with cache. ttl seconds (default 60). Set fresh=true to bypass local cache for live polling. */
export async function get<T = any>(path: string, ttl = 60, fresh = false): Promise<T> {
  const now = Date.now()
  if (!fresh) {
    const m = mem.get(path)
    if (m && now - m.t < ttl * 1000) return m.v
    if (!m) {
      try {
        const s = Taro.getStorageSync('api:' + path)
        if (s && now - s.t < ttl * 1000) { mem.set(path, s); return s.v }
      } catch (e) { /* ignore */ }
    }
  }
  const v = await transport(path, fresh)
  const entry = { t: now, v }
  mem.set(path, entry)
  try { Taro.setStorageSync('api:' + path, entry) } catch (e) { /* quota: ignore */ }
  return v
}

/** Clear in-memory and storage API cache entries without touching auth, drafts, or preferences */
export function clearApiCache() {
  mem.clear()
  try {
    const info = Taro.getStorageInfoSync?.()
    for (const k of info?.keys || []) {
      if (k.startsWith('api:')) {
        try { Taro.removeStorageSync(k) } catch (_) {}
      }
    }
  } catch (_) {}
}

export const api = {
  meta: (fresh = false) => get('/api/v1/meta', 1800, fresh),
  games: (date: string, fresh = false) => get(`/api/v1/games?date=${date}`, 30, fresh),
  gamesRange: (from: string, to: string, fresh = false) => get(`/api/v1/games?from=${from}&to=${to}`, 60, fresh),
  teamStats: (season: number) => get(`/api/v1/stats/teams?season=${season}`, 600),
  allPlayers: () => get('/api/v1/players?limit=600', 3600),
  game: (id: string, fresh = false) => get(`/api/v1/games/${id}`, 30, fresh),
  teams: () => get('/api/v1/teams', 600),
  team: (id: string) => get(`/api/v1/teams/${id}`, 300),
  standings: (season?: number) => get(`/api/v1/standings${season ? `?season=${season}` : ''}`, 300),
  players: (qs: string) => get(`/api/v1/players?${qs}`, 600),
  player: (id: string, season?: number, type?: number) => get(`/api/v1/players/${id}${season ? `?season=${season}&season_type=${type || 2}` : ''}`, 120),
  gamelog: (id: string, season: number, type: number) => get(`/api/v1/players/${id}/gamelog?season=${season}&season_type=${type}`, 120),
  leadersAll: (season: number, type: number, kind: string) => get(`/api/v1/leaders?season=${season}&season_type=${type}&type=${kind}`, 300),
  leaders: (season: number, type: number, category: string, limit = 30) => get(`/api/v1/leaders?season=${season}&season_type=${type}&category=${category}&limit=${limit}`, 300),
  injuries: () => get('/api/v1/injuries', 300),
  me: () => requestAuth('GET', '/api/v1/me'),
  updateProfile: (body: { nickname?: string; avatar_url?: string }) => requestAuth('PUT', '/api/v1/me', body),
  deleteAccount: () => requestAuth('DELETE', '/api/v1/me'),
  friends: () => requestAuth('GET', '/api/v1/friends'),
  requestFriend: (friend_code: string) => requestAuth('POST', '/api/v1/friends/request', { friend_code }),
  respondFriend: (id: number | string, action: 'accept' | 'decline') => requestAuth('POST', `/api/v1/friends/${id}/respond`, { action }),
  inviteFriendToGroup: (groupId: number | string, friend_user_id: string) => requestAuth('POST', `/api/v1/groups/${groupId}/invite-friend`, { friend_user_id }),
  history: () => requestAuth('GET', '/api/v1/history'),
  groupDetail: (id: number | string, date?: string) => requestAuth('GET', `/api/v1/groups/${id}${date ? `?date=${date}` : ''}`),
  createGroup: (body: { name: string; salary_cap?: number; rules?: any }) => requestAuth('POST', '/api/v1/groups', body),
  joinGroup: (code: string) => requestAuth('POST', '/api/v1/groups/join', { code }),
  updateGroupRules: (id: number | string, body: { name?: string; salary_cap?: number; rules?: any }) => requestAuth('PUT', `/api/v1/groups/${id}/rules`, body),
  leaveGroup: (id: number | string) => requestAuth('POST', `/api/v1/groups/${id}/leave`, {}),
  deleteGroup: (id: number | string) => requestAuth('DELETE', `/api/v1/groups/${id}`),
  getLineup: (date: string, groupId?: number | null) => requestAuth('GET', `/api/v1/lineups?date=${date}${groupId ? `&group_id=${groupId}` : ''}`),
  saveLineup: (body: { date: string; group_id?: number | null; slots: Record<string, number>; locked?: boolean }) => requestAuth('PUT', '/api/v1/lineups', body),
  matchups: (date: string, groupId?: number | null, slotsQs?: string) =>
    requestAuth('GET', `/api/v1/matchups?date=${date}${groupId ? `&group_id=${groupId}` : ''}${slotsQs ? `&slots=${encodeURIComponent(slotsQs)}` : ''}`),
  adminSync: (mode: 'live' | 'schedule' | 'full') => requestAuth('POST', '/api/v1/admin/sync', { mode }),
}
