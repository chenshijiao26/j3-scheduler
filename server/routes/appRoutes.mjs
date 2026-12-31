/**
 * 业务数据 API（V2 阶段 3：组队模式 + 动态席位 + 管理员排班调整）。
 *
 * 安全与业务规则（均在服务端强制校验，不能只靠前端隐藏）：
 *  - 所有路由先经 server.mjs 的 requireAuth，未登录返回 401；
 *  - 身份只能由本人创建 / 管理，管理员可治理任意身份；
 *  - 核心规则：同一场次中同一个身份只能出现一次（即使选不同心法也不行）→ 对应剑三「同账号不同心法不能同时组队」；
 *  - 席位只能绑定「身份 + 该身份拥有的一个心法」；报名只能使用自己名下的身份；
 *  - 组队模式与队伍人数按 server/teamModes.mjs 校验，席位数量必须等于实际队伍人数（动态 2~25 人）；
 *  - 创建人负责编辑 / 取消 / 删除 / 锁定自己的场次；管理员（admin / super_admin）可强制调整任意场次，
 *    非创建人的管理员操作会在场次上标记「管理员调整」并记入审计日志；
 *  - 报名者本人可调整心法或取消报名（未锁定时）。
 */
import { query, transaction } from '../db/database.mjs'
import { requireRole } from '../auth/session.mjs'
import { writeAuditLog } from '../audit/auditLog.mjs'
import { HttpError, sendJson } from '../http.mjs'
import { DEFAULT_TEAM_MODE_KEY, clampTeamSize, findTeamMode, getSeatLabel, getTeamModeOrDefault } from '../teamModes.mjs'
import { SKILL_ROLE_TAGS } from '../skillCatalog.mjs'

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
    creator_identity_id: row.creator_identity_id == null ? null : Number(row.creator_identity_id),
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
      identity_id: seat.identity_id == null ? null : Number(seat.identity_id),
      skill_id: seat.skill_id == null ? null : Number(seat.skill_id),
      is_locked: bool(seat.is_locked),
      signed_up_by: seat.signed_up_by,
      signed_up_by_user_id: seat.signed_up_by_user_id == null ? null : Number(seat.signed_up_by_user_id),
    })),
  }
}

/** 一次性返回全站业务数据：前端轮询只需 1 个请求 */
export async function handleBootstrap(req, res) {
  const [sessionRows, seatRows, identityRows, identitySkillRows, skillRows] = await Promise.all([
    query('SELECT * FROM sessions ORDER BY play_date, start_time, id'),
    query('SELECT * FROM session_seats ORDER BY session_id, seat_index'),
    query(
      `SELECT gi.*, u.username AS owner_username
       FROM game_identities gi
       JOIN users u ON u.id = gi.user_id
       ORDER BY gi.id`,
    ),
    query('SELECT identity_id, skill_id FROM identity_skills ORDER BY identity_id, skill_id'),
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
    identities: identityRows.map((row) => ({
      id: Number(row.id),
      user_id: Number(row.user_id),
      owner_username: row.owner_username,
      nickname: row.nickname,
      game_account: row.game_account,
      server_name: row.server_name,
      avatar_color: row.avatar_color,
      is_archived: bool(row.is_archived),
    })),
    identitySkills: identitySkillRows.map((row) => ({
      identity_id: Number(row.identity_id),
      skill_id: Number(row.skill_id),
    })),
    skills: skillRows.map((row) => ({ ...row, id: Number(row.id) })),
  })
}

/* ------------------------------ 游戏身份 ------------------------------ */

const HEX_COLOR_PATTERN = /^#[0-9a-fA-F]{6}$/

function validateIdentityInput(body) {
  const nickname = String(body.nickname || '').trim()
  const gameAccount = String(body.gameAccount || '').trim()
  const serverName = String(body.serverName || '').trim()
  const avatarColor = String(body.avatarColor || '').trim()
  const skillIds = Array.isArray(body.skillIds)
    ? Array.from(new Set(body.skillIds.map((id) => Number(id)).filter((id) => Number.isInteger(id) && id > 0)))
    : []

  if (!nickname) throw new HttpError(400, '请填写身份昵称 / 角色名')
  if (nickname.length > 20) throw new HttpError(400, '身份昵称最多 20 个字')
  if (avatarColor && !HEX_COLOR_PATTERN.test(avatarColor)) throw new HttpError(400, '头像底色格式不正确')
  if (skillIds.length === 0) throw new HttpError(400, '请至少选择一个该身份拥有的心法')
  return {
    nickname,
    gameAccount: gameAccount || null,
    serverName: serverName || null,
    avatarColor: avatarColor ? avatarColor.toUpperCase() : '#2563EB',
    skillIds,
  }
}

async function assertSkillsExist(skillIds) {
  for (const skillId of skillIds) {
    const rows = await query('SELECT id FROM skills WHERE id = ?', [skillId])
    if (!rows.length) throw new HttpError(400, '所选心法不存在，请刷新后重试')
  }
}

async function findIdentityOrThrow(identityId) {
  const rows = await query('SELECT * FROM game_identities WHERE id = ?', [identityId])
  if (!rows.length) throw new HttpError(404, '身份不存在')
  return rows[0]
}

/** 身份归属校验：本人或管理员 */
function assertIdentityOwnerOrAdmin(identity, user) {
  if (Number(identity.user_id) !== user.id) {
    requireRole(user, 'admin', 'super_admin')
  }
}

async function replaceIdentitySkills(run, identityId, skillIds) {
  await run('DELETE FROM identity_skills WHERE identity_id = ?', [identityId])
  for (const skillId of skillIds) {
    await run('INSERT INTO identity_skills (identity_id, skill_id) VALUES (?, ?)', [identityId, skillId])
  }
}

/** POST /api/identities：创建自己的游戏身份（含拥有的心法） */
export async function handleCreateIdentity(req, res, body) {
  const user = req.authUser
  const input = validateIdentityInput(body)
  await assertSkillsExist(input.skillIds)
  const sameName = await query('SELECT id FROM game_identities WHERE user_id = ? AND nickname = ?', [user.id, input.nickname])
  if (sameName.length) throw new HttpError(409, `你已经有一个名为「${input.nickname}」的身份了，换个名字吧`)

  const now = nowIso()
  const createdId = await transaction(async (run) => {
    const inserted = await run(
      `INSERT INTO game_identities (user_id, nickname, game_account, server_name, avatar_color, is_archived, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, 0, ?, ?) RETURNING id`,
      [user.id, input.nickname, input.gameAccount, input.serverName, input.avatarColor, now, now],
    )
    const id = Number(inserted[0].id)
    await replaceIdentitySkills(run, id, input.skillIds)
    return id
  })
  await writeAuditLog({
    actorId: user.id,
    actorName: user.username,
    action: 'create_identity',
    targetType: 'identity',
    targetId: createdId,
    detail: `创建游戏身份「${input.nickname}」`,
  })
  sendJson(res, 201, { id: createdId })
}

/** PUT /api/identities/:id：本人或管理员编辑身份与心法绑定 */
export async function handleUpdateIdentity(req, res, body, identityId) {
  const user = req.authUser
  const identity = await findIdentityOrThrow(identityId)
  assertIdentityOwnerOrAdmin(identity, user)
  const input = validateIdentityInput(body)
  await assertSkillsExist(input.skillIds)
  const sameName = await query(
    'SELECT id FROM game_identities WHERE user_id = ? AND nickname = ? AND id <> ?',
    [identity.user_id, input.nickname, identityId],
  )
  if (sameName.length) throw new HttpError(409, `该账号下已有名为「${input.nickname}」的身份，换个名字吧`)

  const now = nowIso()
  await transaction(async (run) => {
    await run(
      `UPDATE game_identities
       SET nickname = ?, game_account = ?, server_name = ?, avatar_color = ?, updated_at = ?
       WHERE id = ?`,
      [input.nickname, input.gameAccount, input.serverName, input.avatarColor, now, identityId],
    )
    await replaceIdentitySkills(run, identityId, input.skillIds)
  })
  // 管理员治理他人身份时单独记为管理员动作，方便审计日志区分
  const adminOnOther = Number(identity.user_id) !== user.id && isAdminUser(user)
  await writeAuditLog({
    actorId: user.id,
    actorName: user.username,
    action: adminOnOther ? 'admin_update_identity' : 'update_identity',
    targetType: 'identity',
    targetId: identityId,
    detail: adminOnOther
      ? `管理员编辑账号 #${identity.user_id} 的身份「${input.nickname}」（原昵称「${identity.nickname}」）`
      : `编辑游戏身份「${input.nickname}」`,
  })
  sendJson(res, 200, { ok: true })
}

/** DELETE /api/identities/:id：未被历史场次引用才允许删除；被引用时提示改用归档 */
export async function handleDeleteIdentity(req, res, _body, identityId) {
  const actor = req.authUser
  const identity = await findIdentityOrThrow(identityId)
  assertIdentityOwnerOrAdmin(identity, actor)

  const seatRefs = await query('SELECT COUNT(*) AS n FROM session_seats WHERE identity_id = ?', [identityId])
  const creatorRefs = await query('SELECT COUNT(*) AS n FROM sessions WHERE creator_identity_id = ?', [identityId])
  const referenced = Number(seatRefs[0]?.n || 0) + Number(creatorRefs[0]?.n || 0)
  if (referenced > 0) {
    throw new HttpError(
      409,
      `身份「${identity.nickname}」已被 ${referenced} 条历史场次记录引用，不能直接删除；请改用「归档」保留历史排班`,
    )
  }
  await query('DELETE FROM game_identities WHERE id = ?', [identityId])
  const adminOnOther = Number(identity.user_id) !== actor.id && isAdminUser(actor)
  await writeAuditLog({
    actorId: actor.id,
    actorName: actor.username,
    action: adminOnOther ? 'admin_delete_identity' : 'delete_identity',
    targetType: 'identity',
    targetId: identityId,
    detail: adminOnOther
      ? `管理员删除账号 #${identity.user_id} 的身份「${identity.nickname}」`
      : `删除游戏身份「${identity.nickname}」`,
  })
  sendJson(res, 200, { ok: true })
}

/** PATCH /api/identities/:id/archive：归档 / 取消归档（归档后不可再被排班或报名，历史记录保留） */
export async function handleArchiveIdentity(req, res, body, identityId) {
  const actor = req.authUser
  const identity = await findIdentityOrThrow(identityId)
  assertIdentityOwnerOrAdmin(identity, actor)
  const archived = body.archived ? 1 : 0
  await query('UPDATE game_identities SET is_archived = ?, updated_at = ? WHERE id = ?', [archived, nowIso(), identityId])
  const adminOnOther = Number(identity.user_id) !== actor.id && isAdminUser(actor)
  await writeAuditLog({
    actorId: actor.id,
    actorName: actor.username,
    action: adminOnOther ? 'admin_archive_identity' : 'archive_identity',
    targetType: 'identity',
    targetId: identityId,
    detail: adminOnOther
      ? `管理员${archived ? '归档' : '取消归档'}账号 #${identity.user_id} 的身份「${identity.nickname}」`
      : `${archived ? '归档' : '取消归档'}游戏身份「${identity.nickname}」`,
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

/** 校验身份是否拥有该心法（席位只能绑定「身份 + 该身份下的一个心法」） */
async function assertIdentityOwnsSkill(identityId, skillId) {
  const rows = await query('SELECT 1 AS ok FROM identity_skills WHERE identity_id = ? AND skill_id = ?', [identityId, skillId])
  if (!rows.length) throw new HttpError(400, '所选心法不在该身份拥有的心法里，请重新选择')
}

/**
 * 校验同一身份在同一时间段没有其他进行中约战（含跨场次时间重叠）。
 * 对应剑三「同一账号 / 身份同一时间只能在一个队伍里」。
 */
async function assertNoIdentityConflict(identity, playDate, startTime, endTime, excludeSessionId = null) {
  const rows = await query(
    `SELECT s.id, s.play_date, s.start_time, s.end_time
     FROM session_seats ss
     JOIN sessions s ON s.id = ss.session_id
     WHERE ss.identity_id = ? AND s.status = 'active' AND s.play_date = ? AND s.id <> ?
       AND s.start_time < ? AND s.end_time > ?`,
    [identity.id, playDate, excludeSessionId ?? -1, endTime, startTime],
  )
  if (rows.length) {
    const conflict = rows[0]
    throw new HttpError(
      409,
      `身份「${identity.nickname}」在 ${String(conflict.play_date).slice(0, 10)} ${conflict.start_time}-${conflict.end_time} 已有其他约战安排，同一身份同一时间不能重复上阵`,
    )
  }
}

/**
 * 校验场次输入（V2 阶段 3：组队模式 + 动态队伍人数）：
 *  - 日期时间合法；
 *  - 组队模式必须是 server/teamModes.mjs 中定义的模式，实际队伍人数在允许范围内（2 人模式固定 2 人）；
 *  - 席位数量必须等于实际队伍人数（队员一 … 队员N），每席必须是「身份 + 该身份的心法」或同时为空；
 *  - 同一场次内同一身份只能出现一次（即使选不同心法也不行）；
 *  - 创建身份必须属于当前账号（编辑时允许保留原创建身份，管理员调整他人场次时保留原创建身份）。
 */
async function validateSessionInput(body, user, existingSession = null) {
  const playDate = String(body.playDate || '').slice(0, 10)
  const startTime = String(body.startTime || '')
  const endTime = String(body.endTime || '')
  const note = String(body.note || '').trim()
  const rawSeats = Array.isArray(body.seats) ? body.seats : []
  if (!/^\d{4}-\d{2}-\d{2}$/.test(playDate)) throw new HttpError(400, '请选择正确的约战日期')
  if (!/^\d{2}:\d{2}$/.test(startTime) || !/^\d{2}:\d{2}$/.test(endTime) || startTime >= endTime) {
    throw new HttpError(400, '请填写正确的开始与结束时间')
  }

  // 组队模式：旧客户端未传 mode 时按默认 33PVP 处理（兼容 V1 / V2 阶段 2 数据）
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

  const seenIdentityIds = new Set()
  const seats = []
  for (let index = 0; index < rawSeats.length; index += 1) {
    const raw = rawSeats[index] || {}
    const identityId = raw.identityId == null ? null : Number(raw.identityId)
    const skillId = raw.skillId == null ? null : Number(raw.skillId)
    const label = getSeatLabel(index + 1)
    if ((identityId == null) !== (skillId == null)) {
      throw new HttpError(400, `${label}：请同时选择身份与心法，或一起留空`)
    }
    if (identityId != null) {
      const identity = await findIdentityOrThrow(identityId)
      if (bool(identity.is_archived)) throw new HttpError(400, `身份「${identity.nickname}」已归档，不能再安排上阵`)
      if (seenIdentityIds.has(identityId)) {
        throw new HttpError(409, `同一身份不能在同一场约战中出现多次（同一账号下不同心法也不能同时组队）：「${identity.nickname}」重复了`)
      }
      await assertIdentityOwnsSkill(identityId, skillId)
      seenIdentityIds.add(identityId)
    }
    seats.push({ seatIndex: index + 1, identityId, skillId, label })
  }

  let creatorIdentity = null
  const rawCreatorIdentityId = body.creatorIdentityId == null ? null : Number(body.creatorIdentityId)
  if (rawCreatorIdentityId != null) {
    creatorIdentity = await findIdentityOrThrow(rawCreatorIdentityId)
    const isExistingCreator = existingSession != null && Number(existingSession.creator_identity_id) === rawCreatorIdentityId
    // 普通创建 / 切换创建身份时，只能选自己名下的身份；管理员调整他人场次时保留原创建身份（不要求归属自己）
    if (!isExistingCreator && Number(creatorIdentity.user_id) !== user.id) {
      throw new HttpError(403, '创建身份只能选择自己名下的身份')
    }
    if (bool(creatorIdentity.is_archived) && !isExistingCreator) {
      throw new HttpError(400, '所选创建身份已归档，请选择其他身份')
    }
  } else if (existingSession?.creator_identity_id != null) {
    creatorIdentity = await findIdentityOrThrow(Number(existingSession.creator_identity_id))
  } else {
    throw new HttpError(400, '请选择创建身份（可在「我的身份」中创建）')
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
    creatorIdentity,
  }
}

/** POST /api/sessions：新建场次 + 按实际队伍人数生成席位（事务保证原子性） */
export async function handleCreateSession(req, res, body) {
  const user = req.authUser
  const input = await validateSessionInput(body, user)
  for (const seat of input.seats) {
    if (seat.identityId == null) continue
    const identity = await findIdentityOrThrow(seat.identityId)
    await assertNoIdentityConflict(identity, input.playDate, input.startTime, input.endTime)
  }
  const now = nowIso()
  const createdId = await transaction(async (run) => {
    const inserted = await run(
      `INSERT INTO sessions (play_date, start_time, end_time, note, creator_name, creator_teammate_id, creator_user_id, creator_identity_id, status, mode, team_size, admin_adjusted, admin_adjusted_by, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, NULL, ?, ?, 'active', ?, ?, 0, NULL, ?, ?) RETURNING id`,
      [
        input.playDate,
        input.startTime,
        input.endTime,
        input.note,
        input.creatorIdentity.nickname,
        user.id,
        input.creatorIdentity.id,
        input.mode,
        input.teamSize,
        now,
        now,
      ],
    )
    const sessionId = Number(inserted[0].id)
    for (const seat of input.seats) {
      await run(
        `INSERT INTO session_seats (session_id, seat_index, teammate_id, identity_id, skill_id, is_locked, signed_up_by, signed_up_by_user_id, created_at, updated_at)
         VALUES (?, ?, NULL, ?, ?, 0, NULL, NULL, ?, ?)`,
        [sessionId, seat.seatIndex, seat.identityId, seat.skillId, now, now],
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
  sendJson(res, 201, { id: createdId })
}

/** PUT /api/sessions/:id：编辑场次（创建人，或管理员强制调整并标注「管理员调整」） */
export async function handleUpdateSession(req, res, body, sessionId) {
  const user = req.authUser
  const session = await getSessionOrThrow(sessionId)
  assertCreatorOrAdmin(session, user)
  const input = await validateSessionInput(body, user, session)
  // 管理员调整他人场次时不能顺手更换创建身份（避免把场次归属改到自己名下）
  if (
    isAdminOverride(session, user) &&
    session.creator_identity_id != null &&
    Number(input.creatorIdentity.id) !== Number(session.creator_identity_id)
  ) {
    throw new HttpError(403, '管理员调整他人场次时需保留原创建身份，不能更换创建人')
  }
  for (const seat of input.seats) {
    if (seat.identityId == null) continue
    const identity = await findIdentityOrThrow(seat.identityId)
    await assertNoIdentityConflict(identity, input.playDate, input.startTime, input.endTime, sessionId)
  }

  const existing = await query('SELECT * FROM session_seats WHERE session_id = ?', [sessionId])
  const existingByIndex = new Map(existing.map((seat) => [Number(seat.seat_index), seat]))
  const now = nowIso()
  const adminOverride = isAdminOverride(session, user)
  const adminAdjusted = adminOverride ? 1 : bool(session.admin_adjusted) ? 1 : 0
  const adminAdjustedBy = adminOverride ? user.username : session.admin_adjusted_by
  // 创建身份没变时保留原 creator_name 快照（兼容历史数据），变更时跟随新创建身份
  const creatorChanged = Number(session.creator_identity_id) !== Number(input.creatorIdentity.id)
  const creatorName = creatorChanged ? input.creatorIdentity.nickname : session.creator_name

  await transaction(async (run) => {
    await run(
      `UPDATE sessions
       SET play_date = ?, start_time = ?, end_time = ?, note = ?, mode = ?, team_size = ?,
           creator_identity_id = ?, creator_name = ?, creator_user_id = ?,
           admin_adjusted = ?, admin_adjusted_by = ?, updated_at = ?
       WHERE id = ?`,
      [
        input.playDate,
        input.startTime,
        input.endTime,
        input.note,
        input.mode,
        input.teamSize,
        input.creatorIdentity.id,
        creatorName,
        input.creatorIdentity.user_id,
        adminAdjusted,
        adminAdjustedBy,
        now,
        sessionId,
      ],
    )
    for (const seat of input.seats) {
      const oldSeat = existingByIndex.get(seat.seatIndex)
      // 身份未变（例如只改心法）时保留原报名者；换了身份则清空报名者标记
      const keepSigner = seat.identityId != null && oldSeat && Number(oldSeat.identity_id) === seat.identityId
      const signerName = keepSigner ? oldSeat.signed_up_by : null
      const signerUserId = keepSigner ? oldSeat.signed_up_by_user_id : null
      if (oldSeat) {
        await run(
          `UPDATE session_seats
           SET teammate_id = NULL, identity_id = ?, skill_id = ?, signed_up_by = ?, signed_up_by_user_id = ?, updated_at = ?
           WHERE id = ?`,
          [seat.identityId, seat.skillId, signerName, signerUserId, now, oldSeat.id],
        )
      } else {
        await run(
          `INSERT INTO session_seats (session_id, seat_index, teammate_id, identity_id, skill_id, is_locked, signed_up_by, signed_up_by_user_id, created_at, updated_at)
           VALUES (?, ?, NULL, ?, ?, 0, ?, ?, ?, ?)`,
          [sessionId, seat.seatIndex, seat.identityId, seat.skillId, signerName, signerUserId, now, now],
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

/** POST /api/sessions/:id/seats/:seatIndex/signup：用自己名下的身份报名空席位 */
export async function handleSignUpSeat(req, res, body, sessionId, seatIndex) {
  const user = req.authUser
  const session = await getSessionOrThrow(sessionId)
  if (session.status !== 'active') throw new HttpError(400, '这场约战已取消，不能报名')

  const identityId = Number(body.identityId)
  const skillId = Number(body.skillId)
  if (!identityId || !skillId) throw new HttpError(400, '报名需要选择你的游戏身份与心法')
  const identity = await findIdentityOrThrow(identityId)
  if (Number(identity.user_id) !== user.id) throw new HttpError(403, '只能使用自己名下的游戏身份报名')
  if (bool(identity.is_archived)) throw new HttpError(400, '该身份已归档，不能报名；请选择其他身份')
  await assertIdentityOwnsSkill(identityId, skillId)

  const seats = await query('SELECT * FROM session_seats WHERE session_id = ?', [sessionId])
  const seat = seats.find((item) => Number(item.seat_index) === Number(seatIndex))
  if (!seat) throw new HttpError(404, '席位不存在')
  if (bool(seat.is_locked)) throw new HttpError(403, '创建人已锁定排班，暂时不能报名')
  if (seat.identity_id != null || seat.teammate_id != null) throw new HttpError(409, '这个席位已被报名，请刷新后再试')
  if (seats.some((item) => Number(item.identity_id) === identityId)) {
    throw new HttpError(409, `身份「${identity.nickname}」已经在这场约战的其他席位上了，同一身份不能重复上座`)
  }
  await assertNoIdentityConflict(identity, String(session.play_date).slice(0, 10), session.start_time, session.end_time, sessionId)

  const updated = await query(
    `UPDATE session_seats
     SET teammate_id = NULL, identity_id = ?, skill_id = ?, signed_up_by = ?, signed_up_by_user_id = ?, updated_at = ?
     WHERE id = ? AND identity_id IS NULL AND teammate_id IS NULL AND is_locked = FALSE RETURNING id`,
    [identityId, skillId, user.username, user.id, nowIso(), seat.id],
  )
  if (!updated.length) throw new HttpError(409, '报名未成功：席位状态已变化，请刷新后再试')
  sendJson(res, 200, { ok: true })
}

/** PATCH /api/seats/:seatId/skill：报名者调整自己席位的心法（必须是该身份拥有的心法） */
export async function handleUpdateSignupSkill(req, res, body, seatId) {
  const user = req.authUser
  const rows = await query('SELECT * FROM session_seats WHERE id = ?', [seatId])
  if (!rows.length) throw new HttpError(404, '席位不存在')
  const seat = rows[0]
  if (bool(seat.is_locked)) throw new HttpError(403, '创建人已锁定排班，需由创建人调整')
  if (!isSeatSigner(seat, user)) throw new HttpError(403, '只有报名者本人可以调整这个席位的心法')
  if (seat.identity_id == null) throw new HttpError(400, '席位没有绑定身份')
  const skillId = Number(body.skillId)
  if (!skillId) throw new HttpError(400, '请选择心法')
  await assertIdentityOwnsSkill(Number(seat.identity_id), skillId)
  await query('UPDATE session_seats SET skill_id = ?, updated_at = ? WHERE id = ?', [skillId, nowIso(), seatId])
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
     SET teammate_id = NULL, identity_id = NULL, skill_id = NULL, signed_up_by = NULL, signed_up_by_user_id = NULL, updated_at = ?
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

/** DELETE /api/admin/skills/:id：删除心法前做引用保护（被身份或历史席位引用时禁止删除） */
export async function handleDeleteSkill(req, res, _body, skillId) {
  const actor = req.authUser
  requireRole(actor, 'admin', 'super_admin')
  const rows = await query('SELECT * FROM skills WHERE id = ?', [skillId])
  if (!rows.length) throw new HttpError(404, '心法不存在')
  const identityRefs = await query('SELECT COUNT(*) AS n FROM identity_skills WHERE skill_id = ?', [skillId])
  const seatRefs = await query('SELECT COUNT(*) AS n FROM session_seats WHERE skill_id = ?', [skillId])
  const referenced = Number(identityRefs[0]?.n || 0) + Number(seatRefs[0]?.n || 0)
  if (referenced > 0) {
    throw new HttpError(
      409,
      `心法「${rows[0].name}」已被 ${referenced} 条身份或历史场次记录引用，不能删除，避免排班数据损坏`,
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
