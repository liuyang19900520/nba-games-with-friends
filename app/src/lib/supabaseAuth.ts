import Taro from '@tarojs/taro'

const SUPABASE_URL = process.env.TARO_APP_SUPABASE_URL || 'https://mskiqxypbmgcgxhziqjh.supabase.co'
const SUPABASE_ANON_KEY = process.env.TARO_APP_SUPABASE_ANON_KEY || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im1za2lxeHlwYm1nY2d4aHppcWpoIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTYyNzc0OTUsImV4cCI6MjExMTg1MzQ5NX0.Tm6VedgutFpZ3JKmQJgyaYZpLfMTjNN54Rx50c4PRiY'
const API_MODE = process.env.TARO_APP_API_MODE || 'request'
const API_BASE = (process.env.TARO_APP_API_BASE || (process.env.TARO_ENV === 'h5' ? '' : 'https://nba-v2.vercel.app')).replace(/\/$/, '')
const SESSION_KEY = 'supabase:session:v1'
export const IS_WEAPP = process.env.TARO_ENV === 'weapp'
const isH5 = () => Taro.getEnv() === Taro.ENV_TYPE.WEB && typeof window !== 'undefined'
let authCloudInited = false

export interface AuthUser {
  id: string
  email?: string
  name?: string
  avatar_url?: string
  provider?: string
  openid?: string
  friend_code?: string
}

export interface AuthSession {
  access_token: string
  refresh_token?: string
  expires_at?: number
  user: AuthUser
}

type AuthListener = (session: AuthSession | null) => void
const authListeners = new Set<AuthListener>()

export function subscribeAuthSession(listener: AuthListener): () => void {
  authListeners.add(listener)
  return () => { authListeners.delete(listener) }
}

function notifyAuthListeners(session: AuthSession | null) {
  authListeners.forEach((fn) => {
    try { fn(session) } catch (_) {}
  })
}

const B64_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'

function decodeBase64UrlToString(input: string): string {
  const b64 = input.replace(/-/g, '+').replace(/_/g, '/')
  const padded = b64 + '='.repeat((4 - (b64.length % 4)) % 4)
  if (typeof atob === 'function') {
    return atob(padded)
  }
  let out = ''
  let bits = 0
  let value = 0
  for (let i = 0; i < padded.length; i++) {
    const ch = padded[i]
    if (ch === '=') break
    const idx = B64_CHARS.indexOf(ch)
    if (idx < 0) continue
    value = (value << 6) | idx
    bits += 6
    if (bits >= 8) {
      bits -= 8
      out += String.fromCharCode((value >> bits) & 0xff)
    }
  }
  return out
}

export function decodeJwtExp(token?: string | null): number | null {
  if (!token || token.startsWith('wx.')) return null
  const parts = token.split('.')
  if (parts.length !== 3) return null
  try {
    const jsonStr = decodeBase64UrlToString(parts[1])
    const payload = JSON.parse(jsonStr)
    const exp = Number(payload?.exp)
    return Number.isFinite(exp) && exp > 0 ? exp : null
  } catch (_) {
    return null
  }
}

export function isSessionExpiringSoon(session: AuthSession | null, skewSec = 120): boolean {
  if (!session?.access_token || session.access_token.startsWith('wx.')) return false
  const exp = session.expires_at ?? decodeJwtExp(session.access_token)
  if (!exp) return false
  return Math.floor(Date.now() / 1000) >= exp - skewSec
}

export function loadAuthSession(): AuthSession | null {
  try {
    const s = Taro.getStorageSync(SESSION_KEY)
    return s && s.access_token && s.user ? s : null
  } catch (_) {
    return null
  }
}

export function saveAuthSession(session: AuthSession | null) {
  try {
    if (session) Taro.setStorageSync(SESSION_KEY, session)
    else Taro.removeStorageSync(SESSION_KEY)
  } catch (_) {}
  notifyAuthListeners(session)
}

export function clearAuthIfTokenMatches(failedToken?: string | null) {
  if (!failedToken) return
  const cur = loadAuthSession()
  if (cur?.access_token === failedToken) {
    saveAuthSession(null)
  }
}

export function isCapacitorIOS(): boolean {
  if (typeof window === 'undefined') return false
  const cap = (window as any).Capacitor
  return Boolean(cap?.isNativePlatform?.() && cap?.getPlatform?.() === 'ios')
}

export function startGoogleOAuth() {
  if (!isH5()) {
    Taro.redirectTo({ url: '/pages/more/index' })
    return
  }
  const redirectTo = `${window.location.origin}${window.location.pathname}`
  const url = `${SUPABASE_URL}/auth/v1/authorize?provider=google&redirect_to=${encodeURIComponent(redirectTo)}`
  window.location.href = url
}

/** Platform-aware sign-in entry: routes to unified Login page which preserves return intent & supports cancel */
export function promptSignIn() {
  Taro.navigateTo({ url: '/pages/login/index' }).catch(() => {
    Taro.redirectTo({ url: '/pages/login/index' })
  })
}

async function authPost(path: string, body: Record<string, any>): Promise<{ ok: boolean; status: number; data: any }> {
  if (API_MODE === 'cloud' && IS_WEAPP && typeof wx !== 'undefined' && wx.cloud) {
    if (!authCloudInited) {
      wx.cloud.init({ env: process.env.TARO_APP_CLOUD_ENV || undefined })
      authCloudInited = true
    }
    const r: any = await wx.cloud.callFunction({
      name: 'api',
      data: {
        target: 'auth',
        method: 'POST',
        path,
        headers: { apikey: SUPABASE_ANON_KEY },
        body,
      },
    })
    const res = r?.result || {}
    const status = Number(res.status) || 500
    return { ok: status >= 200 && status < 300, status, data: res.body ?? res }
  }

  const r = await Taro.request({
    url: `${SUPABASE_URL}${path}`,
    method: 'POST',
    header: { 'content-type': 'application/json', apikey: SUPABASE_ANON_KEY },
    data: body,
    timeout: 20000,
  })
  return { ok: r.statusCode >= 200 && r.statusCode < 300, status: r.statusCode, data: r.data }
}

export async function consumeGoogleOAuthCallback(): Promise<{ session?: AuthSession | null; error?: string }> {
  if (!isH5()) return {}
  const hash = window.location.hash || ''
  const idx = hash.indexOf('access_token=')
  const errIdx = hash.indexOf('error_description=')

  if (errIdx !== -1) {
    const params = new URLSearchParams(hash.slice(hash.indexOf('error')))
    const msg = params.get('error_description') || params.get('error') || 'Google 登录失败'
    window.history.replaceState(null, '', window.location.pathname + window.location.search)
    return { error: msg }
  }

  if (idx === -1) return {}
  const params = new URLSearchParams(hash.slice(idx))
  const accessToken = params.get('access_token')
  const refreshToken = params.get('refresh_token') || undefined
  const expiresAtParam = Number(params.get('expires_at') || 0)
  const expiresInParam = Number(params.get('expires_in') || 0)
  const expiresAt =
    (Number.isFinite(expiresAtParam) && expiresAtParam > 0 ? expiresAtParam : null) ??
    (Number.isFinite(expiresInParam) && expiresInParam > 0 ? Math.floor(Date.now() / 1000) + expiresInParam : null) ??
    decodeJwtExp(accessToken) ??
    undefined
  if (!accessToken) return {}

  try {
    const res = await Taro.request({
      url: `${SUPABASE_URL}/auth/v1/user`,
      method: 'GET',
      header: {
        Authorization: `Bearer ${accessToken}`,
        ...(SUPABASE_ANON_KEY ? { apikey: SUPABASE_ANON_KEY } : {}),
      },
      timeout: 15000,
    })
    if (res.statusCode < 200 || res.statusCode >= 300) {
      const txt = typeof res.data === 'string' ? res.data : JSON.stringify(res.data || {})
      return { error: `获取用户信息失败 (${res.statusCode}): ${txt.slice(0, 120)}` }
    }
    const u: any = res.data || {}
    const meta = u.user_metadata || {}
    const session: AuthSession = {
      access_token: accessToken,
      ...(refreshToken ? { refresh_token: refreshToken } : {}),
      ...(expiresAt ? { expires_at: expiresAt } : {}),
      user: {
        id: u.id,
        email: u.email,
        name: meta.full_name || meta.name || u.email?.split('@')[0] || 'NBA 球迷',
        avatar_url: meta.avatar_url || meta.picture,
        provider: u.app_metadata?.provider || 'google',
      },
    }
    saveAuthSession(session)
    window.history.replaceState(null, '', window.location.pathname + window.location.search)
    return { session }
  } catch (e: any) {
    return { error: e?.message || '网络错误' }
  }
}

function resolveExpiresAt(data: any, accessToken: string): number | undefined {
  const expAt = Number(data?.expires_at || 0)
  if (Number.isFinite(expAt) && expAt > 0) return expAt
  const expIn = Number(data?.expires_in || 0)
  if (Number.isFinite(expIn) && expIn > 0) return Math.floor(Date.now() / 1000) + expIn
  return decodeJwtExp(accessToken) ?? undefined
}

function toAuthSession(
  accessToken: string,
  u: any,
  fallbackProvider = 'email',
  tokenData?: { refresh_token?: string; expires_at?: number; expires_in?: number },
): AuthSession {
  const meta = u?.user_metadata || {}
  const refreshToken = typeof tokenData?.refresh_token === 'string' && tokenData.refresh_token ? tokenData.refresh_token : undefined
  const expiresAt = resolveExpiresAt(tokenData, accessToken)
  return {
    access_token: accessToken,
    ...(refreshToken ? { refresh_token: refreshToken } : {}),
    ...(expiresAt ? { expires_at: expiresAt } : {}),
    user: {
      id: u.id,
      email: u.email,
      name: meta.full_name || meta.name || u.email?.split('@')[0] || 'NBA 球迷',
      avatar_url: meta.avatar_url || meta.picture,
      provider: u.app_metadata?.provider || fallbackProvider,
    },
  }
}

let refreshInFlight: Promise<AuthSession | null> | null = null

export async function refreshAuthSession(): Promise<AuthSession | null> {
  if (refreshInFlight) return refreshInFlight
  const task = (async (): Promise<AuthSession | null> => {
    const cur = loadAuthSession()
    if (!cur?.access_token || cur.access_token.startsWith('wx.') || !cur.refresh_token) {
      return null
    }
    try {
      const { ok, status, data } = await authPost('/auth/v1/token?grant_type=refresh_token', {
        refresh_token: cur.refresh_token,
      })
      if (ok && data?.access_token) {
        const u = data.user || cur.user
        const built = toAuthSession(data.access_token, u, cur.user?.provider || 'email', {
          refresh_token: data.refresh_token || cur.refresh_token,
          expires_at: data.expires_at,
          expires_in: data.expires_in,
        })
        const next: AuthSession = {
          ...built,
          user: {
            ...built.user,
            name: cur.user?.name && cur.user.name !== 'NBA 球迷' ? cur.user.name : built.user.name,
            avatar_url: built.user.avatar_url || cur.user?.avatar_url,
            friend_code: cur.user?.friend_code,
            openid: cur.user?.openid,
          },
        }
        saveAuthSession(next)
        return next
      }
      if (status === 400 || status === 401 || status === 403) {
        clearAuthIfTokenMatches(cur.access_token)
      }
      return null
    } catch (_) {
      return null
    }
  })()
  refreshInFlight = task
  try {
    return await task
  } finally {
    if (refreshInFlight === task) refreshInFlight = null
  }
}

export async function ensureFreshAuthSession(force = false): Promise<AuthSession | null> {
  const cur = loadAuthSession()
  if (!cur?.access_token) return null
  if (cur.access_token.startsWith('wx.')) return cur
  if (!force && !isSessionExpiringSoon(cur, 120)) return cur

  if (cur.refresh_token) {
    const refreshed = await refreshAuthSession()
    if (refreshed) return refreshed
    // If refresh cleared the dead session (400/401/403), return null; if transient network error, keep cur
    return loadAuthSession()
  }

  // Legacy session without refresh_token: if already expired, clear immediately so UI recovers cleanly
  if (isSessionExpiringSoon(cur, 0)) {
    clearAuthIfTokenMatches(cur.access_token)
    return null
  }
  return cur
}

export async function signInWithEmail(email: string, password: string): Promise<{ session?: AuthSession; error?: string }> {
  try {
    const { ok, data } = await authPost('/auth/v1/token?grant_type=password', {
      email: email.trim(),
      password,
    })
    if (!ok || !data?.access_token) {
      return { error: data?.error_description || data?.msg || data?.error?.message || '邮箱或密码错误' }
    }
    const session = toAuthSession(data.access_token, data.user, 'email', data)
    saveAuthSession(session)
    return { session }
  } catch (e: any) {
    return { error: e?.errMsg || e?.message || '网络错误' }
  }
}

export async function signUpWithEmail(email: string, password: string): Promise<{ session?: AuthSession; needConfirm?: boolean; error?: string }> {
  try {
    const { ok, data } = await authPost('/auth/v1/signup', {
      email: email.trim(),
      password,
    })
    if (!ok) {
      return { error: data?.error_description || data?.msg || data?.error?.message || '注册失败' }
    }
    if (data?.access_token && data?.user) {
      const session = toAuthSession(data.access_token, data.user, 'email', data)
      saveAuthSession(session)
      return { session }
    }
    return { needConfirm: true }
  } catch (e: any) {
    return { error: e?.errMsg || e?.message || '网络错误' }
  }
}

export async function signInWithWeChat(nickname?: string): Promise<{ session?: AuthSession; bound?: boolean; error?: string }> {
  if (!IS_WEAPP) {
    return { error: '请在微信小程序中使用微信一键登录' }
  }
  try {
    const loginRes = await Taro.login()
    const code = loginRes?.code
    if (!code) return { error: '未获取到微信登录凭证 (code)' }

    const existing = await ensureFreshAuthSession(false)
    const headers: Record<string, string> = { 'content-type': 'application/json' }
    if (existing?.access_token) headers.Authorization = `Bearer ${existing.access_token}`
    const body: Record<string, any> = { code }
    if (nickname && nickname.trim()) body.nickname = nickname.trim()

    let status = 500
    let data: any = null
    if (API_MODE === 'cloud' && typeof wx !== 'undefined' && wx.cloud) {
      if (!authCloudInited) {
        wx.cloud.init({ env: process.env.TARO_APP_CLOUD_ENV || undefined })
        authCloudInited = true
      }
      const r: any = await wx.cloud.callFunction({
        name: 'api',
        data: { target: 'api', method: 'POST', path: '/api/v1/auth/wechat', headers, body },
      })
      const res = r?.result || {}
      status = Number(res.status) || 500
      data = res.body ?? res
    } else {
      const r = await Taro.request({
        url: `${API_BASE}/api/v1/auth/wechat`,
        method: 'POST',
        header: headers,
        data: body,
        timeout: 20000,
      })
      status = r.statusCode
      data = r.data
    }

    if (status < 200 || status >= 300 || !data?.access_token || !data?.user) {
      return { error: data?.error?.message || data?.msg || `微信登录失败 (${status})` }
    }
    const session: AuthSession = {
      access_token: data.access_token,
      user: {
        id: data.user.id,
        email: data.user.email,
        name: data.user.name || '微信球迷',
        avatar_url: data.user.avatar_url,
        provider: 'wechat_mp',
        openid: data.user.openid,
        friend_code: data.user.friend_code,
      },
    }
    saveAuthSession(session)
    return { session, bound: !!data.bound }
  } catch (e: any) {
    return { error: e?.errMsg || e?.message || '微信登录网络异常' }
  }
}

async function createAppleNoncePair(): Promise<{ rawNonce?: string; hashedNonce?: string }> {
  try {
    if (typeof window === 'undefined' || !window.crypto?.getRandomValues || !window.crypto?.subtle) {
      return {}
    }
    const bytes = new Uint8Array(24)
    window.crypto.getRandomValues(bytes)
    const rawNonce = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
    const digest = await window.crypto.subtle.digest('SHA-256', new TextEncoder().encode(rawNonce))
    const hashedNonce = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('')
    return { rawNonce, hashedNonce }
  } catch (_) {
    return {}
  }
}

export async function signInWithApple(): Promise<{ session?: AuthSession; error?: string }> {
  if (typeof window === 'undefined') {
    return { error: '请在 iOS App 中使用 Apple 登录' }
  }
  const plugin = (window as any).Capacitor?.Plugins?.SignInWithApple
  if (!plugin?.authorize) {
    return { error: '当前环境不支持原生 Apple 登录' }
  }
  try {
    const { rawNonce, hashedNonce } = await createAppleNoncePair()
    const res = await plugin.authorize({
      clientId: 'com.liuyang19900520.nbagames',
      redirectURI: 'https://nba-v2.vercel.app',
      scopes: 'email name',
      ...(hashedNonce ? { nonce: hashedNonce } : {}),
    })
    const idToken = res?.response?.identityToken
    if (!idToken) {
      return { error: '未获取到 Apple 身份凭证' }
    }
    const tokenBody: Record<string, any> = {
      provider: 'apple',
      id_token: idToken,
    }
    if (rawNonce) tokenBody.nonce = rawNonce

    const { ok, status, data } = await authPost('/auth/v1/token?grant_type=id_token', tokenBody)
    if (!ok || !data?.access_token) {
      const detail = data?.error_description || data?.msg || data?.error?.message || `HTTP ${status}`
      return { error: `Apple 认证失败: ${detail}` }
    }
    const given = res?.response?.givenName || ''
    const family = res?.response?.familyName || ''
    const appleName = `${given} ${family}`.trim()
    const session = toAuthSession(data.access_token, data.user, 'apple', data)
    if (appleName && (!session.user.name || session.user.name === 'NBA 球迷')) {
      session.user.name = appleName
    }
    saveAuthSession(session)
    return { session }
  } catch (e: any) {
    const msg = String(e?.message || e?.errorMessage || e || '')
    const code = String(e?.code || '')
    if (code === '1001' || msg.includes('code 1001') || msg.includes('error 1001') || msg.toLowerCase().includes('cancel')) {
      return {}
    }
    return { error: msg || 'Apple 登录失败' }
  }
}

export function updateLocalAuthUser(patch: Partial<AuthUser>): AuthSession | null {
  const cur = loadAuthSession()
  if (!cur) return null
  const next: AuthSession = { ...cur, user: { ...cur.user, ...patch } }
  saveAuthSession(next)
  return next
}

export function signOutAuth() {
  saveAuthSession(null)
}

export const SUPER_ADMIN_EMAIL = 'liuyang19900520@gmail.com'

export function isSuperAdmin(session: AuthSession | null): boolean {
  return !!session?.user?.email && session.user.email.toLowerCase() === SUPER_ADMIN_EMAIL
}
