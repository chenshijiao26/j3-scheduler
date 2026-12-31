/**
 * 队友名册数据访问层（V2 阶段 1 仍使用 V1 名册模型，阶段 2 将改造为「游戏身份」）。
 * 列表读取已合并到 /api/bootstrap，这里只保留增删改。
 */
import { apiDelete, apiPost, apiPut } from '../lib/apiClient'
import type { TeammateInput } from '../types/models'

/** 新增队友（含擅长心法关联，服务端事务保证原子性） */
export async function createTeammate(input: TeammateInput): Promise<void> {
  await apiPost('/api/teammates', {
    nickname: input.nickname.trim(),
    roleName: input.roleName.trim(),
    avatarColor: input.avatarColor,
    skillIds: input.skillIds,
  })
}

/** 编辑队友资料与擅长心法 */
export async function updateTeammate(teammateId: number, input: TeammateInput): Promise<void> {
  await apiPut(`/api/teammates/${teammateId}`, {
    nickname: input.nickname.trim(),
    roleName: input.roleName.trim(),
    avatarColor: input.avatarColor,
    skillIds: input.skillIds,
  })
}

/** 删除队友（服务端会先清空其已排席位，避免残留） */
export async function deleteTeammate(teammateId: number): Promise<void> {
  await apiDelete(`/api/teammates/${teammateId}`)
}
