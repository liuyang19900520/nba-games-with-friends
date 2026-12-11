# 微信小程序开发与真机联调指南（v2 / `feat/weapp`）

本应用基于 **Taro 4 + React** 构建，与线上 H5（`https://nba-v2.vercel.app`）共享同一套页面、计分与 Supabase 后端。

## 1. 本地编译（两种接入模式）

在项目根目录执行：

```bash
cd app
npm ci

# 模式 A：直连 HTTPS 模式（适合微信开发者工具本地调试，或未来绑定已 ICP 备案域名）
npm run build:weapp
# 或热更新监听：
npm run dev:weapp

# 模式 B：免 ICP 域名云函数代理模式（适合个人主体免备案域名真机体验 / 提审）
npm run build:weapp:cloud
# 或热更新监听：
npm run dev:weapp:cloud
```

> 打包后主包位于 `app/dist/weapp/`，已自动内嵌球场图 `court.png` 与 30 支 NBA 队徽（总主包约 `1.3 MB`，远低于微信 `2 MB` 上限）；球员头像走远端按需加载。

## 2. 导入微信开发者工具（WeChat DevTools）

1. 打开微信开发者工具 → **导入项目**。
2. **项目目录**选择仓库下的 **`app/`**（不是 `app/dist/weapp`，因为 `app/project.config.json` 已指向 `miniprogramRoot: "dist/weapp/"` 和 `cloudfunctionRoot: "cloudfunctions/"`）。
3. **AppID**：
   - 本地先看界面与完整联调：选 **测试号** 或填入你的微信小程序 `AppID`。
   - 真机预览 / 云开发 / 提审发布：必须填入你的正式微信小程序 **`AppID`**（也可修改 `app/project.config.json` 中的 `appid`）。
4. **本地直连调试（模式 A）**：右上角「详情」→「本地设置」→ 勾选 **「不校验合法域名、web-view（业务域名）、TLS 版本以及 HTTPS 证书」**（`project.config.json` 已默认配置 `urlCheck: false`），即可直接请求 `https://nba-v2.vercel.app` 与 Supabase 邮箱登录。

## 3. 免域名备案真机运行（模式 B：云函数代理）

1. 在微信开发者工具顶部点击 **「云开发」**，开通一个云环境并记下环境 ID（可选写入 `TARO_APP_CLOUD_ENV`）。
2. 在左侧目录树右键 `cloudfunctions/api` → **「上传并部署：云端安装依赖」**（纯 Node 原生 `https`，无需额外 npm 包）。
3. 默认反代目标已指向 `https://nba-v2.vercel.app` 和生产 Supabase Auth（可在云开发控制台通过环境变量 `API_ORIGIN` / `SUPABASE_URL` 覆盖），支持全部 `/api/v1/*` 的 `GET/POST/PUT/DELETE` 以及邮箱登录/注册。
4. 执行 `npm run build:weapp:cloud` 后，在微信开发者工具点 **「预览」** 即可扫码在真机无域名限制完整体验（登录、好友列表、创建/加入房间、选阵、实时 PK、转发微信好友邀请卡片）。

## 4. 账号体系与后续升级项

- **当前可用**：小程序端默认展开 **邮箱密码登录 / 注册**，与 H5 网页端账号、好友码、房间和阵容数据 100% 实时互通。
- **原生微信分享**：赛程、选阵、对战页及房间管理弹层已接入 `useShareAppMessage` 与 `<Button openType="share">`，好友点开分享卡片自动携带 `?invite=CODE` 加入对应房间。
- **下一步升级微信一键登录**：只需提供小程序 `WECHAT_APPID` 与 `WECHAT_APPSECRET`（配置到 Vercel 环境变量，绝不提交到仓库），即可接入后端 `POST /api/v1/auth/wx-login` (`jscode2session`) 实现无感微信登录。
