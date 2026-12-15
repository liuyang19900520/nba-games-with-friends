// Single-use return intents and cross-page navigation contexts.
// Guarantees login return, invite confirmation, picker continuity, and game->picker->player roundtrips.
import Taro from '@tarojs/taro'
import type { Slot } from './scoring'

const KEY_INTENT = 'd5:intent:v1'
const KEY_PICKER_CTX = 'd5:picker_ctx:v1'
const KEY_FRIEND_PLAY = 'd5:friend_play:v1'
const KEY_FLASH_NOTICE = 'd5:flash:v1'

export interface ReturnIntent {
  id: string
  action: 'lock_lineup' | 'join_room' | 'open_room' | 'create_room' | 'friends' | 'history' | 'generic'
  reasonZh: string
  reasonEn: string
  returnUrl: string
  roomId?: number | null
  gameDate?: string
  inviteCode?: string
  slot?: Slot
  createdAt: number
}

export interface PickerContext {
  roomId: number | null
  roomName: string
  gameDate: string
  cap: number
  slot: Slot
  mode: 'fill' | 'replace'
  editingLocked?: boolean
  source: 'roster' | 'game' | 'player'
  sourceGameId?: string
  filterTeamIds?: number[]
  filterTeamLabel?: string
  /** Preserved when navigating Picker -> Player -> Back */
  searchQuery?: string
  onlyWithinCap?: boolean
  sortBy?: 'pts' | 'salary_asc' | 'salary_desc'
  hideInjured?: boolean
  teamFilterId?: number | null
  createdAt: number
}

export interface FriendPlayContext {
  friendUserId: string
  friendNickname: string
  returnTo: 'friends' | 'room'
  createdAt: number
}

export function saveReturnIntent(intent: Omit<ReturnIntent, 'id' | 'createdAt'>): ReturnIntent {
  const full: ReturnIntent = {
    ...intent,
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    createdAt: Date.now(),
  }
  try { Taro.setStorageSync(KEY_INTENT, full) } catch (_) {}
  return full
}

export function peekReturnIntent(): ReturnIntent | null {
  try {
    const v = Taro.getStorageSync(KEY_INTENT)
    if (!v || !v.returnUrl) return null
    // Expire intents older than 30 minutes
    if (Date.now() - (Number(v.createdAt) || 0) > 30 * 60 * 1000) {
      Taro.removeStorageSync(KEY_INTENT)
      return null
    }
    return v as ReturnIntent
  } catch (_) {
    return null
  }
}

export function consumeReturnIntent(): ReturnIntent | null {
  const v = peekReturnIntent()
  clearReturnIntent()
  return v
}

export function clearReturnIntent() {
  try { Taro.removeStorageSync(KEY_INTENT) } catch (_) {}
  try { Taro.removeStorageSync('pending:invite:v1') } catch (_) {}
}

export function savePickerContext(ctx: Omit<PickerContext, 'createdAt'>) {
  try {
    Taro.setStorageSync(KEY_PICKER_CTX, { ...ctx, createdAt: Date.now() })
  } catch (_) {}
}

export function loadPickerContext(): PickerContext | null {
  try {
    const v = Taro.getStorageSync(KEY_PICKER_CTX)
    if (!v || !v.gameDate) return null
    return v as PickerContext
  } catch (_) {
    return null
  }
}

export function patchPickerContext(patch: Partial<PickerContext>) {
  const cur = loadPickerContext()
  if (!cur) return
  try {
    Taro.setStorageSync(KEY_PICKER_CTX, { ...cur, ...patch })
  } catch (_) {}
}

export function clearPickerContext() {
  try { Taro.removeStorageSync(KEY_PICKER_CTX) } catch (_) {}
}

export function saveFriendPlayContext(ctx: Omit<FriendPlayContext, 'createdAt'>) {
  try { Taro.setStorageSync(KEY_FRIEND_PLAY, { ...ctx, createdAt: Date.now() }) } catch (_) {}
}

export function loadFriendPlayContext(): FriendPlayContext | null {
  try {
    const v = Taro.getStorageSync(KEY_FRIEND_PLAY)
    if (!v || !v.friendUserId) return null
    if (Date.now() - (Number(v.createdAt) || 0) > 15 * 60 * 1000) {
      clearFriendPlayContext()
      return null
    }
    return v as FriendPlayContext
  } catch (_) {
    return null
  }
}

export function clearFriendPlayContext() {
  try { Taro.removeStorageSync(KEY_FRIEND_PLAY) } catch (_) {}
}

export function setFlashNotice(notice: { type: string; text: string; actionText?: string; actionUrl?: string }) {
  try { Taro.setStorageSync(KEY_FLASH_NOTICE, { ...notice, ts: Date.now() }) } catch (_) {}
}

export function consumeFlashNotice(): { type: string; text: string; actionText?: string; actionUrl?: string } | null {
  try {
    const v = Taro.getStorageSync(KEY_FLASH_NOTICE)
    Taro.removeStorageSync(KEY_FLASH_NOTICE)
    if (v && Date.now() - (Number(v.ts) || 0) < 60_000) return v
  } catch (_) {}
  return null
}

/** Navigate to dedicated Login page with a single-use return intent */
export function openLoginWithIntent(intent: Omit<ReturnIntent, 'id' | 'createdAt'>) {
  saveReturnIntent(intent)
  Taro.navigateTo({ url: '/pages/login/index' }).catch(() => {
    Taro.redirectTo({ url: '/pages/login/index' })
  })
}

/** Safe back navigation with fallback when opened via deep link (no history stack) */
export function safeBack(fallbackUrl = '/pages/lineup/index') {
  const pages = Taro.getCurrentPages?.() || []
  if (pages.length > 1) {
    Taro.navigateBack().catch(() => Taro.redirectTo({ url: fallbackUrl }))
  } else {
    Taro.redirectTo({ url: fallbackUrl })
  }
}

/**
 * Push a detail route while preventing infinite stack loops (Player -> Team -> same Player).
 * If the exact target URL is already in the navigation stack, pops back to it instead of stacking.
 */
export function pushUnique(url: string) {
  try {
    const pages = Taro.getCurrentPages?.() || []
    const [targetPath, targetQs = ''] = url.split('?')
    const cleanTarget = targetPath.replace(/^\/+/, '')
    const targetParams = new URLSearchParams(targetQs)
    const targetId = targetParams.get('id')

    for (let i = pages.length - 2; i >= 0; i--) {
      const p: any = pages[i]
      const route = String(p?.route || p?.$taroPath || '').replace(/^\/+/, '').split('?')[0]
      const opts = p?.options || {}
      if (route === cleanTarget && (!targetId || String(opts.id || '') === String(targetId))) {
        const delta = pages.length - 1 - i
        if (delta > 0) {
          Taro.navigateBack({ delta }).catch(() => Taro.navigateTo({ url }))
          return
        }
      }
    }
    // WeChat mini program stack depth limit is 10: if >= 8, use redirectTo to avoid crash
    if (pages.length >= 8) {
      Taro.redirectTo({ url })
      return
    }
  } catch (_) {}
  Taro.navigateTo({ url }).catch(() => Taro.redirectTo({ url }))
}
