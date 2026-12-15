# UI Navigation & Architecture Rules (MVB&Kings · UX Refactor 2026-12-15)

## Four Primary Tabs (`app/src/components/BottomNav.tsx`)
Fixed equal-width order across H5, iOS, and WeChat Mini Program (secondary pages hide the bottom bar):

| Tab (ZH / EN) | Route | Primary Purpose |
|---|---|---|
| **每日 5 人** · Daily 5 | `pages/lineup/index` (default launch) | Unified room + game-day lifecycle: Draft (A1), Lock/Edit (A3), Pending/Live/MissingStats (B1), Final & Next Day (B3) |
| **赛程** · Games | `pages/index/index` | Local-date strip, Live → Scheduled → Final grouped games, contextual `我的阵容 N 人` badge |
| **数据** · Stats | `pages/standings/index` | Teams (East/West/Divisions/Stats + All Teams), Players (single-column quick chips + filter drawer), Injuries (team/status/My Picks filters) |
| **我的** · Me | `pages/more/index` | Identity, History (`E2`), Friends (`C6`), Account & Settings (`E4`), Local Simulator (`D8`), Admin (`E5`, role-gated) |

- Default startup is **每日 5 人**. Proactively choosing **赛程** or **数据** saves the startup preference (`d5:start_tab:v1`); switching back to **每日 5 人** restores it. **我的** and detail pages never become default startup. Explicit links, invites, and login return intents always take precedence.
- Tapping the active tab smoothly scrolls to the top without changing room or game day.

## Dedicated Sub-Pages & Legacy Compatibility
- **Core Gameplay**: `pages/picker/index` (A2 Continuous Picker & Replace), `pages/h2h/index` (B2 5v5 Head-to-Head).
- **Social & Rooms**: `pages/room/index` (C4 Room Detail), `pages/room-create/index` (C2 Create Room), `pages/room-join/index` (C3 Invite Confirmation / Join by Code — never auto-joins), `pages/room-invite/index` (C5 Invite & Owner Direct-Add), `pages/friends/index` (C6 Friends Management).
- **Account & History**: `pages/login/index` (ReturnIntent-aware Login), `pages/history/index` (E2 History), `pages/history-detail/index` (E3 Single Game Record), `pages/settings/index` (E4 Settings, safe cache clear, sign out & permanent account deletion).
- **Details & Tools**: `pages/game/index` (D2), `pages/leaderlist/index` (D4), `pages/teams/index` (D5), `pages/team/index` (D6), `pages/player/index` (D7), `pages/fantasy/index` (D8 Local Simulator / Owner Rule Editor), `pages/admin/index` (E5).
- **Legacy Redirectors**: `pages/matchups/index` (`?invite=` → C3, `?tab=history` → E2, `?tab=rules` → D8, `?tab=friends`/`my5` → Daily 5) and `pages/leaders/index` → `pages/standings/index?tab=players`.

## State Isolation & Timezone Conventions
- Drafts and edit copies are strictly scoped by `Account (user_id | guest) × Room ('solo' | 'r_<id>') × GameDate (YYYY-MM-DD)` in `app/src/lib/sessionStore.ts`.
- Room/date switches use monotonic `reqSeq` guards so delayed responses never overwrite the active scope.
- Gameplay uses server `game.date` and `/api/v1/meta.today_et`; Schedule uses user local calendar day mapped via DST-aware `localDateToEtRange()`.
