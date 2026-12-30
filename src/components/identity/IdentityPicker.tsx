import { useEffect, useRef, useState } from 'react'
import type { AuthStatus } from '../../hooks/useAuthSession'
import { cx, getInitial } from '../../lib/displayUtils'
import type { Teammate } from '../../types/models'

interface IdentityPickerProps {
  /** 浮层是否展开（由父组件控制，方便在需要时主动弹出提醒选择身份） */
  open: boolean
  onOpenChange: (open: boolean) => void
  currentNickname: string
  teammates: Teammate[]
  authStatus: AuthStatus
  /** 云服务登录账号的展示文案（昵称 / 邮箱 / 手机号） */
  authUserLabel: string | null
  onSelectNickname: (nickname: string) => void
  onRequestLogin: () => void
  onSignOut: () => void
}

const DEFAULT_AVATAR_COLOR = '#2563eb'

/**
 * 右上角「当前身份」入口。
 *
 * 对应需求：每个群友可在右上角选择或填写自己的群友昵称作为当前登录身份，
 * 刷新后记住当前选择；同时展示云服务登录状态（是否具备写入权限）。
 */
export function IdentityPicker({
  open,
  onOpenChange,
  currentNickname,
  teammates,
  authStatus,
  authUserLabel,
  onSelectNickname,
  onRequestLogin,
  onSignOut,
}: IdentityPickerProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const [customNickname, setCustomNickname] = useState('')

  // 打开浮层时：点击外部区域或按 ESC 关闭
  useEffect(() => {
    if (!open) return

    const handleMouseDown = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        onOpenChange(false)
      }
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onOpenChange(false)
    }

    document.addEventListener('mousedown', handleMouseDown)
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('mousedown', handleMouseDown)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [open, onOpenChange])

  const matchedTeammate = teammates.find((teammate) => teammate.nickname === currentNickname) ?? null
  const avatarColor = matchedTeammate?.avatar_color || DEFAULT_AVATAR_COLOR

  function handleSelect(nickname: string) {
    onSelectNickname(nickname)
    onOpenChange(false)
  }

  function handleUseCustom() {
    const nickname = customNickname.trim()
    if (!nickname) return
    setCustomNickname('')
    handleSelect(nickname)
  }

  return (
    <div className="identity" ref={containerRef}>
      <button
        type="button"
        className={cx('identity-trigger', open && 'is-open')}
        onClick={() => onOpenChange(!open)}
        aria-haspopup="dialog"
        aria-expanded={open}
      >
        <span
          className="avatar avatar--sm"
          style={{ backgroundColor: currentNickname ? avatarColor : '#cbd5e1' }}
          aria-hidden="true"
        >
          {currentNickname ? getInitial(currentNickname) : '?'}
        </span>
        <span className="identity-trigger__text">
          <span className="identity-trigger__label">当前身份</span>
          <span className="identity-trigger__name">{currentNickname || '选择群友身份'}</span>
        </span>
        <span className="identity-trigger__caret" aria-hidden="true">
          ▾
        </span>
      </button>

      {open && (
        <div className="identity-popover" role="dialog" aria-label="切换群友身份">
          <div className="identity-popover__head">
            <strong>切换群友身份</strong>
            <p>选择或填写你的群友昵称，刷新后仍会记住当前选择。</p>
          </div>

          <div className="identity-popover__list">
            {teammates.map((teammate) => {
              const active = teammate.nickname === currentNickname
              return (
                <button
                  key={teammate.id}
                  type="button"
                  className={cx('identity-option', active && 'is-active')}
                  onClick={() => handleSelect(teammate.nickname)}
                >
                  <span
                    className="avatar avatar--sm"
                    style={{ backgroundColor: teammate.avatar_color || DEFAULT_AVATAR_COLOR }}
                    aria-hidden="true"
                  >
                    {getInitial(teammate.nickname)}
                  </span>
                  <span className="identity-option__text">
                    <span className="identity-option__name">{teammate.nickname}</span>
                    {teammate.role_name && <span className="identity-option__role">{teammate.role_name}</span>}
                  </span>
                  {active && (
                    <span className="identity-option__check" aria-hidden="true">
                      ✓
                    </span>
                  )}
                </button>
              )
            })}
            {teammates.length === 0 && <p className="identity-popover__empty">名册里还没有队友，可直接在下方填写昵称。</p>}
          </div>

          <div className="identity-popover__custom">
            <input
              type="text"
              value={customNickname}
              maxLength={20}
              placeholder="其他昵称（不在名册中）"
              aria-label="填写其他群友昵称"
              onChange={(event) => setCustomNickname(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') handleUseCustom()
              }}
            />
            <button
              type="button"
              className="btn btn--soft btn--sm"
              onClick={handleUseCustom}
              disabled={!customNickname.trim()}
            >
              使用
            </button>
          </div>

          <div className="identity-popover__auth">
            {authStatus === 'initializing' && <span className="auth-state">正在检查云服务登录状态…</span>}
            {authStatus === 'authenticated' && (
              <>
                <span className="auth-state auth-state--on">
                  <i aria-hidden="true" />
                  云服务已登录{authUserLabel ? `：${authUserLabel}` : ''}
                </span>
                <button type="button" className="link-btn" onClick={onSignOut}>
                  退出登录
                </button>
              </>
            )}
            {authStatus === 'anonymous' && (
              <>
                <span className="auth-state auth-state--off">
                  <i aria-hidden="true" />
                  云服务未登录，当前仅可查看
                </span>
                <button
                  type="button"
                  className="link-btn link-btn--primary"
                  onClick={() => {
                    onOpenChange(false)
                    onRequestLogin()
                  }}
                >
                  去登录
                </button>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
