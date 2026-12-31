import { useState } from 'react'
import type { AuthUser } from '../types/models'

interface LoginPageProps {
  onLogin: (username: string, password: string) => Promise<AuthUser>
  onRegister: (username: string, password: string) => Promise<AuthUser>
}

const FEATURES = [
  { title: '群友接打日程', desc: '支持 22PVP、33PVP、扬刀大会、55PVP、绝境战场、10 人与 25 人副本等玩法，可按需自定义实际队伍人数，空位报名并绑定心法，改动实时同步。' },
  { title: '我的身份与身份名册', desc: '一个账号可拥有多个游戏身份，每个身份绑定自己的心法；同一身份一场约战只能上场一次（同一账号不同心法也不能同时组队）。' },
  { title: '心法图鉴', desc: '按门派与颜色快速识别心法，统计拥有该心法的身份数与约战出场次数。' },
  { title: '账号与管理后台', desc: '自建账号登录，管理员可维护用户、身份、排班与心法图鉴并查看审计日志。' },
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
              <p className="brand__subtitle">多玩法开团·群友实时协作</p>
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
              <li>在「我的身份」创建角色并绑定心法，在「身份名册」「心法图鉴」查看全站资料，管理员可在「管理后台」维护全站数据。</li>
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
