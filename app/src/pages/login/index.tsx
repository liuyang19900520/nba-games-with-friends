// Unified Login Intermediate Page.
// Shows exact trigger reason & return destination, supports platform-native auth + Email/Password,
// and always allows Cancel while preserving drafts and previous screen state.
import { View, Text, Input } from '@tarojs/components'
import Taro from '@tarojs/taro'
import { useEffect, useState } from 'react'
import { useLang } from '../../lib/i18n'
import {
  IS_WEAPP, isCapacitorIOS, startGoogleOAuth, signInWithWeChat, signInWithApple,
  signInWithEmail, signUpWithEmail,
} from '../../lib/supabaseAuth'
import { peekReturnIntent, consumeReturnIntent, safeBack } from '../../lib/intent'

export default function LoginPage() {
  const lang = useLang()
  const zh = lang === 'zh'
  const [intent] = useState(() => peekReturnIntent())
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [isSignUp, setIsSignUp] = useState(false)
  const [busy, setBusy] = useState(false)
  const [errMsg, setErrMsg] = useState('')

  const isIOS = isCapacitorIOS()

  useEffect(() => {
    Taro.setNavigationBarTitle({ title: zh ? '登录 MVB&Kings' : 'Sign in' }).catch(() => {})
  }, [zh])

  const finishSuccess = () => {
    const consumed = consumeReturnIntent()
    if (consumed?.returnUrl) {
      Taro.redirectTo({ url: consumed.returnUrl })
    } else {
      safeBack('/pages/lineup/index')
    }
  }

  const handleWeChat = async () => {
    if (busy) return
    setBusy(true)
    setErrMsg('')
    try {
      const res = await signInWithWeChat()
      if (res.session) {
        Taro.showToast({ title: zh ? '微信登录成功' : 'Signed in', icon: 'success' })
        finishSuccess()
      } else if (res.error) {
        setErrMsg(res.error)
      }
    } finally {
      setBusy(false)
    }
  }

  const handleApple = async () => {
    if (busy) return
    setBusy(true)
    setErrMsg('')
    try {
      const res = await signInWithApple()
      if (res.session) {
        Taro.showToast({ title: zh ? 'Apple 登录成功' : 'Signed in', icon: 'success' })
        finishSuccess()
      } else if (res.error) {
        setErrMsg(res.error)
      }
      // If user canceled Apple Sign-In (res.session undefined & no error), stay or let user cancel cleanly
    } finally {
      setBusy(false)
    }
  }

  const handleEmailSubmit = async () => {
    if (busy) return
    if (!email.trim() || password.length < 6) {
      setErrMsg(zh ? '请输入有效邮箱和至少 6 位密码' : 'Enter a valid email and 6+ char password')
      return
    }
    setBusy(true)
    setErrMsg('')
    try {
      if (isSignUp) {
        const res = await signUpWithEmail(email, password)
        if (res.session) {
          Taro.showToast({ title: zh ? '注册并登录成功' : 'Signed up', icon: 'success' })
          finishSuccess()
        } else if (res.needConfirm) {
          Taro.showModal({
            title: zh ? '请验证邮箱' : 'Verify Email',
            content: zh ? '验证邮件已发送，请点击邮件链接后再返回登录。' : 'Check your inbox to confirm your email.',
            showCancel: false,
          })
        } else if (res.error) {
          setErrMsg(res.error)
        }
      } else {
        const res = await signInWithEmail(email, password)
        if (res.session) {
          Taro.showToast({ title: zh ? '登录成功' : 'Signed in', icon: 'success' })
          finishSuccess()
        } else if (res.error) {
          setErrMsg(res.error)
        }
      }
    } finally {
      setBusy(false)
    }
  }

  return (
    <View className='page'>
      <View className='sub-nav'>
        <View className='sub-back' onClick={() => safeBack(intent?.returnUrl || '/pages/lineup/index')}>
          <Text>{zh ? '取消' : 'Cancel'}</Text>
        </View>
        <Text className='sub-title' style={{ textAlign: 'center' }}>{zh ? '登录账号' : 'Sign In'}</Text>
        <View style={{ width: '44px' }} />
      </View>

      <View style={{ padding: '20px 16px' }}>
        <View style={{ marginBottom: '18px' }}>
          <Text className='bold' style={{ fontSize: '22px', color: '#fff', display: 'block' }}>MVB&Kings</Text>
          <Text className='dim' style={{ fontSize: '14px', display: 'block', marginTop: '6px', lineHeight: 1.5 }}>
            {intent
              ? (zh ? intent.reasonZh : intent.reasonEn)
              : (zh ? '登录后可锁阵参赛、加入好友房、保存个人战绩与好友列表。' : 'Sign in to lock lineups, join friend rooms, and save your history.')}
          </Text>
        </View>

        {/* Platform-Primary Auth */}
        <View style={{ display: 'flex', flexDirection: 'column', gap: '10px', marginBottom: '18px' }}>
          {IS_WEAPP ? (
            <View className='btn lg wechat' style={{ width: '100%' }} onClick={handleWeChat}>
              <Text>{busy ? '...' : (zh ? '微信一键登录' : 'Sign in with WeChat')}</Text>
            </View>
          ) : isIOS ? (
            <View className='btn lg primary' style={{ width: '100%', background: '#000', color: '#fff', border: '1px solid #334155' }} onClick={handleApple}>
              <Text>{busy ? '...' : (zh ? '通过 Apple 登录' : 'Sign in with Apple')}</Text>
            </View>
          ) : (
            <View className='btn lg primary' style={{ width: '100%' }} onClick={() => startGoogleOAuth()}>
              <Text>{zh ? 'Google 账号登录' : 'Continue with Google'}</Text>
            </View>
          )}
        </View>

        {/* Email & Password Card */}
        <View className='card' style={{ padding: '16px' }}>
          <Text className='bold' style={{ fontSize: '14px', color: '#fff', display: 'block', marginBottom: '12px' }}>
            {zh ? (isSignUp ? '邮箱注册新账号' : '邮箱密码登录') : (isSignUp ? 'Sign up with Email' : 'Sign in with Email')}
          </Text>
          <View style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
            <Input
              style={{ height: '44px', padding: '0 12px', borderRadius: '10px', background: '#090D16', border: '1px solid rgba(255,255,255,0.1)', color: '#fff', fontSize: '14px', boxSizing: 'border-box' }}
              placeholder={zh ? '邮箱地址' : 'Email address'}
              value={email}
              onInput={(e) => setEmail(e.detail.value)}
            />
            <Input
              style={{ height: '44px', padding: '0 12px', borderRadius: '10px', background: '#090D16', border: '1px solid rgba(255,255,255,0.1)', color: '#fff', fontSize: '14px', boxSizing: 'border-box' }}
              password
              placeholder={zh ? '密码（至少 6 位）' : 'Password (6+ chars)'}
              value={password}
              onInput={(e) => setPassword(e.detail.value)}
            />
            {errMsg ? <Text className='err small' style={{ textAlign: 'left' }}>{errMsg}</Text> : null}
            <View className={'btn lg secondary' + (busy ? ' disabled' : '')} style={{ width: '100%' }} onClick={handleEmailSubmit}>
              <Text>{busy ? (zh ? '提交中…' : 'Signing in…') : (isSignUp ? (zh ? '注册并登录' : 'Create account') : (zh ? '邮箱登录' : 'Sign in'))}</Text>
            </View>
            <Text
              className='blue small'
              style={{ textAlign: 'center', padding: '4px 0', cursor: 'pointer' }}
              onClick={() => { setIsSignUp((v) => !v); setErrMsg('') }}
            >
              {isSignUp
                ? (zh ? '已有邮箱账号？切换登录' : 'Already have an account? Sign in')
                : (zh ? '没有账号？用邮箱注册' : 'Need an account? Sign up')}
            </Text>
          </View>
        </View>

        <Text className='dim small' style={{ display: 'block', textAlign: 'center', marginTop: '14px' }}>
          {zh ? '取消登录不会丢失你已选的本地草稿。' : 'Canceling will keep your local draft intact.'}
        </Text>
      </View>
    </View>
  )
}
