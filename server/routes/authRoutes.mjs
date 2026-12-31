/**
 * 自建账号认证路由：注册、登录、退出、当前用户、修改密码。
 * 所有业务数据读写都不在这里，统一走 requireAuth 守卫。
 */
import { config } from '../config.mjs'
import { query } from '../db/database.mjs'
import { hashPassword, verifyPassword } from '../auth/password.mjs'
import { createSession, getAuthUser, requireAuth, revokeCurrentSession } from '../auth/session.mjs'
import { writeAuditLog } from '../audit/auditLog.mjs'
import { HttpError, clearSessionCookieHeader, sendJson, sessionCookieHeader } from '../http.mjs'

const USERNAME_PATTERN = /^[A-Za-z0-9_\-\u4e00-\u9fa5]{2,24}$/

function normalizeUser(row) {
  return {
    id: Number(row.id),
    username: row.username,
    role: row.role,
    isActive: Boolean(row.is_active),
    mustChangePassword: Boolean(row.must_change_password),
    createdAt: row.created_at,
    lastLoginAt: row.last_login_at,
  }
}

async function findUserByUsername(username) {
  const rows = await query('SELECT * FROM users WHERE username = ?', [username])
  return rows[0] || null
}

/** 返回当前登录态；未登录返回 user:null（用于前端启动判断，不泄露任何业务数据） */
export async function handleMe(req, res) {
  const user = await getAuthUser(req)
  sendJson(res, 200, { user: user ? normalizeUser(user) : null })
}

/** 注册：用户名唯一，密码 bcrypt 哈希，默认角色 user */
export async function handleRegister(req, res, body) {
  if (!config.allowRegistration) throw new HttpError(403, '当前站点已关闭自助注册，请联系管理员开通账号')
  const username = String(body.username || '').trim()
  const password = String(body.password || '')

  if (!USERNAME_PATTERN.test(username)) {
    throw new HttpError(400, '用户名需为 2~24 位中文、字母、数字、下划线或连字符')
  }
  if (password.length < 6 || password.length > 72) {
    throw new HttpError(400, '密码长度需为 6~72 位')
  }
  if (await findUserByUsername(username)) {
    throw new HttpError(409, '这个用户名已被注册，请换一个')
  }

  const now = new Date().toISOString()
  const passwordHash = await hashPassword(password)
  const rows = await query(
    `INSERT INTO users (username, password_hash, role, is_active, must_change_password, created_at, updated_at)
     VALUES (?, ?, 'user', 1, 0, ?, ?) RETURNING id`,
    [username, passwordHash, now, now],
  )
  const userId = Number(rows[0].id)
  await writeAuditLog({ actorId: userId, actorName: username, action: 'register', targetType: 'user', targetId: userId, detail: '用户自行注册' })

  const session = await createSession(userId, req)
  sendJson(
    res,
    201,
    { user: { id: userId, username, role: 'user', isActive: true, mustChangePassword: false, createdAt: now, lastLoginAt: null } },
    { 'Set-Cookie': sessionCookieHeader(session.token, session.maxAgeSeconds) },
  )
}

/** 登录：禁用账号拒绝；密码错误统一提示，避免账号枚举 */
export async function handleLogin(req, res, body) {
  const username = String(body.username || '').trim()
  const password = String(body.password || '')
  if (!username || !password) throw new HttpError(400, '请输入用户名和密码')

  const row = await findUserByUsername(username)
  if (!row || !(await verifyPassword(password, row.password_hash))) {
    // 登录失败也写入审计日志（actorId 记为空，actorName 记尝试登录的用户名），便于管理员排查异常尝试
    await writeAuditLog({
      actorId: null,
      actorName: username,
      action: 'login_failed',
      targetType: 'user',
      targetId: row ? row.id : null,
      detail: '登录失败：用户名或密码错误',
    })
    throw new HttpError(401, '用户名或密码不正确')
  }
  if (!Number(row.is_active)) {
    await writeAuditLog({
      actorId: null,
      actorName: username,
      action: 'login_failed',
      targetType: 'user',
      targetId: row.id,
      detail: '登录失败：账号已被管理员禁用',
    })
    throw new HttpError(403, '该账号已被管理员禁用，请联系管理员')
  }

  const now = new Date().toISOString()
  await query('UPDATE users SET last_login_at = ?, updated_at = ? WHERE id = ?', [now, now, row.id])
  const session = await createSession(Number(row.id), req)
  await writeAuditLog({ actorId: Number(row.id), actorName: row.username, action: 'login', targetType: 'user', targetId: row.id, detail: '用户登录成功' })

  sendJson(
    res,
    200,
    {
      user: normalizeUser({ ...row, last_login_at: now }),
    },
    { 'Set-Cookie': sessionCookieHeader(session.token, session.maxAgeSeconds) },
  )
}

/** 退出登录：撤销当前会话 Cookie */
export async function handleLogout(req, res) {
  const user = await getAuthUser(req)
  if (user) {
    await writeAuditLog({ actorId: user.id, actorName: user.username, action: 'logout', targetType: 'user', targetId: user.id, detail: '用户退出登录' })
  }
  await revokeCurrentSession(req)
  sendJson(res, 200, { ok: true }, { 'Set-Cookie': clearSessionCookieHeader() })
}

/** 修改自己的密码：校验旧密码；修改后清除强制改密标记 */
export async function handleChangePassword(req, res, body) {
  const user = await requireAuth(req)
  const oldPassword = String(body.oldPassword || '')
  const newPassword = String(body.newPassword || '')
  if (!oldPassword || !newPassword) throw new HttpError(400, '请填写原密码和新密码')
  if (newPassword.length < 6 || newPassword.length > 72) throw new HttpError(400, '新密码长度需为 6~72 位')
  if (newPassword === oldPassword) throw new HttpError(400, '新密码不能与原密码相同')

  const rows = await query('SELECT password_hash FROM users WHERE id = ?', [user.id])
  if (!(await verifyPassword(oldPassword, rows[0].password_hash))) {
    throw new HttpError(400, '原密码不正确')
  }

  const now = new Date().toISOString()
  const passwordHash = await hashPassword(newPassword)
  await query(
    'UPDATE users SET password_hash = ?, must_change_password = 0, updated_at = ? WHERE id = ?',
    [passwordHash, now, user.id],
  )
  await writeAuditLog({ actorId: user.id, actorName: user.username, action: 'change_password', targetType: 'user', targetId: user.id, detail: '用户修改了自己的密码' })
  sendJson(res, 200, { ok: true, user: { ...user, mustChangePassword: false } })
}
