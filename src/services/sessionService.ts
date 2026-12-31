/**
 * 场次与席位的数据访问层：调用自建后端 API。
 * 后端所有接口强制登录校验，并在服务端再次校验创建人 / 报名者 / 锁定状态与时间冲突。
 */
import { apiDelete, apiPatch, apiPost, apiPut } from '../lib/apiClient'
import type { NewSessionInput } from '../types/models'

/** 新建场次（创建人由服务端按当前登录账号写入） */
export async function createSession(
  input: NewSessionInput,
  creatorName: string,
  creatorTeammateId: number | null,
): Promise<void> {
  await apiPost('/api/sessions', {
    ...input,
    creatorName,
    creatorTeammateId,
  })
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

/** 空席位报名并绑定心法 */
export async function signUpSeat(
  sessionId: number,
  seatIndex: number,
  teammateId: number,
  skillId: number,
  nickname: string,
): Promise<void> {
  await apiPost(`/api/sessions/${sessionId}/seats/${seatIndex}/signup`, {
    teammateId,
    skillId,
    nickname,
  })
}

/** 报名者调整自己席位的心法 */
export async function updateSignupSkill(
  seatId: number,
  _teammateId: number,
  skillId: number,
  nickname: string,
): Promise<void> {
  await apiPatch(`/api/seats/${seatId}/skill`, { skillId, nickname })
}

/** 报名者取消自己的报名，席位恢复空位 */
export async function cancelSignup(seatId: number, _teammateId: number, _nickname: string): Promise<void> {
  await apiDelete(`/api/seats/${seatId}/signup`)
}
