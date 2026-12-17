# MVB&Kings v1.0.0 双端提审执行手册（Local Antigravity Computer Use）

本手册供本地 **Antigravity (Computer Use)** 直接按步操作 **微信小程序后台** 与 **Apple App Store Connect**，完成 `1.0.0` 正式提审配置。

> **安全边界与人工确认点（强制遵守）**
> 1. 遇到 **微信扫码登录 / 管理员扫码确认 / Apple ID 2FA 双重验证 / 短信验证码** 时，**立即暂停并提示用户完成验证**，验证通过后再继续。
> 2. **绝对不要虚构**手机号、姓名、备案号或未注册的测试账号。
> 3. 在点击最终的 **「提交审核 / Submit for Review」** 按钮之前，**暂停并向用户展示一份完整摘要等待确认**，用户说「确认提交」后再点最终提交。

---

## 0. 本地前置准备（自动执行）

在本地仓库根目录执行一次 `git pull origin develop`，确认以下 5 张 Apple 官方标准尺寸（`1290 × 2796 px`，适配 iPhone 6.9" / 6.7" 展示位）的截图已就位：

- `docs/release-1.0/screenshots/01-lineup.png`（每日 5 人薪资帽选阵）
- `docs/release-1.0/screenshots/02-picker.png`（薪资帽球员挑选市场）
- `docs/release-1.0/screenshots/03-schedule.png`（NBA 赛程与实时比分）
- `docs/release-1.0/screenshots/04-standings.png`（东西部球队战绩排名）
- `docs/release-1.0/screenshots/05-game.png`（单场技术统计与赛况详情）

---

## 一、微信小程序 `1.0.0` 提审（`https://mp.weixin.qq.com`）

### 目标信息
- **AppID**: `wxd1f487978b59e764`
- **已上传开发版本号**: `1.0.0`
- **上传备注**: `MVB&Kings v1.0.0 正式提审版`
- **后端模式**: 微信云开发 CloudBase 云函数（`api_mode=cloud`，无需配置 HTTPS `request` 合法域名）
- **备案状态**: 已通过小程序备案

### 执行步骤

#### Step 1. 登录并进入对应小程序
1. 打开浏览器访问 `https://mp.weixin.qq.com`。
2. 如未登录，暂停提示用户使用管理员微信扫码登录，并选择 AppID 为 `wxd1f487978b59e764` 的小程序。

#### Step 2. 核对并完善「用户隐私保护指引」（必做，否则提审会被拒）
1. 左侧菜单进入 **设置 → 基本设置 → 服务内容声明 → 用户隐私保护指引**（点「更新」或「设置」）。
2. 确认勾选并填写以下两项接口用途（如系统已自动检测出其他项则按实际保留）：
   - **收集你的微信昵称、头像 / 账号信息**：用途填 `用于展示个人资料与好友房间排行榜昵称`
   - **读取/写入剪切板**：用途填 `用于复制好友邀请码、房间邀请链接及隐私政策链接`
3. 点击保存并提交生效（如隐私指引需审核，通常几分钟内自动通过）。

#### Step 3. 核对「基本设置」与「服务类目」
1. 进入 **设置 → 基本设置**，确认：
   - **小程序备案** 显示「已完成 / 备案通过」。
   - **服务类目** 已配置且生效（如「体育 → 体育资讯 / 运动工具」或「工具 → 信息查询」）。如未配置服务类目，暂停告知用户补充类目。
2. 确认小程序名称、头像、介绍中**不含「赌博 / 竞猜 / 押注 / 提现 / 现金奖励 / NBA官方」等敏感词**。
   - 推荐简介（30–120 字内）：
     > `MVB&Kings 是一款免费篮球赛事数据与好友娱乐选阵工具。支持查看真实赛程与技术统计，在每日薪资帽内挑选 5 名球员，按真实比赛数据实时计分并与好友房间比拼。`

#### Step 4. 将 `1.0.0` 设为体验版并填写提审表单
1. 左侧进入 **管理 → 版本管理**。
2. 在 **开发版本** 列表中找到版本号为 **`1.0.0`**、备注包含 `MVB&Kings v1.0.0 正式提审版` 的记录：
   - 可先点右侧下拉箭头 → **「选为体验版」**（便于用户手机扫码终检）。
   - 点击 **「提交审核」**。
3. 如弹出「提交审核确认」或「代码安全提示」，正常勾选同意并继续；如弹出**管理员扫码确认**，暂停请用户扫码。
4. 在「提交审核」信息页按以下内容填写：
   - **版本号**：`1.0.0`（自动带出）
   - **版本描述**：
     > `MVB&Kings 1.0.0 首次正式发布：支持查看 NBA 赛程比分与技术统计、每日 5 人薪资帽选阵、真实赛况实时积分计算以及好友房间比拼，全程免费无付费及现金奖励。`
   - **测试账号**：如表单允许留空则留空（支持微信一键登录）；如表单必填测试账号，填入用户确认的邮箱测试账号及密码。
   - **补充说明 / 备注**：
     > `本小程序为免费篮球数据与好友娱乐选阵工具，支持访客浏览赛程/数据，登录后可参与每日 5 人选阵与好友房间比拼。全部数据通过微信云开发云函数获取，无虚拟支付、无充值、无抽奖及任何真钱奖励。`
   - **是否含用户生成内容（UGC）/ 订单 / 付费**：均选「否」。
5. **暂停向用户确认**：截图或文字汇报所有填写内容，待用户回复「确认提交」后点击最终 **「提交审核」**。

---

## 二、iOS App Store `1.0` 提审（`https://appstoreconnect.apple.com`）

### 目标信息
- **App 名称**: `MVB&Kings`
- **Bundle ID**: `com.liuyang19900520.nbagames`
- **Team ID**: `3T7MJA53W9`
- **目标版本**: `1.0`（关联构建版本 **`1.0.0 (19)`**）
- **设备支持**: 仅 iPhone（`TARGETED_DEVICE_FAMILY=1`，**无需上传 iPad 截图**）
- **加密合规**: 已内置 `ITSAppUsesNonExemptEncryption = false`（无需每次填加密声明）
- **线上域名**: `https://nbagames.liuyang19900520.com`

### 准备一个 Apple 审核专用邮箱测试账号（重要）
- App 支持在 `https://nbagames.liuyang19900520.com/#/pages/login/index` 用邮箱密码直接注册（后端已开启免验证自动生效 `mailer_autoconfirm = true`）。
- 操作前先向用户确认：
  1. 要填入 **App Review Sign-in** 的测试邮箱与密码（如果用户愿意，Computer Use 可直接在浏览器打开 `https://nbagames.liuyang19900520.com/#/pages/login/index` 切换到「没有账号？用邮箱注册」现场创建一个专用审核号如 `review-ios@liuyang19900520.com` + 强密码并告知用户保存）；
  2. 审核联系人的 **手机号**（如 App Store Connect 未自动填充）；
  3. 是否已取得独立的 **iOS App ICP 备案号**（注意：工信部小程序备案号 ≠ App 备案号！若无独立 App 备案号，在「价格与销售范围」中先**取消勾选「中国大陆」**完成全球首发，避免被 Apple 因缺少 App 备案号拒审）。

### 执行步骤

#### Step 1. 登录并进入 App
1. 打开 `https://appstoreconnect.apple.com`。
2. 如未登录或触发 Apple 双重认证，暂停提示用户完成登录。
3. 进入 **Apps（App）→ MVB&Kings**。

#### Step 2. 配置「App 信息（App Information）」
左侧菜单进入 **通用 → App 信息**：
- **本地化信息（简体中文）**：
  - 名称：`MVB&Kings`
  - 副标题：`NBA每日5人薪资帽与好友PK`
- **本地化信息（English (U.S.)，如存在）**：
  - Name：`MVB&Kings`
  - Subtitle：`Daily 5 NBA Salary Cap & PK`
- **主要类别**：`体育 (Sports)`
- **次要类别**：`娱乐 (Entertainment)`（可选）
- **内容版权**：选择「否，此 App 不包含、显示或访问第三方内容」（或已获公开数据展示授权）
- **年龄分级（Age Rating）**：点击「设置 / 编辑」→ 所有暴力、赌博、成人、医疗、竞赛真钱项**全部选「无（None）」** → 保存，确认结果为 **`4+`**。
- **中国大陆备案号**：
  - 若用户提供了独立 **App ICP 备案号**，填入对应栏位并保存；
  - 若用户暂无 App 备案号，**留空**，并在下一步「价格与销售范围」取消勾选「中国大陆」。
- 点击右上角 **存储（Save）**。

#### Step 3. 配置「价格与销售范围（Pricing and Availability）」
左侧菜单进入 **变现 → 价格与销售范围**：
- **价格**：`免费 ($0.00 / ¥0.00)`
- **销售范围**：
  - 有独立 App 备案号 → 勾选「全部国家或地区」
  - 暂无独立 App 备案号 → 点击编辑，勾选全部后**取消勾选「中国大陆（China mainland）」**，保存。

#### Step 4. 配置「App 隐私（App Privacy）」
左侧菜单进入 **信任与安全 → App 隐私**：
1. **隐私政策网址**：填入 `https://nbagames.liuyang19900520.com/privacy.html` 并保存。
2. 点击 **开始（Get Started）**（或编辑现有问卷）：
   - 是否从此 App 收集数据？选 **「是，我们从此 App 收集数据」**。
   - 勾选以下 3 项数据类型并保存：
     1. **联系信息 → 电子邮件地址（Email Address）**
     2. **标识符 → 用户 ID（User ID）**
     3. **用户内容 → 其他用户内容（Other User Content）**（以及可选的「联系信息 → 姓名」用于昵称）
   - 逐项点击进入配置详情（3 项完全一致）：
     - 用途：仅勾选 **「App 功能（App Functionality）」**
     - 是否关联用户身份：选 **「是（Yes）」**
     - 是否用于追踪目的（Tracking）：选 **「否（No）」**
3. 点击右上角 **发布（Publish）** 使隐私标签生效。

#### Step 5. 配置「iOS App 1.0 准备提交（Prepare for Submission）」
左侧菜单点击 **iOS App → 1.0 准备提交**（若当前未创建 1.0 版本则点击 `+` 创建版本 `1.0`）：

1. **预览和截屏（Screenshots）**：
   - 在 **iPhone 6.9" 显示屏**（或 6.5" 显示屏，App Store Connect 会自动将 6.9" 复用到较小尺寸 iPhone）上传本地仓库中以下 5 张图片（按顺序）：
     1. `docs/release-1.0/screenshots/01-lineup.png`
     2. `docs/release-1.0/screenshots/02-picker.png`
     3. `docs/release-1.0/screenshots/03-schedule.png`
     4. `docs/release-1.0/screenshots/04-standings.png`
     5. `docs/release-1.0/screenshots/05-game.png`
2. **文案字段（简体中文）**：
   - **宣传文本（Promotional Text，170 字内）**：
     > `每日 5 人薪资帽选阵，真实赛况实时计分，创建好友房间一起 PK！`
   - **描述（Description）**：
     > `MVB&Kings 是一款基于真实篮球比赛数据的每日 5 人薪资帽阵容与好友 PK 应用。`
     >
     > `【核心玩法】`
     > `• 每日 5 人薪资帽选阵：每个比赛日在薪资帽预算内挑选 C / F1 / F2 / G1 / G2 共 5 名球员，支持智能补齐与赛前自由调整。`
     > `• 真实比赛实时计分：赛程时间自动按设备当地时间展示，开赛后依据真实 Box Score 数据实时计算积分。`
     > `• 好友房间 PK：一键创建私人房间并分享邀请码，和好友同场比拼当日阵容得分与历史战绩。`
     > `• 完整赛事数据：实时比分、单场技术统计、东西部战绩排名与球员赛季数据榜一站查看。`
     >
     > `【绿色免费】`
     > `完全免费游玩，无任何内购、充值、抽奖或真钱奖励；支持访客浏览、Sign in with Apple 及邮箱登录，可在「我的 → 账号与设置」随时一键注销账号。`
   - **关键词（Keywords，100 字符内，英文逗号分隔）**：
     > `篮球,NBA,赛程,比分,数据,阵容,范特西,好友PK,薪资帽,体育`
   - **技术支持网址（Support URL）**：`https://nbagames.liuyang19900520.com/support.html`
   - **营销网址（Marketing URL）**：`https://nbagames.liuyang19900520.com`
   - **版本（Version）**：`1.0`
   - **版权（Copyright）**：`2026 Yang Liu`
   *(如页面同时启用了 English (U.S.) 本地化，填入对应英文：)*
   - Promotional Text: `Draft a daily 5-player salary-cap lineup, track live box-score points, and compete in private friend rooms.`
   - Description:
     > `MVB&Kings is a free daily 5-player salary-cap basketball lineup and friend PK app powered by real game stats.`
     >
     > `Key Features:`
     > `- Daily 5-Player Salary Cap: Pick C, F1, F2, G1, and G2 within the daily cap before tip-off, with smart auto-fill and instant lineup editing.`
     > `- Live Box-Score Scoring: Schedules automatically adapt to your local time zone, and points update from real game statistics.`
     > `- Private Friend Rooms: Create a room, share an invite code, and compare daily lineups and history with friends.`
     > `- Full Game Center: Live scores, full box scores, conference standings, and player leaderboards.`
     >
     > `100% free to play with no in-app purchases, betting, or real-money prizes. Supports guest browsing, Sign in with Apple, email sign-in, and one-tap in-app account deletion under Me -> Account & Settings.`
   - Keywords: `basketball,NBA,scores,schedule,stats,fantasy,lineup,salary cap,friends,sports`
3. **构建版本（Build）**：
   - 点击「选择构建版本」，选择 **`1.0.0 (19)`**（确认构建号是 `19`，已绑定自定义域名 `nbagames.liuyang19900520.com`）。
   - 若系统询问出口合规：选「否（不涉及非豁免加密）」。
4. **App 审核信息（App Review Information）**：
   - 勾选 **需要登录（Sign-in required）**，填入已确认/已注册好的审核测试邮箱和密码。
   - **联系信息**：核对姓名、邮箱（`liuyang19900520@gmail.com`）与用户确认的手机号。
   - **备注（Notes）**（直接粘贴）：
     ```text
     Hello Apple Review Team,

     MVB&Kings is a 100% free daily 5-player salary-cap basketball lineup & friend PK app using real game box scores. There are NO in-app purchases, subscriptions, gambling, or real-money prizes.

     Testing instructions:
     1. Guest browsing works immediately on Schedule, Standings, and Daily 5 draft screens without signing in.
     2. You can sign in using either Sign in with Apple or the Email/Password demo account provided above (tap "Me" -> "Sign in" or tap "Sign in to lock" on the Daily 5 screen).
     3. In-app account deletion is available at: Me (我的) -> Account & Settings (账号与设置) -> Delete Account Permanently (永久注销账号).
     4. Language can be switched between Chinese and English anytime in Me -> Account & Settings -> Language.

     Thank you!
     ```
5. **版本发布（Version Release）**：
   - 建议选择 **「手动发布此版本（Manually release this version）」**（过审后你随时一键上架，更可控）或按用户偏好选择自动发布。
6. 点击右上角 **存储（Save）**。
7. **暂停向用户确认**：检查页面顶部无任何红色必填缺失提示后，向用户汇报已配置摘要，待用户回复「确认提交」后点击 **「添加以供审核 → 提交给 App 审核」**。
