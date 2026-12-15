// Unified Session Store — strictly scopes drafts, active room, active gameDate,
// edit copies, and preferences by Account (user_id | 'guest') × Room ('solo' | 'r<id>') × GameDate.
// Eliminates cross-account, cross-room, and cross-day state pollution.
import Taro from '@tarojs/taro'
import { loadAuthSession } from './supabaseAuth'
import { DEFAULT_SALARY_CAP, RoomState, Slot } from './scoring'
import { clearReturnIntent, clearPickerContext, clearFriendPlayContext } from './intent'

const PREFIX_CTX = 'd5:ctx:'
const PREFIX_DRAFT = 'd5:draft:'
const PREFIX_EDIT_COPY = 'd5:editcopy:'
const PREFIX_SEEN_SETTLED = 'd5:seen:'
const KEY_START_TAB = 'd5:start_tab:v1'
const KEY_LEGACY_LINEUP = 'lineup:v2'
const KEY_LEGACY_DISMISSED = 'd5:legacy_dismissed:v1'
const KEY_UI_STATE = 'd5:ui_state:v1'

export type StartTabPref = 'daily5' | 'games' | 'stats'

export interface ActiveGameContext {
  roomId: number | null
  room: RoomState
  gameDate: string
  updatedAt: number
}

export interface ScopedDraft {
  slots: Partial<Record<Slot, any>>
  updatedAt: number
}

export function currentAccountKey(): string {
  const s = loadAuthSession()
  return s?.user?.id ? `u_${s.user.id}` : 'guest'
}

export function roomScopeKey(roomId?: number | null): string {
  return roomId ? `r_${roomId}` : 'solo'
}

export function soloRoomState(): RoomState {
  return { id: null, code: '', name: '个人单排', salary_cap: DEFAULT_SALARY_CAP }
}

export function slimPlayer(p: any) {
  if (!p) return null
  return {
    id: Number(p.id),
    name: p.name,
    name_zh: p.name_zh,
    last_name: p.last_name,
    short_name: p.short_name,
    position: p.position,
    pos_group: p.pos_group,
    position_zh: p.position_zh,
    headshot_url: p.headshot_url,
    team: p.team,
    pts: p.pts,
    reb: p.reb,
    ast: p.ast,
    stl: p.stl,
    blk: p.blk,
    min: p.min,
    gp: p.gp,
    salary: Number(p.salary) || 0,
    injury_status: p.injury_status ?? null,
    injury_status_zh: p.injury_status_zh ?? null,
    injury: p.injury ?? null,
  }
}

// ---- Active Room & Date Context (scoped per account) ----

export function loadActiveContext(accountKey = currentAccountKey()): ActiveGameContext | null {
  try {
    const v = Taro.getStorageSync(PREFIX_CTX + accountKey)
    if (v && typeof v === 'object') {
      return {
        roomId: v.roomId ?? null,
        room: v.room?.id ? v.room : soloRoomState(),
        gameDate: v.gameDate || '',
        updatedAt: Number(v.updatedAt) || 0,
      }
    }
  } catch (_) {}
  return null
}

export function saveActiveContext(ctx: { roomId: number | null; room: RoomState; gameDate: string }, accountKey = currentAccountKey()) {
  try {
    Taro.setStorageSync(PREFIX_CTX + accountKey, {
      roomId: ctx.roomId ?? null,
      room: ctx.room?.id ? ctx.room : soloRoomState(),
      gameDate: ctx.gameDate,
      updatedAt: Date.now(),
    })
  } catch (_) {}
}

// ---- Scoped Drafts (Account × Room × GameDate) ----

function draftKey(accountKey: string, roomId: number | null, gameDate: string) {
  return `${PREFIX_DRAFT}${accountKey}:${roomScopeKey(roomId)}:${gameDate}`
}

export function loadScopedDraft(roomId: number | null, gameDate: string, accountKey = currentAccountKey()): ScopedDraft {
  if (!gameDate) return { slots: {}, updatedAt: 0 }
  try {
    const v = Taro.getStorageSync(draftKey(accountKey, roomId, gameDate))
    if (v && typeof v === 'object' && v.slots) {
      return { slots: v.slots || {}, updatedAt: Number(v.updatedAt) || 0 }
    }
  } catch (_) {}
  return { slots: {}, updatedAt: 0 }
}

export function saveScopedDraft(
  roomId: number | null,
  gameDate: string,
  slots: Partial<Record<Slot, any>>,
  accountKey = currentAccountKey(),
) {
  if (!gameDate) return
  const cleaned: Partial<Record<Slot, any>> = {}
  ;(['C', 'F1', 'F2', 'G1', 'G2'] as Slot[]).forEach((k) => {
    if (slots[k]?.id) cleaned[k] = slimPlayer(slots[k])
  })
  try {
    if (Object.keys(cleaned).length === 0) {
      Taro.removeStorageSync(draftKey(accountKey, roomId, gameDate))
    } else {
      Taro.setStorageSync(draftKey(accountKey, roomId, gameDate), { slots: cleaned, updatedAt: Date.now() })
    }
  } catch (_) {}
}

export function clearScopedDraft(roomId: number | null, gameDate: string, accountKey = currentAccountKey()) {
  if (!gameDate) return
  try { Taro.removeStorageSync(draftKey(accountKey, roomId, gameDate)) } catch (_) {}
}

/** Check if guest has a local solo draft on gameDate (for post-login merge/conflict check) */
export function loadGuestDraft(gameDate: string): ScopedDraft {
  return loadScopedDraft(null, gameDate, 'guest')
}

export function clearGuestDraft(gameDate: string) {
  clearScopedDraft(null, gameDate, 'guest')
}

/** Find all saved draft dates for an account + room (for smart opening & date picker badges) */
export function listDraftDatesForRoom(roomId: number | null, accountKey = currentAccountKey()): string[] {
  const prefix = `${PREFIX_DRAFT}${accountKey}:${roomScopeKey(roomId)}:`
  const out: string[] = []
  try {
    const info = Taro.getStorageInfoSync?.()
    const keys: string[] = info?.keys || []
    for (const k of keys) {
      if (k.startsWith(prefix)) {
        const d = k.slice(prefix.length)
        if (/^\d{4}-\d{2}-\d{2}$/.test(d)) out.push(d)
      }
    }
  } catch (_) {}
  return out.sort()
}

// ---- Locked-Lineup Local Edit Copy (never unlocks server lineup during editing) ----

function editCopyKey(accountKey: string, roomId: number | null, gameDate: string) {
  return `${PREFIX_EDIT_COPY}${accountKey}:${roomScopeKey(roomId)}:${gameDate}`
}

export function loadEditCopy(roomId: number | null, gameDate: string, accountKey = currentAccountKey()): Partial<Record<Slot, any>> | null {
  try {
    const v = Taro.getStorageSync(editCopyKey(accountKey, roomId, gameDate))
    if (v && typeof v === 'object' && v.slots) return v.slots
  } catch (_) {}
  return null
}

export function saveEditCopy(roomId: number | null, gameDate: string, slots: Partial<Record<Slot, any>>, accountKey = currentAccountKey()) {
  const cleaned: Partial<Record<Slot, any>> = {}
  ;(['C', 'F1', 'F2', 'G1', 'G2'] as Slot[]).forEach((k) => {
    if (slots[k]?.id) cleaned[k] = slimPlayer(slots[k])
  })
  try {
    Taro.setStorageSync(editCopyKey(accountKey, roomId, gameDate), { slots: cleaned, updatedAt: Date.now() })
  } catch (_) {}
}

export function clearEditCopy(roomId: number | null, gameDate: string, accountKey = currentAccountKey()) {
  try { Taro.removeStorageSync(editCopyKey(accountKey, roomId, gameDate)) } catch (_) {}
}

// ---- Legacy lineup:v2 Explicit Import Candidate (never imports locked state) ----

export function getLegacyImportCandidate(targetDate: string): Partial<Record<Slot, any>> | null {
  try {
    if (Taro.getStorageSync(KEY_LEGACY_DISMISSED)) return null
    const old = Taro.getStorageSync(KEY_LEGACY_LINEUP)
    if (!old || typeof old !== 'object' || !old.slots) return null
    if (old.date && old.date !== targetDate) return null
    const count = (['C', 'F1', 'F2', 'G1', 'G2'] as Slot[]).filter((k) => old.slots[k]?.id).length
    if (count === 0) return null
    return old.slots
  } catch (_) {
    return null
  }
}

export function dismissLegacyImport() {
  try { Taro.setStorageSync(KEY_LEGACY_DISMISSED, '1') } catch (_) {}
}

// ---- Seen-Settled Tracker ----

export function markSettledSeen(roomId: number | null, gameDate: string, accountKey = currentAccountKey()) {
  try {
    const map = Taro.getStorageSync(PREFIX_SEEN_SETTLED + accountKey) || {}
    map[`${roomScopeKey(roomId)}:${gameDate}`] = Date.now()
    Taro.setStorageSync(PREFIX_SEEN_SETTLED + accountKey, map)
  } catch (_) {}
}

export function isSettledSeen(roomId: number | null, gameDate: string, accountKey = currentAccountKey()): boolean {
  try {
    const map = Taro.getStorageSync(PREFIX_SEEN_SETTLED + accountKey) || {}
    return !!map[`${roomScopeKey(roomId)}:${gameDate}`]
  } catch (_) {
    return false
  }
}

// ---- Startup Tab Preference (Daily 5 default; remembers Games / Stats; never Me) ----

export function loadStartTabPref(): StartTabPref {
  try {
    const v = Taro.getStorageSync(KEY_START_TAB)
    if (v === 'games' || v === 'stats' || v === 'daily5') return v
  } catch (_) {}
  return 'daily5'
}

export function saveStartTabPref(tab: StartTabPref) {
  try { Taro.setStorageSync(KEY_START_TAB, tab) } catch (_) {}
}

// ---- Tab-level UI Filter / Scroll State Preservation ----

export function loadTabUiState<T = any>(tabKey: string, fallback: T): T {
  try {
    const all = Taro.getStorageSync(KEY_UI_STATE) || {}
    return all[tabKey] ? { ...fallback, ...all[tabKey] } : fallback
  } catch (_) {
    return fallback
  }
}

export function saveTabUiState(tabKey: string, patch: Record<string, any>) {
  try {
    const all = Taro.getStorageSync(KEY_UI_STATE) || {}
    all[tabKey] = { ...(all[tabKey] || {}), ...patch }
    Taro.setStorageSync(KEY_UI_STATE, all)
  } catch (_) {}
}

// ---- Safe Cache Clear & Sign-Out Cleanup ----

/** Clears ONLY re-fetchable API cache keys (`api:*`), preserving auth session, drafts, room context, and preferences. */
export function clearRefetchableCacheOnly(): number {
  let removed = 0
  try {
    const info = Taro.getStorageInfoSync?.()
    const keys: string[] = info?.keys || []
    for (const k of keys) {
      if (k.startsWith('api:')) {
        try { Taro.removeStorageSync(k); removed++ } catch (_) {}
      }
    }
  } catch (_) {}
  return removed
}

/** Cleans transient cross-account state on sign-out or account switch without wiping guest drafts */
export function cleanupOnSignOut() {
  clearReturnIntent()
  clearPickerContext()
  clearFriendPlayContext()
  clearRefetchableCacheOnly()
  // Clear legacy un-scoped room/lineup keys so they never bleed into next user
  try { Taro.removeStorageSync('scoring:room:v2') } catch (_) {}
}
