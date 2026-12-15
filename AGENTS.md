# AGENTS.md (v2 / develop)
- **Branches & Deploy**: **`develop` is the primary long-term development and production branch** (renamed from `v2`). Do not reference or port anything from v1 (`legacy-v1` tag), and never delete `legacy-v1`. During the current dev phase, skip heavy/full test gates and deploy directly via CI/CD to Vercel (`nba-v2`, prod branch `develop`, deploying `app/`).
- **Safety**: Never force-push `develop`, never delete tags (especially `legacy-v1`), never commit secrets (`DATABASE_URL`, service keys, etc. live only in env/secret stores).
- **Product & Core Loop**: v2 centers on the **daily 5-player salary-cap lineup (`Lineup`) + live/final box-score fantasy scoring + friends room PK (`Matchups`)** backed by real Supabase persistence and real game stats. (AI features come only after the gameplay and data loops are end-to-end verified.)
- **Data Sources**: Multi-provider sync (`sync/`): Hupu (schedule, live/final box scores, Chinese names), ESPN (salaries, contracts, injuries), and `aggregator.ts` (season averages & ranks).
- **Layout**: `app/` Taro frontend (H5 + weapp, plus built `app/api/index.mjs`) · `api/` serverless handlers (`npm run build` compiles to `app/api/index.mjs`) · `sync/` data sync · `supabase/migrations/` · `docs/`.
- **API & CI**: `docs/API-CONTRACT.md` (additive changes). `.github/workflows/ci.yml` checks `app/` typecheck & builds.
