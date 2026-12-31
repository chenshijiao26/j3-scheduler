/**
 * 管理后台数据访问层：所有请求都走 /api/admin/*，后端强校验登录态与角色。
 */
import { apiDelete, apiGet, apiPatch } from '../lib/apiClient'
import type { AdminUser, AuditLog, UserRole } from '../types/models'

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

/** 管理员删除心法（被身份或历史场次引用时后端返回 409 并说明原因） */
export function deleteAdminSkill(skillId: number): Promise<{ ok: boolean }> {
  return apiDelete(`/api/admin/skills/${skillId}`)
}

/** 审计日志查询参数（全部可选；from / to 传 ISO 时间字符串） */
export interface AuditLogQuery {
  /** 业务分类：auth / user / identity / session / skill */
  group?: string
  /** 具体动作代码（精确匹配） */
  action?: string
  /** 关键词：模糊匹配操作人 / 内容 / 对象 id / 动作名 */
  keyword?: string
  from?: string
  to?: string
  limit?: number
  offset?: number
}

export interface AuditLogPage {
  logs: AuditLog[]
  total: number
  limit: number
  offset: number
}

/** 分页查询审计日志（仅管理员可访问，后端会再次校验角色） */
export function listAuditLogs(query: AuditLogQuery = {}): Promise<AuditLogPage> {
  const params = new URLSearchParams()
  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined && value !== null && value !== '') params.set(key, String(value))
  }
  const qs = params.toString()
  return apiGet<AuditLogPage>(`/api/admin/audit-logs${qs ? `?${qs}` : ''}`)
}
