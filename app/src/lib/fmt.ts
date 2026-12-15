import { getLang } from './i18n'

let serverTodayEtCache: string | null = null

export const ymd = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

export const addDays = (s: string, n: number) => {
  const [y, m, d] = s.split('-').map(Number)
  return ymd(new Date(y, m - 1, d + n))
}

/** Format any Date in US Eastern (America/New_York) as YYYY-MM-DD, DST-aware */
export function formatDateInEt(d: Date): string {
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: 'America/New_York',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(d)
    const y = parts.find((p) => p.type === 'year')?.value
    const m = parts.find((p) => p.type === 'month')?.value
    const day = parts.find((p) => p.type === 'day')?.value
    if (y && m && day) return `${y}-${m}-${day}`
  } catch (_) {}
  // Fallback if Intl timezone is unavailable (rare Mini Program engines)
  const utc = d.getTime() + d.getTimezoneOffset() * 60000
  const est = new Date(utc - 5 * 3600e3)
  return ymd(est)
}

export function setServerTodayEt(dateStr?: string | null) {
  if (dateStr && /^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    serverTodayEtCache = dateStr
  }
}

/** Authoritative US Eastern today: prefers /meta.today_et, falls back to DST-aware Intl America/New_York */
export function etToday(): string {
  if (process.env.TARO_APP_DEFAULT_DATE) return process.env.TARO_APP_DEFAULT_DATE
  if (serverTodayEtCache) return serverTodayEtCache
  return formatDateInEt(new Date())
}

/** Local calendar date YYYY-MM-DD */
export function localToday(): string {
  return ymd(new Date())
}

/**
 * Compute the exact US Eastern date range [fromEt, toEt] that can contain games
 * tipping off on the given user LOCAL calendar date (plus optional previous day for overnight live games).
 */
export function localDateToEtRange(localYmd: string, includeOvernightLive = false): { from: string; to: string } {
  const [y, m, d] = localYmd.split('-').map(Number)
  const startLocal = new Date(y, m - 1, d, 0, 0, 0, 0)
  const endLocal = new Date(y, m - 1, d, 23, 59, 59, 999)
  let from = formatDateInEt(startLocal)
  const to = formatDateInEt(endLocal)
  if (includeOvernightLive) {
    from = addDays(from, -1)
  }
  return { from: from <= to ? from : to, to: to >= from ? to : from }
}

/** Local YYYY-MM-DD of an ISO timestamp, or fallback */
export function localDayOfIso(iso?: string | null, fallback = ''): string {
  if (!iso) return fallback
  const d = new Date(iso)
  if (isNaN(+d)) return fallback
  return ymd(d)
}

export function localTime(iso?: string | null): string {
  if (!iso) return ''
  const d = new Date(iso)
  if (isNaN(+d)) return ''
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}

export function localDateTime(iso?: string | null): string {
  if (!iso) return ''
  const d = new Date(iso)
  if (isNaN(+d)) return String(iso)
  return `${d.getMonth() + 1}/${d.getDate()} ${localTime(iso)}`
}

/**
 * Displays local tip-off time, automatically prefixing M/D when the local calendar date
 * differs from the reference date (e.g. Tokyo 12/16 09:00 for ET 12/15 game day).
 */
export function smartLocalTipoff(iso?: string | null, refDate?: string | null): string {
  if (!iso) return ''
  const d = new Date(iso)
  if (isNaN(+d)) return ''
  const lDay = ymd(d)
  const cmp = refDate || localToday()
  return lDay !== cmp ? `${d.getMonth() + 1}/${d.getDate()} ${localTime(iso)}` : localTime(iso)
}

export function shortMd(dateStr?: string | null): string {
  if (!dateStr || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return dateStr || ''
  const [, m, d] = dateStr.split('-')
  return `${Number(m)}/${Number(d)}`
}

const WD_ZH = ['日', '一', '二', '三', '四', '五', '六']
const WD_EN = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

export function dayLabel(s: string) {
  const [y, m, d] = s.split('-').map(Number)
  const w = new Date(y, m - 1, d).getDay()
  return getLang() === 'zh' ? `${m}月${d}日 周${WD_ZH[w]}` : `${WD_EN[w]} ${m}/${d}`
}

export function shortWeekday(s: string) {
  const [y, m, d] = s.split('-').map(Number)
  const w = new Date(y, m - 1, d).getDay()
  return getLang() === 'zh' ? `周${WD_ZH[w]}` : WD_EN[w]
}

export function num(v: any, dig = 1): string {
  if (v === null || v === undefined || v === '') return '-'
  const n = Number(v)
  if (!isFinite(n)) return String(v)
  return Number.isInteger(n) ? String(n) : n.toFixed(dig)
}

export function pct(v: any): string {
  if (v === null || v === undefined) return '-'
  const n = Number(v)
  if (!isFinite(n)) return '-'
  return (n <= 1 ? n * 100 : n).toFixed(1) + '%'
}

export function money(v: any): string {
  if (v === null || v === undefined || v === '') return '-'
  const n = Number(v)
  if (!isFinite(n)) return '-'
  const abs = Math.abs(n)
  const sign = n < 0 ? '-' : ''
  if (abs >= 1e6) return `${sign}$${(abs / 1e6).toFixed(1)}M`
  if (abs >= 1e3) return `${sign}$${Math.round(abs / 1e3)}K`
  return `${sign}$${abs.toLocaleString()}`
}

/** Exact money formatting for over-cap / deficit so < $0.1M never rounds to "$0.0M" */
export function moneyExact(v: number): string {
  const abs = Math.abs(Number(v) || 0)
  const sign = v < 0 ? '-' : ''
  if (abs === 0) return '$0'
  if (abs >= 1e6) {
    const m = abs / 1e6
    const oneDec = Number(m.toFixed(1))
    return `${sign}$${Math.abs(m - oneDec) < 0.005 ? m.toFixed(1) : m.toFixed(2)}M`
  }
  if (abs >= 100_000) return `${sign}$${(abs / 1e6).toFixed(2)}M`
  if (abs >= 1_000) return `${sign}$${(abs / 1e3).toFixed(0)}K`
  return `${sign}$${Math.round(abs).toLocaleString()}`
}

export const seasonLabel = (s: number) => `${s - 1}-${String(s).slice(2)}`

const INT = /^(gp|gs|dd2|td3|.*_total|total_.*|rank|age|experience|seed|wins|losses)$/
/** stat value: integer keys as-is, everything else 1 decimal (36 -> 36.0) */
export function stat(k: string, v: any): string {
  if (v === null || v === undefined || v === '') return '-'
  const n = Number(v)
  if (!isFinite(n)) return String(v)
  if (/pct|rate/.test(k)) return n.toFixed(1) + '%'
  return INT.test(k) ? String(Math.round(n)) : n.toFixed(1)
}
