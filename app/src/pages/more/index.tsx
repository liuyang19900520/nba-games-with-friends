import { View, Text, Input, Switch } from '@tarojs/components'
import Taro from '@tarojs/taro'
import { useState } from 'react'
import { t, setLang } from '../../lib/i18n'
import { useTabPage } from '../../lib/hooks'
import BottomNav from '../../components/BottomNav'
import './index.less'

const PROFILE_KEY = 'user:profile:v2'

function readProfile() {
  try {
    return Taro.getStorageSync(PROFILE_KEY) || { nickname: 'NBA 球迷', notifyTipoff: true }
  } catch (_) {
    return { nickname: 'NBA 球迷', notifyTipoff: true }
  }
}

export default function Profile() {
  const lang = useTabPage('more')
  const zh = lang === 'zh'
  const [profile, setProfile] = useState(() => readProfile())
  const [editing, setEditing] = useState(false)
  const [nameDraft, setNameDraft] = useState(profile.nickname)

  const saveName = () => {
    const next = { ...profile, nickname: nameDraft.trim() || (zh ? 'NBA 球迷' : 'NBA Fan') }
    setProfile(next)
    setEditing(false)
    try { Taro.setStorageSync(PROFILE_KEY, next) } catch (_) {}
  }

  const toggleNotify = (val: boolean) => {
    const next = { ...profile, notifyTipoff: val }
    setProfile(next)
    try { Taro.setStorageSync(PROFILE_KEY, next) } catch (_) {}
  }

  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'Local'

  return (
    <View className='page'>
      {/* Personal Account Card */}
      <View className='pr-hero card'>
        <View className='row' style={{ justifyContent: 'space-between', alignItems: 'center' }}>
          <View className='row' style={{ gap: '12px' }}>
            <View className='pr-avatar'><Text>👤</Text></View>
            <View>
              {editing ? (
                <View className='row' style={{ gap: '6px' }}>
                  <Input
                    className='pr-input'
                    value={nameDraft}
                    onInput={(e) => setNameDraft(e.detail.value)}
                    placeholder={zh ? '输入昵称' : 'Nickname'}
                  />
                  <View className='btn sm' onClick={saveName}><Text>{zh ? '保存' : 'Save'}</Text></View>
                </View>
              ) : (
                <View className='row' style={{ gap: '6px' }} onClick={() => { setNameDraft(profile.nickname); setEditing(true) }}>
                  <Text className='bold' style={{ fontSize: '16px', color: '#fff' }}>{profile.nickname}</Text>
                  <Text className='blue small'>✎</Text>
                </View>
              )}
              <Text className='dim small' style={{ display: 'block', marginTop: '3px' }}>
                {zh ? '本地访客账号 · 登录后可多端同步' : 'Local guest · Sign in to sync across devices'}
              </Text>
            </View>
          </View>
        </View>
      </View>

      {/* Account Binding (for WeChat MP + iOS Sign in with Apple) */}
      <View className='pr-section card'>
        <Text className='pr-sec-t'>{zh ? '账号与登录绑定' : 'Account & Sign-in'}</Text>
        <View className='pr-row'>
          <Text className='pr-row-l'>{zh ? '微信账号' : 'WeChat'}</Text>
          <Text className='dim small'>{zh ? '待接入小程序 / 微信登录' : 'Not linked'}</Text>
        </View>
        <View className='pr-row'>
          <Text className='pr-row-l'>Apple ID</Text>
          <Text className='dim small'>{zh ? 'iOS 端可用 Sign in with Apple' : 'Available on iOS'}</Text>
        </View>
      </View>

      {/* General Preferences */}
      <View className='pr-section card'>
        <Text className='pr-sec-t'>{zh ? '通用设置' : 'Preferences'}</Text>
        <View className='pr-row' onClick={() => setLang(zh ? 'en' : 'zh')}>
          <Text className='pr-row-l'>{zh ? '界面语言' : 'Language'}</Text>
          <View className='picker'>{t('lang')}</View>
        </View>
        <View className='pr-row'>
          <Text className='pr-row-l'>{zh ? '当前时区' : 'Time Zone'}</Text>
          <Text className='dim small'>{tz}</Text>
        </View>
        <View className='pr-row'>
          <Text className='pr-row-l'>{zh ? '赛前开赛提醒' : 'Tip-off Reminders'}</Text>
          <Switch checked={Boolean(profile.notifyTipoff)} color='#6EE2F5' onChange={(e) => toggleNotify(e.detail.value)} />
        </View>
      </View>

      {/* About & Privacy */}
      <View className='pr-section card'>
        <Text className='pr-sec-t'>{zh ? '关于与隐私' : 'About & Privacy'}</Text>
        <View className='pr-row'>
          <Text className='pr-row-l'>{zh ? '版本' : 'Version'}</Text>
          <Text className='dim small'>v2</Text>
        </View>
        <View className='pr-row'>
          <Text className='pr-row-l'>{zh ? '数据模式' : 'Data Source'}</Text>
          <Text className='dim small'>{process.env.TARO_APP_API_MODE === 'mock' ? (zh ? '离线演示' : 'Mock') : (zh ? '实时接口' : 'Live API')}</Text>
        </View>
        <View className='pr-row'>
          <Text className='pr-row-l' style={{ color: '#F87171' }}>{zh ? '清除本地缓存' : 'Clear Local Cache'}</Text>
          <Text
            className='dim small'
            onClick={() => {
              Taro.clearStorageSync()
              Taro.showToast({ title: zh ? '已清除本地缓存' : 'Cache cleared', icon: 'none' })
            }}
          >
            {zh ? '执行 ›' : 'Clear ›'}
          </Text>
        </View>
      </View>

      <View className='dim foot'>{t('about')} · v2</View>
      <BottomNav active='profile' />
    </View>
  )
}
