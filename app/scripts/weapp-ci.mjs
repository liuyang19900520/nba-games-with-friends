#!/usr/bin/env node
// Official WeChat miniprogram-ci automation runner (no GUI WeChat DevTools needed).
// Supports:
//   node scripts/weapp-ci.mjs upload   -> upload dist/weapp to WeChat MP Admin (体验版)
//   node scripts/weapp-ci.mjs preview  -> generate scannable phone preview QR image
//   node scripts/weapp-ci.mjs cloud    -> upload cloudfunctions/api to CloudBase
//
// Required env vars (never commit secrets):
//   WECHAT_APPID            Mini Program AppID (e.g. wx1234567890abcdef)
//   WECHAT_PRIVATE_KEY      Raw PEM content of private.<appid>.key
//     (or WECHAT_PRIVATE_KEY_PATH pointing to the downloaded key file)
// Optional env vars:
//   WECHAT_VERSION          Upload version (default: 1.0.<short-timestamp>)
//   WECHAT_DESC             Upload / preview description
//   WECHAT_ROBOT            CI robot number 1-30 (default: 1)
//   WECHAT_CLOUD_ENV        CloudBase env ID (required for action=cloud)
//   WECHAT_QR_OUTPUT        Output path for preview QR image (default: ./weapp-preview-qr.jpg)

import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const appRoot = path.resolve(__dirname, '..')
const distWeapp = path.join(appRoot, 'dist', 'weapp')
const cloudFuncDir = path.join(appRoot, 'cloudfunctions', 'api')

const action = (process.argv[2] || 'upload').toLowerCase()
if (!['upload', 'preview', 'cloud'].includes(action)) {
  console.error(`Unsupported action "${action}". Use: upload | preview | cloud`)
  process.exit(1)
}

let projectConfigAppId = ''
try {
  const cfg = JSON.parse(fs.readFileSync(path.join(appRoot, 'project.config.json'), 'utf8'))
  projectConfigAppId = String(cfg?.appid || '').trim()
} catch (_) {}

const appid = (process.env.WECHAT_APPID || projectConfigAppId).trim()
const rawKey = (process.env.WECHAT_PRIVATE_KEY || '').trim()
const keyPathEnv = (process.env.WECHAT_PRIVATE_KEY_PATH || '').trim()

if (!appid || appid === 'touristappid') {
  console.error('Missing WECHAT_APPID (must be a real WeChat Mini Program AppID, not touristappid).')
  process.exit(1)
}
if (!rawKey && !keyPathEnv) {
  console.error('Missing WECHAT_PRIVATE_KEY or WECHAT_PRIVATE_KEY_PATH (from mp.weixin.qq.com -> 开发管理 -> 开发设置 -> 小程序代码上传).')
  process.exit(1)
}

let tempKeyPath = ''
let privateKeyPath = keyPathEnv

async function loadCi() {
  try {
    const req = createRequire(import.meta.url)
    return req('miniprogram-ci')
  } catch (_) {
    console.error('miniprogram-ci is not installed. Run: npm install --no-save miniprogram-ci')
    process.exit(1)
  }
}

async function main() {
  const ci = await loadCi()

  if (!privateKeyPath) {
    tempKeyPath = path.join(os.tmpdir(), `weapp-ci-${process.pid}.key`)
    // Support both raw multi-line PEM and escaped "\n" single-line env secrets
    const normalized = rawKey.includes('\\n') && !rawKey.includes('\n') ? rawKey.replace(/\\n/g, '\n') : rawKey
    fs.writeFileSync(tempKeyPath, normalized + '\n', { mode: 0o600 })
    privateKeyPath = tempKeyPath
  }

  if ((action === 'upload' || action === 'preview') && !fs.existsSync(path.join(distWeapp, 'app.json'))) {
    console.error(`Build output missing at ${distWeapp}/app.json. Run "npm run build:weapp" or "npm run build:weapp:cloud" first.`)
    process.exit(1)
  }

  const projectPath = action === 'cloud' && !fs.existsSync(distWeapp) ? appRoot : distWeapp

  const project = new ci.Project({
    appid,
    type: 'miniProgram',
    projectPath,
    privateKeyPath,
    ignores: ['node_modules/**/*', '**/*.LICENSE.txt'],
  })

  const setting = {
    es6: true,
    es7: true,
    minify: true,
    autoPrefixWXSS: false,
  }
  const robot = Number(process.env.WECHAT_ROBOT || 1)
  const stamp = new Date().toISOString().replace(/[-:T.Z]/g, '').slice(2, 12)
  const version = (process.env.WECHAT_VERSION || `1.0.${stamp}`).trim()
  const desc = (process.env.WECHAT_DESC || `CI ${action} ${stamp}`).trim().replace(/\s+/g, ' ').slice(0, 120)

  const appendSummary = (lines) => {
    const summaryPath = process.env.GITHUB_STEP_SUMMARY
    if (!summaryPath) return
    try {
      fs.appendFileSync(summaryPath, lines.join('\n') + '\n')
    } catch (_) {}
  }

  if (action === 'upload') {
    console.log(`[weapp-ci] Uploading ${appid} version=${version} robot=${robot}...`)
    const res = await ci.upload({
      project,
      version,
      desc,
      setting,
      robot,
      onProgressUpdate: (info) => {
        if (typeof info === 'string') console.log('[weapp-ci]', info)
        else if (info?.message) console.log('[weapp-ci]', info.message)
      },
    })
    console.log('[weapp-ci] Upload succeeded:', JSON.stringify(res?.subPackageInfo || res || {}, null, 2))
    appendSummary([
      '### ✅ WeChat Mini Program Upload Succeeded',
      `- **AppID**: \`${appid}\``,
      `- **Version**: \`${version}\``,
      `- **Robot**: \`CI Robot ${robot}\``,
      `- **Description**: ${desc}`,
      `- **Next step**: Open [mp.weixin.qq.com](https://mp.weixin.qq.com) -> 版本管理 to set as 体验版 or submit for review.`,
      '',
    ])
    return
  }

  if (action === 'preview') {
    const qrOutput = path.resolve(process.env.WECHAT_QR_OUTPUT || path.join(appRoot, 'weapp-preview-qr.jpg'))
    console.log(`[weapp-ci] Generating preview QR for ${appid} -> ${qrOutput}...`)
    const res = await ci.preview({
      project,
      desc,
      setting,
      robot,
      qrcodeFormat: 'image',
      qrcodeOutputDest: qrOutput,
      onProgressUpdate: (info) => {
        if (typeof info === 'string') console.log('[weapp-ci]', info)
        else if (info?.message) console.log('[weapp-ci]', info.message)
      },
    })
    console.log('[weapp-ci] Preview QR written to:', qrOutput)
    if (res?.subPackageInfo) console.log('[weapp-ci] Package info:', JSON.stringify(res.subPackageInfo, null, 2))
    appendSummary([
      '### 📱 WeChat Mini Program Preview QR Generated',
      `- **AppID**: \`${appid}\``,
      `- **Description**: ${desc}`,
      `- **Artifact**: \`weapp-preview-qr\` (\`weapp-preview-qr.jpg\`)`,
      '',
    ])
    return
  }

  if (action === 'cloud') {
    const envId = (process.env.WECHAT_CLOUD_ENV || '').trim()
    if (!envId) {
      console.error('Missing WECHAT_CLOUD_ENV for cloud function upload.')
      process.exit(1)
    }
    console.log(`[weapp-ci] Uploading cloud function "api" to env=${envId}...`)
    const res = await ci.cloud.uploadFunction({
      project,
      env: envId,
      name: 'api',
      path: cloudFuncDir,
      remoteNpmInstall: false,
    })
    console.log('[weapp-ci] Cloud function uploaded:', JSON.stringify(res || {}, null, 2))
    appendSummary([
      '### ☁️ WeChat Cloud Function Deployed',
      `- **Function**: \`api\``,
      `- **Cloud Env**: \`${envId}\``,
      '',
    ])
  }
}

main()
  .catch((err) => {
    console.error('[weapp-ci] Failed:', err?.message || err)
    process.exit(1)
  })
  .finally(() => {
    if (tempKeyPath && fs.existsSync(tempKeyPath)) {
      try { fs.unlinkSync(tempKeyPath) } catch (_) {}
    }
  })
