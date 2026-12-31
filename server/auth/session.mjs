/**
 * 自建登录会话：
 *  - 随机 32 字节 token 只以明文放在 HttpOnly Cookie 中；
 *  - 数据库只保存 token 的 SHA-256 摘要，即使数据库泄露也无法反推可用会话；
 *  - 支持「强制下线 / 失效会话」：撤销该用户全部 auth_sessions 行即可。
 */
import { createHash, randomBytes } from 'node:crypto'
import { config } from '../config.mjs'
import { query } from '../db/database.mjs'
import { HttpError } from '../http.mjs'

function hashToken(token) {
  return createHash('sha256').update(token).digest('hex')
}

function getRequestMeta(req) {
  const forwarded = req.headers['x-forwarded-for']
  const ip = typeof forwarded === 'string' ? forwarded.split(',')[0].trim() : req.socket?.remoteAddress || ''
  return { ip, userAgent: String(req.headers['user-agent'] || '').slice(0, 300) }
}

/** 从 Cookie 或 Authorization: Bearer 中读取会话 token */
export function getRequestToken(req) {
  const cookieHeader = req.headers.cookie || ''
  for (const part of cookieHeader.split(';')) {
    const [name, ...rest] = part.trim().split('=')
    if (name === config.sessionCookieName) {
      return decodeURIComponent(rest.join('='))
    }
  }
  const auth = req.headers.authorization
  if (typeof auth === 'string' && auth.startsWith('Bearer ')) return auth.slice(7).trim()
  return ''
}

/** 创建新会话并返回明文 token 与有效期（秒） */
export async function createSession(userId, req) {
  const token = randomBytes(32).toString('hex')
  const now = new Date()
  const expiresAt = new Date(now.getTime() + config.sessionTtlDays * 24 * 60 * 60 * 1000)
  const { ip, userAgent } = getRequestMeta(req)
  await query(
    `INSERT INTO auth_sessions (token_hash, user_id, created_at, expires_at, revoked_at, user_agent, ip)
     VALUES (?, ?, ?, ?, NULL, ?, ?)`,
    [hashToken(token), userId, now.toISOString(), expiresAt.toISOString(), userAgent, ip],
  )
  return { token, maxAgeSeconds: Math.floor((expiresAt.getTime() - now.getTime()) / 1000) }
}

/** 根据请求里的 token 读取当前登录用户；无效 / 过期 / 被禁用 / 已撤销则返回 null */
export async function getAuthUser(req) {
  const token = getRequestToken(req)
  if (!token) return null
  const rows = await query(
    `SELECT u.id, u.username, u.role, u.is_active, u.must_change_password, u.created_at, u.last_login_at,
            s.id AS session_id, s.expires_at
     FROM auth_sessions s
     JOIN users u ON u.id = s.user_id
     WHERE s.token_hash = ? AND s.revoked_at IS NULL`,
    [hashToken(token)],
  )
  const row = rows[0]
  if (!row) return null
  if (new Date(row.expires_at).getTime() <= Date.now()) return null
  // 兼容 SQLite 的 0/1 与 PostgreSQL 的 true/false
  if (!Number(row.is_active)) return null
  return {
    id: Number(row.id),
    username: row.username,
    role: row.role,
    mustChangePassword: Boolean(row.must_change_password),
    createdAt: row.created_at,
    lastLoginAt: row.last_login_at,
    sessionId: Number(row.session_id),
  }
}

/** 业务 API 统一认证守卫：未登录一律 401，禁止只靠前端隐藏 */
export async function requireAuth(req) {
  const user = await getAuthUser(req)
  if (!user) throw new HttpError(401, '未登录或登录已失效，请重新登录')
  return user
}

/** 角色守卫：用于所有管理员接口，后端强校验 */
export function requireRole(user, ...allowedRoles) {
  if (!user || !allowedRoles.includes(user.role)) {
    throw new HttpError(403, '没有权限执行此操作')
  }
}

/** 撤销当前会话（退出登录） */
export async function revokeCurrentSession(req) {
  const token = getRequestToken(req)
  if (!token) return
  await query('UPDATE auth_sessions SET revoked_at = ? WHERE token_hash = ? AND revoked_at IS NULL', [
    new Date().toISOString(),
    hashToken(token),
  ])
}

/** 强制用户全部下线：撤销该用户所有未过期会话 */
export async function revokeAllUserSessions(userId) {
  const result = await query(
    'UPDATE auth_sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL RETURNING id',
    [new Date().toISOString(), userId],
  )
  return result.length
}
