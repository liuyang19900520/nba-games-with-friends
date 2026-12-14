# NBA Games With Friends — v2 现状与路线图

> **核心目标：先让 Web 版本完全运转起来**（数据自动流动 + 玩法闭环 + 线上可用），再做 iOS，最后做微信小程序，AI 功能在所有闭环验证后再接入。
>
> 分支与部署：`v2` 为唯一主线，推送后由 CI/CD 自动部署到 Vercel（`nba-v2`，`https://nba-v2.vercel.app`）。开发阶段不做重型测试门禁。

---

## 一、核心玩法（产品定义）

1. **选阵（Lineup）**：每个比赛日选 5 人（`C / F1 / F2 / G1 / G2`），总薪资不超过薪资帽（默认 $185M，房间内以房间设置为准）。
2. **锁阵**：选满 5 人且不超帽后锁阵；球员当天比赛一旦开赛（`games.state != 'pre'`），后端禁止替换该槽位。
3. **计分（Matchups → My 5）**：按真实 `player_game_stats` 实时计分。默认规则：`得分×1 + 篮板×1.2 + 助攻×1.5 + 抢断×3 + 盖帽×3 − 失误×1`，两双 +1.5、三双 +3。
4. **房间（可选）**：
   - **没有房间也能正常玩**：单排、未登录均可自己看自己的成绩（`?slots=` 访客模式）。
   - **有房间更方便好友对比**：创建房间生成邀请码 / `?invite=CODE` 链接，房主可改规则与薪资帽，房间内实时排行与 5v5 对位 PK。

---

## 二、当前已完成（截至 `v2` 最新）

### 1. 后端 API（`api/handlers.ts`，Vercel Serverless）
| 模块 | 接口 | 状态 |
|---|---|---|
| 公共数据 | `health` / `meta` / `teams` / `standings` / `stats/teams` / `players` / `leaders` / `games` / `injuries` | ✅ |
| 用户 | `GET /me`（校验 Supabase Token 并自动入库 `users` / `user_identities`） | ✅ |
| 房间 | `POST /groups`、`POST /groups/join`、`PUT /groups/:id/rules` | ✅ |
| 阵容 | `GET/PUT /lineups`（薪资帽校验、完整性校验、已开赛禁止换人） | ✅ |
| 计分 | `GET /matchups`（房间排行、真实 Box Score 计分、访客 `?slots=` 单排） | ✅ |
| 管理 | `GET /admin/sync-status`（含 Supabase 容量）、`POST /admin/sync`、`GET /cron/sync` | ✅ |

### 2. 前端（`app/`，Taro H5 + 微信小程序）
- `Lineup`：登录后云端同步阵容与房间；未登录本地草稿。
- `Matchups`：真实 Box Score 计分、好友排行、5v5 PK、规则编辑、个人单排切换、邀请码跨登录保留。
- `Profile`：Google 登录 + 邮箱密码注册/登录。
- 超管后台：同步状态、一键同步、赛程覆盖、**Supabase 容量监控**。

### 3. 数据同步（`sync/src/sync.ts`）
- 支持 `--days-back / --ahead / --games-only / --from / --to / --force / --with-plays / --no-agg`。
- 长区间自动按 10 天切片；已完赛且已有统计的比赛自动跳过。
- 默认不再写入 `plays`（节省存储）。
- `.github/workflows/sync.yml`：比赛时段每 15 分钟直播同步 + 每日一次全量；支持手动 `backfill`。

### 4. 测试
- `tests/e2e-v2.mjs`：针对线上的 21 项端到端测试，已全部通过（公开数据、401 鉴权、登录后建房/入房/改规则/锁阵/排行、访客单排）。
- CI：`.github/workflows/ci.yml`（`app/` 类型检查 + H5/weapp 构建 + 小程序主包 < 2MB）。

---

## 三、当前阻塞项 / 待你确认

| # | 事项 | 说明 |
|---|---|---|
| 1 | **配置 `DATABASE_URL` GitHub Secret** | 没有它，定时同步 workflow 会自动跳过；线上库目前最后同步停在 `2026-12-03` |
| 2 | **执行一次 `backfill`** | GitHub → Actions → Sync NBA Data → Run workflow，选 `mode=backfill`（默认从 `2026-10-20` 补到今天） |
| 3 | 超管后台点「⚡ 同步今日」确认入库 | 验证写库链路与 Supabase 容量卡片 |
| 4 | Supabase 关闭 `Confirm email`（可选） | 便于以后自动化注册测试号 |

---

## 四、Web 版本「完全运转」待办（最高优先级）

### P0 — 数据持续流动（让线上有真实数据）
- [ ] 配好 `DATABASE_URL`，跑通 `backfill`，补齐 2026-27 赛季至今的赛程 + Box Score。
- [ ] 观察 15 分钟直播同步 3 天，确认无重复、无漏场、无超时。
- [ ] 同步失败告警：在超管后台高亮最近失败的 `sync_runs`，必要时 GitHub Actions 失败邮件通知。
- [ ] Vercel Hobby 的 Cron 频率限制（每天一次）仅作兜底，直播同步依赖 GitHub Actions。
- [ ] 核实 `recomputeSeasonStats` 在全赛季数据下耗时与正确性（场均、排名）。

### P1 — 玩法闭环在真实比赛日验证
- [ ] 真实比赛日实测：赛前选阵 → 锁阵 → 比赛进行中分数跳动 → 完赛定格。
- [ ] 比赛状态口径核对：`games.state`（pre / in / final）与虎扑解析一致（含延期、加时）。
- [ ] 同一天多场比赛、球员 DNP、球员转队等边界处理。
- [ ] **每日结算与历史**：当前仅有“当天实时”视图，需要补“历史日期成绩 / 每日排行榜 / 周榜”。
- [ ] 房间成员管理：成员列表、退出房间、房主转让/解散（目前只有创建/加入/改规则）。
- [ ] 锁阵时间边界：以每队首场开赛时间为准的逐球员锁定提示（前端 UI 明确标注哪些槽位已锁）。

### P2 — Web 体验打磨
- [ ] 浏览器端 UI 自动化验收（Playwright）：登录、选阵、锁阵、建房、邀请链接、Matchups。
- [ ] 新手引导：首次进入说明玩法、薪资帽、计分规则。
- [ ] 空态与错误提示统一（无赛程日、接口失败、登录过期）。
- [ ] 邀请链接分享体验（复制文案 / 分享卡片）。
- [ ] 手机浏览器适配检查（H5 在 iOS Safari / Android Chrome）。
- [ ] 安全清理：Supabase anon key / 超管邮箱等硬编码迁移到环境变量；评估 RLS 与当前“服务端直连 `pg`”模式的边界。

### P3 — 上线前收口
- [ ] 自定义域名与 HTTPS、站点基础 SEO / 分享预览。
- [ ] 基础监控：Vercel 日志、接口错误率、Supabase 容量（超管后台已有）。
- [ ] 依赖漏洞清理（GitHub 提示 82 个，来自 Dependabot；优先处理 `app/` 与根目录依赖）。

---

## 五、Supabase 容量评估

- 免费版数据库上限 **500 MB**。
- 去掉 `plays` 后，整赛季预估：`games` 约 15–25 MB、`player_game_stats`（约 3 万行）约 10–15 MB，加球员/球队/索引，**总计约 50–70 MB（约 12%）**。
- 风险点：误开 `--with-plays`（单场数十到百 KB）、重复 backfill 不加跳过（已默认跳过）。
- 监控：超管后台“Supabase 容量”卡片；`sync_runs` 建议定期清理（保留最近 30 天）。

---

## 六、后续阶段（Web 稳定之后）

### Phase 3 — iOS (`MVB&Kings`, `com.liuyang19900520.nbagames`)
- ✅ Capacitor 壳工程包装 Web（`mobile/`，方案 A）+ 1024×1024 App Icon & 2732×2732 启动图。
- ✅ Sign in with Apple（原生 Capacitor 插件 + Supabase Apple Provider）。
- ✅ 账号注销（`DELETE /api/v1/me` 软删除接口 + Profile 入口）。
- ✅ 隐私政策 / 支持页面（`/privacy.html`、`/support.html`）+ GitHub Actions `ios-ci.yml` 自动云端签名上传 TestFlight。

### Phase 4 — 微信小程序
- ✅ `POST /api/v1/auth/wechat`（`wx.login` code 换 openid，对接 `user_identities`）。
- ✅ CloudBase 原生云函数代理 + `weapp-ci.yml` 推送 `v2` 自动构建上传体验版 + 云函数部署（主包 < 2MB）。
- ⏳ 分享卡片、订阅消息（开赛提醒，`push_targets` 表已预留）与正式提审。

### Phase 5 — AI（最后）
- AI 选阵 / 赛前分析（前端已有 `aiLineup.ts` 规则型雏形，真正接 LLM 放最后）。
- 前提：玩法与数据闭环已稳定运行。

---

## 七、关键命令速查

```bash
# 后端类型检查 + 构建（修改 api/ 后必须执行，产物 app/api/index.mjs 需一并提交）
npm run typecheck && npm run build

# 线上端到端测试
BASE_URL=https://nba-v2.vercel.app TEST_EMAIL=... TEST_PASSWORD=... node tests/e2e-v2.mjs

# 本地手动同步（需 DATABASE_URL）
npx tsx sync/src/sync.ts --provider=hupu --games-only --days-back=1 --ahead=1
npx tsx sync/src/sync.ts --provider=hupu --from=2026-10-20 --to=2026-12-07 --enrich=0   # 补齐赛季
```

> 约束提醒（`AGENTS.md`）：`v2` 为主线；不引用 v1；不强推、不删分支/标签；密钥只放环境变量/Secrets，禁止提交。
