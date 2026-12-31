import { useCallback, useEffect, useState } from 'react'
import { apiGet, apiPost, onUnauthorized } from '../lib/apiClient'
import type { AuthUser } from '../types/models'

export type AuthStatus = 'initializing' | 'authenticated' | 'anonymous'

interface AuthState {
  status: AuthStatus
  user: AuthUser | null
}

/**
 * 自建账号登录态（V2 起不再使用 WorkBuddy 账号体系）。
 * 会话保存在服务端数据库 + 浏览器 HttpOnly Cookie，刷新页面后由 /api/auth/me 恢复。
 */
export function useAuthSession() {
  const [state, setState] = useState<AuthState>({ status: 'initializing', user: null })

  useEffect(() => {
    let cancelled = false
    apiGet<{ user: AuthUser | null }>('/api/auth/me')
      .then(({ user }) => {
        if (!cancelled) setState({ status: user ? 'authenticated' : 'anonymous', user })
      })
      .catch(() => {
        if (!cancelled) setState({ status: 'anonymous', user: null })
      })

    // 任何业务请求返回 401（例如被管理员强制下线）时立即回到登录墙
    const unsubscribe = onUnauthorized(() => {
      if (!cancelled) setState({ status: 'anonymous', user: null })
    })
    return () => {
      cancelled = true
      unsubscribe()
    }
  }, [])

  const login = useCallback(async (username: string, password: string) => {
    const { user } = await apiPost<{ user: AuthUser }>('/api/auth/login', { username, password })
    setState({ status: 'authenticated', user })
    return user
  }, [])

  const register = useCallback(async (username: string, password: string) => {
    const { user } = await apiPost<{ user: AuthUser }>('/api/auth/register', { username, password })
    setState({ status: 'authenticated', user })
    return user
  }, [])

  const logout = useCallback(async () => {
    try {
      await apiPost('/api/auth/logout')
    } finally {
      setState({ status: 'anonymous', user: null })
    }
  }, [])

  const changePassword = useCallback(async (oldPassword: string, newPassword: string) => {
    const { user } = await apiPost<{ ok: boolean; user: AuthUser }>('/api/auth/change-password', {
      oldPassword,
      newPassword,
    })
    setState((prev) => ({ ...prev, user }))
    return user
  }, [])

  return {
    status: state.status,
    user: state.user,
    login,
    register,
    logout,
    changePassword,
  }
}
