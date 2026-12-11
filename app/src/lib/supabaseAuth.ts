import Taro from '@tarojs/taro'

const SUPABASE_URL = process.env.TARO_APP_SUPABASE_URL || 'https://mskiqxypbmgcgxhziqjh.supabase.co'
const SUPABASE_ANON_KEY = process.env.TARO_APP_SUPABASE_ANON_KEY || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im1za2lxeHlwYm1nY2d4aHppcWpoIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTYyNzc0OTUsImV4cCI6MjExMTg1MzQ5NX0.Tm6VedgutFpZ3JKmQJgyaYZpLfMTjNN54Rx50c4PRiY'
const API_MODE = process.env.TARO_APP_API_MODE || 'request'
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
}

export interface AuthSession {
  access_token: string
  user: AuthUser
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

/** Platform-aware sign-in entry: Google OAuth on H5, Profile Email login on WeChat Mini Program */
export function promptSignIn() {
  if (IS_WEAPP || !isH5()) {
    Taro.redirectTo({ url: '/pages/more/index' })
    return
  }
  startGoogleOAuth()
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

function toAuthSession(accessToken: string, u: any, fallbackProvider = 'email'): AuthSession {
  const meta = u?.user_metadata || {}
  return {
    access_token: accessToken,
    user: {
      id: u.id,
      email: u.email,
      name: meta.full_name || meta.name || u.email?.split('@')[0] || 'NBA 球迷',
      avatar_url: meta.avatar_url || meta.picture,
      provider: u.app_metadata?.provider || fallbackProvider,
    },
  }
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
    const session = toAuthSession(data.access_token, data.user, 'email')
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
      const session = toAuthSession(data.access_token, data.user, 'email')
      saveAuthSession(session)
      return { session }
    }
    return { needConfirm: true }
  } catch (e: any) {
    return { error: e?.errMsg || e?.message || '网络错误' }
  }
}

export function signOutAuth() {
  saveAuthSession(null)
}

export const SUPER_ADMIN_EMAIL = 'liuyang19900520@gmail.com'

export function isSuperAdmin(session: AuthSession | null): boolean {
  return !!session?.user?.email && session.user.email.toLowerCase() === SUPER_ADMIN_EMAIL
}
