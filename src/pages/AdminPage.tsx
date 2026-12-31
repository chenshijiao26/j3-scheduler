import { useCallback, useEffect, useState } from 'react'
import { ConfirmDialog } from '../components/common/ConfirmDialog'
import {
  deleteAdminUser,
  forceLogoutUser,
  listAdminUsers,
  resetUserPassword,
  setUserActive,
  setUserRole,
} from '../services/adminService'
import type { AdminUser, AuthUser } from '../types/models'

interface AdminPageProps {
  currentUser: AuthUser
  onNotify: (message: string) => void
}

type AdminSection = 'users' | 'identities' | 'sessions' | 'skills' | 'audit'

type PendingAction =
  | { type: 'delete'; user: AdminUser }
  | { type: 'resetPassword'; user: AdminUser }
  | { type: 'forceLogout'; user: AdminUser }
  | null

const SECTIONS: Array<{ key: AdminSection; label: string; stage: string }> = [
  { key: 'users', label: '用户管理', stage: '' },
  { key: 'identities', label: '身份管理', stage: '阶段 2 开放' },
  { key: 'sessions', label: '排班管理', stage: '阶段 3 开放' },
  { key: 'skills', label: '心法图鉴维护', stage: '阶段 3 开放' },
  { key: 'audit', label: '审计日志', stage: '阶段 4 开放' },
]

const ROLE_LABELS: Record<AdminUser['role'], string> = {
  user: '普通用户',
  admin: '管理员',
  super_admin: '超级管理员',
}

function formatTime(value: string | null) {
  if (!value) return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return date.toLocaleString('zh-CN', { hour12: false })
}

/**
 * 管理后台（V2 阶段 1 先落地用户管理，其余分区按阶段开放）。
 * 页面入口仅管理员可见，且后端每个 /api/admin/* 接口都会再次校验角色。
 */
export function AdminPage({ currentUser, onNotify }: AdminPageProps) {
  const [section, setSection] = useState<AdminSection>('users')
  const [users, setUsers] = useState<AdminUser[]>([])
  const [search, setSearch] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [pending, setPending] = useState<PendingAction>(null)

  const isSuperAdmin = currentUser.role === 'super_admin'

  const loadUsers = useCallback(async (keyword: string) => {
    setLoading(true)
    setError('')
    try {
      const result = await listAdminUsers(keyword)
      setUsers(result.users)
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : '加载用户列表失败')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void loadUsers(search)
  }, [loadUsers, search])

  async function runAction(action: () => Promise<unknown>, successText: string) {
    setBusy(true)
    try {
      await action()
      onNotify(successText)
      await loadUsers(search)
    } catch (caught) {
      onNotify(caught instanceof Error ? caught.message : '操作失败，请稍后重试')
    } finally {
      setBusy(false)
      setPending(null)
    }
  }

  async function handleConfirmPending() {
    if (!pending) return
    if (pending.type === 'delete') {
      await runAction(() => deleteAdminUser(pending.user.id), `已删除用户「${pending.user.username}」`)
    } else if (pending.type === 'resetPassword') {
      await runAction(
        () => resetUserPassword(pending.user.id),
        `已重置「${pending.user.username}」的密码为 ${'7448'}${'0336'}，已失效其全部会话，用户下次登录需修改密码`,
      )
    } else if (pending.type === 'forceLogout') {
      const result = await forceLogoutUser(pending.user.id)
      onNotify(`已强制「${pending.user.username}」下线，失效 ${result.revoked} 个会话`)
      setPending(null)
      await loadUsers(search)
    }
  }

  return (
    <div className="admin-page">
      <div className="schedule-head">
        <div>
          <h2 className="schedule-head__title">管理后台</h2>
          <p className="schedule-head__desc">维护全站账号与数据，所有操作均记录审计日志</p>
        </div>
      </div>

      <div className="admin-subnav" role="tablist" aria-label="管理后台分区">
        {SECTIONS.map((item) => (
          <button
            key={item.key}
            type="button"
            role="tab"
            aria-selected={section === item.key}
            className={`admin-subnav__item ${section === item.key ? 'is-active' : ''}`}
            onClick={() => setSection(item.key)}
          >
            {item.label}
            {item.stage && <span className="admin-subnav__stage">{item.stage}</span>}
          </button>
        ))}
      </div>

      {section !== 'users' && (
        <div className="empty-panel">
          <h3>{SECTIONS.find((item) => item.key === section)?.label}</h3>
          <p>该分区将在 {SECTIONS.find((item) => item.key === section)?.stage} 随对应阶段一起交付。</p>
        </div>
      )}

      {section === 'users' && (
        <div className="admin-panel">
          <div className="admin-panel__toolbar">
            <input
              type="search"
              className="admin-search"
              placeholder="搜索用户名…"
              aria-label="搜索用户名"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
            <span className="admin-panel__count">共 {users.length} 位用户</span>
            <button type="button" className="btn btn--soft btn--sm" onClick={() => void loadUsers(search)}>
              刷新
            </button>
          </div>

          {error && <p className="form-hint form-hint--error" role="alert">{error}</p>}

          {loading ? (
            <div className="admin-loading">正在加载用户列表…</div>
          ) : (
            <div className="admin-table-wrap">
              <table className="admin-table">
                <thead>
                  <tr>
                    <th>用户名</th>
                    <th>角色</th>
                    <th>状态</th>
                    <th>有效会话</th>
                    <th>最近登录</th>
                    <th>操作</th>
                  </tr>
                </thead>
                <tbody>
                  {users.map((user) => {
                    const isSelf = user.id === currentUser.id
                    return (
                      <tr key={user.id}>
                        <td>
                          <strong>{user.username}</strong>
                          {isSelf && <span className="admin-tag admin-tag--self">自己</span>}
                          {user.mustChangePassword && <span className="admin-tag admin-tag--warn">待改密</span>}
                        </td>
                        <td>
                          <span className={`role-badge role-badge--${user.role}`}>{ROLE_LABELS[user.role]}</span>
                        </td>
                        <td>
                          <span className={`status-pill ${user.isActive ? 'status-pill--ok' : 'status-pill--off'}`}>
                            {user.isActive ? '启用' : '已禁用'}
                          </span>
                        </td>
                        <td>{user.activeSessions}</td>
                        <td className="admin-table__time">{formatTime(user.lastLoginAt)}</td>
                        <td>
                          <div className="admin-actions">
                            <button
                              type="button"
                              className="btn btn--soft btn--sm"
                              disabled={busy || isSelf}
                              onClick={() =>
                                void runAction(
                                  () => setUserActive(user.id, !user.isActive),
                                  `${user.isActive ? '已禁用' : '已启用'}用户「${user.username}」`,
                                )
                              }
                            >
                              {user.isActive ? '禁用' : '启用'}
                            </button>
                            <button
                              type="button"
                              className="btn btn--soft btn--sm"
                              disabled={busy}
                              onClick={() => setPending({ type: 'resetPassword', user })}
                            >
                              重置密码
                            </button>
                            {isSuperAdmin && (
                              <button
                                type="button"
                                className="btn btn--soft btn--sm"
                                disabled={busy}
                                onClick={() =>
                                  void runAction(
                                    () => setUserRole(user.id, user.role === 'user' ? 'admin' : 'user'),
                                    `已将「${user.username}」${user.role === 'user' ? '设为管理员' : '取消管理员'}`,
                                  )
                                }
                              >
                                {user.role === 'user' ? '设为管理员' : '取消管理员'}
                              </button>
                            )}
                            <button
                              type="button"
                              className="btn btn--ghost btn--sm"
                              disabled={busy || user.activeSessions === 0}
                              onClick={() => setPending({ type: 'forceLogout', user })}
                            >
                              强制下线
                            </button>
                            <button
                              type="button"
                              className="btn btn--ghost btn--sm btn--danger-text"
                              disabled={busy || isSelf}
                              onClick={() => setPending({ type: 'delete', user })}
                            >
                              删除
                            </button>
                          </div>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}

          <p className="admin-panel__hint">
            安全边界：不能删除自己；系统始终保留至少一个管理员；仅超级管理员可设置 / 取消管理员；重置密码与禁用账号会立即失效其全部会话。
          </p>
        </div>
      )}

      {pending?.type === 'delete' && (
        <ConfirmDialog
          title="删除用户"
          confirmText="确认删除"
          danger
          busy={busy}
          onCancel={() => !busy && setPending(null)}
          onConfirm={handleConfirmPending}
        >
          <p className="confirm-dialog__lead">
            确定要删除用户「<strong>{pending.user.username}</strong>」吗？
          </p>
          <ul className="confirm-dialog__list">
            <li>该账号的登录会话会全部失效，无法再登录；</li>
            <li>其历史场次与名册资料作为共享数据仍会保留；</li>
            <li>不能删除自己，也不能删除最后一个管理员。</li>
          </ul>
        </ConfirmDialog>
      )}

      {pending?.type === 'resetPassword' && (
        <ConfirmDialog
          title="重置密码"
          confirmText="确认重置"
          danger
          busy={busy}
          onCancel={() => !busy && setPending(null)}
          onConfirm={handleConfirmPending}
        >
          <p className="confirm-dialog__lead">
            确定要把「<strong>{pending.user.username}</strong>」的密码重置为初始密码 <code>{'7448'}{'0336'}</code> 吗？
          </p>
          <ul className="confirm-dialog__list">
            <li>该用户现有登录会话会立即全部失效；</li>
            <li>下次登录会强制要求修改密码；</li>
            <li>本次操作会记入审计日志。</li>
          </ul>
        </ConfirmDialog>
      )}

      {pending?.type === 'forceLogout' && (
        <ConfirmDialog
          title="强制下线"
          confirmText="确认下线"
          danger
          busy={busy}
          onCancel={() => !busy && setPending(null)}
          onConfirm={handleConfirmPending}
        >
          <p className="confirm-dialog__lead">
            确定要让「<strong>{pending.user.username}</strong>」的全部会话立即失效吗？
          </p>
          <p className="confirm-dialog__hint">用户下次打开页面时会回到登录墙，需要用密码重新登录。</p>
        </ConfirmDialog>
      )}
    </div>
  )
}
