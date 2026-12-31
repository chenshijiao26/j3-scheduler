import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { listAuditLogs } from '../../services/adminService'
import type { AuditLog } from '../../types/models'

/** 每页条数（后端上限为 100） */
const PAGE_SIZE = 20

type AuditGroup = 'auth' | 'user' | 'character' | 'session' | 'skill'

const GROUP_OPTIONS: Array<{ key: '' | AuditGroup; label: string }> = [
  { key: '', label: '全部类型' },
  { key: 'auth', label: '登录与账号' },
  { key: 'user', label: '用户管理' },
  { key: 'character', label: '账号与角色' },
  { key: 'session', label: '排班管理' },
  { key: 'skill', label: '心法维护' },
]

/** 动作代码 → 中文展示名（与 server/routes/auditRoutes.mjs 的动作集合保持一致） */
const ACTION_LABELS: Record<string, string> = {
  register: '注册账号',
  login: '登录成功',
  login_failed: '登录失败',
  logout: '退出登录',
  change_password: '修改密码',
  enable_user: '启用用户',
  disable_user: '禁用用户',
  delete_user: '删除用户',
  reset_password: '重置密码',
  force_logout: '强制下线',
  change_role: '角色变更',
  create_account: '创建剑网三账号',
  update_account: '重命名剑网三账号',
  delete_account: '删除剑网三账号',
  admin_update_account: '管理员重命名账号',
  admin_delete_account: '管理员删除账号',
  create_character: '创建角色',
  update_character: '编辑角色',
  delete_character: '删除角色',
  archive_character: '归档角色',
  unarchive_character: '取消归档角色',
  admin_update_character: '管理员编辑角色',
  admin_delete_character: '管理员删除角色',
  admin_archive_character: '管理员归档角色',
  admin_unarchive_character: '管理员取消归档角色',
  create_identity: '创建身份（旧）',
  update_identity: '编辑身份（旧）',
  delete_identity: '删除身份（旧）',
  archive_identity: '归档身份（旧）',
  admin_update_identity: '管理员编辑身份（旧）',
  admin_delete_identity: '管理员删除身份（旧）',
  admin_archive_identity: '管理员归档身份（旧）',
  create_session: '新建场次',
  update_session: '编辑场次',
  delete_session: '删除场次',
  cancel_session: '取消场次',
  restore_session: '恢复场次',
  lock_session: '锁定排班',
  unlock_session: '解除锁定',
  admin_adjust_session: '管理员调整场次',
  admin_delete_session: '管理员删除场次',
  admin_cancel_session: '管理员取消场次',
  admin_restore_session: '管理员恢复场次',
  admin_lock_session: '管理员锁定排班',
  admin_unlock_session: '管理员解锁排班',
  admin_force_override: '管理员强制覆盖互斥',
  create_skill: '新增心法',
  update_skill: '编辑心法',
  delete_skill: '删除心法',
}

const TARGET_LABELS: Record<string, string> = {
  user: '用户',
  session: '场次',
  identity: '身份（旧）',
  account: '剑网三账号',
  character: '角色',
  skill: '心法',
}

/** 根据动作代码推断所属分类，用于给徽标上色（未知动作归到 other） */
function groupOfAction(action: string): 'auth' | 'user' | 'character' | 'session' | 'skill' | 'other' {
  if (['register', 'login', 'login_failed', 'logout', 'change_password'].includes(action)) return 'auth'
  if (['enable_user', 'disable_user', 'delete_user', 'reset_password', 'force_logout', 'change_role'].includes(action)) {
    return 'user'
  }
  if (action.includes('identity') || action.includes('account') || action.includes('character')) return 'character'
  if (action.includes('session') || action === 'admin_force_override') return 'session'
  if (action.includes('skill')) return 'skill'
  return 'other'
}

function formatTime(value: string) {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return date.toLocaleString('zh-CN', { hour12: false })
}

/**
 * 审计日志面板（管理后台「审计日志」分区）：
 *  - 支持按业务类型、关键词、日期范围筛选与分页；
 *  - 数据来自 GET /api/admin/audit-logs（服务端分页，仅管理员可访问）；
 *  - 每次筛选变化自动重新拉取，第一页即可看到最新记录。
 */
export function AuditLogPanel() {
  const [group, setGroup] = useState<'' | AuditGroup>('')
  const [keywordInput, setKeywordInput] = useState('')
  const [keyword, setKeyword] = useState('')
  const [fromDate, setFromDate] = useState('')
  const [toDate, setToDate] = useState('')
  const [page, setPage] = useState(1)
  const [logs, setLogs] = useState<AuditLog[]>([])
  const [total, setTotal] = useState(0)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [refreshNonce, setRefreshNonce] = useState(0)

  const totalPages = useMemo(() => Math.max(1, Math.ceil(total / PAGE_SIZE)), [total])

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setError('')

    // 日期按浏览器本地时区取整天边界，再换算为 UTC ISO 字符串传给后端比较 created_at
    const from = fromDate ? new Date(`${fromDate}T00:00:00`).toISOString() : undefined
    const to = toDate ? new Date(`${toDate}T23:59:59.999`).toISOString() : undefined
    if (from && to && from > to) {
      setLogs([])
      setTotal(0)
      setError('开始日期不能晚于结束日期')
      setLoading(false)
      return
    }

    listAuditLogs({
      group: group || undefined,
      keyword: keyword || undefined,
      from,
      to,
      limit: PAGE_SIZE,
      offset: (page - 1) * PAGE_SIZE,
    })
      .then((result) => {
        if (cancelled) return
        setLogs(result.logs)
        setTotal(result.total)
      })
      .catch((caught) => {
        if (cancelled) return
        setError(caught instanceof Error ? caught.message : '加载审计日志失败')
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })

    return () => {
      cancelled = true
    }
  }, [group, keyword, fromDate, toDate, page, refreshNonce])

  function handleSearchSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setPage(1)
    setKeyword(keywordInput.trim())
  }

  function handleReset() {
    setGroup('')
    setKeywordInput('')
    setKeyword('')
    setFromDate('')
    setToDate('')
    setPage(1)
  }

  return (
    <div className="admin-panel">
      <form className="audit-filters" onSubmit={handleSearchSubmit}>
        <select
          className="admin-search audit-filters__select"
          aria-label="筛选操作类型"
          value={group}
          onChange={(event) => {
            setGroup(event.target.value as '' | AuditGroup)
            setPage(1)
          }}
        >
          {GROUP_OPTIONS.map((item) => (
            <option key={item.key} value={item.key}>
              {item.label}
            </option>
          ))}
        </select>
        <input
          type="search"
          className="admin-search audit-filters__keyword"
          placeholder="搜索操作人 / 对象 / 内容…"
          aria-label="搜索审计日志"
          value={keywordInput}
          onChange={(event) => setKeywordInput(event.target.value)}
        />
        <label className="audit-filters__date">
          <span>开始日期</span>
          <input
            type="date"
            aria-label="开始日期"
            value={fromDate}
            onChange={(event) => {
              setFromDate(event.target.value)
              setPage(1)
            }}
          />
        </label>
        <label className="audit-filters__date">
          <span>结束日期</span>
          <input
            type="date"
            aria-label="结束日期"
            value={toDate}
            onChange={(event) => {
              setToDate(event.target.value)
              setPage(1)
            }}
          />
        </label>
        <button type="submit" className="btn btn--soft btn--sm">
          查询
        </button>
        <button type="button" className="btn btn--ghost btn--sm" onClick={handleReset}>
          重置
        </button>
        <button
          type="button"
          className="btn btn--ghost btn--sm"
          onClick={() => setRefreshNonce((value) => value + 1)}
        >
          刷新
        </button>
      </form>

      <div className="admin-panel__toolbar">
        <span className="admin-panel__count">
          共 {total} 条记录{loading ? '（加载中…）' : ''}
        </span>
      </div>

      {error && (
        <p className="form-hint form-hint--error" role="alert">
          {error}
        </p>
      )}

      {!error && !loading && logs.length === 0 ? (
        <div className="admin-loading">没有匹配的审计记录</div>
      ) : logs.length > 0 ? (
        <div className="admin-table-wrap">
          <table className="admin-table audit-table">
            <thead>
              <tr>
                <th>时间</th>
                <th>操作人</th>
                <th>操作类型</th>
                <th>对象</th>
                <th>内容</th>
              </tr>
            </thead>
            <tbody>
              {logs.map((log) => {
                const actionGroup = groupOfAction(log.action)
                return (
                  <tr key={log.id}>
                    <td className="admin-table__time">{formatTime(log.created_at)}</td>
                    <td>
                      <strong>{log.actor_name}</strong>
                      {log.actor_id == null && <div className="admin-table__sub">未登录 / 登录失败</div>}
                    </td>
                    <td>
                      <span className={`audit-badge audit-badge--${actionGroup}`}>
                        {ACTION_LABELS[log.action] || log.action}
                      </span>
                    </td>
                    <td>
                      {log.target_type
                        ? `${TARGET_LABELS[log.target_type] || log.target_type}${log.target_id ? ` #${log.target_id}` : ''}`
                        : '—'}
                    </td>
                    <td className="audit-detail">{log.detail}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      ) : loading ? (
        <div className="admin-loading">正在加载审计日志…</div>
      ) : null}

      {total > 0 && (
        <div className="admin-pagination">
          <span>
            第 {page} / {totalPages} 页
          </span>
          <button
            type="button"
            className="btn btn--ghost btn--sm"
            disabled={page <= 1 || loading}
            onClick={() => setPage((value) => Math.max(1, value - 1))}
          >
            上一页
          </button>
          <button
            type="button"
            className="btn btn--ghost btn--sm"
            disabled={page >= totalPages || loading}
            onClick={() => setPage((value) => Math.min(totalPages, value + 1))}
          >
            下一页
          </button>
        </div>
      )}

      <p className="admin-panel__hint">
        记录登录 / 注册 / 改密、用户管理（启用、禁用、重置密码、角色变更、强制下线、删除）、身份增删改归档、场次新建 /
        编辑 / 取消 / 锁定 / 删除与管理员调整、心法维护等关键操作；操作人、对象、时间与内容均落库保存，仅管理员可见。
      </p>
    </div>
  )
}
