/**
 * 剑网三账号与角色的数据访问层（V2.1 阶段 2）：
 *  - 列表读取合并到 /api/bootstrap（accounts / characters），这里只保留写操作；
 *  - 账号与角色只能由本人创建 / 管理，管理员可通过同一组接口治理任意账号与角色（后端强校验）。
 */
import { apiDelete, apiPatch, apiPost, apiPut } from '../lib/apiClient'
import type { AccountInput, CharacterInput } from '../types/models'

/* ------------------------------ 剑网三账号 ------------------------------ */

/** 新增自己的剑网三账号（仅作内部逻辑分组与同账号互斥） */
export async function createAccount(input: AccountInput): Promise<void> {
  await apiPost('/api/jx3-accounts', { name: input.name.trim(), note: input.note.trim() })
}

/** 重命名 / 修改账号备注（本人或管理员） */
export async function updateAccount(accountId: number, input: AccountInput): Promise<void> {
  await apiPut(`/api/jx3-accounts/${accountId}`, { name: input.name.trim(), note: input.note.trim() })
}

/** 删除剑网三账号（账号下有角色被历史场次引用时后端返回 409；未被引用时连同角色一并删除） */
export async function deleteAccount(accountId: number): Promise<void> {
  await apiDelete(`/api/jx3-accounts/${accountId}`)
}

/* ------------------------------ 角色 ------------------------------ */

function toCharacterPayload(input: CharacterInput) {
  return {
    jx3AccountId: input.jx3AccountId ?? null,
    nickname: input.nickname.trim(),
    serverName: input.serverName.trim(),
    skillId: input.skillId,
    avatarColor: input.avatarColor,
  }
}

/** 在指定剑网三账号下创建角色（角色昵称 + 区服 + 单个心法） */
export async function createCharacter(input: CharacterInput): Promise<void> {
  await apiPost('/api/characters', toCharacterPayload(input))
}

/** 编辑角色（本人或管理员）：昵称 / 区服 / 心法 / 头像底色；所属账号不可变更 */
export async function updateCharacter(characterId: number, input: CharacterInput): Promise<void> {
  await apiPut(`/api/characters/${characterId}`, toCharacterPayload(input))
}

/** 归档 / 取消归档角色（被历史场次引用时的安全替代方案） */
export async function setCharacterArchived(characterId: number, archived: boolean): Promise<void> {
  await apiPatch(`/api/characters/${characterId}/archive`, { archived })
}

/** 删除角色（被历史场次引用时后端返回 409 并提示改用归档） */
export async function deleteCharacter(characterId: number): Promise<void> {
  await apiDelete(`/api/characters/${characterId}`)
}
