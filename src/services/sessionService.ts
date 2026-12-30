import { cloud } from '../lib/cloudClient'
import { describeCloudError } from '../lib/errorUtils'
import type { ArenaSession, NewSessionInput, SessionSeat } from '../types/models'

/**
 * 查询场次时一并带出席位（利用外键 session_seats.session_id → sessions.id 的关联）。
 * 每个场次固定三条席位记录，seat_index 为 1 / 2 / 3。
 */
const SESSION_SELECT = `
  id,
  play_date,
  start_time,
  end_time,
  note,
  creator_name,
  creator_teammate_id,
  status,
  created_at,
  seats:session_seats(id, seat_index, teammate_id, skill_id, is_locked, signed_up_by)
`

/** 数据库返回的原始行（play_date 可能是完整时间戳，这里统一归一） */
interface RawSessionRow extends Omit<ArenaSession, 'seats' | 'status'> {
  status: string
  seats: SessionSeat[] | null
}

/** 把数据库行整理成前端使用的场次对象：日期截成 YYYY-MM-DD，席位按序号排序 */
function normalizeSession(row: RawSessionRow): ArenaSession {
  const seats = (row.seats ?? [])
    .slice()
    .sort((a, b) => a.seat_index - b.seat_index)

  return {
    ...row,
    play_date: String(row.play_date).slice(0, 10),
    status: row.status === 'cancelled' ? 'cancelled' : 'active',
    seats,
  }
}

/**
 * 读取全部场次（含席位），按日期、开始时间升序。
 * 对应数据表：sessions + session_seats
 */
export async function listSessions(): Promise<ArenaSession[]> {
  const { data, error } = await cloud.database
    .from('sessions')
    .select(SESSION_SELECT)
    .order('play_date', { ascending: true })
    .order('start_time', { ascending: true })

  if (error) throw new Error(describeCloudError(error, '加载约战日程失败'))
  return ((data ?? []) as unknown as RawSessionRow[]).map(normalizeSession)
}

/**
 * 新建场次。
 * 对应需求：所有群友都可以点击「新建场次」；每个场次必须记录创建人（creator）。
 *
 * 关键步骤：
 *  1. 往 sessions 表写入场次主记录，creator_name 记录当前群友昵称快照；
 *  2. 往 session_seats 表写入三条席位记录（空席位也保留一行，方便后续报名）；
 *  3. 重新查询一次，返回带席位的完整场次，供页面立即展示。
 *
 * 注意：云端写入要求已登录（数据库策略只允许 authenticated 角色写入），
 * 未登录时这里会收到权限错误，由上层引导用户先完成免密登录。
 */
export async function createSession(
  input: NewSessionInput,
  creatorName: string,
  creatorTeammateId: number | null,
): Promise<ArenaSession> {
  // 1. 写入场次主记录
  const { data: createdRows, error: sessionError } = await cloud.database
    .from('sessions')
    .insert({
      play_date: input.playDate,
      start_time: input.startTime,
      end_time: input.endTime,
      note: input.note.trim() || null,
      creator_name: creatorName,
      creator_teammate_id: creatorTeammateId,
      status: 'active',
    })
    .select('id')

  if (sessionError) throw new Error(describeCloudError(sessionError, '创建场次失败'))

  const createdId = (createdRows as Array<{ id: number }> | null)?.[0]?.id
  if (!createdId) {
    // 写入被数据库策略拦截时不会报错，只是返回空数组，这里必须显式提示
    throw new Error('创建场次失败：云端未保存成功，请确认已完成登录后再试')
  }

  // 2. 写入三个席位（队员一 / 队员二 / 队员三）
  const seatRows = input.seats.map((seat, index) => ({
    session_id: createdId,
    seat_index: index + 1,
    teammate_id: seat.teammateId,
    skill_id: seat.skillId,
  }))

  const { error: seatsError } = await cloud.database.from('session_seats').insert(seatRows)
  if (seatsError) {
    // 席位写入失败时回滚场次，避免留下没有席位的残缺场次
    await cloud.database.from('sessions').delete().eq('id', createdId)
    throw new Error(describeCloudError(seatsError, '保存席位失败'))
  }

  // 3. 重新查询完整场次返回
  const { data, error } = await cloud.database
    .from('sessions')
    .select(SESSION_SELECT)
    .eq('id', createdId)
    .single()

  if (error) throw new Error(describeCloudError(error, '场次已保存，但读取最新数据失败'))
  return normalizeSession(data as unknown as RawSessionRow)
}

/** 数据库更新 / 删除后统一检查返回行数：RLS 拦截时不会报错，只会返回空数组 */
function requireAffectedRows(rows: unknown, message: string): void {
  if (!Array.isArray(rows) || rows.length === 0) throw new Error(message)
}

/**
 * 编辑场次（仅创建人可调用，调用前由 App 校验 creator_name）。
 * 对应需求：创建人可编辑时间、备注、队员与心法。
 *
 * 关键规则：
 *  - 更新 sessions 主记录（日期 / 起止时间 / 备注）；
 *  - 逐个更新 session_seats 的三条席位；
 *  - 创建人手动改动了某个席位的队友时，清空该席位原有的「报名入座」标记（signed_up_by = null）；
 *    如果队友没变（例如只改心法），保留原报名者，方便报名者继续管理自己的席位；
 *  - 锁定位（is_locked）不清除：创建人始终可以编辑已锁定的排班（锁定只是限制报名者自行取消 / 调整）。
 */
export async function updateSession(sessionId: number, input: NewSessionInput): Promise<void> {
  const now = new Date().toISOString()

  // 1. 更新场次主记录
  const { data: sessionRows, error: sessionError } = await cloud.database
    .from('sessions')
    .update({
      play_date: input.playDate,
      start_time: input.startTime,
      end_time: input.endTime,
      note: input.note.trim() || null,
      updated_at: now,
    })
    .eq('id', sessionId)
    .select('id')

  if (sessionError) throw new Error(describeCloudError(sessionError, '保存场次失败'))
  requireAffectedRows(sessionRows, '保存场次失败：云端未更新成功，请确认已完成登录且拥有编辑权限')

  // 2. 读取当前席位，判断哪些席位需要保留 / 清空报名者标记
  const { data: seatRows, error: seatQueryError } = await cloud.database
    .from('session_seats')
    .select('id, seat_index, teammate_id, signed_up_by')
    .eq('session_id', sessionId)

  if (seatQueryError) throw new Error(describeCloudError(seatQueryError, '保存席位失败'))

  type ExistingSeat = { id: number; seat_index: number; teammate_id: number | null; signed_up_by: string | null }
  const existingSeats = (seatRows ?? []) as unknown as ExistingSeat[]
  const existingByIndex = new Map(existingSeats.map((seat) => [seat.seat_index, seat]))

  // 3. 逐个更新三个席位
  for (let index = 0; index < input.seats.length; index += 1) {
    const seatIndex = index + 1
    const draft = input.seats[index]
    const existing = existingByIndex.get(seatIndex)
    const keepSigner = draft.teammateId != null && existing?.teammate_id === draft.teammateId

    const patch = {
      teammate_id: draft.teammateId,
      skill_id: draft.skillId,
      signed_up_by: keepSigner ? existing?.signed_up_by ?? null : null,
      updated_at: now,
    }

    if (existing) {
      const { data: updated, error: updateError } = await cloud.database
        .from('session_seats')
        .update(patch)
        .eq('id', existing.id)
        .select('id')
      if (updateError) throw new Error(describeCloudError(updateError, '保存席位失败'))
      requireAffectedRows(updated, '保存席位失败：云端未更新成功，请确认已完成登录后再试')
    } else {
      // 兼容历史数据缺少席位行的情况：补插一条
      const { error: insertError } = await cloud.database.from('session_seats').insert({
        session_id: sessionId,
        seat_index: seatIndex,
        ...patch,
      })
      if (insertError) throw new Error(describeCloudError(insertError, '保存席位失败'))
    }
  }
}

/** 删除场次（仅创建人可调用）：席位与报名记录随外键级联删除 */
export async function deleteSession(sessionId: number): Promise<void> {
  const { data, error } = await cloud.database.from('sessions').delete().eq('id', sessionId).select('id')
  if (error) throw new Error(describeCloudError(error, '删除场次失败'))
  requireAffectedRows(data, '删除场次失败：云端未删除成功，请确认已完成登录且拥有删除权限')
}

/**
 * 取消 / 恢复场次（仅创建人可调用）。
 * 取消只把 status 改为 cancelled，不删数据，群友仍能看到「已取消」记录且不能再报名；恢复时改回 active。
 */
export async function setSessionStatus(sessionId: number, status: 'active' | 'cancelled'): Promise<void> {
  const { data, error } = await cloud.database
    .from('sessions')
    .update({ status, updated_at: new Date().toISOString() })
    .eq('id', sessionId)
    .select('id')

  if (error) throw new Error(describeCloudError(error, status === 'cancelled' ? '取消场次失败' : '恢复场次失败'))
  requireAffectedRows(
    data,
    `${status === 'cancelled' ? '取消场次失败' : '恢复场次失败'}：云端未更新成功，请确认已完成登录且拥有操作权限`,
  )
}

/**
 * 锁定 / 解除锁定排班（仅创建人可调用）。
 * 对应需求：创建人锁定排班后，报名入座的群友不能再自行取消 / 调整，以创建人编辑为准。
 * 实现：把该场次三条 session_seats 的 is_locked 一起改写。
 */
export async function setSessionLock(sessionId: number, locked: boolean): Promise<void> {
  const now = new Date().toISOString()

  const { data: seatRows, error: seatError } = await cloud.database
    .from('session_seats')
    .update({ is_locked: locked, updated_at: now })
    .eq('session_id', sessionId)
    .select('id')

  if (seatError) throw new Error(describeCloudError(seatError, locked ? '锁定排班失败' : '解除锁定失败'))
  requireAffectedRows(
    seatRows,
    `${locked ? '锁定排班失败' : '解除锁定失败'}：云端未更新成功，请确认已完成登录且拥有操作权限`,
  )

  const { data: sessionRows, error: sessionError } = await cloud.database
    .from('sessions')
    .update({ updated_at: now })
    .eq('id', sessionId)
    .select('id')

  if (sessionError) throw new Error(describeCloudError(sessionError, '锁定排班失败'))
  requireAffectedRows(sessionRows, '操作失败：云端未更新成功，请稍后重试')
}

/**
 * 空席位报名（普通群友可调用）。
 * 对应需求：未满员场次，群友点击空席位即可报名并绑定心法。
 *
 * 并发保护：更新条件里带上「teammate_id 为空」与「未被锁定」，
 * 如果席位刚被别的群友抢先报名、或创建人已锁定排班，更新会命中 0 行，由这里提示用户刷新重试。
 */
export async function signUpSeat(
  sessionId: number,
  seatIndex: number,
  teammateId: number,
  skillId: number,
  nickname: string,
): Promise<void> {
  const { data, error } = await cloud.database
    .from('session_seats')
    .update({
      teammate_id: teammateId,
      skill_id: skillId,
      signed_up_by: nickname,
      updated_at: new Date().toISOString(),
    })
    .eq('session_id', sessionId)
    .eq('seat_index', seatIndex)
    .is('teammate_id', null)
    .eq('is_locked', false)
    .select('id')

  if (error) throw new Error(describeCloudError(error, '报名失败'))
  requireAffectedRows(data, '报名未成功：这个席位可能刚被其他群友报名，或创建人已锁定排班，刷新后再试试')
}

/**
 * 报名者调整自己席位的心法（仅报名者本人可调用，需未锁定）。
 * 更新条件带上 signed_up_by 与 is_locked，避免误改别人的席位。
 */
export async function updateSignupSkill(
  seatId: number,
  teammateId: number,
  skillId: number,
  nickname: string,
): Promise<void> {
  const { data, error } = await cloud.database
    .from('session_seats')
    .update({ skill_id: skillId, updated_at: new Date().toISOString() })
    .eq('id', seatId)
    .eq('teammate_id', teammateId)
    .eq('signed_up_by', nickname)
    .eq('is_locked', false)
    .select('id')

  if (error) throw new Error(describeCloudError(error, '调整心法失败'))
  requireAffectedRows(data, '调整心法失败：席位可能已被创建人改动或锁定，刷新后再试试')
}

/**
 * 报名者取消自己的报名（仅报名者本人可调用，需未锁定）：
 * 把席位恢复成空席位（teammate_id / skill_id / signed_up_by 全部置空），其他群友可继续报名。
 */
export async function cancelSignup(seatId: number, teammateId: number, nickname: string): Promise<void> {
  const { data, error } = await cloud.database
    .from('session_seats')
    .update({ teammate_id: null, skill_id: null, signed_up_by: null, updated_at: new Date().toISOString() })
    .eq('id', seatId)
    .eq('teammate_id', teammateId)
    .eq('signed_up_by', nickname)
    .eq('is_locked', false)
    .select('id')

  if (error) throw new Error(describeCloudError(error, '取消报名失败'))
  requireAffectedRows(data, '取消报名失败：席位可能已被创建人改动或锁定，刷新后再试试')
}
