/**
 * 自建后端 API 客户端（V2 起不再依赖 WorkBuddy 云服务 SDK）。
 * 统一携带同源 Cookie、解析 JSON 与中文错误提示；收到 401 时广播事件让页面回到登录墙。
 */

export class ApiError extends Error {
  readonly status: number
  /** 服务端返回的可选错误码（如 MUTEX_CONFLICT：管理员强制覆盖互斥时二次确认用） */
  readonly code: string | null

  constructor(status: number, message: string, code: string | null = null) {
    super(message)
    this.status = status
    this.code = code
  }
}

const UNAUTHORIZED_EVENT = 'j3-api-unauthorized'

/** 注册 401 监听，返回取消订阅函数 */
export function onUnauthorized(listener: () => void): () => void {
  window.addEventListener(UNAUTHORIZED_EVENT, listener)
  return () => window.removeEventListener(UNAUTHORIZED_EVENT, listener)
}

type Body = Record<string, unknown> | undefined

async function request<T>(path: string, method: string, body?: Body): Promise<T> {
  let response: Response
  try {
    response = await fetch(path, {
      method,
      credentials: 'same-origin',
      headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
  } catch {
    throw new ApiError(0, '无法连接到服务器，请检查网络或服务状态')
  }

  let payload: unknown = null
  try {
    payload = await response.json()
  } catch {
    payload = null
  }

  if (!response.ok) {
    const message =
      payload && typeof payload === 'object' && 'error' in payload && typeof payload.error === 'string'
        ? payload.error
        : `请求失败（HTTP ${response.status}）`
    if (response.status === 401 && !path.startsWith('/api/auth/')) {
      window.dispatchEvent(new CustomEvent(UNAUTHORIZED_EVENT))
    }
    const code =
      payload && typeof payload === 'object' && 'code' in payload && typeof (payload as { code?: unknown }).code === 'string'
        ? (payload as { code: string }).code
        : null
    throw new ApiError(response.status, message, code)
  }
  return payload as T
}

export function apiGet<T>(path: string): Promise<T> {
  return request<T>(path, 'GET')
}

export function apiPost<T>(path: string, body?: Body): Promise<T> {
  return request<T>(path, 'POST', body ?? {})
}

export function apiPut<T>(path: string, body?: Body): Promise<T> {
  return request<T>(path, 'PUT', body ?? {})
}

export function apiPatch<T>(path: string, body?: Body): Promise<T> {
  return request<T>(path, 'PATCH', body ?? {})
}

export function apiDelete<T>(path: string): Promise<T> {
  return request<T>(path, 'DELETE')
}

/** 轮询间隔：默认 30 秒（V1 为 10 秒，降低资源消耗），可用环境变量 VITE_POLL_INTERVAL_MS 覆盖 */
export const POLL_INTERVAL_MS = Number(import.meta.env.VITE_POLL_INTERVAL_MS) || 30_000
