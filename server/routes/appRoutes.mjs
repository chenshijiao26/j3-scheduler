/**
 * 业务数据 API（V2.1 阶段 2：用户 → 剑网三账号 → 角色 三层结构 + 同账号互斥）。
 *
 * 安全与业务规则（均在服务端强制校验，不能只靠前端隐藏）：
 *  - 所有路由先经 server.mjs 的 requireAuth，未登录返回 401；
 *  - 剑网三账号 / 角色只能由本人创建与管理，管理员可查看并治理任意用户的账号与角色；
 *  - 席位绑定「角色」，角色的心法默认为一角色一心法；席位保存当时的心法快照（skill_id），
 *    之后角色改心法不会改写历史场次显示；
 *  - 同队互斥：同一场约战内同一个剑网三账号只能出现一次（账号下多个角色也不行）→ 409 MUTEX_CONFLICT；
 *  - 同时间段互斥：同一日期且时间段有交集（严格 start < 对方结束 && end > 对方开始，首尾相接不算冲突）时，
 *    同一个剑网三账号下任何角色都不能同时排入两场进行中的约战 → 409 MUTEX_CONFLICT；
 *  - 报名只能使用自己名下未归档的角色；
 *  - 创建人负责编辑 / 取消 / 删除 / 锁定自己的场次；管理员（admin / super_admin）可强制调整任意场次；
 *    管理员调整排班同样受互斥规则限制，确需强制覆盖时必须显式传 force:true（前端二次确认后提交），
 *    服务端校验管理员身份、放行并写入 admin_force_override 审计日志；
 *  - 管理员强制调整他人场次时不能更换原创建角色，场次会标注「管理员调整」。
 */
import { query, transaction } from '../db/database.mjs'
import { requireRole } from '../auth/session.mjs'
import { writeAuditLog } from '../audit/auditLog.mjs'
import { HttpError, sendJson } from '../http.mjs'
import { DEFAULT_TEAM_MODE_KEY, clampTeamSize, findTeamMode, getSeatLabel, getTeamModeOrDefault } from '../teamModes.mjs'
import { SKILL_ROLE_TAGS } from '../skillCatalog.mjs'

const HEX_COLOR_PATTERN = /^#[0-9a-fA-F]{6}$/
/** 区服名规范：2~12 位中文 / 字母 / 数字 / 间隔号，不允许填「电信区 / 双线区」这类大区 */
const SERVER_NAME_PATTERN = /^[\u4e00-\u9fa5A-Za-z0-9·]{2,12}$/
const SERVER_REGION_PATTERN = /^(电信|双线|网通|移动|点卡|月卡|大区)/
const MUTEX_CONFLICT_CODE = 'MUTEX_CONFLICT'

function nowIso() {
  return new Date().toISOString()
}

function bool(value) {
  return Boolean(value)
}

function normalizeSession(row, seats) {
  return {
    id: Number(row.id),
    play_date: String(row.play_date).slice(0, 10),
    start_time: row.start_time,
    end_time: row.end_time,
    note: row.note,
    creator_name: row.creator_name,
    creator_user_id: row.creator_user_id == null ? null : Number(row.creator_user_id),
    creator_character_id: row.creator_character_id == null ? null : Number(row.creator_character_id),
    status: row.status,
    // 组队模式与动态队伍人数（V2 阶段 3；历史场次默认 33PVP / 3 人）
    mode: row.mode || DEFAULT_TEAM_MODE_KEY,
    team_size: Number(row.team_size) || 3,
    // 是否被管理员（非创建人）强制调整过
    admin_adjusted: bool(row.admin_adjusted),
    admin_adjusted_by: row.admin_adjusted_by ?? null,
    created_at: row.created_at,
    seats: seats.map((seat) => ({
      id: Number(seat.id),
      seat_index: Number(seat.seat_index),
      character_id: seat.character_id == null ? null : Number(seat.character_id),
      skill_id: seat.skill_id == null ? null : Number(seat.skill_id),
      is_locked: bool(seat.is_locked),
      signed_up_by: seat.signed_up_by,
      signed_up_by_user_id: seat.signed_up_by_user_id == null ? null : Number(seat.signed_up_by_user_id),
    })),
  }
}

/** 一次性返回全站业务数据：前端轮询只需 1 个请求 */
export async function handleBootstrap(req, res) {
  const [sessionRows, seatRows, accountRows, characterRows, skillRows] = await Promise.all([
    query('SELECT * FROM sessions ORDER BY play_date, start_time, id'),
    query('SELECT * FROM session_seats ORDER BY session_id, seat_index'),
    query(
      `SELECT a.*, u.username AS owner_username
       FROM jx3_accounts a
       JOIN users u ON u.id = a.user_id
       ORDER BY a.id`,
    ),
    query(
      `SELECT c.*, a.name AS account_name, u.username AS owner_username
       FROM characters c
       JOIN jx3_accounts a ON a.id = c.jx3_account_id
       JOIN users u ON u.id = c.user_id
       ORDER BY c.id`,
    ),
    query('SELECT id, name, icon_text, color, category, sect, role_tag, description FROM skills ORDER BY id'),
  ])
  const seatsBySession = new Map()
  for (const seat of seatRows) {
    const key = Number(seat.session_id)
    if (!seatsBySession.has(key)) seatsBySession.set(key, [])
    seatsBySession.get(key).push(seat)
  }
  sendJson(res, 200, {
    sessions: sessionRows.map((row) => normalizeSession(row, seatsBySession.get(Number(row.id)) || [])),
    accounts: accountRows.map((row) => ({
      id: Number(row.id),
      user_id: Number(row.user_id),
      owner_username: row.owner_username,
      name: row.name,
      note: row.note ?? null,
    })),
    characters: characterRows.map((row) => ({
      id: Number(row.id),
      jx3_account_id: Number(row.jx3_account_id),
      user_id: Number(row.user_id),
      owner_username: row.owner_username,
      account_name: row.account_name,
      nickname: row.nickname,
      server_name: row.server_name ?? null,
      skill_id: Number(row.skill_id),
      avatar_color: row.avatar_color || '#2563EB',
      is_archived: bool(row.is_archived),
    })),
    skills: skillRows.map((row) => ({ ...row, id: Number(row.id) })),
  })
}

/* ------------------------------ 剑网三账号 ------------------------------ */

function validateAccountInput(body) {
  const name = String(body.name || '').trim()
  const note = String(body.note || '').trim()
  if (!name) throw new HttpError(400, '请填写剑网三账号名称 / 备注名')
  if (Array.from(name).length > 30) throw new HttpError(400, '剑网三账号名称最多 30 个字')
  if (Array.from(note).length > 100) throw new HttpError(400, '账号备注最多 100 个字')
  return { name, note: note || null }
}

async function findAccountOrThrow(accountId) {
  const rows = await query('SELECT * FROM jx3_accounts WHERE id = ?', [accountId])
  if (!rows.length) throw new HttpError(404, '剑网三账号不存在')
  return rows[0]
}

/** 账号归属校验：本人或管理员 */
function assertAccountOwnerOrAdmin(account, user) {
  if (Number(account.user_id) !== user.id) {
    requireRole(user, 'admin', 'super_admin')
  }
}

/** POST /api/jx3-accounts：创建自己的剑网三账号（仅作内部逻辑分组与同账号互斥，不需要与真实账号一致） */
export async function handleCreateAccount(req, res, body) {
  const user = req.authUser
  const input = validateAccountInput(body)
  const duplicate = await query('SELECT id FROM jx3_accounts WHERE user_id = ? AND name = ?', [user.id, input.name])
  if (duplicate.length) throw new HttpError(409, `你已经有一个名为「${input.name}」的剑网三账号了，换个名称吧`)
  const now = nowIso()
  const created = await query(
    `INSERT INTO jx3_accounts (user_id, name, note, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?) RETURNING id`,
    [user.id, input.name, input.note, now, now],
  )
  const accountId = Number(created[0].id)
  await writeAuditLog({
    actorId: user.id,
    actorName: user.username,
    action: 'create_account',
    targetType: 'account',
    targetId: accountId,
    detail: `创建剑网三账号「${input.name}」`,
  })
  sendJson(res, 201, { id: accountId })
}

/** PUT /api/jx3-accounts/:id：本人或管理员重命名 / 修改备注（不改变所属用户与历史引用） */
export async function handleUpdateAccount(req, res, body, accountId) {
  const user = req.authUser
  const account = await findAccountOrThrow(accountId)
  assertAccountOwnerOrAdmin(account, user)
  const input = validateAccountInput(body)
  const duplicate = await query('SELECT id FROM jx3_accounts WHERE user_id = ? AND name = ? AND id <> ?', [
    account.user_id,
    input.name,
    accountId,
  ])
  if (duplicate.length) throw new HttpError(409, `该用户下已有名为「${input.name}」的剑网三账号，换个名称吧`)
  await query('UPDATE jx3_accounts SET name = ?, note = ?, updated_at = ? WHERE id = ?', [
    input.name,
    input.note,
    nowIso(),
    accountId,
  ])
  const adminOnOther = Number(account.user_id) !== user.id && isAdminUser(user)
  await writeAuditLog({
    actorId: user.id,
    actorName: user.username,
    action: adminOnOther ? 'admin_update_account' : 'update_account',
    targetType: 'account',
    targetId: accountId,
    detail: adminOnOther
      ? `管理员重命名用户 #${account.user_id} 的剑网三账号「${account.name}」为「${input.name}」`
      : `重命名剑网三账号「${account.name}」为「${input.name}」`,
  })
  sendJson(res, 200, { ok: true })
}

/**
 * DELETE /api/jx3-accounts/:id：本人或管理员删除账号。
 * 删除保护：账号下存在被历史场次引用的角色时禁止直接删除（409），需改用角色归档；
 * 账号内角色都未被引用时，连同其角色一并删除。
 */
export async function handleDeleteAccount(req, res, _body, accountId) {
  const actor = req.authUser
  const account = await findAccountOrThrow(accountId)
  assertAccountOwnerOrAdmin(account, actor)
  const chars = await query('SELECT id, nickname FROM characters WHERE jx3_account_id = ?', [accountId])
  let referenced = 0
  for (const char of chars) {
    const seatRefs = await query('SELECT COUNT(*) AS n FROM session_seats WHERE character_id = ?', [char.id])
    const creatorRefs = await query('SELECT COUNT(*) AS n FROM sessions WHERE creator_character_id = ?', [char.id])
    referenced += Number(seatRefs[0]?.n || 0) + Number(creatorRefs[0]?.n || 0)
  }
  if (referenced > 0) {
    throw new HttpError(
      409,
      `剑网三账号「${account.name}」下有角色已被 ${referenced} 条历史场次记录引用，不能直接删除；请先归档相关角色或保留账号`,
    )
  }
  await query('DELETE FROM jx3_accounts WHERE id = ?', [accountId])
  const adminOnOther = Number(account.user_id) !== actor.id && isAdminUser(actor)
  await writeAuditLog({
    actorId: actor.id,
    actorName: actor.username,
    action: adminOnOther ? 'admin_delete_account' : 'delete_account',
    targetType: 'account',
    targetId: accountId,
    detail: adminOnOther
      ? `管理员删除用户 #${account.user_id} 的剑网三账号「${account.name}」（含 ${chars.length} 个未引用角色）`
      : `删除剑网三账号「${account.name}」（含 ${chars.length} 个未引用角色）`,
  })
  sendJson(res, 200, { ok: true })
}

/* ------------------------------ 角色 ------------------------------ */

function normalizeServerName(raw) {
  const serverName = String(raw || '').trim()
  if (!serverName) throw new HttpError(400, '请填写区服名（例如：梦江南、唯我独尊、飞龙在天）')
  if (SERVER_REGION_PATTERN.test(serverName) || !SERVER_NAME_PATTERN.test(serverName)) {
    throw new HttpError(400, '区服请填写具体区服名（例如 梦江南、唯我独尊、飞龙在天），不要填「电信区 / 双线区」等大区或带空格的名字')
  }
  return serverName
}

async function validateCharacterInput(body) {
  const nickname = String(body.nickname || '').trim()
  const serverName = normalizeServerName(body.serverName)
  const skillId = Number(body.skillId)
  const avatarColor = String(body.avatarColor || '').trim() || '#2563EB'
  if (!nickname) throw new HttpError(400, '请填写角色昵称')
  if (Array.from(nickname).length > 24) throw new HttpError(400, '角色昵称最多 24 个字')
  if (!HEX_COLOR_PATTERN.test(avatarColor)) throw new HttpError(400, '头像底色格式不正确')
  if (!Number.isInteger(skillId) || skillId <= 0) throw new HttpError(400, '请为该角色选择 1 个心法')
  const skillRows = await query('SELECT id, name FROM skills WHERE id = ?', [skillId])
  if (!skillRows.length) throw new HttpError(400, '所选心法不存在，请刷新后重试')
  return { nickname, serverName, skillId, avatarColor: avatarColor.toUpperCase(), skillName: skillRows[0].name }
}

async function findCharacterOrThrow(characterId) {
  const rows = await query('SELECT * FROM characters WHERE id = ?', [characterId])
  if (!rows.length) throw new HttpError(404, '角色不存在')
  return rows[0]
}

/** 角色归属校验：本人或管理员 */
function assertCharacterOwnerOrAdmin(character, user) {
  if (Number(character.user_id) !== user.id) {
    requireRole(user, 'admin', 'super_admin')
  }
}

/** POST /api/characters：在指定剑网三账号下创建角色（角色昵称 + 区服 + 单个心法） */
export async function handleCreateCharacter(req, res, body) {
  const user = req.authUser
  const accountId = Number(body.jx3AccountId)
  if (!Number.isInteger(accountId) || accountId <= 0) throw new HttpError(400, '请选择该角色所属的剑网三账号')
  const account = await findAccountOrThrow(accountId)
  if (Number(account.user_id) !== user.id) throw new HttpError(403, '只能在你自己名下的剑网三账号里创建角色')
  const input = await validateCharacterInput(body)
  const duplicate = await query('SELECT id FROM characters WHERE jx3_account_id = ? AND nickname = ?', [
    accountId,
    input.nickname,
  ])
  if (duplicate.length) throw new HttpError(409, `该剑网三账号下已有名为「${input.nickname}」的角色，换个角色昵称吧`)
  const now = nowIso()
  const created = await query(
    `INSERT INTO characters
       (jx3_account_id, user_id, nickname, server_name, skill_id, avatar_color, is_archived, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?) RETURNING id`,
    [accountId, user.id, input.nickname, input.serverName, input.skillId, input.avatarColor, now, now],
  )
  const characterId = Number(created[0].id)
  await writeAuditLog({
    actorId: user.id,
    actorName: user.username,
    action: 'create_character',
    targetType: 'character',
    targetId: characterId,
    detail: `在账号「${account.name}」下创建角色「${input.nickname}」（${input.serverName} · ${input.skillName}）`,
  })
  sendJson(res, 201, { id: characterId })
}

/**
 * PUT /api/characters/:id：本人或管理员编辑角色（昵称 / 区服 / 心法 / 头像底色）。
 * 所属剑网三账号不可变更（避免历史席位的账号归属被改写）；修改心法只影响之后的新排班，
 * 历史席位保留当时的席位心法快照（session_seats.skill_id）。
 */
export async function handleUpdateCharacter(req, res, body, characterId) {
  const user = req.authUser
  const character = await findCharacterOrThrow(characterId)
  assertCharacterOwnerOrAdmin(character, user)
  const input = await validateCharacterInput(body)
  const duplicate = await query('SELECT id FROM characters WHERE jx3_account_id = ? AND nickname = ? AND id <> ?', [
    character.jx3_account_id,
    input.nickname,
    characterId,
  ])
  if (duplicate.length) throw new HttpError(409, `该剑网三账号下已有名为「${input.nickname}」的角色，换个角色昵称吧`)
  const previousSkillRows = await query('SELECT name FROM skills WHERE id = ?', [character.skill_id])
  const previousSkillName = previousSkillRows[0]?.name ?? '未知心法'
  await query(
    `UPDATE characters
     SET nickname = ?, server_name = ?, skill_id = ?, avatar_color = ?, updated_at = ?
     WHERE id = ?`,
    [input.nickname, input.serverName, input.skillId, input.avatarColor, nowIso(), characterId],
  )
  const adminOnOther = Number(character.user_id) !== user.id && isAdminUser(user)
  const skillChanged = Number(character.skill_id) !== input.skillId
  const skillNote = skillChanged
    ? `；心法由「${previousSkillName}」改为「${input.skillName}」，历史场次保留当时的心法快照`
    : ''
  await writeAuditLog({
    actorId: user.id,
    actorName: user.username,
    action: adminOnOther ? 'admin_update_character' : 'update_character',
    targetType: 'character',
    targetId: characterId,
    detail: adminOnOther
      ? `管理员编辑用户 #${character.user_id} 的角色「${input.nickname}」（原昵称「${character.nickname}」，区服 ${input.serverName}）${skillNote}`
      : `编辑角色「${input.nickname}」（${input.serverName}）${skillNote}`,
  })
  sendJson(res, 200, { ok: true })
}

/** PATCH /api/characters/:id/archive：归档 / 取消归档（归档后不可再被排班或报名，历史记录保留） */
export async function handleArchiveCharacter(req, res, body, characterId) {
  const actor = req.authUser
  const character = await findCharacterOrThrow(characterId)
  assertCharacterOwnerOrAdmin(character, actor)
  const archived = body.archived ? 1 : 0
  await query('UPDATE characters SET is_archived = ?, updated_at = ? WHERE id = ?', [archived, nowIso(), characterId])
  const adminOnOther = Number(character.user_id) !== actor.id && isAdminUser(actor)
  await writeAuditLog({
    actorId: actor.id,
    actorName: actor.username,
    action: adminOnOther
      ? archived
        ? 'admin_archive_character'
        : 'admin_unarchive_character'
      : archived
        ? 'archive_character'
        : 'unarchive_character',
    targetType: 'character',
    targetId: characterId,
    detail: adminOnOther
      ? `管理员${archived ? '归档' : '取消归档'}用户 #${character.user_id} 的角色「${character.nickname}」`
      : `${archived ? '归档' : '取消归档'}角色「${character.nickname}」`,
  })
  sendJson(res, 200, { ok: true })
}

/** DELETE /api/characters/:id：未被历史场次引用才允许删除；被引用时提示改用归档 */
export async function handleDeleteCharacter(req, res, _body, characterId) {
  const actor = req.authUser
  const character = await findCharacterOrThrow(characterId)
  assertCharacterOwnerOrAdmin(character, actor)
  const seatRefs = await query('SELECT COUNT(*) AS n FROM session_seats WHERE character_id = ?', [characterId])
  const creatorRefs = await query('SELECT COUNT(*) AS n FROM sessions WHERE creator_character_id = ?', [characterId])
  const referenced = Number(seatRefs[0]?.n || 0) + Number(creatorRefs[0]?.n || 0)
  if (referenced > 0) {
    throw new HttpError(
      409,
      `角色「${character.nickname}」已被 ${referenced} 条历史场次记录引用，不能直接删除；请改用「归档」保留历史排班`,
    )
  }
  await query('DELETE FROM characters WHERE id = ?', [characterId])
  const adminOnOther = Number(character.user_id) !== actor.id && isAdminUser(actor)
  await writeAuditLog({
    actorId: actor.id,
    actorName: actor.username,
    action: adminOnOther ? 'admin_delete_character' : 'delete_character',
    targetType: 'character',
    targetId: characterId,
    detail: adminOnOther
      ? `管理员删除用户 #${character.user_id} 的角色「${character.nickname}」`
      : `删除角色「${character.nickname}」`,
  })
  sendJson(res, 200, { ok: true })
}

/* ------------------------------ 场次 ------------------------------ */

async function getSessionOrThrow(sessionId) {
  const rows = await query('SELECT * FROM sessions WHERE id = ?', [sessionId])
  if (!rows.length) throw new HttpError(404, '场次不存在')
  return rows[0]
}

/** 创建人判断：优先按账号 id，兼容历史数据只有 creator_name 快照的情况 */
function isSessionCreator(session, user) {
  if (session.creator_user_id != null) return Number(session.creator_user_id) === user.id
  return session.creator_name === user.username
}

/** 是否管理员角色（admin / super_admin） */
function isAdminUser(user) {
  return user.role === 'admin' || user.role === 'super_admin'
}

/** 创建人负责编辑；管理员可强制调整任意场次，普通用户不能改他人场次 */
function assertCreatorOrAdmin(session, user) {
  if (isSessionCreator(session, user)) return
  if (isAdminUser(user)) return
  throw new HttpError(403, '只有这场约战的创建人或管理员才能操作')
}

/** 管理员强制调整：管理员操作了不属于自己的场次（用于标注「管理员调整」与写审计日志） */
function isAdminOverride(session, user) {
  return isAdminUser(user) && !isSessionCreator(session, user)
}

/**
 * 同时间段互斥：同一个剑网三账号在「同一日期且时间段有交集」的其他进行中场次里已经上阵时返回冲突场次。
 * 首尾相接不算冲突（start < 对方结束 && end > 对方开始）。
 */
async function findAccountOverlapConflict(character, playDate, startTime, endTime, excludeSessionId = null) {
  const rows = await query(
    `SELECT s.id, s.play_date, s.start_time, s.end_time
     FROM session_seats ss
     JOIN sessions s ON s.id = ss.session_id
     JOIN characters c ON c.id = ss.character_id
     WHERE c.jx3_account_id = ? AND s.status = 'active' AND s.play_date = ? AND s.id <> ?
       AND s.start_time < ? AND s.end_time > ?
     ORDER BY s.start_time LIMIT 1`,
    [character.jx3_account_id, playDate, excludeSessionId ?? -1, endTime, startTime],
  )
  return rows[0] ?? null
}

function describeOverlapConflict(character, conflict) {
  return `角色「${character.nickname}」所属的剑网三账号在 ${String(conflict.play_date).slice(0, 10)} ${conflict.start_time}-${conflict.end_time} 已有其他约战安排；同一时间段同一账号只能参与一个场次`
}

/**
 * 校验场次输入（V2.1 阶段 2：席位绑定角色 + 同账号互斥）：
 *  - 日期时间、组队模式、动态人数与席位数量校验（同 V2 阶段 3）；
 *  - 每席绑定 1 个角色（characterId），或留空；角色需存在且未归档（编辑时保留原席位上的已归档角色）；
 *  - 同队互斥：同一场约战内同一个剑网三账号只能出现一次；
 *  - 同时间段互斥：同一日期且时段有交集的其它进行中场次里不能出现同账号角色；
 *  - 互斥冲突统一返回 409 + code=MUTEX_CONFLICT；只有管理员显式 force=true 时放行并记录冲突说明；
 *  - 创建角色必须属于当前账号（编辑时允许保留原创建角色，管理员调整他人场次时保留原创建角色）。
 */
async function validateSessionInput(body, user, existingSession = null, options = {}) {
  const forceRequested = Boolean(body.force)
  const isAdmin = isAdminUser(user)
  if (forceRequested && !isAdmin) throw new HttpError(403, '只有管理员可以强制覆盖互斥限制')
  const force = forceRequested && isAdmin

  const playDate = String(body.playDate || '').slice(0, 10)
  const startTime = String(body.startTime || '')
  const endTime = String(body.endTime || '')
  const note = String(body.note || '').trim()
  const rawSeats = Array.isArray(body.seats) ? body.seats : []
  if (!/^\d{4}-\d{2}-\d{2}$/.test(playDate)) throw new HttpError(400, '请选择正确的约战日期')
  if (!/^\d{2}:\d{2}$/.test(startTime) || !/^\d{2}:\d{2}$/.test(endTime) || startTime >= endTime) {
    throw new HttpError(400, '请填写正确的开始与结束时间')
  }

  // 组队模式：旧客户端未传 mode 时按默认 33PVP 处理
  const modeKey = body.mode == null || body.mode === '' ? DEFAULT_TEAM_MODE_KEY : String(body.mode).trim()
  const modeInfo = findTeamMode(modeKey)
  if (!modeInfo) throw new HttpError(400, '请选择正确的组队模式')
  const requestedSize = body.teamSize == null ? rawSeats.length || modeInfo.maxSize : Number(body.teamSize)
  if (!modeInfo.fixedSize && (!Number.isInteger(requestedSize) || requestedSize < 2 || requestedSize > modeInfo.maxSize)) {
    throw new HttpError(400, `${modeInfo.name}的队伍人数需在 2 到 ${modeInfo.maxSize} 人之间`)
  }
  const teamSize = clampTeamSize(modeInfo, requestedSize)
  if (rawSeats.length !== teamSize) {
    throw new HttpError(400, `${modeInfo.name}（${teamSize} 人）需要填写 ${teamSize} 个席位，请刷新后重试`)
  }

  // 编辑场次时先取出现有席位：用于保留「同一角色未变」席位的心法与报名者快照
  const existingSeatsByIndex = new Map()
  const existingCharacters = new Map()
  if (existingSession) {
    const existingRows = await query('SELECT * FROM session_seats WHERE session_id = ?', [existingSession.id])
    for (const row of existingRows) existingSeatsByIndex.set(Number(row.seat_index), row)
    for (const row of existingRows) {
      if (row.character_id != null && !existingCharacters.has(Number(row.character_id))) {
        const charRows = await query('SELECT * FROM characters WHERE id = ?', [row.character_id])
        if (charRows[0]) existingCharacters.set(Number(row.character_id), charRows[0])
      }
    }
  }

  const conflicts = []
  const seenAccounts = new Map()
  const seats = []
  for (let index = 0; index < rawSeats.length; index += 1) {
    const raw = rawSeats[index] || {}
    const label = getSeatLabel(index + 1)
    const characterId =
      raw.characterId == null || raw.characterId === '' ? null : Number(raw.characterId)
    const oldSeat = existingSeatsByIndex.get(index + 1)
    const isUnchangedSeat =
      oldSeat != null && characterId != null && Number(oldSeat.character_id) === characterId
    let character = null
    let skillId = null
    if (characterId != null) {
      if (!Number.isInteger(characterId) || characterId <= 0) throw new HttpError(400, `${label}：所选角色无效，请重新选择`)
      // 编辑时保留原席位上的角色（可能已归档），否则都要求未归档
      character = isUnchangedSeat
        ? existingCharacters.get(characterId) || (await findCharacterOrThrow(characterId))
        : await findCharacterOrThrow(characterId)
      if (bool(character.is_archived) && !isUnchangedSeat) {
        throw new HttpError(400, `角色「${character.nickname}」已归档，不能再安排上阵`)
      }
      if (isUnchangedSeat && oldSeat.skill_id != null) {
        // 席位未换角色：保留当时的心法快照（之后角色改心法不改写历史显示）
        skillId = Number(oldSeat.skill_id)
      } else {
        skillId = Number(character.skill_id)
      }
      const previous = seenAccounts.get(Number(character.jx3_account_id))
      if (previous) {
        conflicts.push(
          `同一剑网三账号不能在同一场约战中出现多次：「${previous.nickname}」与「${character.nickname}」属于同一账号`,
        )
      } else {
        seenAccounts.set(Number(character.jx3_account_id), character)
      }
    }
    seats.push({ seatIndex: index + 1, characterId, character, skillId, label })
  }

  // 同时间段互斥：同一账号不能在同时段的其他进行中场次里出现
  const reportedAccountSessions = new Set()
  for (const seat of seats) {
    if (!seat.character) continue
    const conflict = await findAccountOverlapConflict(
      seat.character,
      playDate,
      startTime,
      endTime,
      existingSession?.id ?? null,
    )
    if (conflict) {
      const key = `${seat.character.jx3_account_id}:${conflict.id}`
      if (!reportedAccountSessions.has(key)) {
        reportedAccountSessions.add(key)
        conflicts.push(`${seat.label}：${describeOverlapConflict(seat.character, conflict)}`)
      }
    }
  }

  if (conflicts.length > 0 && !force) {
    throw new HttpError(409, conflicts[0], MUTEX_CONFLICT_CODE)
  }

  let creatorCharacter = null
  const rawCreatorCharacterId = body.creatorCharacterId == null ? null : Number(body.creatorCharacterId)
  if (rawCreatorCharacterId != null) {
    creatorCharacter = await findCharacterOrThrow(rawCreatorCharacterId)
    const isExistingCreator =
      existingSession != null &&
      existingSession.creator_character_id != null &&
      Number(existingSession.creator_character_id) === rawCreatorCharacterId
    // 普通创建 / 切换创建角色时，只能选自己名下的角色；管理员调整他人场次时保留原创建角色（不要求归属自己）
    if (!isExistingCreator && Number(creatorCharacter.user_id) !== user.id) {
      throw new HttpError(403, '创建角色只能选择自己名下的角色')
    }
    if (bool(creatorCharacter.is_archived) && !isExistingCreator) {
      throw new HttpError(400, '所选创建角色已归档，请选择其他角色')
    }
  } else if (existingSession?.creator_character_id != null) {
    creatorCharacter = await findCharacterOrThrow(Number(existingSession.creator_character_id))
  } else {
    throw new HttpError(400, '请选择创建角色（可在「我的账号/角色」中创建）')
  }

  return {
    playDate,
    startTime,
    endTime,
    note: note || null,
    mode: modeInfo.key,
    modeInfo,
    teamSize,
    seats,
    creatorCharacter,
    conflicts,
    forceApplied: force && conflicts.length > 0,
  }
}

/** 管理员强制覆盖互斥限制时单独写一条审计日志，便于审计日志里直接筛出 */
async function writeForceOverrideAudit(user, sessionId, conflicts, playDate, startTime, endTime) {
  await writeAuditLog({
    actorId: user.id,
    actorName: user.username,
    action: 'admin_force_override',
    targetType: 'session',
    targetId: sessionId,
    detail: `管理员强制覆盖互斥限制（场次 #${sessionId}，${playDate} ${startTime}-${endTime}）：${conflicts.join('；')}`,
  })
}

/** POST /api/sessions：新建场次 + 按实际队伍人数生成席位（事务保证原子性） */
export async function handleCreateSession(req, res, body) {
  const user = req.authUser
  const input = await validateSessionInput(body, user)
  const now = nowIso()
  const createdId = await transaction(async (run) => {
    const inserted = await run(
      `INSERT INTO sessions
         (play_date, start_time, end_time, note, creator_name, creator_teammate_id, creator_user_id, creator_identity_id,
          creator_character_id, status, mode, team_size, admin_adjusted, admin_adjusted_by, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, NULL, ?, NULL, ?, 'active', ?, ?, 0, NULL, ?, ?) RETURNING id`,
      [
        input.playDate,
        input.startTime,
        input.endTime,
        input.note,
        input.creatorCharacter.nickname,
        input.creatorCharacter.user_id,
        input.creatorCharacter.id,
        input.mode,
        input.teamSize,
        now,
        now,
      ],
    )
    const sessionId = Number(inserted[0].id)
    for (const seat of input.seats) {
      await run(
        `INSERT INTO session_seats
           (session_id, seat_index, teammate_id, identity_id, character_id, skill_id, is_locked,
            signed_up_by, signed_up_by_user_id, created_at, updated_at)
         VALUES (?, ?, NULL, NULL, ?, ?, 0, NULL, NULL, ?, ?)`,
        [sessionId, seat.seatIndex, seat.characterId, seat.skillId, now, now],
      )
    }
    return sessionId
  })
  await writeAuditLog({
    actorId: user.id,
    actorName: user.username,
    action: 'create_session',
    targetType: 'session',
    targetId: createdId,
    detail: `创建场次 #${createdId}（${input.playDate} ${input.startTime}-${input.endTime}，${input.modeInfo.name}，${input.teamSize} 人）`,
  })
  if (input.forceApplied) {
    await writeForceOverrideAudit(user, createdId, input.conflicts, input.playDate, input.startTime, input.endTime)
  }
  sendJson(res, 201, { id: createdId })
}

/** PUT /api/sessions/:id：编辑场次（创建人，或管理员强制调整并标注「管理员调整」） */
export async function handleUpdateSession(req, res, body, sessionId) {
  const user = req.authUser
  const session = await getSessionOrThrow(sessionId)
  assertCreatorOrAdmin(session, user)
  const input = await validateSessionInput(body, user, session)
  // 管理员调整他人场次时不能顺手更换创建角色（避免把场次归属改到自己名下）
  if (
    isAdminOverride(session, user) &&
    session.creator_character_id != null &&
    Number(input.creatorCharacter.id) !== Number(session.creator_character_id)
  ) {
    throw new HttpError(403, '管理员调整他人场次时需保留原创建角色，不能更换创建人')
  }

  const existing = await query('SELECT * FROM session_seats WHERE session_id = ?', [sessionId])
  const existingByIndex = new Map(existing.map((seat) => [Number(seat.seat_index), seat]))
  const now = nowIso()
  const adminOverride = isAdminOverride(session, user)
  const adminAdjusted = adminOverride ? 1 : bool(session.admin_adjusted) ? 1 : 0
  const adminAdjustedBy = adminOverride ? user.username : session.admin_adjusted_by
  // 创建角色没变时保留原 creator_name 快照（兼容历史数据），变更时跟随新创建角色
  const creatorChanged = Number(session.creator_character_id) !== Number(input.creatorCharacter.id)
  const creatorName = creatorChanged ? input.creatorCharacter.nickname : session.creator_name

  await transaction(async (run) => {
    await run(
      `UPDATE sessions
       SET play_date = ?, start_time = ?, end_time = ?, note = ?, mode = ?, team_size = ?,
           creator_character_id = ?, creator_name = ?, creator_user_id = ?,
           admin_adjusted = ?, admin_adjusted_by = ?, updated_at = ?
       WHERE id = ?`,
      [
        input.playDate,
        input.startTime,
        input.endTime,
        input.note,
        input.mode,
        input.teamSize,
        input.creatorCharacter.id,
        creatorName,
        input.creatorCharacter.user_id,
        adminAdjusted,
        adminAdjustedBy,
        now,
        sessionId,
      ],
    )
    for (const seat of input.seats) {
      const oldSeat = existingByIndex.get(seat.seatIndex)
      // 角色未变（例如只改备注）时保留原报名者；换了角色则清空报名者标记
      const keepSigner = seat.characterId != null && oldSeat && Number(oldSeat.character_id) === seat.characterId
      const signerName = keepSigner ? oldSeat.signed_up_by : null
      const signerUserId = keepSigner ? oldSeat.signed_up_by_user_id : null
      if (oldSeat) {
        await run(
          `UPDATE session_seats
           SET teammate_id = NULL, identity_id = NULL, character_id = ?, skill_id = ?,
               signed_up_by = ?, signed_up_by_user_id = ?, updated_at = ?
           WHERE id = ?`,
          [seat.characterId, seat.skillId, signerName, signerUserId, now, oldSeat.id],
        )
      } else {
        await run(
          `INSERT INTO session_seats
             (session_id, seat_index, teammate_id, identity_id, character_id, skill_id, is_locked,
              signed_up_by, signed_up_by_user_id, created_at, updated_at)
           VALUES (?, ?, NULL, NULL, ?, ?, 0, ?, ?, ?, ?)`,
          [sessionId, seat.seatIndex, seat.characterId, seat.skillId, signerName, signerUserId, now, now],
        )
      }
    }
    // 队伍人数调小时，删除多出来的席位（这些席位上的报名记录随席位一并移除）
    for (const oldSeat of existing) {
      if (Number(oldSeat.seat_index) > input.teamSize) {
        await run('DELETE FROM session_seats WHERE id = ?', [oldSeat.id])
      }
    }
  })

  if (adminOverride) {
    await writeAuditLog({
      actorId: user.id,
      actorName: user.username,
      action: 'admin_adjust_session',
      targetType: 'session',
      targetId: sessionId,
      detail: `管理员调整场次 #${sessionId}（${input.playDate} ${input.startTime}-${input.endTime}，${input.modeInfo.name}，${input.teamSize} 人）`,
    })
  } else {
    await writeAuditLog({
      actorId: user.id,
      actorName: user.username,
      action: 'update_session',
      targetType: 'session',
      targetId: sessionId,
      detail: `编辑场次 #${sessionId}（${input.playDate} ${input.startTime}-${input.endTime}，${input.modeInfo.name}，${input.teamSize} 人）`,
    })
  }
  if (input.forceApplied) {
    await writeForceOverrideAudit(user, sessionId, input.conflicts, input.playDate, input.startTime, input.endTime)
  }
  sendJson(res, 200, { ok: true })
}

/** DELETE /api/sessions/:id：删除场次（创建人，或管理员强制删除） */
export async function handleDeleteSession(req, res, _body, sessionId) {
  const user = req.authUser
  const session = await getSessionOrThrow(sessionId)
  assertCreatorOrAdmin(session, user)
  await query('DELETE FROM sessions WHERE id = ?', [sessionId])
  if (isAdminOverride(session, user)) {
    await writeAuditLog({
      actorId: user.id,
      actorName: user.username,
      action: 'admin_delete_session',
      targetType: 'session',
      targetId: sessionId,
      detail: `管理员删除场次 #${sessionId}（${String(session.play_date).slice(0, 10)} ${session.start_time}-${session.end_time}，创建人 ${session.creator_name}）`,
    })
  } else {
    await writeAuditLog({
      actorId: user.id,
      actorName: user.username,
      action: 'delete_session',
      targetType: 'session',
      targetId: sessionId,
      detail: `删除场次 #${sessionId}（${String(session.play_date).slice(0, 10)} ${session.start_time}-${session.end_time}）`,
    })
  }
  sendJson(res, 200, { ok: true })
}

/** PATCH /api/sessions/:id/status：取消 / 恢复场次（创建人，或管理员强制调整并标注） */
export async function handleSetSessionStatus(req, res, body, sessionId) {
  const user = req.authUser
  const session = await getSessionOrThrow(sessionId)
  assertCreatorOrAdmin(session, user)
  const status = body.status
  if (status !== 'active' && status !== 'cancelled') throw new HttpError(400, '无效的场次状态')
  const adminOverride = isAdminOverride(session, user)
  const adminAdjusted = adminOverride ? 1 : bool(session.admin_adjusted) ? 1 : 0
  const adminAdjustedBy = adminOverride ? user.username : session.admin_adjusted_by
  await query(
    'UPDATE sessions SET status = ?, admin_adjusted = ?, admin_adjusted_by = ?, updated_at = ? WHERE id = ?',
    [status, adminAdjusted, adminAdjustedBy, nowIso(), sessionId],
  )
  if (adminOverride) {
    await writeAuditLog({
      actorId: user.id,
      actorName: user.username,
      action: status === 'cancelled' ? 'admin_cancel_session' : 'admin_restore_session',
      targetType: 'session',
      targetId: sessionId,
      detail: `管理员${status === 'cancelled' ? '取消' : '恢复'}场次 #${sessionId}（创建人 ${session.creator_name}）`,
    })
  } else {
    await writeAuditLog({
      actorId: user.id,
      actorName: user.username,
      action: status === 'cancelled' ? 'cancel_session' : 'restore_session',
      targetType: 'session',
      targetId: sessionId,
      detail: `${status === 'cancelled' ? '取消' : '恢复'}场次 #${sessionId}（${String(session.play_date).slice(0, 10)} ${session.start_time}-${session.end_time}）`,
    })
  }
  sendJson(res, 200, { ok: true })
}

/** PATCH /api/sessions/:id/lock：锁定 / 解除锁定排班（创建人，或管理员强制调整并标注） */
export async function handleSetSessionLock(req, res, body, sessionId) {
  const user = req.authUser
  const session = await getSessionOrThrow(sessionId)
  assertCreatorOrAdmin(session, user)
  const locked = body.locked ? 1 : 0
  const now = nowIso()
  const adminOverride = isAdminOverride(session, user)
  const adminAdjusted = adminOverride ? 1 : bool(session.admin_adjusted) ? 1 : 0
  const adminAdjustedBy = adminOverride ? user.username : session.admin_adjusted_by
  await transaction(async (run) => {
    await run('UPDATE session_seats SET is_locked = ?, updated_at = ? WHERE session_id = ?', [locked, now, sessionId])
    await run(
      'UPDATE sessions SET admin_adjusted = ?, admin_adjusted_by = ?, updated_at = ? WHERE id = ?',
      [adminAdjusted, adminAdjustedBy, now, sessionId],
    )
  })
  if (adminOverride) {
    await writeAuditLog({
      actorId: user.id,
      actorName: user.username,
      action: locked ? 'admin_lock_session' : 'admin_unlock_session',
      targetType: 'session',
      targetId: sessionId,
      detail: `管理员${locked ? '锁定' : '解除锁定'}场次 #${sessionId} 的排班（创建人 ${session.creator_name}）`,
    })
  } else {
    await writeAuditLog({
      actorId: user.id,
      actorName: user.username,
      action: locked ? 'lock_session' : 'unlock_session',
      targetType: 'session',
      targetId: sessionId,
      detail: `${locked ? '锁定' : '解除锁定'}场次 #${sessionId} 的排班`,
    })
  }
  sendJson(res, 200, { ok: true })
}

/** 席位报名者判断：优先按账号 id，兼容历史 signed_up_by 昵称 */
function isSeatSigner(seat, user) {
  if (seat.signed_up_by_user_id != null) return Number(seat.signed_up_by_user_id) === user.id
  return Boolean(seat.signed_up_by && seat.signed_up_by === user.username)
}

/** POST /api/sessions/:id/seats/:seatIndex/signup：用自己名下的角色报名空席位（角色心法即席位心法） */
export async function handleSignUpSeat(req, res, body, sessionId, seatIndex) {
  const user = req.authUser
  const session = await getSessionOrThrow(sessionId)
  if (session.status !== 'active') throw new HttpError(400, '这场约战已取消，不能报名')

  const characterId = Number(body.characterId)
  if (!Number.isInteger(characterId) || characterId <= 0) throw new HttpError(400, '报名需要选择你的游戏角色')
  const character = await findCharacterOrThrow(characterId)
  if (Number(character.user_id) !== user.id) throw new HttpError(403, '只能使用自己名下的角色报名')
  if (bool(character.is_archived)) throw new HttpError(400, '该角色已归档，不能报名；请选择其他角色')

  const seats = await query('SELECT * FROM session_seats WHERE session_id = ?', [sessionId])
  const seat = seats.find((item) => Number(item.seat_index) === Number(seatIndex))
  if (!seat) throw new HttpError(404, '席位不存在')
  if (bool(seat.is_locked)) throw new HttpError(403, '创建人已锁定排班，暂时不能报名')
  if (seat.character_id != null || seat.teammate_id != null) throw new HttpError(409, '这个席位已被报名，请刷新后再试')

  // 同队互斥：同一个剑网三账号在本场已有角色上阵
  for (const item of seats) {
    if (item.character_id == null) continue
    const occupiedRows = await query('SELECT id, nickname, jx3_account_id FROM characters WHERE id = ?', [item.character_id])
    const occupied = occupiedRows[0]
    if (occupied && Number(occupied.jx3_account_id) === Number(character.jx3_account_id)) {
      throw new HttpError(
        409,
        `该剑网三账号已在本队伍中（本场已有角色「${occupied.nickname}」上阵），同一账号下的角色不能同时进同一队`,
        MUTEX_CONFLICT_CODE,
      )
    }
  }
  // 同时间段互斥：同一账号不能同时参加两场进行中的约战
  const playDate = String(session.play_date).slice(0, 10)
  const conflict = await findAccountOverlapConflict(character, playDate, session.start_time, session.end_time, sessionId)
  if (conflict) {
    throw new HttpError(409, describeOverlapConflict(character, conflict), MUTEX_CONFLICT_CODE)
  }

  const updated = await query(
    `UPDATE session_seats
     SET teammate_id = NULL, identity_id = NULL, character_id = ?, skill_id = ?,
         signed_up_by = ?, signed_up_by_user_id = ?, updated_at = ?
     WHERE id = ? AND character_id IS NULL AND teammate_id IS NULL AND is_locked = FALSE RETURNING id`,
    [characterId, Number(character.skill_id), user.username, user.id, nowIso(), seat.id],
  )
  if (!updated.length) throw new HttpError(409, '报名未成功：席位状态已变化，请刷新后再试')
  sendJson(res, 200, { ok: true })
}

/** DELETE /api/seats/:seatId/signup：报名者取消自己的报名 */
export async function handleCancelSignup(req, res, _body, seatId) {
  const user = req.authUser
  const rows = await query('SELECT * FROM session_seats WHERE id = ?', [seatId])
  if (!rows.length) throw new HttpError(404, '席位不存在')
  const seat = rows[0]
  if (bool(seat.is_locked)) throw new HttpError(403, '创建人已锁定排班，报名者暂不能取消')
  if (!isSeatSigner(seat, user)) throw new HttpError(403, '只有报名者本人可以取消这个席位的报名')
  await query(
    `UPDATE session_seats
     SET teammate_id = NULL, identity_id = NULL, character_id = NULL, skill_id = NULL,
         signed_up_by = NULL, signed_up_by_user_id = NULL, updated_at = ?
     WHERE id = ?`,
    [nowIso(), seatId],
  )
  sendJson(res, 200, { ok: true })
}

/* ------------------------------ 心法图鉴 ------------------------------ */

/**
 * 心法表单校验（V2.1 阶段 1 起必填「所属门派 / 流派」与「定位标签」）：
 *  - sect：1~10 个字；兼容旧客户端把门派放在 category 字段里的写法；
 *  - roleTag：仅允许 输出 / 奶 / T（与心法图鉴口径一致）；
 *  - category 列继续写入门派名，保持旧字段可读（历史数据 / 旧查询兼容）。
 */
function normalizeSkillBody(body) {
  const name = String(body.name || '').trim()
  const iconText = String(body.iconText || '').trim()
  const color = String(body.color || '').trim()
  const sect = String(body.sect ?? body.category ?? '').trim()
  const roleTag = String(body.roleTag ?? body.role_tag ?? '').trim()
  if (!name || !iconText || !color) throw new HttpError(400, '心法名称、图标文字与颜色均为必填')
  if (!sect) throw new HttpError(400, '请选择或填写所属门派 / 流派')
  if (Array.from(sect).length > 10) throw new HttpError(400, '门派 / 流派名称最多 10 个字')
  if (!SKILL_ROLE_TAGS.includes(roleTag)) throw new HttpError(400, '请选择正确的定位标签（输出 / 奶 / T）')
  return {
    name,
    iconText,
    color,
    sect,
    roleTag,
    category: sect,
    description: String(body.description || '').trim() || null,
  }
}

export async function handleCreateSkill(req, res, body) {
  const actor = req.authUser
  const input = normalizeSkillBody(body)
  const existing = await query('SELECT id FROM skills WHERE name = ?', [input.name])
  if (existing.length) throw new HttpError(409, `图鉴里已经有「${input.name}」了，换个名称或直接编辑那个心法`)
  const now = nowIso()
  const created = await query(
    `INSERT INTO skills (name, icon_text, color, category, sect, role_tag, description, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id`,
    [input.name, input.iconText, input.color, input.category, input.sect, input.roleTag, input.description, now, now],
  )
  const createdId = Number(created[0].id)
  await writeAuditLog({
    actorId: actor.id,
    actorName: actor.username,
    action: 'create_skill',
    targetType: 'skill',
    targetId: createdId,
    detail: `新增心法「${input.name}」（${input.sect} · ${input.roleTag}）`,
  })
  sendJson(res, 201, { id: createdId })
}

export async function handleUpdateSkill(req, res, body, skillId) {
  const actor = req.authUser
  const input = normalizeSkillBody(body)
  const duplicated = await query('SELECT id FROM skills WHERE name = ? AND id <> ?', [input.name, skillId])
  if (duplicated.length) throw new HttpError(409, `图鉴里已经有「${input.name}」了，换个名称再保存`)
  const updated = await query(
    `UPDATE skills SET name = ?, icon_text = ?, color = ?, category = ?, sect = ?, role_tag = ?, description = ?, updated_at = ?
     WHERE id = ? RETURNING id`,
    [input.name, input.iconText, input.color, input.category, input.sect, input.roleTag, input.description, nowIso(), skillId],
  )
  if (!updated.length) throw new HttpError(404, '心法不存在')
  await writeAuditLog({
    actorId: actor.id,
    actorName: actor.username,
    action: 'update_skill',
    targetType: 'skill',
    targetId: skillId,
    detail: `编辑心法「${input.name}」（${input.sect} · ${input.roleTag}）`,
  })
  sendJson(res, 200, { ok: true })
}

/** DELETE /api/admin/skills/:id：删除心法前做引用保护（被角色、旧身份或历史席位引用时禁止删除） */
export async function handleDeleteSkill(req, res, _body, skillId) {
  const actor = req.authUser
  requireRole(actor, 'admin', 'super_admin')
  const rows = await query('SELECT * FROM skills WHERE id = ?', [skillId])
  if (!rows.length) throw new HttpError(404, '心法不存在')
  const characterRefs = await query('SELECT COUNT(*) AS n FROM characters WHERE skill_id = ?', [skillId])
  const identityRefs = await query('SELECT COUNT(*) AS n FROM identity_skills WHERE skill_id = ?', [skillId])
  const seatRefs = await query('SELECT COUNT(*) AS n FROM session_seats WHERE skill_id = ?', [skillId])
  const referenced =
    Number(characterRefs[0]?.n || 0) + Number(identityRefs[0]?.n || 0) + Number(seatRefs[0]?.n || 0)
  if (referenced > 0) {
    throw new HttpError(
      409,
      `心法「${rows[0].name}」已被 ${referenced} 条角色或历史场次记录引用，不能删除，避免排班数据损坏`,
    )
  }
  await query('DELETE FROM skills WHERE id = ?', [skillId])
  await writeAuditLog({
    actorId: actor.id,
    actorName: actor.username,
    action: 'delete_skill',
    targetType: 'skill',
    targetId: skillId,
    detail: `删除未被引用的心法「${rows[0].name}」`,
  })
  sendJson(res, 200, { ok: true })
}
