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

/** Local YYYY-MM-DD HH:MM for full timestamps (e.g., Game Info, Admin sync logs) */
export function localDateTimeFull(iso?: string | null): string {
  if (!iso) return ''
  const d = new Date(iso)
  if (isNaN(+d)) return String(iso)
  return `${ymd(d)} ${localTime(iso)}`
}

/** Current device IANA timezone name, falling back dynamically to UTC±HH:MM (never hardcoded) */
export function localTimeZoneLabel(): string {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone
    if (tz) return tz
  } catch (_) {}
  const offMin = -new Date().getTimezoneOffset()
  const sign = offMin >= 0 ? '+' : '-'
  const abs = Math.abs(offMin)
  const hh = Math.floor(abs / 60)
  const mm = abs % 60
  return mm ? `UTC${sign}${hh}:${String(mm).padStart(2, '0')}` : `UTC${sign}${hh}`
}

/**
 * Convert an NBA slate key (ET YYYY-MM-DD) at prime tip-off (19:30 America/New_York, DST-aware)
 * into an exact Date so it maps cleanly to the user's local calendar date when no game timestamps are loaded.
 */
function etPrimeTipoffUtc(etDateStr: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(etDateStr)) return null
  const [y, m, d] = etDateStr.split('-').map(Number)
  const wallAsUtc = Date.UTC(y, m - 1, d, 19, 30, 0)
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: 'America/New_York',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    }).formatToParts(new Date(wallAsUtc))
    const get = (t: string) => Number(parts.find((p) => p.type === t)?.value)
    const ey = get('year'), em = get('month'), ed = get('day'), eh = get('hour'), emin = get('minute')
    if (Number.isFinite(ey) && Number.isFinite(em) && Number.isFinite(ed) && Number.isFinite(eh) && Number.isFinite(emin)) {
      const etAsUtc = Date.UTC(ey, em - 1, ed, eh === 24 ? 0 : eh, emin, 0)
      const offsetMs = etAsUtc - wallAsUtc
      return new Date(wallAsUtc - offsetMs)
    }
  } catch (_) {}
  // Fallback when Intl timeZone is unavailable: approximate US DST (2nd Sun Mar - 1st Sun Nov = EDT -4, else EST -5)
  const isDstApprox = m > 3 && m < 11
  const offsetHours = isDstApprox ? 4 : 5
  return new Date(Date.UTC(y, m - 1, d, 19 + offsetHours, 30, 0))
}

export interface SlateLocalSpan {
  primary: string
  min: string
  max: string
  spansTwoDays: boolean
  firstStartTime: string | null
}

/**
 * Map a canonical NBA slate key (ET YYYY-MM-DD) to the user's LOCAL calendar date(s).
 * Prefers actual game start_time timestamps when provided; falls back to DST-aware 19:30 ET conversion.
 */
export function slateLocalSpan(
  etDateStr?: string | null,
  hint?: string | null | Array<{ start_time?: string | null }>,
): SlateLocalSpan {
  const cleanEt = String(etDateStr || '').slice(0, 10)
  if (Array.isArray(hint) && hint.length > 0) {
    const counts = new Map<string, number>()
    let minDay = ''
    let maxDay = ''
    let earliestMs = Infinity
    let firstStartTime: string | null = null
    let earliestDay = ''
    for (const g of hint) {
      const iso = g?.start_time
      if (!iso) continue
      const ms = Date.parse(iso)
      if (!Number.isFinite(ms)) continue
      const lDay = ymd(new Date(ms))
      counts.set(lDay, (counts.get(lDay) || 0) + 1)
      if (!minDay || lDay < minDay) minDay = lDay
      if (!maxDay || lDay > maxDay) maxDay = lDay
      if (ms < earliestMs) {
        earliestMs = ms
        firstStartTime = iso
        earliestDay = lDay
      }
    }
    if (counts.size > 0) {
      let primary = earliestDay || minDay
      let bestCount = -1
      for (const [day, cnt] of counts.entries()) {
        if (cnt > bestCount || (cnt === bestCount && day < primary)) {
          bestCount = cnt
          primary = day
        }
      }
      return { primary, min: minDay, max: maxDay, spansTwoDays: minDay !== maxDay, firstStartTime }
    }
  } else if (typeof hint === 'string' && hint) {
    const ms = Date.parse(hint)
    if (Number.isFinite(ms)) {
      const lDay = ymd(new Date(ms))
      return { primary: lDay, min: lDay, max: lDay, spansTwoDays: false, firstStartTime: hint }
    }
  }

  const estDate = etPrimeTipoffUtc(cleanEt)
  if (estDate && !isNaN(+estDate)) {
    const lDay = ymd(estDate)
    return { primary: lDay, min: lDay, max: lDay, spansTwoDays: false, firstStartTime: null }
  }
  return { primary: cleanEt, min: cleanEt, max: cleanEt, spansTwoDays: false, firstStartTime: null }
}

/** Primary local calendar date (YYYY-MM-DD) for an NBA slate key */
export function slateLocalDate(
  etDateStr?: string | null,
  hint?: string | null | Array<{ start_time?: string | null }>,
): string {
  return slateLocalSpan(etDateStr, hint).primary
}

/** Short local M/D (or M/D–M/D when a slate spans two local calendar days) */
export function slateLocalShort(
  etDateStr?: string | null,
  hint?: string | null | Array<{ start_time?: string | null }>,
): string {
  const sp = slateLocalSpan(etDateStr, hint)
  if (!sp.primary) return ''
  return sp.spansTwoDays ? `${shortMd(sp.min)}–${shortMd(sp.max)}` : shortMd(sp.primary)
}

/**
 * Displays local tip-off time, automatically prefixing M/D when the local calendar date
 * differs from the reference LOCAL date (e.g. a matinee or cross-midnight game).
 */
export function smartLocalTipoff(iso?: string | null, refLocalDate?: string | null): string {
  if (!iso) return ''
  const d = new Date(iso)
  if (isNaN(+d)) return ''
  const lDay = ymd(d)
  const cmp = refLocalDate || localToday()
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
