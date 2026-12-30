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
