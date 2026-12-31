import { useEffect, useRef, useState } from 'react'
import { cx, getInitial } from '../../lib/displayUtils'
import type { AuthUser } from '../../types/models'

interface AccountMenuProps {
  user: AuthUser
  onOpenAdmin: () => void
  onChangePassword: () => void
  onSignOut: () => void
}

const ROLE_LABELS: Record<AuthUser['role'], string> = {
  user: '普通用户',
  admin: '管理员',
  super_admin: '超级管理员',
}

/** 右上角账号入口：展示登录用户名与角色，提供改密、管理后台与退出登录 */
export function AccountMenu({ user, onOpenAdmin, onChangePassword, onSignOut }: AccountMenuProps) {
  const [open, setOpen] = useState(false)
  const containerRef = useRef<HTMLDivElement>(null)
  const isAdmin = user.role === 'admin' || user.role === 'super_admin'

  useEffect(() => {
    if (!open) return
    const handleMouseDown = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) setOpen(false)
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', handleMouseDown)
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('mousedown', handleMouseDown)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [open])

  return (
    <div className="identity" ref={containerRef}>
      <button
        type="button"
        className={cx('identity-trigger', open && 'is-open')}
        onClick={() => setOpen(!open)}
        aria-haspopup="dialog"
        aria-expanded={open}
      >
        <span className="avatar avatar--sm" aria-hidden="true">
          {getInitial(user.username)}
        </span>
        <span className="identity-trigger__text">
          <span className="identity-trigger__label">{ROLE_LABELS[user.role]}</span>
          <span className="identity-trigger__name">{user.username}</span>
        </span>
        <span className="identity-trigger__caret" aria-hidden="true">▾</span>
      </button>

      {open && (
        <div className="identity-popover" role="dialog" aria-label="账号菜单">
          <div className="identity-popover__head">
            <strong>{user.username}</strong>
            <p>
              {ROLE_LABELS[user.role]} · 当前业务昵称：{user.username}（V2 阶段 2 起将支持多个游戏身份）
            </p>
          </div>
          <div className="account-menu__actions">
            <button
              type="button"
              className="account-menu__action"
              onClick={() => {
                setOpen(false)
                onChangePassword()
              }}
            >
              修改密码
            </button>
            {isAdmin && (
              <button
                type="button"
                className="account-menu__action"
                onClick={() => {
                  setOpen(false)
                  onOpenAdmin()
                }}
              >
                进入管理后台
              </button>
            )}
            <button
              type="button"
              className="account-menu__action account-menu__action--danger"
              onClick={() => {
                setOpen(false)
                onSignOut()
              }}
            >
              退出登录
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
