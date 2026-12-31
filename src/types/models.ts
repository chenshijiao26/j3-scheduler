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
  /** 席位序号：1=队员一，2=队员二 … N=队员N（按场次实际队伍人数动态生成） */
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
  /** 创建人身份昵称快照（兼容历史数据） */
  creator_name: string
  /** 创建人账号 id（权限判断优先使用） */
  creator_user_id: number | null
  /** 创建身份 id */
  creator_identity_id: number | null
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
  /** 对象类型：user / session / identity / skill */
  target_type: string | null
  /** 对象 id（字符串保存，兼容历史 / 非数字主键） */
  target_id: string | null
  /** 操作内容说明 */
  detail: string
  created_at: string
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
  /** 组队模式 */
  mode: TeamModeKey
  /** 实际队伍人数（2 人模式固定 2 人；其余 2~模式上限） */
  teamSize: number
  /** 创建身份（必须是当前账号名下的身份；管理员调整时保留原创建身份） */
  creatorIdentityId: number | null
  /** 按实际队伍人数动态生成的席位（队员一 … 队员N） */
  seats: SeatDraft[]
}
