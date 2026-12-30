import { WEEKDAY_FULL, WEEKDAY_SHORT, formatMonthDay, parseDateKey } from './dateUtils'
import { getSeatLabel } from './displayUtils'
import type { ResolvedSession } from './scheduleUtils'
import type { Skill, Teammate, TeammateSkill } from '../types/models'

/** 把「队友 ↔ 擅长心法」关联行按队友归并：teammate_id → skill_id 列表 */
export function groupSkillIdsByTeammate(teammateSkills: TeammateSkill[]): Map<number, number[]> {
  const grouped = new Map<number, number[]>()
  for (const row of teammateSkills) {
    const list = grouped.get(row.teammate_id) ?? []
    list.push(row.skill_id)
    grouped.set(row.teammate_id, list)
  }
  return grouped
}

/** 心法 id → 心法对象 */
export function buildSkillMap(skills: Skill[]): Map<number, Skill> {
  return new Map(skills.map((skill) => [skill.id, skill]))
}

/** 取某位队友的擅长心法对象列表（跳过已不存在的 skill_id） */
export function getTeammateSkills(
  teammateId: number,
  skillIdsByTeammate: Map<number, number[]>,
  skillMap: Map<number, Skill>,
): Skill[] {
  const ids = skillIdsByTeammate.get(teammateId) ?? []
  return ids.map((skillId) => skillMap.get(skillId)).filter((skill): skill is Skill => Boolean(skill))
}

/** 队友档案里的一条约战安排：场次 + 该队友在这场约战里占据的席位 */
export interface TeammateSessionEntry {
  session: ResolvedSession
  seats: Array<{ seatIndex: number; skillName: string | null }>
}

/** 队友档案统计结果 */
export interface TeammateProfile {
  entries: TeammateSessionEntry[]
  /** 参与场次：该队友有席位的约战场次数 */
  sessionCount: number
  /** 已排席位：该队友在约战里占据的席位总数 */
  seatCount: number
}

/**
 * 根据场次数据统计某位队友的档案：
 * 参与场次、已排席位，以及全部约战安排（按日期、时间升序，直接沿用 resolveSessions 的排序）。
 */
export function buildTeammateProfile(teammate: Teammate, sessions: ResolvedSession[]): TeammateProfile {
  const entries: TeammateSessionEntry[] = []
  let seatCount = 0

  for (const session of sessions) {
    // 已取消的场次不计入队友的参与场次、已排席位与档案列表
    if (session.status !== 'active') continue
    const seats = session.seats
      .filter((seat) => seat.teammate?.id === teammate.id)
      .map((seat) => ({ seatIndex: seat.seatIndex, skillName: seat.skill?.name ?? null }))
    if (seats.length === 0) continue
    entries.push({ session, seats })
    seatCount += seats.length
  }

  return { entries, sessionCount: entries.length, seatCount }
}

/** 队友档案里一条安排的日期文案：12月31日 星期三 */
export function formatSessionDateLabel(playDate: string): string {
  const date = parseDateKey(playDate)
  return `${formatMonthDay(date)} ${WEEKDAY_FULL[date.getDay()]}`
}

/**
 * 把一场约战拼成一行可复制的纯文本，用于微信群接龙 / 转发：
 * 【剑三约战】12月31日 周三 19:00-21:00｜队员一：青衫酌酒（离经易道）｜队员二：虚位以待｜队员三：虚位以待｜备注：固定队上分｜由 青衫酌酒 创建
 */
export function formatSessionCopyText(session: ResolvedSession): string {
  const date = parseDateKey(session.play_date)
  const head = `【剑三约战】${formatMonthDay(date)} ${WEEKDAY_SHORT[date.getDay()]} ${session.start_time}-${session.end_time}`

  const seatTexts = session.seats.map((seat) => {
    const label = getSeatLabel(seat.seatIndex)
    if (seat.teammate && seat.skill) return `${label}：${seat.teammate.nickname}（${seat.skill.name}）`
    if (seat.teammate) return `${label}：${seat.teammate.nickname}（待定心法）`
    return `${label}：虚位以待`
  })

  const parts = [head, ...seatTexts]
  if (session.note) parts.push(`备注：${session.note}`)
  parts.push(`由 ${session.creator_name} 创建`)
  return parts.join('｜')
}
