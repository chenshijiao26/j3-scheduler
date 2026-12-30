import { cloud } from '../lib/cloudClient'
import { describeCloudError } from '../lib/errorUtils'
import type { Teammate, TeammateInput, TeammateSkill } from '../types/models'

/** 云端时间戳：手动更新 updated_at，保证「最近编辑」时间准确 */
function nowIso(): string {
  return new Date().toISOString()
}

/**
 * 读取队友名册（按 id 升序）。
 * 对应数据表：teammates
 */
export async function listTeammates(): Promise<Teammate[]> {
  const { data, error } = await cloud.database
    .from('teammates')
    .select('id, nickname, role_name, avatar_color')
    .order('id', { ascending: true })

  if (error) throw new Error(describeCloudError(error, '加载队友名册失败'))
  return (data ?? []) as Teammate[]
}

/**
 * 读取「队友 ↔ 擅长心法」的关联行。
 * 对应数据表：teammate_skills（第二阶段名册的擅长心法标签、队友档案的擅长心法数量都依赖它）
 */
export async function listTeammateSkills(): Promise<TeammateSkill[]> {
  const { data, error } = await cloud.database
    .from('teammate_skills')
    .select('teammate_id, skill_id')
    .order('teammate_id', { ascending: true })
    .order('skill_id', { ascending: true })

  if (error) throw new Error(describeCloudError(error, '加载队友擅长心法失败'))
  return (data ?? []) as TeammateSkill[]
}

/**
 * 覆盖式保存某位队友的擅长心法：
 * 先删掉旧的关联行再写入新的，逻辑简单、不会出现重复行。
 * 注意：这里会删除数据，写入权限来自云服务登录态（只有 authenticated 角色可以写）。
 */
async function replaceTeammateSkills(teammateId: number, skillIds: number[]): Promise<void> {
  const { error: deleteError } = await cloud.database.from('teammate_skills').delete().eq('teammate_id', teammateId)
  if (deleteError) throw new Error(describeCloudError(deleteError, '保存擅长心法失败'))

  // 去重，避免主键 (teammate_id, skill_id) 冲突
  const uniqueSkillIds = Array.from(new Set(skillIds))
  if (uniqueSkillIds.length === 0) return

  const rows = uniqueSkillIds.map((skillId) => ({ teammate_id: teammateId, skill_id: skillId }))
  const { error: insertError } = await cloud.database.from('teammate_skills').insert(rows)
  if (insertError) throw new Error(describeCloudError(insertError, '保存擅长心法失败'))
}

/**
 * 新增队友。
 * 对应需求：队友名册支持增删改；新增时同时保存关联角色、头像颜色与擅长心法。
 *
 * 关键步骤：
 *  1. 往 teammates 写入队友主记录；昵称有唯一约束，重名会被数据库拒绝；
 *  2. 往 teammate_skills 写入擅长心法；若这一步失败，删除刚建的队友做回滚，避免留下残缺数据。
 */
export async function createTeammate(input: TeammateInput): Promise<void> {
  const nickname = input.nickname.trim()
  if (!nickname) throw new Error('请填写队友昵称')

  // 1. 写入队友主记录（.select('id') 用来确认真的写进去了：被权限策略拦截时不会报错，只会返回空）
  const { data: createdRows, error: teammateError } = await cloud.database
    .from('teammates')
    .insert({
      nickname,
      role_name: input.roleName.trim() || null,
      avatar_color: input.avatarColor || null,
    })
    .select('id')

  if (teammateError) throw new Error(describeCloudError(teammateError, '新增队友失败'))

  const createdId = (createdRows as Array<{ id: number }> | null)?.[0]?.id
  if (!createdId) {
    throw new Error('新增队友失败：云端未保存成功，请确认已完成登录后再试')
  }

  // 2. 写入擅长心法（失败则回滚队友）
  try {
    await replaceTeammateSkills(createdId, input.skillIds)
  } catch (error) {
    await cloud.database.from('teammates').delete().eq('id', createdId)
    throw error
  }
}

/**
 * 编辑队友：更新昵称 / 关联角色 / 头像颜色，并覆盖式保存擅长心法。
 * 对应需求：队友名册支持编辑。
 */
export async function updateTeammate(teammateId: number, input: TeammateInput): Promise<void> {
  const nickname = input.nickname.trim()
  if (!nickname) throw new Error('请填写队友昵称')

  const { data: updatedRows, error: teammateError } = await cloud.database
    .from('teammates')
    .update({
      nickname,
      role_name: input.roleName.trim() || null,
      avatar_color: input.avatarColor || null,
      updated_at: nowIso(),
    })
    .eq('id', teammateId)
    .select('id')

  if (teammateError) throw new Error(describeCloudError(teammateError, '保存队友信息失败'))

  const updated = (updatedRows as Array<{ id: number }> | null)?.[0]?.id
  if (!updated) {
    throw new Error('保存失败：云端未更新成功，请确认已完成登录后再试')
  }

  await replaceTeammateSkills(teammateId, input.skillIds)
}

/**
 * 删除队友。
 * 对应需求：队友名册支持删除。
 *
 * 关键步骤：
 *  1. 先把该队友已排的席位清成空席位（teammate_id / skill_id 置空），
 *     避免席位出现「有心法没队友」的残留；
 *  2. 再删除 teammates 行：
 *     - teammate_skills 由外键 ON DELETE CASCADE 自动清理；
 *     - sessions.creator_teammate_id 由外键 ON DELETE SET NULL 自动置空，
 *       但 sessions.creator_name 是昵称快照，创建人记录不受影响。
 */
export async function deleteTeammate(teammateId: number): Promise<void> {
  const { error: seatError } = await cloud.database
    .from('session_seats')
    .update({ teammate_id: null, skill_id: null, signed_up_by: null, updated_at: nowIso() })
    .eq('teammate_id', teammateId)

  if (seatError) throw new Error(describeCloudError(seatError, '清理该队友的已排席位失败'))

  const { data: deletedRows, error: deleteError } = await cloud.database
    .from('teammates')
    .delete()
    .eq('id', teammateId)
    .select('id')

  if (deleteError) throw new Error(describeCloudError(deleteError, '删除队友失败'))

  const deleted = (deletedRows as Array<{ id: number }> | null)?.[0]?.id
  if (!deleted) {
    throw new Error('删除失败：云端未删除成功，请确认已完成登录后再试')
  }
}
