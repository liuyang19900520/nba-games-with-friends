# MVB&Kings Full-Project UX Refactor Verification Record (2026-12-15)

- **Branch**: `develop`
- **Design Baseline**: `MVB-Kings-UX.md` & `MVB-Kings-UX.html`
- **Verification Discipline**: Isolated simulation, real historical data replay, and real live-game verification are strictly separated below.

## 1. Engineering & Multi-Platform Build Checks

| Check | Command | Result | Details |
|---|---|---|---|
| Backend TypeScript & Build | `npm run typecheck && npm run build` | PASS | Compiled `dist/api/index.mjs`, `app/api/index.mjs`, `app/cloudfunctions/api/index.js` |
| Frontend TypeScript | `npm --prefix app run typecheck` | PASS | 0 errors |
| Frontend Unit Tests | `npm --prefix app run test` | PASS | All unit tests pass |
| H5 Production Build | `npm --prefix app run build:h5` | PASS | Compiled `app/dist/h5` |
| WeChat Mini Program (HTTP) | `npm --prefix app run build:weapp` | PASS | Main package **1,417,049 bytes (1,383.8 KB / 2,048 KB limit)** |
| WeChat Mini Program (Cloud) | `npm --prefix app run build:weapp:cloud` | PASS | Compiled cleanly |
| iOS Capacitor Shell | `mobile/capacitor.config.json` + `.github/workflows/ios-ci.yml` | VERIFIED CONFIG / CI PENDING ON MACOS RUNNER | `webDir: ../app/dist/h5`, Sign in with Apple preserved; Xcode archive runs on `ios-ci.yml` upon push to `develop` |

## 2. Isolated Simulation E2E Verification (`verification_type: isolated_simulation`)

Executed against local PGlite Postgres + real `api/handlers.ts` + mock Supabase Auth + compiled H5 bundle in headless Chromium (0 production DB writes):

| Suite | Command | Result | Coverage |
|---|---|---|---|
| 18-Scenario UX Acceptance & Multi-Viewport | `node tests/e2e-ux-18-scenarios.mjs` | **18 / 18 PASS** (0 runtime errors) | Guest draft & return, continuous fill & single-slot replace, Smart Fill & unavailable reasons, login cancel/resume without auto-lock, room invite confirmation/invalid/idempotent/no-replay, lock idempotency & in-place pending receipt, whole-lineup tip-off lock, leaderboard draft exclusion + tie 1-1-3 + solo no-1/1, cross-game Live -> Missing Stats -> Final + H2H, rapid room switch reqSeq guard, owner/member/disband permissions, legacy redirects & account switch isolation, rules 409 lock & local simulator isolation, history filter & snapshot isolation, local-day schedule grouping & postponed exclusion, Game->Picker & Stats->Players->Team navigation, 6 viewports (320/375/390/430/iPad/Desktop) + zh/en switch, non-admin block + clear cache + sign out |
| Unified Auto-Poll & Full-Stack Regression | `node tests/e2e-unified-regression.mjs` | **11 / 11 PASS** (0 UI errors) | Friends code/request/accept, room invite auth, illegal lineup guards, Playwright clock-driven 60s auto-polling WITHOUT manual refresh (`live` -> `待补统计` -> `已结算 · 并列第 1 / 2` + DNP `未出场 · 0`) on Daily 5 and Public Schedule, Bob independent private History Detail |
| Dual-User API/DB E2E | `node tests/e2e-dual-user.mjs` | **11 / 11 PASS** | Multi-account auth, room rules permissions, whole-lineup tip-off protection, live/final scoring, guest & solo independence |
| Isolated v2 API E2E | `node tests/run-e2e-v2-isolated.mjs` | **24 / 24 PASS** | Full public & authed REST endpoints |
| Sync Fault Isolation | `node tests/e2e-sync-fault.mjs` | **2 / 2 PASS** | Single-game timeout retry -> `box_status=missing` -> next-run recovery |

## 3. Real Historical NBA Data Replay (`verification_type: historical_data_replay`)

Read-only fetch of real completed `2026-12-14` NBA games and box scores from `https://nba-v2.vercel.app`, replayed through Pre -> Live -> Missing Stats -> Final -> History -> Re-login Consistency in isolated PGlite via `node tests/e2e-historical-replay.mjs`:

- **Games Replayed**:
  - Game `216`: `WAS @ BOS` (Final `103-134`, 35 players imported)
  - Game `213`: `PHI @ ORL` (Final `101-133`, 35 players imported)
- **Lineups & Formula Audit (Exact Match)**:
  - **Alice**: Alex Sarr (`30.8`), Kyshawn George (`21.8`), LeBron James (`33.2`), VJ Edgecombe (`15.6`), AJ Dybantsa (`26.8`) -> **Actual `128.2` === Expected `128.2` (Rank 1)**
  - **Bob**: Joel Embiid (`44.8`), Kentavious Caldwell-Pope (`11.9`), Will Riley (`12.2`), Trae Young (`27.6`), Anfernee Simons (`10.7`) -> **Actual `107.2` === Expected `107.2` (Rank 2)**
- **Lifecycle Verified**:
  - Phase 1 (Pre-game): Room created, both users locked legal 5-player cross-game lineups.
  - Phase 2 (Live cross-game): `settlement_status=live`, provisional scores `Alice 97.1 / Bob 68.8`, `rank=null`.
  - Phase 3 (Missing Stats guard): `settlement_status=missing_stats`, `is_final=false`, no premature rank.
  - Phase 4 (Final Settlement): `settlement_status=final`, `is_final=true`, exact scores & ranks persisted.
  - Phase 5 (History & Re-login Consistency): Verified identical across fresh token sessions.
- **Status**: **PASS (Historical Data Replay Only — NOT Real Live Game Acceptance)**.

## 4. Real Live NBA Game Verification (`verification_type: real_live_game`)

- **Current Status**: **PENDING REAL LIVE-GAME COMPLETION (Scheduled Continuous Verification Active)**
- **Upcoming Live Slates Observed on Production API**:
  - `2026-12-15`: `DEN @ POR` (`2026-12-15T16:00:00Z`), `SAS @ CLE` (`2026-12-16T01:00:00Z`)
  - `2026-12-16`: 13 scheduled NBA games starting `2026-12-17T00:00:00Z`
- **Action**: Automated recurring verification trigger scheduled to observe real game tip-off, live box-score ingestion, frontend no-refresh updates, multi-game settlement, and post-game history persistence on real live games. Will only be marked PASS after real live game completion evidence is captured.
