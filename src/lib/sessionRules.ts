import { formatMonthDay, parseDateKey } from './dateUtils'
import type { ResolvedSeat, ResolvedSession } from './scheduleUtils'
import type { UserRole } from '../types/models'

/**
 * 协作规则（业务层权限 + 席位冲突校验）：
 *  - 创建人按账号 id 判断（兼容历史数据按 creator_name 昵称判断）；
 *  - 创建人负责编辑 / 取消 / 删除 / 锁定自己的场次；管理员（admin / super_admin）可强制调整任意场次；
 *  - 同一身份同一时间段不能出现在两场进行中的约战里；
 *  - 同一场约战内同一身份只能出现一次（即使选不同心法也不行）→ 对应剑三同账号不同心法不能同时组队；
 *  - 报名者本人（按账号 id，兼容历史昵称）才能调整 / 取消自己报名的席位。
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
 * 查找某个游戏身份在指定日期时间段内的冲突场次：
 * 同一日期、时间区间有重叠（start < 对方结束 && end > 对方开始）且状态为进行中的场次里，
 * 只要该身份已占据任意一个席位，就视为冲突。
 * excludeSessionId 用于编辑场次时排除自己。
 */
export function findIdentityConflict(
  sessions: ResolvedSession[],
  identityId: number,
  playDate: string,
  startTime: string,
  endTime: string,
  excludeSessionId?: number,
): ResolvedSession | null {
  for (const session of sessions) {
    if (session.status !== 'active') continue
    if (excludeSessionId != null && session.id === excludeSessionId) continue
    if (session.play_date !== playDate) continue
    // 时间段重叠：HH:MM 字符串可直接比较大小
    if (!(startTime < session.end_time && endTime > session.start_time)) continue
    if (session.seats.some((seat) => seat.identity?.id === identityId)) return session
  }
  return null
}

/** 冲突提示文案：身份「青衫酌酒」在 12月31日 19:00-21:00 已有约战安排，同一时间不能重复上阵 */
export function describeIdentityConflict(identityName: string, conflict: ResolvedSession): string {
  const date = parseDateKey(conflict.play_date)
  return `身份「${identityName}」在 ${formatMonthDay(date)} ${conflict.start_time}-${conflict.end_time} 已有约战安排，同一身份同一时间不能重复上阵`
}

/** 某个身份是否已经在这场约战的某个席位上（同身份不可重复同队） */
export function isIdentitySeatedInSession(session: ResolvedSession, identityId: number): boolean {
  return session.seats.some((seat) => seat.identity?.id === identityId)
}

/** 某个席位是否由当前登录账号报名（用于展示「我的报名」与调整 / 取消按钮） */
export function isSeatSignedUpByUser(seat: ResolvedSeat, userId: number | null, username: string | null): boolean {
  if (seat.signedUpByUserId != null) return userId != null && seat.signedUpByUserId === userId
  return Boolean(username && seat.signedUpBy && seat.signedUpBy === username)
}

/** 报名者本人可以调整 / 取消自己报名的席位（需要未锁定） */
export function canSignerManageSeat(seat: ResolvedSeat, userId: number | null, username: string | null): boolean {
  return Boolean(isSeatSignedUpByUser(seat, userId, username) && !seat.isLocked)
}

/** 这场约战是否已由创建人锁定排班（全部席位都已锁定，按实际队伍人数动态判断） */
export function isSessionLocked(session: ResolvedSession): boolean {
  return session.seats.length > 0 && session.seats.every((seat) => seat.isLocked)
}
