// Shared singleton initializer for WeChat CloudBase (`wx.cloud.init`) and
// Mini Program auto-update prompting (`Taro.getUpdateManager`).
import Taro from '@tarojs/taro'

let cloudInited = false
let updateWatcherBound = false

export function ensureWeappCloudInit(): void {
  if (cloudInited) return
  if (process.env.TARO_ENV !== 'weapp' || process.env.TARO_APP_API_MODE !== 'cloud') return
  if (typeof wx === 'undefined' || !wx.cloud || typeof wx.cloud.init !== 'function') return
  const env = (process.env.TARO_APP_CLOUD_ENV || '').trim()
  wx.cloud.init({
    env: env || undefined,
    traceUser: true,
  })
  cloudInited = true
}

export function bindWeappUpdateManager(): void {
  if (updateWatcherBound) return
  if (process.env.TARO_ENV !== 'weapp') return
  if (typeof Taro.getUpdateManager !== 'function') return
  updateWatcherBound = true
  try {
    const manager = Taro.getUpdateManager()
    manager.onUpdateReady(() => {
      Taro.showModal({
        title: '发现新版本',
        content: '新版本已下载完成，重启小程序以立即生效。',
        confirmText: '立即更新',
        cancelText: '稍后',
        success(res) {
          if (res.confirm) {
            manager.applyUpdate()
          }
        },
      })
    })
  } catch (_) {
    // Ignore in environments where getUpdateManager is unsupported
  }
}
