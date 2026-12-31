/**
 * 业务数据 API（V1 数据模型，阶段 1 迁移到自建后端）。
 *
 * 安全要求：本文件所有路由由 server.mjs 统一经过 requireAuth，
 * 未登录一律返回 401；此外创建人 / 报名者 / 锁定排班等业务规则也在服务端强校验，
 * 不能只靠前端隐藏按钮。
 */
import { query, transaction } from '../db/database.mjs'
import { HttpError, sendJson } from '../http.mjs'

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
    creator_teammate_id: row.creator_teammate_id == null ? null : Number(row.creator_teammate_id),
    status: row.status,
    created_at: row.created_at,
    seats: seats.map((seat) => ({
      id: Number(seat.id),
      seat_index: Number(seat.seat_index),
      teammate_id: seat.teammate_id == null ? null : Number(seat.teammate_id),
      skill_id: seat.skill_id == null ? null : Number(seat.skill_id),
      is_locked: bool(seat.is_locked),
      signed_up_by: seat.signed_up_by,
    })),
  }
}

/** 一次性返回全站业务数据，前端轮询只需 1 个请求（V1 为 4 个） */
export async function handleBootstrap(req, res) {
  const [sessionRows, seatRows, teammateRows, linkRows, skillRows] = await Promise.all([
    query('SELECT * FROM sessions ORDER BY play_date, start_time, id'),
    query('SELECT * FROM session_seats ORDER BY session_id, seat_index'),
    query('SELECT id, nickname, role_name, avatar_color FROM teammates ORDER BY id'),
    query('SELECT teammate_id, skill_id FROM teammate_skills ORDER BY teammate_id, skill_id'),
    query('SELECT id, name, icon_text, color, category, description FROM skills ORDER BY id'),
  ])
  const seatsBySession = new Map()
  for (const seat of seatRows) {
    const key = Number(seat.session_id)
    if (!seatsBySession.has(key)) seatsBySession.set(key, [])
    seatsBySession.get(key).push(seat)
  }
  sendJson(res, 200, {
    sessions: sessionRows.map((row) => normalizeSession(row, seatsBySession.get(Number(row.id)) || [])),
    teammates: teammateRows.map((row) => ({ ...row, id: Number(row.id) })),
    teammateSkills: linkRows.map((row) => ({ teammate_id: Number(row.teammate_id), skill_id: Number(row.skill_id) })),
    skills: skillRows.map((row) => ({ ...row, id: Number(row.id) })),
  })
}

async function getSessionOrThrow(sessionId) {
  const rows = await query('SELECT * FROM sessions WHERE id = ?', [sessionId])
  if (!rows.length) throw new HttpError(404, '场次不存在')
  return rows[0]
}

function assertCreator(session, user) {
  if (session.creator_name !== user.username) {
    throw new HttpError(403, '只有这场约战的创建人才能操作')
  }
}

/** 校验同一队友在同一时间段没有其他进行中约战（含跨场次时间重叠） */
async function assertNoTimeConflict(teammateId, playDate, startTime, endTime, excludeSessionId = null) {
  const rows = await query(
    `SELECT s.id, s.play_date, s.start_time, s.end_time
     FROM session_seats ss
     JOIN sessions s ON s.id = ss.session_id
     WHERE ss.teammate_id = ? AND s.status = 'active' AND s.play_date = ? AND s.id <> ?
       AND s.start_time < ? AND s.end_time > ?`,
    [teammateId, playDate, excludeSessionId ?? -1, endTime, startTime],
  )
  if (rows.length) {
    const conflict = rows[0]
    throw new HttpError(409, `「${playDate} ${conflict.start_time}-${conflict.end_time}」已有其他约战安排，不能重复排班`)
  }
}

function validateSessionInput(body) {
  const playDate = String(body.playDate || '').slice(0, 10)
  const startTime = String(body.startTime || '')
  const endTime = String(body.endTime || '')
  const note = String(body.note || '').trim()
  const seats = Array.isArray(body.seats) ? body.seats : []
  if (!/^\d{4}-\d{2}-\d{2}$/.test(playDate)) throw new HttpError(400, '请选择正确的约战日期')
  if (!/^\d{2}:\d{2}$/.test(startTime) || !/^\d{2}:\d{2}$/.test(endTime) || startTime >= endTime) {
    throw new HttpError(400, '请填写正确的开始与结束时间')
  }
  if (seats.length !== 3) throw new HttpError(400, '每场约战必须有三个席位')
  const seen = new Set()
  const normalizedSeats = seats.map((seat, index) => {
    const teammateId = seat.teammateId == null ? null : Number(seat.teammateId)
    const skillId = seat.skillId == null ? null : Number(seat.skillId)
    if (teammateId != null && (skillId == null || seen.has(teammateId))) {
      throw new HttpError(400, `队员${index + 1}缺少心法，或同一位队友在同一场次重复上座`)
    }
    if (teammateId != null) seen.add(teammateId)
    return { seatIndex: index + 1, teammateId, skillId }
  })
  return { playDate, startTime, endTime, note: note || null, seats: normalizedSeats }
}

/** POST /api/sessions：新建场次 + 三条席位（事务保证原子性） */
export async function handleCreateSession(req, res, body) {
  const user = req.authUser
  const input = validateSessionInput(body)
  for (const seat of input.seats) {
    if (seat.teammateId != null) {
      await assertNoTimeConflict(seat.teammateId, input.playDate, input.startTime, input.endTime)
    }
  }
  const teammateRow = await query('SELECT id FROM teammates WHERE nickname = ?', [user.username])
  const creatorTeammateId = teammateRow[0] ? Number(teammateRow[0].id) : null
  const now = nowIso()

  const createdId = await transaction(async (run) => {
    const inserted = await run(
      `INSERT INTO sessions (play_date, start_time, end_time, note, creator_name, creator_teammate_id, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, 'active', ?, ?) RETURNING id`,
      [input.playDate, input.startTime, input.endTime, input.note, user.username, creatorTeammateId, now, now],
    )
    const sessionId = Number(inserted[0].id)
    for (const seat of input.seats) {
      await run(
        `INSERT INTO session_seats (session_id, seat_index, teammate_id, skill_id, is_locked, signed_up_by, created_at, updated_at)
         VALUES (?, ?, ?, ?, 0, NULL, ?, ?)`,
        [sessionId, seat.seatIndex, seat.teammateId, seat.skillId, now, now],
      )
    }
    return sessionId
  })
  sendJson(res, 201, { id: createdId })
}

/** PUT /api/sessions/:id：编辑场次（仅创建人） */
export async function handleUpdateSession(req, res, body, sessionId) {
  const user = req.authUser
  const session = await getSessionOrThrow(sessionId)
  assertCreator(session, user)
  const input = validateSessionInput(body)
  for (const seat of input.seats) {
    if (seat.teammateId != null) {
      await assertNoTimeConflict(seat.teammateId, input.playDate, input.startTime, input.endTime, sessionId)
    }
  }

  const existing = await query('SELECT * FROM session_seats WHERE session_id = ?', [sessionId])
  const existingByIndex = new Map(existing.map((seat) => [Number(seat.seat_index), seat]))
  const now = nowIso()
  await transaction(async (run) => {
    await run(
      'UPDATE sessions SET play_date = ?, start_time = ?, end_time = ?, note = ?, updated_at = ? WHERE id = ?',
      [input.playDate, input.startTime, input.endTime, input.note, now, sessionId],
    )
    for (const seat of input.seats) {
      const oldSeat = existingByIndex.get(seat.seatIndex)
      const keepSigner = seat.teammateId != null && oldSeat?.teammate_id === seat.teammateId
      const signer = keepSigner ? oldSeat.signed_up_by : null
      if (oldSeat) {
        await run(
          'UPDATE session_seats SET teammate_id = ?, skill_id = ?, signed_up_by = ?, updated_at = ? WHERE id = ?',
          [seat.teammateId, seat.skillId, signer, now, oldSeat.id],
        )
      } else {
        await run(
          `INSERT INTO session_seats (session_id, seat_index, teammate_id, skill_id, is_locked, signed_up_by, created_at, updated_at)
           VALUES (?, ?, ?, ?, 0, ?, ?, ?)`,
          [sessionId, seat.seatIndex, seat.teammateId, seat.skillId, signer, now, now],
        )
      }
    }
  })
  sendJson(res, 200, { ok: true })
}

/** DELETE /api/sessions/:id：删除场次（仅创建人） */
export async function handleDeleteSession(req, res, _body, sessionId) {
  const session = await getSessionOrThrow(sessionId)
  assertCreator(session, req.authUser)
  await query('DELETE FROM sessions WHERE id = ?', [sessionId])
  sendJson(res, 200, { ok: true })
}

/** PATCH /api/sessions/:id/status：取消 / 恢复场次（仅创建人） */
export async function handleSetSessionStatus(req, res, body, sessionId) {
  const session = await getSessionOrThrow(sessionId)
  assertCreator(session, req.authUser)
  const status = body.status
  if (status !== 'active' && status !== 'cancelled') throw new HttpError(400, '无效的场次状态')
  await query('UPDATE sessions SET status = ?, updated_at = ? WHERE id = ?', [status, nowIso(), sessionId])
  sendJson(res, 200, { ok: true })
}

/** PATCH /api/sessions/:id/lock：锁定 / 解除锁定排班（仅创建人） */
export async function handleSetSessionLock(req, res, body, sessionId) {
  const session = await getSessionOrThrow(sessionId)
  assertCreator(session, req.authUser)
  const locked = body.locked ? 1 : 0
  const now = nowIso()
  await transaction(async (run) => {
    await run('UPDATE session_seats SET is_locked = ?, updated_at = ? WHERE session_id = ?', [locked, now, sessionId])
    await run('UPDATE sessions SET updated_at = ? WHERE id = ?', [now, sessionId])
  })
  sendJson(res, 200, { ok: true })
}

/** POST /api/sessions/:id/seats/:seatIndex/signup：空席位报名 */
export async function handleSignUpSeat(req, res, body, sessionId, seatIndex) {
  const user = req.authUser
  const session = await getSessionOrThrow(sessionId)
  if (session.status !== 'active') throw new HttpError(400, '这场约战已取消，不能报名')
  const teammateId = Number(body.teammateId)
  const skillId = Number(body.skillId)
  if (!teammateId || !skillId) throw new HttpError(400, '报名需要选择队友与心法')

  const seats = await query('SELECT * FROM session_seats WHERE session_id = ?', [sessionId])
  const seat = seats.find((item) => Number(item.seat_index) === Number(seatIndex))
  if (!seat) throw new HttpError(404, '席位不存在')
  if (bool(seat.is_locked)) throw new HttpError(403, '创建人已锁定排班，暂时不能报名')
  if (seat.teammate_id != null) throw new HttpError(409, '这个席位已被报名，请刷新后再试')
  if (seats.some((item) => Number(item.teammate_id) === teammateId)) {
    throw new HttpError(409, '你已经在这场约战的其他席位上了，不能重复报名')
  }
  await assertNoTimeConflict(teammateId, String(session.play_date).slice(0, 10), session.start_time, session.end_time, sessionId)

  const updated = await query(
    `UPDATE session_seats SET teammate_id = ?, skill_id = ?, signed_up_by = ?, updated_at = ?
     WHERE id = ? AND teammate_id IS NULL AND is_locked = FALSE RETURNING id`,
    [teammateId, skillId, user.username, nowIso(), seat.id],
  )
  if (!updated.length) throw new HttpError(409, '报名未成功：席位状态已变化，请刷新后再试')
  sendJson(res, 200, { ok: true })
}

/** PATCH /api/seats/:seatId/skill：报名者调整自己席位的心法 */
export async function handleUpdateSignupSkill(req, res, body, seatId) {
  const user = req.authUser
  const rows = await query('SELECT * FROM session_seats WHERE id = ?', [seatId])
  if (!rows.length) throw new HttpError(404, '席位不存在')
  const seat = rows[0]
  if (bool(seat.is_locked)) throw new HttpError(403, '创建人已锁定排班，需由创建人调整')
  if (seat.signed_up_by !== user.username) throw new HttpError(403, '只有报名者本人可以调整这个席位的心法')
  const skillId = Number(body.skillId)
  if (!skillId) throw new HttpError(400, '请选择心法')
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
  if (seat.signed_up_by !== user.username) throw new HttpError(403, '只有报名者本人可以取消这个席位的报名')
  await query(
    'UPDATE session_seats SET teammate_id = NULL, skill_id = NULL, signed_up_by = NULL, updated_at = ? WHERE id = ?',
    [nowIso(), seatId],
  )
  sendJson(res, 200, { ok: true })
}

/* ------------------------------ 队友名册 ------------------------------ */

export async function handleCreateTeammate(req, res, body) {
  const nickname = String(body.nickname || '').trim()
  if (!nickname) throw new HttpError(400, '请填写队友昵称')
  const now = nowIso()
  const created = await transaction(async (run) => {
    const rows = await run(
      'INSERT INTO teammates (nickname, role_name, avatar_color, created_at, updated_at) VALUES (?, ?, ?, ?, ?) RETURNING id',
      [nickname, body.roleName?.trim() || null, body.avatarColor || null, now, now],
    )
    const id = Number(rows[0].id)
    for (const skillId of Array.from(new Set(body.skillIds || []))) {
      await run('INSERT INTO teammate_skills (teammate_id, skill_id) VALUES (?, ?)', [id, Number(skillId)])
    }
    return id
  })
  sendJson(res, 201, { id: created })
}

export async function handleUpdateTeammate(req, res, body, teammateId) {
  const nickname = String(body.nickname || '').trim()
  if (!nickname) throw new HttpError(400, '请填写队友昵称')
  const now = nowIso()
  await transaction(async (run) => {
    const updated = await run(
      'UPDATE teammates SET nickname = ?, role_name = ?, avatar_color = ?, updated_at = ? WHERE id = ? RETURNING id',
      [nickname, body.roleName?.trim() || null, body.avatarColor || null, now, teammateId],
    )
    if (!updated.length) throw new HttpError(404, '队友不存在')
    await run('DELETE FROM teammate_skills WHERE teammate_id = ?', [teammateId])
    for (const skillId of Array.from(new Set(body.skillIds || []))) {
      await run('INSERT INTO teammate_skills (teammate_id, skill_id) VALUES (?, ?)', [teammateId, Number(skillId)])
    }
  })
  sendJson(res, 200, { ok: true })
}

export async function handleDeleteTeammate(req, res, _body, teammateId) {
  const now = nowIso()
  await transaction(async (run) => {
    await run(
      'UPDATE session_seats SET teammate_id = NULL, skill_id = NULL, signed_up_by = NULL, updated_at = ? WHERE teammate_id = ?',
      [now, teammateId],
    )
    const deleted = await run('DELETE FROM teammates WHERE id = ? RETURNING id', [teammateId])
    if (!deleted.length) throw new HttpError(404, '队友不存在')
  })
  sendJson(res, 200, { ok: true })
}

/* ------------------------------ 心法图鉴 ------------------------------ */

function normalizeSkillBody(body) {
  const name = String(body.name || '').trim()
  const iconText = String(body.iconText || '').trim()
  const color = String(body.color || '').trim()
  if (!name || !iconText || !color) throw new HttpError(400, '心法名称、图标文字与颜色均为必填')
  return {
    name,
    iconText,
    color,
    category: String(body.category || '').trim() || null,
    description: String(body.description || '').trim() || null,
  }
}

export async function handleCreateSkill(req, res, body) {
  const input = normalizeSkillBody(body)
  const now = nowIso()
  const created = await query(
    `INSERT INTO skills (name, icon_text, color, category, description, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?) RETURNING id`,
    [input.name, input.iconText, input.color, input.category, input.description, now, now],
  )
  sendJson(res, 201, { id: Number(created[0].id) })
}

export async function handleUpdateSkill(req, res, body, skillId) {
  const input = normalizeSkillBody(body)
  const updated = await query(
    `UPDATE skills SET name = ?, icon_text = ?, color = ?, category = ?, description = ?, updated_at = ?
     WHERE id = ? RETURNING id`,
    [input.name, input.iconText, input.color, input.category, input.description, nowIso(), skillId],
  )
  if (!updated.length) throw new HttpError(404, '心法不存在')
  sendJson(res, 200, { ok: true })
}
