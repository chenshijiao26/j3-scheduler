/**
 * 管理员后台 API。
 * 所有路由在 server.mjs 里先过 requireAuth，再在这里用 requireRole 校验角色。
 *
 * 安全边界（对应需求三 · 4）：
 *  - 不能删除自己；
 *  - 不能删除或降级最后一个管理员；
 *  - 只有 super_admin 可以设置 / 取消管理员；
 *  - 重置密码后用户下次登录提示修改密码，并立即失效其全部会话。
 */
import { config } from '../config.mjs'
import { query } from '../db/database.mjs'
import { hashPassword } from '../auth/password.mjs'
import { requireRole, revokeAllUserSessions } from '../auth/session.mjs'
import { writeAuditLog } from '../audit/auditLog.mjs'
import { HttpError, sendJson } from '../http.mjs'

function normalizeUser(row) {
  return {
    id: Number(row.id),
    username: row.username,
    role: row.role,
    isActive: Boolean(row.is_active),
    mustChangePassword: Boolean(row.must_change_password),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    lastLoginAt: row.last_login_at,
  }
}

async function findUserOrThrow(userId) {
  const rows = await query('SELECT * FROM users WHERE id = ?', [userId])
  if (!rows.length) throw new HttpError(404, '用户不存在')
  return rows[0]
}

/** 统计现存管理员数量（含被禁用者，确保系统始终保留至少一个不可删除的管理员） */
async function countAdmins() {
  const rows = await query("SELECT COUNT(*) AS n FROM users WHERE role IN ('admin', 'super_admin')")
  return Number(rows[0]?.n) || 0
}

function assertNotLastAdmin(target, nextRole, adminCount) {
  const isAdmin = target.role === 'admin' || target.role === 'super_admin'
  const remainsAdmin = nextRole === 'admin' || nextRole === 'super_admin'
  if (isAdmin && !remainsAdmin && adminCount <= 1) {
    throw new HttpError(400, '不能降级最后一个管理员，系统必须保留至少一个管理员')
  }
}

/** GET /api/admin/users?q=：用户列表与搜索 */
export async function handleListUsers(req, res) {
  requireRole(req.authUser, 'admin', 'super_admin')
  const q = String(new URL(req.url, 'http://localhost').searchParams.get('q') || '').trim()
  const rows = q
    ? await query('SELECT * FROM users WHERE username LIKE ? ORDER BY id', [`%${q}%`])
    : await query('SELECT * FROM users ORDER BY id')
  // 附带每个用户当前有效会话数，方便管理员判断是否强制下线
  const sessionRows = await query(
    'SELECT user_id, COUNT(*) AS n FROM auth_sessions WHERE revoked_at IS NULL GROUP BY user_id',
  )
  const countByUser = new Map(sessionRows.map((row) => [Number(row.user_id), Number(row.n)]))
  sendJson(res, 200, {
    users: rows.map((row) => ({ ...normalizeUser(row), activeSessions: countByUser.get(Number(row.id)) || 0 })),
    total: rows.length,
  })
}

/** PATCH /api/admin/users/:id：启停 / 重置密码 / 角色变更 / 强制下线 */
export async function handleUpdateUser(req, res, body, userId) {
  const actor = req.authUser
  requireRole(actor, 'admin', 'super_admin')
  const target = await findUserOrThrow(userId)
  const action = String(body.action || '')
  const now = new Date().toISOString()
  const adminCount = await countAdmins()

  if (action === 'setActive') {
    const active = Boolean(body.value)
    if (Number(target.is_active) && !active) assertNotLastAdmin(target, 'user', adminCount)
    await query('UPDATE users SET is_active = ?, updated_at = ? WHERE id = ?', [active ? 1 : 0, now, userId])
    if (!active) await revokeAllUserSessions(userId)
    await writeAuditLog({
      actorId: actor.id,
      actorName: actor.username,
      action: active ? 'enable_user' : 'disable_user',
      targetType: 'user',
      targetId: userId,
      detail: `${active ? '启用' : '禁用'}用户「${target.username}」${active ? '' : '并失效其全部会话'}`,
    })
    return sendJson(res, 200, { ok: true })
  }

  if (action === 'setRole') {
    // 仅 super_admin 可以设置 / 取消管理员
    requireRole(actor, 'super_admin')
    const role = String(body.value || '')
    if (!['user', 'admin', 'super_admin'].includes(role)) throw new HttpError(400, '无效的角色')
    assertNotLastAdmin(target, role, adminCount)
    await query('UPDATE users SET role = ?, updated_at = ? WHERE id = ?', [role, now, userId])
    await writeAuditLog({
      actorId: actor.id,
      actorName: actor.username,
      action: 'change_role',
      targetType: 'user',
      targetId: userId,
      detail: `将「${target.username}」的角色由 ${target.role} 改为 ${role}`,
    })
    return sendJson(res, 200, { ok: true })
  }

  if (action === 'resetPassword') {
    const passwordHash = await hashPassword(config.defaultResetPassword)
    await query(
      'UPDATE users SET password_hash = ?, must_change_password = 1, updated_at = ? WHERE id = ?',
      [passwordHash, now, userId],
    )
    const revoked = await revokeAllUserSessions(userId)
    await writeAuditLog({
      actorId: actor.id,
      actorName: actor.username,
      action: 'reset_password',
      targetType: 'user',
      targetId: userId,
      detail: `重置「${target.username}」的密码为初始密码，要求下次登录修改，并失效 ${revoked} 个会话`,
    })
    return sendJson(res, 200, { ok: true, defaultPassword: config.defaultResetPassword })
  }

  if (action === 'forceLogout') {
    const revoked = await revokeAllUserSessions(userId)
    await writeAuditLog({
      actorId: actor.id,
      actorName: actor.username,
      action: 'force_logout',
      targetType: 'user',
      targetId: userId,
      detail: `强制「${target.username}」下线，失效 ${revoked} 个会话`,
    })
    return sendJson(res, 200, { ok: true, revoked })
  }

  throw new HttpError(400, '不支持的管理操作')
}

/** DELETE /api/admin/users/:id：删除用户（不能删自己，不能删最后一个管理员） */
export async function handleDeleteUser(req, res, _body, userId) {
  const actor = req.authUser
  requireRole(actor, 'admin', 'super_admin')
  if (Number(userId) === actor.id) throw new HttpError(400, '不能删除自己')
  const target = await findUserOrThrow(userId)
  if ((target.role === 'admin' || target.role === 'super_admin') && (await countAdmins()) <= 1) {
    throw new HttpError(400, '不能删除最后一个管理员，系统必须保留至少一个管理员')
  }
  await query('DELETE FROM users WHERE id = ?', [userId])
  await writeAuditLog({
    actorId: actor.id,
    actorName: actor.username,
    action: 'delete_user',
    targetType: 'user',
    targetId: userId,
    detail: `删除用户「${target.username}」（角色：${target.role}）`,
  })
  sendJson(res, 200, { ok: true })
}
