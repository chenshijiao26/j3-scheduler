/** 心法：对应云数据库 skills 表（心法图鉴） */
export interface Skill {
  id: number
  name: string
  /** 圆形图标里的 1~2 个字，例如「离经」「紫霞」 */
  icon_text: string
  /** 图标主色（十六进制） */
  color: string
  /** 所属门派，例如「万花」 */
  category: string | null
  description: string | null
}

/** 队友：对应云数据库 teammates 表（队友名册） */
export interface Teammate {
  id: number
  /** 群友昵称，同时作为轻量身份标识（唯一） */
  nickname: string
  /** 关联的游戏角色，例如「蝶恋花·青衫客」 */
  role_name: string | null
  /** 头像底色（十六进制） */
  avatar_color: string | null
}

/** 席位：对应云数据库 session_seats 表，每场约战固定三个席位 */
export interface SessionSeat {
  id: number
  /** 席位序号：1=队员一，2=队员二，3=队员三 */
  seat_index: number
  teammate_id: number | null
  skill_id: number | null
  /** 创建人手动锁定排班后为 true（第三阶段启用） */
  is_locked: boolean
  /** 通过空位报名入座的群友昵称（第三阶段启用） */
  signed_up_by: string | null
}

/** 场次：对应云数据库 sessions 表 */
export interface ArenaSession {
  id: number
  /** 约战日期，格式 YYYY-MM-DD */
  play_date: string
  /** 开始时间，格式 HH:MM */
  start_time: string
  /** 结束时间，格式 HH:MM */
  end_time: string
  note: string | null
  /** 创建人昵称快照（用于判断编辑 / 删除权限） */
  creator_name: string
  /** 创建人对应的队友 id（不在名册中则为 null） */
  creator_teammate_id: number | null
  status: 'active' | 'cancelled'
  created_at: string
  seats: SessionSeat[]
}

/** 队友与擅长心法的关联：对应云数据库 teammate_skills 表（多对多） */
export interface TeammateSkill {
  teammate_id: number
  skill_id: number
}

/** 新增 / 编辑队友时提交的数据 */
export interface TeammateInput {
  /** 群友昵称（唯一） */
  nickname: string
  /** 关联的游戏角色（选填） */
  roleName: string
  /** 头像底色（十六进制） */
  avatarColor: string
  /** 擅长心法 id 列表（写入 teammate_skills 表） */
  skillIds: number[]
}

/** 新增 / 编辑心法时提交的数据 */
export interface SkillInput {
  /** 心法名称（唯一） */
  name: string
  /** 图标里的 1~2 个字 */
  iconText: string
  /** 图标主色（十六进制） */
  color: string
  /** 所属门派（选填） */
  category: string
  /** 一句话说明（选填） */
  description: string
}

/** 账号角色：普通用户 / 管理员 / 超级管理员 */
export type UserRole = 'user' | 'admin' | 'super_admin'

/** 登录用户（V2 自建账号体系） */
export interface AuthUser {
  id: number
  username: string
  role: UserRole
  isActive: boolean
  mustChangePassword: boolean
  createdAt: string
  lastLoginAt: string | null
}

/** 管理员后台展示的用户行 */
export interface AdminUser extends AuthUser {
  updatedAt: string
  /** 当前有效登录会话数 */
  activeSessions: number
}

/** 顶部导航标签页 */
export type TabKey = 'schedule' | 'roster' | 'skills' | 'admin'

/** 新建场次时，单个席位的选择结果 */
export interface SeatDraft {
  teammateId: number | null
  skillId: number | null
}

/** 新建场次表单提交的数据 */
export interface NewSessionInput {
  playDate: string
  startTime: string
  endTime: string
  note: string
  /** 队员一 / 队员二 / 队员三 的队友与心法 */
  seats: [SeatDraft, SeatDraft, SeatDraft]
}
