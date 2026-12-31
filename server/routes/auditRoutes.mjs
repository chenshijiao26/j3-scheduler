/**
 * 审计日志查询 API（V2 阶段 4）：
 *   GET /api/admin/audit-logs?group=&action=&keyword=&from=&to=&limit=&offset=
 *
 * 设计要点：
 *  - 仅 admin / super_admin 可访问（server.mjs 已统一 requireAuth，这里再做角色校验）；
 *  - 按时间倒序返回，附带 total 供前端分页；
 *  - group 按业务分类筛选（见 AUDIT_ACTION_GROUPS），action 按具体动作精确筛选；
 *  - keyword 模糊匹配操作人 / 内容 / 对象 id / 动作名；
 *  - from / to 接收 ISO 时间字符串（前端把本地日期换算成 ISO 边界再传，避免时区歧义）。
 */
import { query } from '../db/database.mjs'
import { requireRole } from '../auth/session.mjs'
import { HttpError, sendJson } from '../http.mjs'

/** 剑网三账号与角色的增删改 / 归档（含管理员治理，以及 V2 阶段 2 遗留的旧身份动作名） */
const CHARACTER_AUDIT_ACTIONS = [
  // V2.1 阶段 2：剑网三账号与角色
  'create_account',
  'update_account',
  'delete_account',
  'admin_update_account',
  'admin_delete_account',
  'create_character',
  'update_character',
  'delete_character',
  'archive_character',
  'unarchive_character',
  'admin_update_character',
  'admin_delete_character',
  'admin_archive_character',
  'admin_unarchive_character',
  // 旧身份（V2 阶段 2）历史日志，保留查询兼容
  'create_identity',
  'update_identity',
  'delete_identity',
  'archive_identity',
  'admin_update_identity',
  'admin_delete_identity',
  'admin_archive_identity',
]

/** 审计动作分组：前端筛选下拉的分类与之一一对应 */
export const AUDIT_ACTION_GROUPS = {
  /** 登录 / 注册 / 改密 */
  auth: ['register', 'login', 'login_failed', 'logout', 'change_password'],
  /** 管理员对用户账号的操作 */
  user: ['enable_user', 'disable_user', 'delete_user', 'reset_password', 'force_logout', 'change_role'],
  /** 剑网三账号 / 角色管理（含管理员治理） */
  character: CHARACTER_AUDIT_ACTIONS,
  /** 旧分类名兼容：identity 与 character 指向同一组动作 */
  identity: CHARACTER_AUDIT_ACTIONS,
  /** 场次的新建 / 编辑 / 删除 / 取消恢复 / 锁定（含管理员强制调整与强制覆盖互斥） */
  session: [
    'create_session',
    'update_session',
    'delete_session',
    'cancel_session',
    'restore_session',
    'lock_session',
    'unlock_session',
    'admin_adjust_session',
    'admin_delete_session',
    'admin_cancel_session',
    'admin_restore_session',
    'admin_lock_session',
    'admin_unlock_session',
    'admin_force_override',
  ],
  /** 心法图鉴维护 */
  skill: ['create_skill', 'update_skill', 'delete_skill'],
}

const ACTION_PATTERN = /^[a-z_]{2,40}$/
const ISO_TIME_PATTERN = /^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?(Z|[+-]\d{2}:\d{2})?)?$/

export async function handleListAuditLogs(req, res) {
  requireRole(req.authUser, 'admin', 'super_admin')
  const searchParams = new URL(req.url, 'http://localhost').searchParams

  const conditions = []
  const values = []

  const group = String(searchParams.get('group') || '').trim()
  if (group) {
    const actions = AUDIT_ACTION_GROUPS[group]
    if (!actions) throw new HttpError(400, '无效的审计日志分类')
    conditions.push(`action IN (${actions.map(() => '?').join(', ')})`)
    values.push(...actions)
  }

  const action = String(searchParams.get('action') || '').trim()
  if (action) {
    if (!ACTION_PATTERN.test(action)) throw new HttpError(400, '无效的审计动作名')
    conditions.push('action = ?')
    values.push(action)
  }

  const keyword = String(searchParams.get('keyword') || '').trim()
  if (keyword) {
    const like = `%${keyword}%`
    conditions.push("(actor_name LIKE ? OR detail LIKE ? OR COALESCE(target_id, '') LIKE ? OR action LIKE ?)")
    values.push(like, like, like, like)
  }

  const from = String(searchParams.get('from') || '').trim()
  if (from) {
    if (!ISO_TIME_PATTERN.test(from)) throw new HttpError(400, '开始时间格式不正确')
    // created_at 统一存 UTC ISO 字符串，前端需传 toISOString() 后的时间以便字符串比较
    conditions.push('created_at >= ?')
    values.push(from)
  }

  const to = String(searchParams.get('to') || '').trim()
  if (to) {
    if (!ISO_TIME_PATTERN.test(to)) throw new HttpError(400, '结束时间格式不正确')
    conditions.push('created_at <= ?')
    values.push(to)
  }

  // 分页参数：默认每页 20 条，最多 100 条，避免一次返回过多数据
  const limitRaw = Number(searchParams.get('limit') || 20)
  const offsetRaw = Number(searchParams.get('offset') || 0)
  const limit = Number.isFinite(limitRaw) ? Math.min(Math.max(Math.trunc(limitRaw), 1), 100) : 20
  const offset = Number.isFinite(offsetRaw) ? Math.max(Math.trunc(offsetRaw), 0) : 0

  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : ''
  const totalRows = await query(`SELECT COUNT(*) AS n FROM audit_logs ${where}`, values)
  const total = Number(totalRows[0]?.n) || 0
  const rows = await query(
    `SELECT id, actor_id, actor_name, action, target_type, target_id, detail, created_at
     FROM audit_logs ${where}
     ORDER BY created_at DESC, id DESC
     LIMIT ? OFFSET ?`,
    [...values, limit, offset],
  )

  sendJson(res, 200, {
    logs: rows.map((row) => ({
      id: Number(row.id),
      actor_id: row.actor_id == null ? null : Number(row.actor_id),
      actor_name: row.actor_name,
      action: row.action,
      target_type: row.target_type,
      target_id: row.target_id,
      detail: row.detail,
      created_at: row.created_at,
    })),
    total,
    limit,
    offset,
  })
}
