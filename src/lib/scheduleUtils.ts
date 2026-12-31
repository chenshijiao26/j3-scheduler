import type { ArenaSession, Character, SessionSeat, Skill } from '../types/models'

/** 席位解析结果：把 character_id / skill_id 换成完整的角色与心法对象，方便卡片直接渲染 */
export interface ResolvedSeat {
  /** session_seats 行的主键（报名者取消自己的席位时用来精确更新） */
  id: number | null
  seatIndex: number
  /** 席位绑定的角色（V2.1 阶段 2 起） */
  character: Character | null
  /** 席位心法快照（角色上阵当时的心法；可能因角色之后改心法而与角色当前心法不同） */
  skill: Skill | null
  /** 创建人已锁定排班：报名者不能再自行取消 */
  isLocked: boolean
  /** 报名者账号用户名快照 */
  signedUpBy: string | null
  /** 报名者账号 id：判断「我的报名」优先用它 */
  signedUpByUserId: number | null
}

/** 场次展示模型：原始场次 + 按实际队伍人数解析后的席位 + 就位人数 */
export interface ResolvedSession extends Omit<ArenaSession, 'seats'> {
  seats: ResolvedSeat[]
  /** 已就位人数：角色与心法都已确定的席位数（0 ~ team_size） */
  readyCount: number
}

/** 一个席位是否「已就位」：角色和心法都已安排 */
export function isSeatReady(seat: ResolvedSeat | undefined): boolean {
  return Boolean(seat?.character && seat?.skill)
}

/** 把席位原始行解析成 ResolvedSeat（空位返回空字段） */
function resolveSeat(
  seat: SessionSeat | undefined,
  seatIndex: number,
  characterMap: Map<number, Character>,
  skillMap: Map<number, Skill>,
): ResolvedSeat {
  const character = seat?.character_id != null ? characterMap.get(seat.character_id) ?? null : null
  const snapshotSkill = seat?.skill_id != null ? skillMap.get(seat.skill_id) ?? null : null
  const fallbackSkill = character ? skillMap.get(character.skill_id) ?? null : null
  return {
    id: seat?.id ?? null,
    seatIndex,
    character,
    skill: snapshotSkill ?? fallbackSkill,
    isLocked: seat?.is_locked ?? false,
    signedUpBy: seat?.signed_up_by ?? null,
    signedUpByUserId: seat?.signed_up_by_user_id ?? null,
  }
}

/** 场次实际队伍人数：限制在 2~25，历史数据缺字段时回退为 3 人 */
export function getSessionTeamSize(session: Pick<ArenaSession, 'team_size'>): number {
  const size = Number(session.team_size) || 3
  return Math.min(25, Math.max(2, size))
}

/** 大规模场次（10 人 / 25 人）：页面用紧凑网格展示席位，避免卡片过长 */
export function isLargeSession(session: Pick<ArenaSession, 'team_size'>): boolean {
  return getSessionTeamSize(session) >= 10
}

/**
 * 批量解析场次（按日期、开始时间排序）。
 * 已取消的场次也会保留并解析，页面用淡色「已取消」样式展示，方便创建人恢复或删除；
 * 统计数字、角色档案与心法出场统计由上层只取 status === 'active' 的场次。
 * 席位按实际队伍人数动态生成（队员一 … 队员N），缺少的席位行按空席位补齐。
 * 注意：这里传入全部角色（包含已归档），保证历史场次仍能显示当时上阵的角色。
 */
export function resolveSessions(sessions: ArenaSession[], characters: Character[], skills: Skill[]): ResolvedSession[] {
  const characterMap = new Map(characters.map((item) => [item.id, item]))
  const skillMap = new Map(skills.map((item) => [item.id, item]))

  return sessions
    .map((session) => {
      const teamSize = getSessionTeamSize(session)
      const seats = Array.from({ length: teamSize }, (_, index) => {
        const seatIndex = index + 1
        return resolveSeat(
          session.seats.find((seat) => seat.seat_index === seatIndex),
          seatIndex,
          characterMap,
          skillMap,
        )
      })
      return {
        ...session,
        team_size: teamSize,
        seats,
        readyCount: seats.filter(isSeatReady).length,
      }
    })
    .sort((a, b) => {
      if (a.play_date !== b.play_date) return a.play_date < b.play_date ? -1 : 1
      return a.start_time < b.start_time ? -1 : a.start_time > b.start_time ? 1 : 0
    })
}
