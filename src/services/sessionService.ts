/**
 * 场次与席位的数据访问层：调用自建后端 API。
 * 后端强制登录校验，并在服务端校验创建人 / 报名者 / 锁定 / 同身份不可同队 / 时间冲突与身份心法归属。
 */
import { apiDelete, apiPatch, apiPost, apiPut } from '../lib/apiClient'
import type { NewSessionInput } from '../types/models'

/** 新建场次（创建人与创建身份由服务端按当前登录账号校验） */
export async function createSession(input: NewSessionInput): Promise<void> {
  await apiPost('/api/sessions', { ...input })
}

/** 编辑场次（仅创建人） */
export async function updateSession(sessionId: number, input: NewSessionInput): Promise<void> {
  await apiPut(`/api/sessions/${sessionId}`, { ...input })
}

/** 删除场次（仅创建人） */
export async function deleteSession(sessionId: number): Promise<void> {
  await apiDelete(`/api/sessions/${sessionId}`)
}

/** 取消 / 恢复场次（仅创建人） */
export async function setSessionStatus(sessionId: number, status: 'active' | 'cancelled'): Promise<void> {
  await apiPatch(`/api/sessions/${sessionId}/status`, { status })
}

/** 锁定 / 解除锁定排班（仅创建人） */
export async function setSessionLock(sessionId: number, locked: boolean): Promise<void> {
  await apiPatch(`/api/sessions/${sessionId}/lock`, { locked })
}

/** 用自己的身份报名空席位并绑定该身份拥有的心法 */
export async function signUpSeat(sessionId: number, seatIndex: number, identityId: number, skillId: number): Promise<void> {
  await apiPost(`/api/sessions/${sessionId}/seats/${seatIndex}/signup`, { identityId, skillId })
}

/** 报名者调整自己席位的心法（必须是该身份拥有的心法） */
export async function updateSignupSkill(seatId: number, skillId: number): Promise<void> {
  await apiPatch(`/api/seats/${seatId}/skill`, { skillId })
}

/** 报名者取消自己的报名，席位恢复空位 */
export async function cancelSignup(seatId: number): Promise<void> {
  await apiDelete(`/api/seats/${seatId}/signup`)
}
