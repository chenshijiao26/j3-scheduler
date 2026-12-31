import { useState } from 'react'
import type { AuthUser } from '../types/models'

interface LoginPageProps {
  onLogin: (username: string, password: string) => Promise<AuthUser>
  onRegister: (username: string, password: string) => Promise<AuthUser>
}

const FEATURES = [
  { title: '群友接打日程', desc: '按周查看约战、创建场次、空位报名与绑定心法，改动实时同步给所有群友。' },
  { title: '队友名册与档案', desc: '维护游戏角色与擅长心法，点开档案可查看全部安排并一键复制发群。' },
  { title: '心法图鉴', desc: '按门派与颜色快速识别心法，统计擅长人数与约战出场次数。' },
  { title: '账号与管理后台', desc: '自建账号登录，管理员可维护用户、身份、排班并查看审计日志。' },
]

/**
 * 登录墙（V2 阶段 1）：
 * 未登录时只展示本页，不请求、不渲染任何日程 / 名册 / 心法数据；
 * 分享链接参数（如 ?sharecode=）不参与鉴权，登录成功后直接进入原目标地址。
 */
export function LoginPage({ onLogin, onRegister }: LoginPageProps) {
  const [mode, setMode] = useState<'login' | 'register'>('login')
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault()
    setError('')
    const trimmed = username.trim()
    if (!trimmed || !password) {
      setError('请输入用户名和密码')
      return
    }
    if (mode === 'register') {
      if (password.length < 6) {
        setError('密码至少需要 6 位')
        return
      }
      if (password !== confirmPassword) {
        setError('两次输入的密码不一致')
        return
      }
    }

    setBusy(true)
    try {
      if (mode === 'login') await onLogin(trimmed, password)
      else await onRegister(trimmed, password)
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : '操作失败，请稍后重试')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="auth-wall">
      <div className="auth-wall__card">
        <section className="auth-wall__intro">
          <div className="brand brand--auth">
            <span className="brand__logo" aria-hidden="true">剑</span>
            <div className="brand__text">
              <h1 className="brand__title">剑三竞技场·群友接打日程</h1>
              <p className="brand__subtitle">三人成队·群友实时协作</p>
            </div>
          </div>

          <h2 className="auth-wall__heading">和群友一起把每场约战排明白</h2>
          <p className="auth-wall__lead">
            本站点为群内约战排班工具，需使用账号登录后查看日程、名册与心法图鉴。
          </p>

          <div className="auth-wall__features">
            {FEATURES.map((item) => (
              <div className="auth-wall__feature" key={item.title}>
                <span className="auth-wall__feature-dot" aria-hidden="true" />
                <div>
                  <strong>{item.title}</strong>
                  <p>{item.desc}</p>
                </div>
              </div>
            ))}
          </div>

          <div className="auth-wall__usage">
            <strong>使用说明</strong>
            <ol>
              <li>注册自己的用户名和密码，或联系管理员获取账号；</li>
              <li>登录后进入「群友接打日程」，发起约战或点击空席位报名；</li>
              <li>在「队友名册」维护角色与擅长心法，管理员可在「管理后台」维护全站数据。</li>
            </ol>
          </div>
        </section>

        <section className="auth-wall__panel">
          <div className="auth-tabs" role="tablist" aria-label="登录或注册">
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'login'}
              className={`auth-tabs__item ${mode === 'login' ? 'is-active' : ''}`}
              onClick={() => {
                setMode('login')
                setError('')
              }}
            >
              登录
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'register'}
              className={`auth-tabs__item ${mode === 'register' ? 'is-active' : ''}`}
              onClick={() => {
                setMode('register')
                setError('')
              }}
            >
              注册账号
            </button>
          </div>

          <h3 className="auth-wall__form-title">{mode === 'login' ? '欢迎回来' : '创建群友账号'}</h3>
          <p className="auth-wall__form-desc">
            {mode === 'login' ? '输入用户名和密码以进入排班面板' : '注册后默认为普通用户，密码会加密保存'}
          </p>

          <form onSubmit={handleSubmit} className="auth-form">
            <div className="form-field">
              <label className="form-field__label" htmlFor="auth-username">用户名</label>
              <input
                id="auth-username"
                type="text"
                autoComplete="username"
                maxLength={24}
                placeholder="2~24 位中文、字母或数字"
                value={username}
                disabled={busy}
                onChange={(event) => setUsername(event.target.value)}
              />
            </div>

            <div className="form-field">
              <label className="form-field__label" htmlFor="auth-password">密码</label>
              <input
                id="auth-password"
                type="password"
                autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                placeholder={mode === 'register' ? '至少 6 位' : '请输入密码'}
                value={password}
                disabled={busy}
                onChange={(event) => setPassword(event.target.value)}
              />
            </div>

            {mode === 'register' && (
              <div className="form-field">
                <label className="form-field__label" htmlFor="auth-confirm">确认密码</label>
                <input
                  id="auth-confirm"
                  type="password"
                  autoComplete="new-password"
                  placeholder="再次输入密码"
                  value={confirmPassword}
                  disabled={busy}
                  onChange={(event) => setConfirmPassword(event.target.value)}
                />
              </div>
            )}

            {error && (
              <p className="form-hint form-hint--error" role="alert">
                {error}
              </p>
            )}

            <button type="submit" className="btn btn--primary btn--block" disabled={busy}>
              {busy ? '请稍候…' : mode === 'login' ? '登录' : '注册并登录'}
            </button>
          </form>

          <div className="auth-wall__forgot">
            <strong>忘记密码？</strong>
            <p>请联系管理员重置，重置后的默认密码为 <code>{'7448'}{'0336'}</code>；首次登录或重置后请尽快修改密码。</p>
          </div>
        </section>
      </div>
    </div>
  )
}
