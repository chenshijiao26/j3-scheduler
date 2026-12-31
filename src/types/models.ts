/** 心法定位标签（V2.1 阶段 1）：输出 / 奶 / T */
export type RoleTag = '输出' | '奶' | 'T'

/** 心法：对应 skills 表（心法图鉴） */
export interface Skill {
  id: number
  name: string
  /** 圆形图标里的 1~2 个字，例如「离经」「紫霞」 */
  icon_text: string
  /** 图标主色（十六进制） */
  color: string
  /** 旧版门派字段（兼容历史数据；新代码请使用 sect） */
  category: string | null
  /** 所属门派 / 流派，例如「万花」「无相楼」（V2.1 阶段 1） */
  sect: string | null
  /** 定位标签：输出 / 奶 / T（V2.1 阶段 1） */
  role_tag: RoleTag | null
  description: string | null
}

/**
 * 剑网三账号（V2.1 阶段 2）：对应 jx3_accounts 表。
 * 属于某个登录用户，名称 / 备注完全自定义，仅作内部逻辑分组与「同账号互斥」依据；
 * 不会展示在公开排班卡片上，只在「我的账号/角色」、个人档案与管理后台可见可改。
 */
export interface Jx3Account {
  id: number
  /** 所属登录用户 id */
  user_id: number
  /** 所属登录用户名（展示用） */
  owner_username: string
  /** 自定义账号名称（同一用户下唯一） */
  name: string
  /** 可选备注 */
  note: string | null
}

/**
 * 角色（V2.1 阶段 2）：对应 characters 表。
 * 属于某个剑网三账号；默认一角色一心法（skill_id），带区服（server_name）。
 */
export interface Character {
  id: number
  /** 所属剑网三账号 id */
  jx3_account_id: number
  /** 所属登录用户 id（冗余字段，便于按用户过滤） */
  user_id: number
  /** 所属登录用户名（公开排班卡片展示的「用户」） */
  owner_username: string
  /** 所属剑网三账号名称（内部选择器 / 名册分组 / 后台展示） */
  account_name: string
  /** 角色昵称 */
  nickname: string
  /** 区服名（如 梦江南）；历史迁移角色可能为空，需要用户补全 */
  server_name: string | null
  /** 该角色唯一心法 id */
  skill_id: number
  /** 头像底色（十六进制） */
  avatar_color: string | null
  /** 是否已归档：归档后不能再被排班或报名，但历史场次记录保留 */
  is_archived: boolean
}

/** 新增 / 编辑剑网三账号提交的数据 */
export interface AccountInput {
  name: string
  note: string
}

/** 新增 / 编辑角色提交的数据 */
export interface CharacterInput {
  /** 创建时必填：所属剑网三账号 id；编辑时不可更改所属账号 */
  jx3AccountId?: number | null
  nickname: string
  serverName: string
  skillId: number
  avatarColor: string
}

/** 席位：对应 session_seats 表，绑定「角色」+ 席位心法快照 */
export interface SessionSeat {
  id: number
  /** 席位序号：1=队员一，2=队员二 … N=队员N（按场次实际队伍人数动态生成） */
  seat_index: number
  /** 席位绑定的角色（V2.1 阶段 2 起，不再直接绑定旧身份） */
  character_id: number | null
  /** 席位心法快照（角色上阵当时的心法；角色之后改心法不会改写历史显示） */
  skill_id: number | null
  /** 创建人手动锁定排班后为 true */
  is_locked: boolean
  /** 通过空位报名入座的账号用户名快照 */
  signed_up_by: string | null
  /** 报名者账号 id（判断「我的报名」优先用它） */
  signed_up_by_user_id: number | null
}

/** 组队模式 key（与 server/teamModes.mjs 一致） */
export type TeamModeKey =
  | '22PVP'
  | '33PVP'
  | 'YANGDAO'
  | '55PVP'
  | 'JUEJING'
  | 'DUNGEON10'
  | 'RAID25_NORMAL'
  | 'RAID25_CHALLENGE'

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
  /** 创建人角色昵称快照（兼容历史数据） */
  creator_name: string
  /** 创建人账号 id（权限判断优先使用） */
  creator_user_id: number | null
  /** 创建角色 id（V2.1 阶段 2 起记录） */
  creator_character_id: number | null
  status: 'active' | 'cancelled'
  /** 组队模式（V2 阶段 3；历史场次默认 33PVP） */
  mode: TeamModeKey
  /** 实际队伍人数（2~25，按模式上限动态生成席位） */
  team_size: number
  /** 是否被管理员（非创建人）强制调整过 */
  admin_adjusted: boolean
  /** 进行管理员调整的管理员用户名 */
  admin_adjusted_by: string | null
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
  /** 所属门派 / 流派（必填，V2.1 阶段 1） */
  sect: string
  /** 定位标签：输出 / 奶 / T（必填，V2.1 阶段 1） */
  roleTag: RoleTag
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

/** 审计日志条目：对应 audit_logs 表（操作人 / 动作 / 对象 / 内容 / 时间） */
export interface AuditLog {
  id: number
  /** 操作人账号 id；登录失败等未登录场景为 null */
  actor_id: number | null
  /** 操作人用户名（登录失败时为尝试登录的用户名） */
  actor_name: string
  /** 动作代码，如 login / reset_password / admin_adjust_session */
  action: string
  /** 对象类型：user / session / character / account / skill */
  target_type: string | null
  /** 对象 id（字符串保存，兼容历史 / 非数字主键） */
  target_id: string | null
  /** 操作内容说明 */
  detail: string
  created_at: string
}

/** 顶部导航标签页 */
export type TabKey = 'schedule' | 'roster' | 'characters' | 'skills' | 'admin'

/** 新建 / 编辑场次时，单个席位的选择结果：绑定 1 个角色（心法取该角色的心法） */
export interface SeatDraft {
  characterId: number | null
}

/** 新建 / 编辑 / 复制场次表单提交的数据 */
export interface NewSessionInput {
  playDate: string
  startTime: string
  endTime: string
  note: string
  /** 组队模式 */
  mode: TeamModeKey
  /** 实际队伍人数（2 人模式固定 2 人；其余 2~模式上限） */
  teamSize: number
  /** 创建角色（必须是当前账号名下的角色；管理员调整时保留原创建角色） */
  creatorCharacterId: number | null
  /** 按实际队伍人数动态生成的席位（队员一 … 队员N） */
  seats: SeatDraft[]
}
