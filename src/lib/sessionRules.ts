import { formatMonthDay, parseDateKey } from './dateUtils'
import type { ResolvedSeat, ResolvedSession } from './scheduleUtils'

/**
 * 第三阶段：协作规则（业务层权限 + 席位冲突校验）。
 * 说明：云数据库对登录用户开放读写，「只有创建人可编辑 / 删除」由这里与页面共同把关：
 *   - 页面只给创建人渲染编辑 / 删除 / 取消 / 锁定按钮；
 *   - App 的点击处理函数会再次校验身份，防止绕过界面直接触发。
 */

/** 当前群友昵称是否是这场约战的创建人（创建人昵称快照存在 sessions.creator_name） */
export function isSessionCreator(session: Pick<ResolvedSession, 'creator_name'>, nickname: string | null): boolean {
  return Boolean(nickname && session.creator_name === nickname)
}

/**
 * 查找某位队友在指定日期时间段内的冲突场次：
 * 同一日期、时间区间有重叠（start < 对方结束 && end > 对方开始）且状态为进行中的场次里，
 * 只要该队友已占据任意一个席位，就视为冲突。
 * excludeSessionId 用于编辑场次时排除自己。
 */
export function findTeammateConflict(
  sessions: ResolvedSession[],
  teammateId: number,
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
    if (session.seats.some((seat) => seat.teammate?.id === teammateId)) return session
  }
  return null
}

/** 冲突提示文案：青衫酌酒 在 12月31日 19:00-21:00 已有约战安排，同一时间不能重复上阵 */
export function describeTeammateConflict(teammateName: string, conflict: ResolvedSession): string {
  const date = parseDateKey(conflict.play_date)
  return `「${teammateName}」在 ${formatMonthDay(date)} ${conflict.start_time}-${conflict.end_time} 已有约战安排，同一时间不能重复上阵`
}

/** 某位队友是否已经在这场约战的某个席位上 */
export function isTeammateSeatedInSession(session: ResolvedSession, teammateId: number): boolean {
  return session.seats.some((seat) => seat.teammate?.id === teammateId)
}

/**
 * 报名入座的席位是否允许报名者本人取消 / 调整心法：
 * 必须是自己报名的席位（signed_up_by === 当前昵称），且创建人尚未锁定排班（is_locked === false）。
 */
export function canSignerManageSeat(seat: ResolvedSeat, nickname: string | null): boolean {
  return Boolean(nickname && seat.signedUpBy && seat.signedUpBy === nickname && !seat.isLocked)
}

/** 这场约战是否已由创建人锁定排班（三个席位都已锁定） */
export function isSessionLocked(session: ResolvedSession): boolean {
  return session.seats.length > 0 && session.seats.every((seat) => seat.isLocked)
}
