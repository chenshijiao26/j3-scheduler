/** 心法：对应 skills 表（心法图鉴） */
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

/**
 * 游戏身份（角色）：对应 game_identities 表。
 * 一个注册账号可以拥有多个游戏身份，身份只能由本人创建和管理，管理员可治理。
 */
export interface GameIdentity {
  id: number
  /** 所属账号 id */
  user_id: number
  /** 所属账号用户名（供身份名册 / 档案 / 管理后台展示） */
  owner_username: string
  /** 身份昵称 / 角色名（同一账号下唯一） */
  nickname: string
  /** 可选绑定的剑三账号（允许不绑定） */
  game_account: string | null
  /** 可选绑定的区服 / 角色信息（允许不绑定） */
  server_name: string | null
  /** 头像底色（十六进制） */
  avatar_color: string | null
  /** 是否已归档：归档后不能再被排班或报名，但历史场次记录保留 */
  is_archived: boolean
}

/** 身份拥有的心法关联：identity_skills 表 */
export interface IdentitySkill {
  identity_id: number
  skill_id: number
}

/** 新增 / 编辑游戏身份时提交的数据 */
export interface IdentityInput {
  nickname: string
  gameAccount: string
  serverName: string
  avatarColor: string
  /** 该身份拥有的心法 id 列表（至少 1 个） */
  skillIds: number[]
}

/** 席位：对应 session_seats 表，绑定「身份 + 该身份下的一个心法」 */
export interface SessionSeat {
  id: number
  /** 席位序号：1=队员一，2=队员二，3=队员三 */
  seat_index: number
  /** 席位绑定的游戏身份（不再直接绑定账号） */
  identity_id: number | null
  skill_id: number | null
  /** 创建人手动锁定排班后为 true */
  is_locked: boolean
  /** 通过空位报名入座的账号用户名快照 */
  signed_up_by: string | null
  /** 报名者账号 id（判断「我的报名」优先用它） */
  signed_up_by_user_id: number | null
}

/** 场次：对应 sessions 表 */
export interface ArenaSession {
  id: number
  /** 约战日期，格式 YYYY-MM-DD */
  play_date: string
  /** 开始时间，格式 HH:MM */
  start_time: string
  /** 结束时间，格式 HH:MM */
  end_time: string
  note: string | null
  /** 创建人身份昵称快照（兼容历史数据） */
  creator_name: string
  /** 创建人账号 id（权限判断优先使用） */
  creator_user_id: number | null
  /** 创建身份 id */
  creator_identity_id: number | null
  status: 'active' | 'cancelled'
  created_at: string
  seats: SessionSeat[]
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
export type TabKey = 'schedule' | 'roster' | 'identities' | 'skills' | 'admin'

/** 新建 / 编辑场次时，单个席位的选择结果：身份 + 该身份下的心法 */
export interface SeatDraft {
  identityId: number | null
  skillId: number | null
}

/** 新建 / 编辑 / 复制场次表单提交的数据 */
export interface NewSessionInput {
  playDate: string
  startTime: string
  endTime: string
  note: string
  /** 创建身份（必须是当前账号名下的身份） */
  creatorIdentityId: number | null
  /** 队员一 / 队员二 / 队员三 的身份与心法 */
  seats: [SeatDraft, SeatDraft, SeatDraft]
}
