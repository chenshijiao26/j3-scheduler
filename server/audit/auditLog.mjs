/**
 * 审计日志写入：登录、注册、重置密码、删除用户、角色变更、强制下线等关键操作都记录操作人 / 对象 / 时间 / 内容。
 * 阶段 4 会在管理后台提供筛选与展示页面，这里先把记录稳定落库。
 */
import { query } from '../db/database.mjs'

export async function writeAuditLog({ actorId = null, actorName, action, targetType = null, targetId = null, detail }) {
  await query(
    `INSERT INTO audit_logs (actor_id, actor_name, action, target_type, target_id, detail, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [actorId, actorName, action, targetType, targetId == null ? null : String(targetId), detail, new Date().toISOString()],
  )
}
