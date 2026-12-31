/**
 * 管理后台数据访问层：所有请求都走 /api/admin/*，后端强校验登录态与角色。
 */
import { apiDelete, apiGet, apiPatch } from '../lib/apiClient'
import type { AdminUser, UserRole } from '../types/models'

export function listAdminUsers(query: string): Promise<{ users: AdminUser[]; total: number }> {
  const qs = query.trim() ? `?q=${encodeURIComponent(query.trim())}` : ''
  return apiGet<{ users: AdminUser[]; total: number }>(`/api/admin/users${qs}`)
}

export function setUserActive(userId: number, active: boolean): Promise<{ ok: boolean }> {
  return apiPatch(`/api/admin/users/${userId}`, { action: 'setActive', value: active })
}

export function setUserRole(userId: number, role: UserRole): Promise<{ ok: boolean }> {
  return apiPatch(`/api/admin/users/${userId}`, { action: 'setRole', value: role })
}

export function resetUserPassword(userId: number): Promise<{ ok: boolean; defaultPassword: string }> {
  return apiPatch(`/api/admin/users/${userId}`, { action: 'resetPassword' })
}

export function forceLogoutUser(userId: number): Promise<{ ok: boolean; revoked: number }> {
  return apiPatch(`/api/admin/users/${userId}`, { action: 'forceLogout' })
}

export function deleteAdminUser(userId: number): Promise<{ ok: boolean }> {
  return apiDelete(`/api/admin/users/${userId}`)
}
