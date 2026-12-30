import { useEffect, useState } from 'react'
import { cloud } from '../../lib/cloudClient'
import { Modal } from '../common/Modal'

interface LoginModalProps {
  /** 触发登录的原因提示（例如「创建场次需要先登录」） */
  reason: string | null
  onClose: () => void
  /** 验证码登录成功后通知父组件（一键登录会整页跳转，不需要这个回调） */
  onSignedIn: () => void
  signInWithWorkBuddy: () => Promise<void>
}

interface PendingEmailChallenge {
  email: string
  verificationId: string
  isExistingUser: boolean
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

/**
 * 云服务登录弹窗（免密）。
 *
 * 为什么需要登录：云数据库的安全策略只允许已登录的请求写入数据，
 * 未登录时页面仍可正常查看所有日程。登录方式有两种：
 *  1. WorkBuddy 账号一键登录（同标签页跳转授权，无密码）；
 *  2. 邮箱验证码登录（输入邮箱 → 收验证码 → 验证即登录，新用户自动注册）。
 * 登录只解决「写入权限」，群友身份仍然是右上角选择的昵称。
 */
export function LoginModal({ reason, onClose, onSignedIn, signInWithWorkBuddy }: LoginModalProps) {
  const [oauthBusy, setOauthBusy] = useState(false)
  const [email, setEmail] = useState('')
  const [code, setCode] = useState('')
  const [pendingChallenge, setPendingChallenge] = useState<PendingEmailChallenge | null>(null)
  const [countdown, setCountdown] = useState(0)
  const [sending, setSending] = useState(false)
  const [verifying, setVerifying] = useState(false)
  const [errorMessage, setErrorMessage] = useState('')
  const [infoMessage, setInfoMessage] = useState('')

  // 重新获取验证码的 60 秒倒计时（只限制发送按钮，不影响提交验证）
  useEffect(() => {
    if (countdown <= 0) return
    const timer = window.setTimeout(() => setCountdown((value) => value - 1), 1000)
    return () => window.clearTimeout(timer)
  }, [countdown])

  async function handleWorkBuddyLogin() {
    setErrorMessage('')
    setOauthBusy(true)
    try {
      await signInWithWorkBuddy()
      // 成功时页面会跳转到授权页，这里不需要恢复按钮状态
    } catch (error) {
      setOauthBusy(false)
      setErrorMessage(error instanceof Error ? `一键登录发起失败：${error.message}` : '一键登录发起失败，请稍后重试')
    }
  }

  async function handleSendCode() {
    const trimmedEmail = email.trim()
    if (!EMAIL_PATTERN.test(trimmedEmail)) {
      setErrorMessage('请输入正确的邮箱地址')
      return
    }

    setSending(true)
    setErrorMessage('')
    setInfoMessage('')
    try {
      const { data, error } = await cloud.auth.sendOtp({ email: trimmedEmail })
      if (error) {
        setErrorMessage(`验证码发送失败：${error.message}`)
        return
      }
      if (!data) {
        setErrorMessage('验证码发送失败，请稍后重试')
        return
      }
      // 保存本次发码凭据：验证码必须与同一个邮箱、同一个 verificationId 一起提交
      setPendingChallenge({
        email: trimmedEmail,
        verificationId: data.verificationId,
        isExistingUser: data.isExistingUser,
      })
      setCountdown(60)
      setInfoMessage('验证码已发送，请查收邮箱（没收到可以看看垃圾邮件箱）。')
    } catch (error) {
      setErrorMessage(error instanceof Error ? `验证码发送失败：${error.message}` : '验证码发送失败，请稍后重试')
    } finally {
      setSending(false)
    }
  }

  async function handleVerify() {
    const trimmedEmail = email.trim()
    const trimmedCode = code.trim()

    if (!pendingChallenge) {
      setErrorMessage('请先点击「获取验证码」')
      return
    }
    if (trimmedEmail !== pendingChallenge.email) {
      setErrorMessage('邮箱已修改，请为新的邮箱重新获取验证码')
      setPendingChallenge(null)
      setCountdown(0)
      return
    }
    if (!trimmedCode) {
      setErrorMessage('请输入邮箱里收到的验证码')
      return
    }

    setVerifying(true)
    setErrorMessage('')
    try {
      // 验证码失败时保留 pendingChallenge，方便直接重试，不需要重新发码
      const { data, error } = await cloud.auth.verifyOtp({
        email: pendingChallenge.email,
        verificationId: pendingChallenge.verificationId,
        isExistingUser: pendingChallenge.isExistingUser,
        token: trimmedCode,
      })
      if (error) {
        setErrorMessage(`验证失败：${error.message}`)
        return
      }
      if (!data) {
        setErrorMessage('验证失败，请重新输入验证码')
        return
      }
      setPendingChallenge(null)
      onSignedIn()
    } catch (error) {
      setErrorMessage(error instanceof Error ? `验证失败：${error.message}` : '验证失败，请稍后重试')
    } finally {
      setVerifying(false)
    }
  }

  const busy = oauthBusy || sending || verifying

  return (
    <Modal
      title="登录后即可协作"
      subtitle="云端写入需要一次免密验证；登录状态保存在本机，刷新后不会丢失。"
      onClose={onClose}
      width={460}
    >
      {reason && <div className="login-reason">{reason}</div>}

      <button type="button" className="oauth-btn" onClick={handleWorkBuddyLogin} disabled={busy}>
        <span className="oauth-btn__icon" aria-hidden="true">
          剑
        </span>
        <span>{oauthBusy ? '正在前往授权页…' : '使用 WorkBuddy 账号一键登录'}</span>
      </button>

      <div className="login-divider">
        <span>或使用邮箱验证码</span>
      </div>

      <div className="login-field">
        <label htmlFor="login-email">邮箱</label>
        <div className="login-field__row">
          <input
            id="login-email"
            type="email"
            value={email}
            placeholder="name@example.com"
            autoComplete="email"
            disabled={verifying}
            onChange={(event) => setEmail(event.target.value)}
          />
          <button
            type="button"
            className="btn btn--soft"
            onClick={handleSendCode}
            disabled={sending || verifying || countdown > 0}
          >
            {sending ? '发送中…' : countdown > 0 ? `${countdown}s 后重发` : pendingChallenge ? '重新获取' : '获取验证码'}
          </button>
        </div>
      </div>

      <div className="login-field">
        <label htmlFor="login-code">验证码</label>
        <input
          id="login-code"
          type="text"
          inputMode="numeric"
          value={code}
          placeholder="请输入邮箱收到的验证码"
          autoComplete="one-time-code"
          maxLength={6}
          disabled={verifying}
          onChange={(event) => setCode(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') void handleVerify()
          }}
        />
      </div>

      {infoMessage && <p className="form-hint form-hint--info">{infoMessage}</p>}
      {errorMessage && (
        <p className="form-hint form-hint--error" role="alert">
          {errorMessage}
        </p>
      )}

      <button type="button" className="btn btn--primary btn--block" onClick={handleVerify} disabled={busy}>
        {verifying ? '正在验证…' : '验证并登录'}
      </button>

      <p className="login-footnote">登录只用于获得云端写入权限；群友身份仍以右上角选择的昵称为准。</p>
    </Modal>
  )
}
