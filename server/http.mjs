/**
 * 轻量 HTTP 工具：统一 JSON 响应、错误状态码与请求体解析（零第三方框架依赖）。
 */
import { cookieSecure, config } from './config.mjs'

export class HttpError extends Error {
  /**
   * @param {number} status HTTP 状态码
   * @param {string} message 面向用户的中文错误提示
   * @param {string} [code] 可选错误码（如 MUTEX_CONFLICT），供前端区分「管理员二次确认强制覆盖」等场景
   */
  constructor(status, message, code) {
    super(message)
    this.status = status
    this.code = code
  }
}

export function sendJson(res, status, data, extraHeaders = {}) {
  const body = JSON.stringify(data)
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    ...extraHeaders,
  })
  res.end(body)
}

export async function readJson(req, maxBytes = 256 * 1024) {
  const chunks = []
  let size = 0
  for await (const chunk of req) {
    size += chunk.length
    if (size > maxBytes) throw new HttpError(413, '请求体过大')
    chunks.push(chunk)
  }
  const raw = Buffer.concat(chunks).toString('utf8').trim()
  if (!raw) return {}
  try {
    const parsed = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('invalid')
    return parsed
  } catch {
    throw new HttpError(400, '请求体不是合法的 JSON 对象')
  }
}

/** 组装会话 Cookie：HttpOnly 防止 JS 窃取，SameSite=Lax 降低 CSRF 风险 */
export function sessionCookieHeader(token, maxAgeSeconds) {
  const parts = [
    `${config.sessionCookieName}=${encodeURIComponent(token)}`,
    'Path=/',
    `Max-Age=${maxAgeSeconds}`,
    'HttpOnly',
    'SameSite=Lax',
  ]
  if (cookieSecure) parts.push('Secure')
  return parts.join('; ')
}

export function clearSessionCookieHeader() {
  const parts = [
    `${config.sessionCookieName}=`,
    'Path=/',
    'Max-Age=0',
    'HttpOnly',
    'SameSite=Lax',
  ]
  if (cookieSecure) parts.push('Secure')
  return parts.join('; ')
}
