import { api } from './api'
import { mergeLabels, FALLBACK_CATS } from './stats'
import { setServerTodayEt } from './fmt'

let p: Promise<any> | null = null
const CUR = 2027
export const fallbackMeta = {
  current_season: CUR,
  seasons: [{ season: CUR, label: '2026-27', types: [1, 2] }, { season: CUR - 1, label: '2025-26', types: [2, 3] }],
  leader_categories: {
    basic: FALLBACK_CATS.basic.map(([key, zh, en]) => ({ key, zh, en })),
    advanced: FALLBACK_CATS.advanced.map(([key, zh, en]) => ({ key, zh, en })),
  },
}

/** /meta once per session (or forced fresh on foreground / day rollover); never rejects */
export function loadMeta(fresh = false): Promise<any> {
  if (fresh) p = null
  if (!p) {
    p = api.meta(fresh).then(
      (m) => {
        if (m?.stat_labels) mergeLabels(m.stat_labels)
        if (m?.today_et) setServerTodayEt(m.today_et)
        return { ...fallbackMeta, ...m }
      },
      () => {
        p = null
        return fallbackMeta
      },
    )
  }
  return p
}
