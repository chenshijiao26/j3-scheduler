/**
 * 游戏身份数据访问层：列表读取已合并到 /api/bootstrap，这里只保留新增、编辑、归档与删除。
 * 身份只能由本人创建 / 管理；管理员可通过同一组接口治理任意身份（后端校验）。
 */
import { apiDelete, apiPatch, apiPost, apiPut } from '../lib/apiClient'
import type { IdentityInput } from '../types/models'

function toPayload(input: IdentityInput) {
  return {
    nickname: input.nickname.trim(),
    gameAccount: input.gameAccount.trim(),
    serverName: input.serverName.trim(),
    avatarColor: input.avatarColor,
    skillIds: input.skillIds,
  }
}

/** 新增自己的游戏身份与拥有的心法 */
export async function createIdentity(input: IdentityInput): Promise<void> {
  await apiPost('/api/identities', toPayload(input))
}

/** 编辑身份（本人或管理员） */
export async function updateIdentity(identityId: number, input: IdentityInput): Promise<void> {
  await apiPut(`/api/identities/${identityId}`, toPayload(input))
}

/** 归档 / 取消归档身份（被历史场次引用时的安全替代方案） */
export async function setIdentityArchived(identityId: number, archived: boolean): Promise<void> {
  await apiPatch(`/api/identities/${identityId}/archive`, { archived })
}

/** 删除身份（被历史场次引用时后端会返回 409 并提示改用归档） */
export async function deleteIdentity(identityId: number): Promise<void> {
  await apiDelete(`/api/identities/${identityId}`)
}
