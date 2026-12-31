import { WEEKDAY_FULL, WEEKDAY_SHORT, formatMonthDay, parseDateKey } from './dateUtils'
import { getSeatLabel } from './displayUtils'
import type { ResolvedSession } from './scheduleUtils'
import { formatServerName } from './serverName'
import { getTeamModeName } from './teamModes'
import type { Character, Jx3Account, Skill } from '../types/models'

/** 心法 id → 心法对象 */
export function buildSkillMap(skills: Skill[]): Map<number, Skill> {
  return new Map(skills.map((skill) => [skill.id, skill]))
}

/** 取角色当前心法（找不到时返回 null） */
export function getCharacterSkill(character: Character, skillMap: Map<number, Skill>): Skill | null {
  return skillMap.get(character.skill_id) ?? null
}

/** 名册分组：用户 → 剑网三账号 → 角色 */
export interface RosterAccountGroup {
  account: Jx3Account
  characters: Character[]
}

export interface RosterUserGroup {
  userId: number
  ownerUsername: string
  accounts: RosterAccountGroup[]
  /** 该用户名下全部角色（便于统计） */
  characters: Character[]
}

/**
 * 把账号与角色整理为「用户 → 剑网三账号 → 角色」分组：
 *  - 用户按 id 升序；账号按 id 升序；角色未归档在前、归档在后，同组按 id 升序；
 *  - 没有角色的账号也会保留（便于在「我的账号/角色」展示空账号）。
 */
export function buildRosterGroups(accounts: Jx3Account[], characters: Character[]): RosterUserGroup[] {
  const userMap = new Map<number, RosterUserGroup>()
  for (const account of [...accounts].sort((a, b) => a.id - b.id)) {
    let userGroup = userMap.get(account.user_id)
    if (!userGroup) {
      userGroup = {
        userId: account.user_id,
        ownerUsername: account.owner_username,
        accounts: [],
        characters: [],
      }
      userMap.set(account.user_id, userGroup)
    }
    const accountChars = characters
      .filter((character) => character.jx3_account_id === account.id)
      .sort((a, b) => Number(a.is_archived) - Number(b.is_archived) || a.id - b.id)
    userGroup.accounts.push({ account, characters: accountChars })
    userGroup.characters.push(...accountChars)
  }
  return [...userMap.values()].sort((a, b) => a.userId - b.userId)
}

/** 角色档案里的一条约战安排：场次 + 该角色在这场约战里占据的席位 */
export interface CharacterSessionEntry {
  session: ResolvedSession
  seats: Array<{ seatIndex: number; skillName: string | null; characterName: string }>
}

/** 心法统计项：按席位心法快照统计出场次数 */
export interface SkillUsageStat {
  skillName: string
  count: number
}

/** 角色 / 用户档案统计结果 */
export interface CharacterProfile {
  entries: CharacterSessionEntry[]
  /** 参与场次：有席位的进行中约战场次数 */
  sessionCount: number
  /** 已排席位：占据的席位总数 */
  seatCount: number
  /** 心法统计：按席位心法快照统计（角色改过心法时能同时看到历史快照与当前心法） */
  skillStats: SkillUsageStat[]
}

function aggregateSkillStats(entries: CharacterSessionEntry[]): SkillUsageStat[] {
  const counts = new Map<string, number>()
  for (const entry of entries) {
    for (const seat of entry.seats) {
      const name = seat.skillName || '待定心法'
      counts.set(name, (counts.get(name) ?? 0) + 1)
    }
  }
  return [...counts.entries()]
    .map(([skillName, count]) => ({ skillName, count }))
    .sort((a, b) => b.count - a.count || a.skillName.localeCompare(b.skillName, 'zh-CN'))
}

/** 根据场次数据统计某个角色的档案（只统计进行中的场次） */
export function buildCharacterProfile(character: Character, sessions: ResolvedSession[]): CharacterProfile {
  const entries: CharacterSessionEntry[] = []
  let seatCount = 0
  for (const session of sessions) {
    if (session.status !== 'active') continue
    const seats = session.seats
      .filter((seat) => seat.character?.id === character.id)
      .map((seat) => ({ seatIndex: seat.seatIndex, skillName: seat.skill?.name ?? null, characterName: character.nickname }))
    if (seats.length === 0) continue
    entries.push({ session, seats })
    seatCount += seats.length
  }
  return { entries, sessionCount: entries.length, seatCount, skillStats: aggregateSkillStats(entries) }
}

/** 根据场次数据统计某个用户名下全部角色的档案（用户档案：参与场次 / 已排席位 / 心法统计 / 全部安排） */
export function buildUserProfile(ownerUserId: number, sessions: ResolvedSession[]): CharacterProfile {
  const entries: CharacterSessionEntry[] = []
  let seatCount = 0
  for (const session of sessions) {
    if (session.status !== 'active') continue
    const seats = session.seats
      .filter((seat) => seat.character?.user_id === ownerUserId)
      .map((seat) => ({ seatIndex: seat.seatIndex, skillName: seat.skill?.name ?? null, characterName: seat.character?.nickname ?? '角色' }))
    if (seats.length === 0) continue
    entries.push({ session, seats })
    seatCount += seats.length
  }
  return { entries, sessionCount: entries.length, seatCount, skillStats: aggregateSkillStats(entries) }
}

/** 档案 / 复制文本里一条安排的日期文案：12月31日 星期三 */
export function formatSessionDateLabel(playDate: string): string {
  const date = parseDateKey(playDate)
  return `${formatMonthDay(date)} ${WEEKDAY_FULL[date.getDay()]}`
}

/**
 * 把一场约战拼成一行可复制的纯文本，用于微信群接龙 / 转发（席位按实际队伍人数动态拼接）：
 * 【剑三约战】12月31日 周三 19:00-21:00（33PVP模式 · 3人）｜队员一：青衫（梦江南 · 离经易道）｜队员二：虚位以待｜…｜备注：固定队上分｜由 青衫 创建
 * 公开复制文案只包含角色昵称 / 区服 / 心法，不包含剑网三账号名称。
 */
export function formatSessionCopyText(session: ResolvedSession): string {
  const date = parseDateKey(session.play_date)
  const modeText = getTeamModeName(session.mode)
  const head = `【剑三约战】${formatMonthDay(date)} ${WEEKDAY_SHORT[date.getDay()]} ${session.start_time}-${session.end_time}（${modeText} · ${session.team_size}人）`

  const seatTexts = session.seats.map((seat) => {
    const label = getSeatLabel(seat.seatIndex)
    if (seat.character && seat.skill) {
      return `${label}：${seat.character.nickname}（${formatServerName(seat.character.server_name)} · ${seat.skill.name}）`
    }
    if (seat.character) return `${label}：${seat.character.nickname}（待定心法）`
    return `${label}：虚位以待`
  })

  const parts = [head, ...seatTexts]
  if (session.note) parts.push(`备注：${session.note}`)
  parts.push(`由 ${session.creator_name} 创建`)
  return parts.join('｜')
}
