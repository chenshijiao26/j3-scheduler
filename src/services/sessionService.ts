/**
 * 场次与席位的数据访问层：调用自建后端 API。
 * 后端强制登录校验，并在服务端校验创建人 / 报名者 / 锁定 / 同账号互斥（同队 + 同时段跨场次）/ 角色心法。
 */
import { apiDelete, apiPatch, apiPost, apiPut } from '../lib/apiClient'
import type { NewSessionInput } from '../types/models'

/** 写操作可选项：管理员强制覆盖互斥限制时传 force:true（需先经二次确认） */
export interface SessionWriteOptions {
  force?: boolean
}

/** 新建场次（创建人与创建角色由服务端按当前登录账号校验） */
export async function createSession(input: NewSessionInput, options: SessionWriteOptions = {}): Promise<void> {
  await apiPost('/api/sessions', { ...input, force: Boolean(options.force) })
}

/** 编辑场次（创建人，或管理员强制调整；管理员强制覆盖互斥时需 force:true） */
export async function updateSession(
  sessionId: number,
  input: NewSessionInput,
  options: SessionWriteOptions = {},
): Promise<void> {
  await apiPut(`/api/sessions/${sessionId}`, { ...input, force: Boolean(options.force) })
}

/** 删除场次（创建人或管理员） */
export async function deleteSession(sessionId: number): Promise<void> {
  await apiDelete(`/api/sessions/${sessionId}`)
}

/** 取消 / 恢复场次（创建人或管理员） */
export async function setSessionStatus(sessionId: number, status: 'active' | 'cancelled'): Promise<void> {
  await apiPatch(`/api/sessions/${sessionId}/status`, { status })
}

/** 锁定 / 解除锁定排班（创建人或管理员） */
export async function setSessionLock(sessionId: number, locked: boolean): Promise<void> {
  await apiPatch(`/api/sessions/${sessionId}/lock`, { locked })
}

/** 用自己的角色报名空席位（席位心法取该角色的唯一心法，由服务端写入快照） */
export async function signUpSeat(sessionId: number, seatIndex: number, characterId: number): Promise<void> {
  await apiPost(`/api/sessions/${sessionId}/seats/${seatIndex}/signup`, { characterId })
}

/** 报名者取消自己的报名，席位恢复空位 */
export async function cancelSignup(seatId: number): Promise<void> {
  await apiDelete(`/api/seats/${seatId}/signup`)
}
