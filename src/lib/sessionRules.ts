import { formatMonthDay, parseDateKey } from './dateUtils'
import type { ResolvedSeat, ResolvedSession } from './scheduleUtils'
import type { UserRole } from '../types/models'

/**
 * 协作规则（业务层权限 + 同账号互斥校验，V2.1 阶段 2）：
 *  - 创建人按账号 id 判断（兼容历史数据按 creator_name 昵称判断）；
 *  - 创建人负责编辑 / 取消 / 删除 / 锁定自己的场次；管理员（admin / super_admin）可强制调整任意场次；
 *  - 同队互斥：同一场约战内同一个剑网三账号只能出现一次（账号下多个角色也不行）；
 *  - 同时间段互斥：同一日期且时间段有交集（首尾相接不算）的其他进行中场次里，同一账号不能重复出现；
 *  - 报名者本人（按账号 id，兼容历史昵称）才能取消自己报名的席位。
 */

/** 当前登录账号是否是这场约战的创建人 */
export function isSessionCreator(
  session: Pick<ResolvedSession, 'creator_user_id' | 'creator_name'>,
  userId: number | null,
  username: string | null,
): boolean {
  if (session.creator_user_id != null) return userId != null && session.creator_user_id === userId
  return Boolean(username && session.creator_name === username)
}

/** 是否管理员角色 */
export function isAdminRole(role: UserRole | null | undefined): boolean {
  return role === 'admin' || role === 'super_admin'
}

/**
 * 是否可以管理（编辑 / 取消 / 锁定 / 删除）这场约战：
 * 创建人本人，或管理员（管理员对他人场次的操作会被服务端标注「管理员调整」）。
 */
export function canManageSession(
  session: Pick<ResolvedSession, 'creator_user_id' | 'creator_name'>,
  userId: number | null,
  username: string | null,
  role: UserRole | null | undefined,
): boolean {
  return isSessionCreator(session, userId, username) || isAdminRole(role)
}

/**
 * 同时间段互斥：查找某个剑网三账号在指定日期时间段内的冲突场次。
 * 同一日期、时间区间有重叠（start < 对方结束 && end > 对方开始，首尾相接不算）且状态为进行中的场次里，
 * 只要该账号下任意角色占据席位，就视为冲突。excludeSessionId 用于编辑场次时排除自己。
 */
export function findAccountConflict(
  sessions: ResolvedSession[],
  accountId: number,
  playDate: string,
  startTime: string,
  endTime: string,
  excludeSessionId?: number,
): ResolvedSession | null {
  for (const session of sessions) {
    if (session.status !== 'active') continue
    if (excludeSessionId != null && session.id === excludeSessionId) continue
    if (session.play_date !== playDate) continue
    if (!(startTime < session.end_time && endTime > session.start_time)) continue
    if (session.seats.some((seat) => seat.character?.jx3_account_id === accountId)) return session
  }
  return null
}

/** 冲突提示文案：该剑网三账号在 12月31日 19:00-21:00 已有其他约战安排，同一时间段同一账号只能参与一个场次 */
export function describeAccountConflict(conflict: ResolvedSession): string {
  const date = parseDateKey(conflict.play_date)
  return `该剑网三账号在 ${formatMonthDay(date)} ${conflict.start_time}-${conflict.end_time} 已有其他约战安排，同一时间段同一账号只能参与一个场次`
}

/** 某个剑网三账号是否已经在这场约战的某个席位上（同队互斥） */
export function isAccountSeatedInSession(session: ResolvedSession, accountId: number): boolean {
  return session.seats.some((seat) => seat.character?.jx3_account_id === accountId)
}

/** 找出这场约战里占用了该账号的席位（用于提示被谁占位，不暴露账号名称） */
export function findTeamAccountSeat(session: ResolvedSession, accountId: number): ResolvedSeat | null {
  return session.seats.find((seat) => seat.character?.jx3_account_id === accountId) ?? null
}

/** 某个席位是否由当前登录账号报名（用于展示「我的报名」与取消按钮） */
export function isSeatSignedUpByUser(seat: ResolvedSeat, userId: number | null, username: string | null): boolean {
  if (seat.signedUpByUserId != null) return userId != null && seat.signedUpByUserId === userId
  return Boolean(username && seat.signedUpBy && seat.signedUpBy === username)
}

/** 报名者本人可以取消自己报名的席位（需要未锁定） */
export function canSignerManageSeat(seat: ResolvedSeat, userId: number | null, username: string | null): boolean {
  return Boolean(isSeatSignedUpByUser(seat, userId, username) && !seat.isLocked)
}

/** 这场约战是否已由创建人锁定排班（全部席位都已锁定，按实际队伍人数动态判断） */
export function isSessionLocked(session: ResolvedSession): boolean {
  return session.seats.length > 0 && session.seats.every((seat) => seat.isLocked)
}
