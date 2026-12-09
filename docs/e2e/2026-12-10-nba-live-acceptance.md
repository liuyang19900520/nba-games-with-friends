# NBA Games With Friends (v2) — 端到端验收与 12/09～12/11 实况推进报告

- **更新时间**：`2026-12-09 16:36 JST`（全文统一使用东京时间 `JST`，不使用北京时间）
- **隔离任务分支**：`e2e/isolated-dual-user`（基线 `v2` `bd6d797` 未改动；**未合并 `v2`/`main`/`dev`，未发布生产，未写生产库，未触碰真实用户**）
- **脱敏声明**：本文档及同目录 JSON/JSONL 记录仅包含合成测试账号昵称与公开 NBA 赛程/技术统计，不含任何 token、Cookie、密钥或真实个人信息。

---

## 1. 现状总览：已完成 / 本轮补修 / 需真比赛现场验收 / 平台受限项

| 类别 | 项目 | 状态 | 证据位置 |
|---|---|---|---|
| **已完成（隔离回归）** | 全链路 6 套测试（单测 + Sync 容错 + 好友/非法阵容/跨两场/H5 无刷新/私有历史 + 双用户 API/UI + e2e-v2） | **62 通过 / 0 失败 / 0 跳过** | 本文第 4 节 |
| **本轮新补修** | 修复 ESPN 活跃球员错误带入 `dnp_reason: "COACH'S DECISION"` | **已修并实测** | `sync/src/providers/espn.ts`、`docs/e2e/dec09-postgame-replay.json` |
| **本轮新补修** | `PUT /api/v1/lineups` 补齐 `invalid_player`、`wrong_position`、客观服务端时间 `start_time <= now()` 强制锁阵/禁解锁、重复锁阵幂等 | **已修并实测** | `api/handlers.ts`、`app/api/index.mjs`、`tests/e2e-unified-regression.mjs` |
| **本轮新补修** | H5 移动端 Matchups + 个人历史无手动刷新自动轮询（认证 GET `no-cache`、pending/live/missing_stats 自动同步并刷新 `historyData`） | **已修并实测** | `app/src/lib/api.ts`、`app/src/pages/matchups/index.tsx` |
| **赛后真实数据重放（单列）** | 12/09 晨场两场真赛（`BOS@ATL` + `SAS@MEM`）终场真实数据入库、10 球员公式逐项复算、榜单与个人历史 1:1 对账、重跑幂等 | **重放通过（不替代现场）** | 本文第 2.2 节、`docs/e2e/dec09-postgame-replay.json` |
| **需真比赛现场验收** | 完整现场 15 分钟自动轮询贯通「第一场 FINAL + 第二场 LIVE（暂定分）→ 第二场 FINAL 且统计齐备（自动结算）→ H5 无刷新现场录屏」 | **待 12/11 JST 窗口**（12/10 JST 官方 0 场） | 本文第 5 节、`docs/e2e/dec11-pregame-manifest.json` |
| **平台阻塞（已实证）** | 关闭对话后云 VM 自动持续 15 分钟轮询 | **阻塞（需用户决策解锁方案）** | 本文第 6 节 |

---

## 2. 12/09 东京晨场原始记录回收与缺失清单

### 2.1 原始时间线回收（保留原始时间戳，未补造）
原始脱敏日志：[docs/e2e/dec09-raw-timeline.jsonl](./dec09-raw-timeline.jsonl) · 赛前锁阵清单：[docs/e2e/dec09-pregame-manifest.json](./dec09-pregame-manifest.json)

| 东京时间 (JST) | 触发方式 | 场次 1：`BOS @ ATL` (`0022601229`) | 场次 2：`SAS @ MEM` (`0022601230`) | 房间状态与比分 | 个人历史状态 |
|---|---|---|---|---|---|
| `2026-12-08 14:17:47 JST` | 赛前合法锁阵 | `pre`（09:00 JST 开赛） | `pre`（11:30 JST 开赛） | `pending` / `is_final: false` / 双方 0 分 | 未结算 |
| `2026-12-08 14:18` ～ `2026-12-09 11:17 JST` | **云 VM 休眠（无执行）** | — | — | **缺失 09:00～11:15 轮询** | — |
| `2026-12-09 11:28:03 JST` | 会话唤醒后手工单次同步验证 | `in` (`Q4 1:29`) `109-97` (`live`) | `pre` `0-0` (`pending`) | `live` / `is_final: false`；A `82.2 (~1)` vs B `55.8 (~2)`；`rank: null` | `live` / `rank: null` / `settled_at: null` |
| `2026-12-09 11:31:33 JST` | **自动守护 15 分钟定时触发**（`staging-dec09-daemon.mjs`） | **`final` `111-97` (`final_ready`)** | **`pre` `0-0` (`pending`)** | **`live` / `is_final: false`；A `83.7 (~1)` vs B `57.8 (~2)`；`rank: null`** | `live` / `rank: null` / `settled_at: null` |
| `2026-12-09 11:32` ～ `2026-12-09 16:27 JST` | **云 VM 再次空闲休眠（无执行）** | — | — | **缺失 11:45～16:15 轮询** | — |
| `2026-12-09 16:31:07 JST` | 会话再次唤醒后自动守护补拉（赛后） | `final` `111-97` (`final_ready`) | `final` `109-91` (`final_ready`) | `final` / `is_final: true`；B `159.7 (#1)` 反超 A `142.1 (#2)` | `final` / B `#1` / A `#2` / `settled_at: 2026-12-09T07:31:07Z` |

**12/09 明确缺失的现场证据（绝不补造）**：
1. `09:00–11:15 JST`（Game 1 全程）及 `11:45–16:15 JST`（Game 2 LIVE → FINAL）的连续 15 分钟自动轮询时间戳记录缺失（因云 VM 空闲休眠暂停定时器）。
2. `Game 1 FINAL + Game 2 LIVE` 期间的移动端 H5 现场无手动刷新 DOM/请求实录缺失（仅在 `11:31:33 JST` 抓到 `Game 1 FINAL + Game 2 PRE` 的 API 暂定分证据）。
3. `Game 2` 完赛瞬间至首次自动同步入库之间的真实端到端延迟未能现场测得（因当时 VM 休眠至 `16:27 JST`）。

### 2.2 12/09 赛后真实数据重放与逐人公式对账（单列，不替代现场）
完整脱敏对账 JSON：[docs/e2e/dec09-postgame-replay.json](./dec09-postgame-replay.json)（执行于 `2026-12-09 16:34:33 JST`，重复同步后 `settled_at` 保持 `2026-12-09T07:31:07.704Z` 未变，幂等验证通过）。

**现行默认规则**：`PTS×1 + REB×1.2 + AST×1.5 + STL×3 + BLK×3 - TOV×1`，两双 `+1.5`，三双 `+3.0`，DNP/未出场 = `0`。

| 参赛者 | 槽位 | 球员 (球队) | 场次 | PTS/REB/AST/STL/BLK/TOV | 加成 | API 分 | 独立公式复算 | 一致 |
|---|---|---|---|---|---|---|---|---|
| **TestFriendB (#1)** | C | Luke Kornet (SAS) | Game 2 | 0/0/0/0/0/0 (0m) | — | `0.0` | `0.0` | ✅ |
| **TestFriendB (#1)** | F1 | Paul George (BOS) | Game 1 | 9/4/3/3/0/2 (34m) | — | `25.3` | `25.3` | ✅ |
| **TestFriendB (#1)** | F2 | Victor Wembanyama (SAS) | Game 2 | 35/14/1/0/3/4 (35m) | 两双 `+1.5` | `59.8` | `59.8` | ✅ |
| **TestFriendB (#1)** | G1 | Dyson Daniels (ATL) | Game 1 | 11/10/4/2/0/4 (36m) | 两双 `+1.5` | `32.5` | `32.5` | ✅ |
| **TestFriendB (#1)** | G2 | Devin Vassell (SAS) | Game 2 | 16/3/5/3/3/3 (35m) | — | `42.1` | `42.1` | ✅ |
| **TestFriendB 合计** | — | **榜单 `#1` / 个人历史 `#1`** (`wins: 1`) | 跨两场 | — | — | **`159.7`** | **`159.7`** | ✅ |
| **TestFriendA (#2)** | C | Isaiah Stewart (MEM) | Game 2 | 8/6/0/0/2/2 (20m) | — | `19.2` | `19.2` | ✅ |
| **TestFriendA (#2)** | F1 | Jayson Tatum (BOS) | Game 1 | 33/10/3/2/0/4 (37m) | 两双 `+1.5` | `53.0` | `53.0` | ✅ |
| **TestFriendA (#2)** | F2 | Keldon Johnson (SAS) | Game 2 | 6/2/1/1/0/0 (16m) | — | `12.9` | `12.9` | ✅ |
| **TestFriendA (#2)** | G1 | Derrick White (BOS) | Game 1 | 16/1/5/1/1/0 (32m) | — | `30.7` | `30.7` | ✅ |
| **TestFriendA (#2)** | G2 | De'Aaron Fox (SAS) | Game 2 | 13/4/7/0/0/2 (32m) | — | `26.3` | `26.3` | ✅ |
| **TestFriendA 合计** | — | **榜单 `#2` / 个人历史 `#2`** (`wins: 0`) | 跨两场 | — | — | **`142.1`** | **`142.1`** | ✅ |

> **关键行为实证**：Game 1 完赛时 `TestFriendA` 以 `83.7` 暂列第一（`rank: null`）；待 Game 2 最终数据入库后，`TestFriendB` 凭文班亚马 `59.8` 与瓦塞尔 `42.1` 反超至 `159.7` 夺得最终 `#1`，且双账号个人历史与房间榜单完全一致；同时验证了新修的 `espn.ts` 已对新同步的 Game 2 所有活跃球员清空多余 `dnp_reason`（均为 `null`）。

---

## 3. 本轮缺口盘点与修复明细（已提交隔离分支）

1. **ESPN 活跃球员 `dnp_reason` 污染**（`sync/src/providers/espn.ts`）：仅在 `ath.didNotPlay === true` 时写入 `dnpReason`，避免出战球员误带 `COACH'S DECISION`。
2. **非法阵容与客观服务端时间锁阵**（`api/handlers.ts` + 重编 `app/api/index.mjs`）：
   - 拦截不存在球员 ID（`400 invalid_player`）；
   - 拦截槽位位置不匹配（`400 wrong_position`，`C`/`F`/`G` 与前端 `lineup` 一致且支持 `F-C`/`G-F` 双位置）；
   - 客观服务端时间判断 `g.state <> 'pre' OR (g.start_time IS NOT NULL AND g.start_time <= now())`，阻止在上游同步尚未改状态时过点锁阵、改阵或解锁；
   - 相同已锁阵容重复提交返回幂等成功（`200 { ok: true, idempotent: true }`）。
3. **H5 移动端无手动刷新展示赛中分 → 最终分/名次与个人历史一致**（`app/src/lib/api.ts`、`app/src/pages/matchups/index.tsx`）：
   - 认证 `GET` 请求强制附带 `cache-control: no-cache`；
   - Matchups 在 `pending`（当日已锁阵）、`live`、`missing_stats` 状态按 60 秒自动静默轮询并在终场后停止；静默轮询同步刷新 `api.history()`，确保不手动刷新即可看到暂定分 → 缺统计 → 最终名次与 `战绩` 页一致。
4. **测试脚本对齐**（`tests/e2e-isolated-env.mjs`、`tests/e2e-unified-regression.mjs`、`tests/e2e-v2.mjs`）：补齐上述非法阵容、服务端过点拒锁、重复请求幂等、Matchups+History 无刷新自动切换及 Bob 独立私有历史 H5 验证。

---

## 4. 统一隔离回归结果（2026-12-09 16:34～16:35 JST）

所有构建与 typecheck 均以退出码 `0` 通过（`npm run typecheck && npm run build && npm --prefix app run typecheck && npm --prefix app run build:h5`）。

| # | 测试套件与执行命令 | 通过 | 失败 | 跳过 | 核心覆盖点 |
|---|---|---:|---:|---:|---|
| 1 | `npm --prefix app test` | 8 | 0 | 0 | Fantasy 计分公式、两双/三双、DNP=0、破损数据兜底、真实 box fixture |
| 2 | `npx tsx tests/e2e-sync-fault.mjs` | 2 | 0 | 0 | 单场超时有界重试（2次）标 `missing` 不中断同批；下一轮自动重试恢复并跳过已完赛场 |
| 3 | `node tests/e2e-unified-regression.mjs` | 11 | 0 | 0 | 好友申请/接受/列表/邀房、非好友403、非法阵容(`invalid_player`/`wrong_position`/过点`game_started`/禁解锁)、重复请求幂等、跨两场(暂定→缺统计→终场平分`#1/#1`+DNP=0+未选第3场不阻塞)、**Playwright 390px H5 无手动刷新自动更新（公共赛程 + Matchups 赛中→终场 + 战绩页同步 + Bob 私有历史隔离）**、0 运行时错误 |
| 4 | `node tests/e2e-dual-user.mjs` | 11 | 0 | 0 | 双用户全流程建房/进房/改规则权限/防超帽防重复防缺人/按球员开赛锁/赛中终场反超/单排与游客模式 |
| 5 | `node tests/run-e2e-v2-isolated.mjs` | 23 | 0 | 0 | 全量 v2 API 鉴权、球队/排名/球员/赛程/房间/位置合法锁阵/真实 box 计分 |
| 6 | `node tests/e2e-ui-dual-user.mjs` | 7 | 0 | 0 | 双独立浏览器上下文实操：注册登录 → 建房 → 自动选阵锁阵 → 邀请码进房 → 好友 PK 实测 |
| **合计** | **6 套隔离全栈回归** | **62** | **0** | **0** | 全部基于真实 PGlite Postgres + 真实 API + 编译后 Taro H5 + 合成测试用户 |

---

## 5. 官方赛程复核与 12/11 东京时间首个合格现场窗口准备

### 5.1 官方赛程双源复核（NBA.com `scheduleLeagueV2_1.json` + ESPN Scoreboard）
- **美东 `2026-12-09`（东京 `2026-12-10`）**：**0 场**（NBA Cup 赛程空窗日，已核实无比赛，不造假也不强行跑不存在赛事）。
- **美东 `2026-12-10`（东京 `2026-12-11`）**：**13 场**官方常规赛（开赛跨度 `09:00 JST` ～ `12:30 JST`），首个合格错峰现场窗口！

### 5.2 12/11 隔离现场环境与赛前合法锁阵（已完成）
- **隔离进程**：`tests/staging-dec11-daemon.mjs`（持久化 PGlite `:5445`、Auth Stub `:8908`、API/H5 `:8907`，与生产完全隔离）
- **赛前锁阵时间**：`2026-12-09 16:34:18 JST`（早于最早开赛 40+ 小时，经服务端真实时间校验通过）
- **脱敏清单**：[docs/e2e/dec11-pregame-manifest.json](./dec11-pregame-manifest.json)
- **脱敏心跳与轮询日志**：[docs/e2e/dec11-heartbeat-and-polls.jsonl](./dec11-heartbeat-and-polls.jsonl)
  - 首发自动心跳已验收：`2026-12-09 16:34:34 JST`（`startup_heartbeat`，`isolated_api_ok: true`，3 场目标/对照赛事均为 `pre`）。

**选定目标错峰赛事与同日未选对照**：
- **早场（Game 1）**：**NYK @ CHA** — NBA 官方 ID `0022601216` / ESPN `401937107`，开赛 **`2026-12-11 09:00:00 JST`**（预计终场 `~11:15 JST`）
- **晚场（Game 2）**：**OKC @ PHX** — NBA 官方 ID `0022601222` / ESPN `401937113`，开赛 **`2026-12-11 11:00:00 JST`**（预计终场 `~13:15 JST`）
- **同日未选对照（验证无关比赛不阻塞）**：库内同步全部其余 11 场，含 **`HOU @ LAC`**（NBA `0022601226` / ESPN `401937117`，`2026-12-11 12:30:00 JST`）— 当 NYK@CHA 与 OKC@PHX 均 FINAL 时，HOU@LAC 仍在进行中，现场即可直接验证“无关比赛不阻塞结算”。

**合成好友房间与跨两场锁阵（房间 `#8d64d843`，工资帽 `$185M`，均已互加好友并由房主邀进房）**：
- **`SynthFriendA`**（好友码 `0B9BA247`，总薪资 `$179.69M`）：
  - `C` Karl-Anthony Towns (`NYK`, Game 1) · `F1` OG Anunoby (`NYK`, Game 1) · `F2` Miles Bridges (`PHX`, Game 2) · `G1` Jalen Brunson (`NYK`, Game 1) · `G2` Alex Caruso (`OKC`, Game 2)
- **`SynthFriendB`**（好友码 `4F8D8D64`，总薪资 `$148.93M`）：
  - `C` Naz Reid (`CHA`, Game 1) · `F1` Brandon Miller (`CHA`, Game 1) · `F2` Dillon Brooks (`PHX`, Game 2) · `G1` Mikal Bridges (`NYK`, Game 1) · `G2` Devin Booker (`PHX`, Game 2)

> **当前 12/11 现场状态**：仅完成**赛前锁阵与赛前自动心跳验证**；现场 15 分钟自动轮询与真实终场结算**尚未发生（标记为未验证，绝不提前写成通过）**，需待 `2026-12-11 09:00–13:45 JST` 真实开赛后补充实测结果。

---

## 6. 平台受限阻塞与待用户拍板事项

### 6.1 关闭对话后持续自动调度的平台阻塞（经实证，不越权、不引入付费服务）
1. **云端 Devbox VM 空闲自动休眠**：已在 12/08–12/09 两次实证（`12/08 14:18 → 12/09 11:17 JST`、`12/09 11:32 → 16:27 JST` 期间守护进程随 VM 挂起，唤醒后才恢复计时）。
2. **平台定时唤醒 Trigger 权限缺失**：`2026-12-09 16:29 JST` 实测调用 `create_trigger` 返回 `generic::failed_precondition: holds no valid offline grant (unauthorized_client)`，无法由 Agent 自行定时唤醒会话。
3. **GitHub Actions `on: schedule` 分支限制**：GitHub 仅对默认分支（当前为 `dev`）执行定时 cron；在未获授权前，不得修改默认分支、`dev` 或触碰生产 `DATABASE_URL` secret。

### 6.2 需要用户决策的事项
1. **如何解锁 12/11 JST 现场无人值守 15 分钟自动轮询（二选一，均零付费）**：
   - **方案 A（推荐，同时解决生产定时同步根因）**：授权将仓库默认分支切换为 `v2`（或在 `dev` 放置指向 `v2` 的薄转发 workflow），并可选提供一个隔离测试用的免费 Supabase 项目 secret，使 GitHub Actions 每 15 分钟真实自动执行同步并写入隔离库。
   - **方案 B（零改仓库配置）**：为当前账号授权 Antigravity 定时任务离线权限（解除 `create_trigger` 的 `no valid offline grant`），或在 `2026-12-11 09:00–13:45 JST` 期间保持会话活跃/定时唤醒，使 `staging-dec11-daemon.mjs` 按 15 分钟自动跑完全程。
2. **何时将隔离分支上线生产**：当前 `e2e/isolated-dual-user` 已通过 62/62 隔离回归；是否授权在 12/11 现场收尾后（或现在先）合并到 `v2` 并在生产 Supabase 执行迁移 `supabase/migrations/20261208000004_friends_and_history.sql`。
