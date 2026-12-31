import { useCallback, useEffect, useMemo, useState } from 'react'
import { AuditLogPanel } from '../components/admin/AuditLogPanel'
import { ConfirmDialog } from '../components/common/ConfirmDialog'
import { buildSkillMap, getIdentitySkills, groupSkillIdsByIdentity } from '../lib/rosterUtils'
import type { ResolvedSession } from '../lib/scheduleUtils'
import { getTeamModeName } from '../lib/teamModes'
import { getSkillSect, roleTagClass } from '../lib/skillCatalog'
import {
  deleteAdminUser,
  forceLogoutUser,
  listAdminUsers,
  resetUserPassword,
  setUserActive,
  setUserRole,
} from '../services/adminService'
import type { AdminUser, AuthUser, GameIdentity, IdentitySkill, Skill } from '../types/models'

interface AdminPageProps {
  currentUser: AuthUser
  /** 全站游戏身份与心法数据（来自 App 的全局数据，已实时同步） */
  identities: GameIdentity[]
  identitySkills: IdentitySkill[]
  skills: Skill[]
  sessions: ResolvedSession[]
  onNotify: (message: string) => void
  /** 打开编辑身份弹窗（由 App 统一管理弹窗与保存流程） */
  onEditIdentity: (identity: GameIdentity) => void
  /** 删除身份（由 App 弹出二次确认；被历史场次引用时后端会拒绝并提示归档） */
  onDeleteIdentity: (identity: GameIdentity) => void
  /** 归档 / 取消归档身份 */
  onToggleArchive: (identity: GameIdentity) => void
  /* V2 阶段 3：管理员排班管理（回调内部已完成权限校验、二次确认与写后刷新） */
  onEditSession: (session: ResolvedSession) => void
  onDeleteSession: (session: ResolvedSession) => void
  onCancelSession: (session: ResolvedSession) => void
  onRestoreSession: (session: ResolvedSession) => void
  onToggleLockSession: (session: ResolvedSession) => void
  /* V2 阶段 3：心法图鉴维护 */
  onAddSkill: () => void
  onEditSkill: (skill: Skill) => void
  onDeleteSkill: (skill: Skill) => void
}

type AdminSection = 'users' | 'identities' | 'sessions' | 'skills' | 'audit'

type PendingAction =
  | { type: 'delete'; user: AdminUser }
  | { type: 'resetPassword'; user: AdminUser }
  | { type: 'forceLogout'; user: AdminUser }
  | null

const SECTIONS: Array<{ key: AdminSection; label: string }> = [
  { key: 'users', label: '用户管理' },
  { key: 'identities', label: '身份管理' },
  { key: 'sessions', label: '排班管理' },
  { key: 'skills', label: '心法图鉴维护' },
  { key: 'audit', label: '审计日志' },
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
 * 管理后台（V2 阶段 4：用户管理 / 身份管理 / 排班管理 / 心法图鉴维护 / 审计日志）。
 * 页面入口仅管理员可见，且后端每个 /api/admin/* 与管理员可用的业务接口都会再次校验角色。
 */
export function AdminPage({
  currentUser,
  identities,
  identitySkills,
  skills,
  sessions,
  onNotify,
  onEditIdentity,
  onDeleteIdentity,
  onToggleArchive,
  onEditSession,
  onDeleteSession,
  onCancelSession,
  onRestoreSession,
  onToggleLockSession,
  onAddSkill,
  onEditSkill,
  onDeleteSkill,
}: AdminPageProps) {
  const [section, setSection] = useState<AdminSection>('users')
  const [users, setUsers] = useState<AdminUser[]>([])
  const [search, setSearch] = useState('')
  const [identitySearch, setIdentitySearch] = useState('')
  const [sessionSearch, setSessionSearch] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [pending, setPending] = useState<PendingAction>(null)

  const isSuperAdmin = currentUser.role === 'super_admin'

  // 心法统计：拥有该心法的身份数 + 该心法在席位上的出场次数（含已取消场次的席位占用）
  const skillStats = useMemo(() => {
    const ownerCounts = new Map<number, number>()
    for (const row of identitySkills) {
      ownerCounts.set(row.skill_id, (ownerCounts.get(row.skill_id) ?? 0) + 1)
    }
    const seatCounts = new Map<number, number>()
    for (const session of sessions) {
      for (const seat of session.seats) {
        if (!seat.skill) continue
        seatCounts.set(seat.skill.id, (seatCounts.get(seat.skill.id) ?? 0) + 1)
      }
    }
    return { ownerCounts, seatCounts }
  }, [identitySkills, sessions])

  // 排班管理：全站场次（含已取消），支持按创建人 / 日期 / 模式搜索
  const sessionRows = useMemo(() => {
    const keyword = sessionSearch.trim().toLowerCase()
    return sessions.filter((session) => {
      if (!keyword) return true
      return (
        session.creator_name.toLowerCase().includes(keyword) ||
        session.play_date.includes(keyword) ||
        getTeamModeName(session.mode).toLowerCase().includes(keyword) ||
        (session.note ?? '').toLowerCase().includes(keyword)
      )
    })
  }, [sessions, sessionSearch])

  // 身份管理派生数据：身份拥有的心法 + 被场次引用次数（席位占用 + 作为创建身份）
  const skillMap = useMemo(() => buildSkillMap(skills), [skills])
  const skillIdsByIdentity = useMemo(() => groupSkillIdsByIdentity(identitySkills), [identitySkills])
  const identityRows = useMemo(() => {
    const usageCount = new Map<number, number>()
    for (const session of sessions) {
      if (session.creator_identity_id != null) {
        usageCount.set(session.creator_identity_id, (usageCount.get(session.creator_identity_id) ?? 0) + 1)
      }
      for (const seat of session.seats) {
        if (seat.identity) usageCount.set(seat.identity.id, (usageCount.get(seat.identity.id) ?? 0) + 1)
      }
    }
    const keyword = identitySearch.trim().toLowerCase()
    return identities
      .filter((identity) => {
        if (!keyword) return true
        return (
          identity.nickname.toLowerCase().includes(keyword) ||
          identity.owner_username.toLowerCase().includes(keyword) ||
          (identity.server_name ?? '').toLowerCase().includes(keyword)
        )
      })
      .map((identity) => ({
        identity,
        skills: getIdentitySkills(identity.id, skillIdsByIdentity, skillMap),
        usageCount: usageCount.get(identity.id) ?? 0,
      }))
  }, [identities, identitySearch, skillIdsByIdentity, skillMap, sessions])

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
          </button>
        ))}
      </div>

      {section === 'audit' && <AuditLogPanel />}

      {section === 'sessions' && (
        <div className="admin-panel">
          <div className="admin-panel__toolbar">
            <input
              type="search"
              className="admin-search"
              placeholder="搜索创建人 / 日期 / 模式 / 备注…"
              aria-label="搜索场次"
              value={sessionSearch}
              onChange={(event) => setSessionSearch(event.target.value)}
            />
            <span className="admin-panel__count">共 {sessionRows.length} 场约战</span>
          </div>

          {sessionRows.length === 0 ? (
            <div className="admin-loading">没有匹配的场次</div>
          ) : (
            <div className="admin-table-wrap">
              <table className="admin-table">
                <thead>
                  <tr>
                    <th>日期 / 时间</th>
                    <th>组队模式</th>
                    <th>创建人</th>
                    <th>就位情况</th>
                    <th>状态 / 标注</th>
                    <th>操作</th>
                  </tr>
                </thead>
                <tbody>
                  {sessionRows.map((session) => {
                    const isCancelled = session.status === 'cancelled'
                    const isFull = session.readyCount === session.team_size
                    const isLocked = session.seats.length > 0 && session.seats.every((seat) => seat.isLocked)
                    return (
                      <tr key={session.id}>
                        <td>
                          <strong>{session.play_date}</strong>
                          <div className="admin-table__sub">
                            {session.start_time}-{session.end_time}
                          </div>
                        </td>
                        <td>
                          {getTeamModeName(session.mode)}
                          <div className="admin-table__sub">{session.team_size} 人</div>
                        </td>
                        <td>
                          {session.creator_name}
                          {session.note && <div className="admin-table__sub">备注：{session.note}</div>}
                        </td>
                        <td>
                          {isCancelled ? '—' : `${session.readyCount}/${session.team_size}`}
                          {!isCancelled && isFull && <span className="admin-tag admin-tag--ok">已满</span>}
                        </td>
                        <td>
                          <span className={`status-pill ${isCancelled ? 'status-pill--off' : 'status-pill--ok'}`}>
                            {isCancelled ? '已取消' : '进行中'}
                          </span>
                          {isLocked && <span className="admin-tag admin-tag--warn">已锁定</span>}
                          {session.admin_adjusted && (
                            <span
                              className="admin-tag admin-tag--admin"
                              title={`管理员${session.admin_adjusted_by ? ` ${session.admin_adjusted_by} ` : ''}调整过`}
                            >
                              管理员调整
                            </span>
                          )}
                        </td>
                        <td>
                          <div className="admin-actions">
                            <button
                              type="button"
                              className="btn btn--soft btn--sm"
                              onClick={() => onEditSession(session)}
                            >
                              {isCancelled ? '查看 / 调整' : '调整'}
                            </button>
                            {!isCancelled && (
                              <button
                                type="button"
                                className="btn btn--ghost btn--sm"
                                onClick={() => onToggleLockSession(session)}
                              >
                                {isLocked ? '解除锁定' : '锁定'}
                              </button>
                            )}
                            {isCancelled ? (
                              <button
                                type="button"
                                className="btn btn--ghost btn--sm"
                                onClick={() => onRestoreSession(session)}
                              >
                                恢复
                              </button>
                            ) : (
                              <button
                                type="button"
                                className="btn btn--ghost btn--sm"
                                onClick={() => onCancelSession(session)}
                              >
                                取消
                              </button>
                            )}
                            <button
                              type="button"
                              className="btn btn--ghost btn--sm btn--danger-text"
                              onClick={() => onDeleteSession(session)}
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
            管理员可查看全站场次并强制编辑 / 调整 / 取消 / 恢复 / 锁定 / 删除任意场次；对非自己创建的场次操作时，场次会自动标注「管理员调整」并记入审计日志，原创建身份保持不变。
          </p>
        </div>
      )}

      {section === 'skills' && (
        <div className="admin-panel">
          <div className="admin-panel__toolbar">
            <span className="admin-panel__count">共 {skills.length} 个心法</span>
            <button type="button" className="btn btn--soft btn--sm" onClick={onAddSkill}>
              ＋ 新增心法
            </button>
          </div>

          {skills.length === 0 ? (
            <div className="admin-loading">图鉴里还没有心法</div>
          ) : (
            <div className="admin-table-wrap">
              <table className="admin-table">
                <thead>
                  <tr>
                    <th>心法</th>
                    <th>门派 / 流派</th>
                    <th>定位</th>
                    <th>说明</th>
                    <th>拥有身份</th>
                    <th>约战出场</th>
                    <th>操作</th>
                  </tr>
                </thead>
                <tbody>
                  {skills.map((skill) => (
                    <tr key={skill.id}>
                      <td>
                        <span className="skill-tag">
                          <i style={{ background: skill.color }} aria-hidden="true" />
                          {skill.name}
                        </span>
                      </td>
                      <td>{getSkillSect(skill)}</td>
                      <td>
                        {skill.role_tag ? (
                          <span className={`role-tag ${roleTagClass(skill.role_tag)}`}>{skill.role_tag}</span>
                        ) : (
                          '—'
                        )}
                      </td>
                      <td>{skill.description || '—'}</td>
                      <td>{skillStats.ownerCounts.get(skill.id) ?? 0}</td>
                      <td>{skillStats.seatCounts.get(skill.id) ?? 0}</td>
                      <td>
                        <div className="admin-actions">
                          <button type="button" className="btn btn--soft btn--sm" onClick={() => onEditSkill(skill)}>
                            编辑
                          </button>
                          <button
                            type="button"
                            className="btn btn--ghost btn--sm btn--danger-text"
                            onClick={() => onDeleteSkill(skill)}
                          >
                            删除
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <p className="admin-panel__hint">
            管理员可新增 / 编辑 / 删除心法；被身份绑定或被历史场次席位引用的心法受引用保护，不能直接删除，避免排班数据损坏。
          </p>
        </div>
      )}

      {section === 'identities' && (
        <div className="admin-panel">
          <div className="admin-panel__toolbar">
            <input
              type="search"
              className="admin-search"
              placeholder="搜索身份昵称 / 所属账号 / 区服…"
              aria-label="搜索身份"
              value={identitySearch}
              onChange={(event) => setIdentitySearch(event.target.value)}
            />
            <span className="admin-panel__count">共 {identityRows.length} 个身份</span>
          </div>

          {identityRows.length === 0 ? (
            <div className="admin-loading">没有匹配的游戏身份</div>
          ) : (
            <div className="admin-table-wrap">
              <table className="admin-table">
                <thead>
                  <tr>
                    <th>身份昵称</th>
                    <th>所属账号</th>
                    <th>绑定角色 / 账号</th>
                    <th>心法</th>
                    <th>场次引用</th>
                    <th>状态</th>
                    <th>操作</th>
                  </tr>
                </thead>
                <tbody>
                  {identityRows.map(({ identity, skills: identitySkillList, usageCount }) => (
                    <tr key={identity.id}>
                      <td>
                        <strong>{identity.nickname}</strong>
                      </td>
                      <td>{identity.owner_username}</td>
                      <td>
                        {identity.server_name || '—'}
                        {identity.game_account ? ` · 账号 ${identity.game_account}` : ''}
                      </td>
                      <td>
                        <span className="admin-skills">
                          {identitySkillList.length > 0
                            ? identitySkillList.map((skill) => (
                                <span className="skill-tag" key={skill.id}>
                                  <i style={{ background: skill.color }} aria-hidden="true" />
                                  {skill.name}
                                </span>
                              ))
                            : '未绑定心法'}
                        </span>
                      </td>
                      <td>{usageCount}</td>
                      <td>
                        <span className={`status-pill ${identity.is_archived ? 'status-pill--off' : 'status-pill--ok'}`}>
                          {identity.is_archived ? '已归档' : '正常'}
                        </span>
                      </td>
                      <td>
                        <div className="admin-actions">
                          <button type="button" className="btn btn--soft btn--sm" onClick={() => onEditIdentity(identity)}>
                            编辑
                          </button>
                          <button
                            type="button"
                            className="btn btn--ghost btn--sm"
                            onClick={() => onToggleArchive(identity)}
                          >
                            {identity.is_archived ? '取消归档' : '归档'}
                          </button>
                          <button
                            type="button"
                            className="btn btn--ghost btn--sm btn--danger-text"
                            onClick={() => onDeleteIdentity(identity)}
                          >
                            删除
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <p className="admin-panel__hint">
            管理员可查看 / 编辑 / 归档 / 删除任意用户的游戏身份与心法绑定；身份被历史场次引用时不能直接删除，请改用「归档」保留排班记录，避免数据损坏。
          </p>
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
