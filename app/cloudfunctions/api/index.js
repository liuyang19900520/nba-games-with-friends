// WeChat Cloud Function proxy (TARO_APP_API_MODE=cloud).
// Deploy in WeChat DevTools -> 云开发 -> 上传并部署：云端安装依赖（无需额外 npm 依赖，纯 Node 原生 https）。
// Env vars (optional overrides in CloudBase console):
//   API_ORIGIN        default: https://nba-v2.vercel.app
//   SUPABASE_URL      default: https://mskiqxypbmgcgxhziqjh.supabase.co
//   SUPABASE_ANON_KEY optional override for auth proxy
// Supports GET/POST/PUT/DELETE for /api/v1/* and Supabase email auth (/auth/v1/token, /auth/v1/signup)
// so WeChat Mini Program works end-to-end with zero ICP-filed domain required.
const https = require('https')
const { URL } = require('url')

const DEFAULT_API_ORIGIN = 'https://nba-v2.vercel.app'
const DEFAULT_SUPABASE_URL = 'https://mskiqxypbmgcgxhziqjh.supabase.co'
const ALLOWED_METHODS = new Set(['GET', 'POST', 'PUT', 'DELETE'])
const ALLOWED_AUTH_PATHS = ['/auth/v1/token', '/auth/v1/signup']

function forwardHttps(fullUrl, method, headers, bodyObj) {
  return new Promise((resolve) => {
    let parsed
    try {
      parsed = new URL(fullUrl)
    } catch (e) {
      return resolve({ status: 400, body: { error: { code: 'bad_url', message: 'invalid upstream url' } } })
    }

    const payload = bodyObj !== undefined && bodyObj !== null && method !== 'GET'
      ? (typeof bodyObj === 'string' ? bodyObj : JSON.stringify(bodyObj))
      : null

    const reqHeaders = Object.assign({}, headers || {})
    if (payload && !reqHeaders['content-type'] && !reqHeaders['Content-Type']) {
      reqHeaders['content-type'] = 'application/json'
    }
    if (payload) {
      reqHeaders['content-length'] = Buffer.byteLength(payload)
    }

    const req = https.request(
      {
        hostname: parsed.hostname,
        port: parsed.port || 443,
        path: parsed.pathname + parsed.search,
        method,
        headers: reqHeaders,
        timeout: 15000,
      },
      (res) => {
        let raw = ''
        res.setEncoding('utf8')
        res.on('data', (c) => { raw += c })
        res.on('end', () => {
          try {
            resolve({ status: res.statusCode || 200, body: raw ? JSON.parse(raw) : {} })
          } catch (_) {
            resolve({ status: res.statusCode || 502, body: { error: { code: 'bad_upstream', message: raw.slice(0, 200) || 'invalid JSON' } } })
          }
        })
      }
    )

    req.on('timeout', () => {
      req.destroy()
      resolve({ status: 504, body: { error: { code: 'timeout', message: 'upstream request timed out' } } })
    })
    req.on('error', (e) => {
      resolve({ status: 502, body: { error: { code: 'upstream', message: e.message } } })
    })

    if (payload) req.write(payload)
    req.end()
  })
}

exports.main = async (event) => {
  const target = String(event.target || 'api')
  const method = String(event.method || 'GET').toUpperCase()
  const path = String(event.path || '')

  if (!ALLOWED_METHODS.has(method)) {
    return { status: 405, body: { error: { code: 'bad_method', message: 'method not allowed' } } }
  }

  if (target === 'auth') {
    if (method !== 'POST' || !ALLOWED_AUTH_PATHS.some((p) => path.startsWith(p))) {
      return { status: 400, body: { error: { code: 'bad_auth_path', message: 'unsupported auth path' } } }
    }
    const base = (process.env.SUPABASE_URL || DEFAULT_SUPABASE_URL).replace(/\/$/, '')
    const headers = { 'content-type': 'application/json' }
    const apiKey = process.env.SUPABASE_ANON_KEY || (event.headers && event.headers.apikey) || ''
    if (apiKey) headers.apikey = apiKey
    return forwardHttps(base + path, 'POST', headers, event.body)
  }

  if (!path.startsWith('/api/v1/')) {
    return { status: 400, body: { error: { code: 'bad_path', message: 'path must start with /api/v1/' } } }
  }

  const origin = (process.env.API_ORIGIN || DEFAULT_API_ORIGIN).replace(/\/$/, '')
  const inHeaders = event.headers || {}
  const headers = {}
  if (inHeaders.Authorization || inHeaders.authorization) {
    headers.Authorization = inHeaders.Authorization || inHeaders.authorization
  }
  if (inHeaders['content-type'] || inHeaders['Content-Type']) {
    headers['content-type'] = inHeaders['content-type'] || inHeaders['Content-Type']
  }
  if (inHeaders['cache-control']) {
    headers['cache-control'] = inHeaders['cache-control']
  }

  return forwardHttps(origin + path, method, headers, event.body)
}
