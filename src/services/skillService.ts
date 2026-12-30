import { cloud } from '../lib/cloudClient'
import { describeCloudError } from '../lib/errorUtils'
import type { Skill, SkillInput } from '../types/models'

/** 云端时间戳：手动更新 updated_at，保证「最近编辑」时间准确 */
function nowIso(): string {
  return new Date().toISOString()
}

/** 校验并整理心法表单：名称、图标文字、颜色必填，其余选填 */
function normalizeSkillInput(input: SkillInput) {
  const name = input.name.trim()
  const iconText = input.iconText.trim()
  const color = input.color.trim()
  if (!name) throw new Error('请填写心法名称')
  if (!iconText) throw new Error('请填写图标文字（1~2 个字）')
  if (!color) throw new Error('请选择心法颜色')

  return {
    name,
    icon_text: iconText,
    color,
    category: input.category.trim() || null,
    description: input.description.trim() || null,
  }
}

/**
 * 读取全部心法（按 id 升序）。
 * 对应数据表：skills
 */
export async function listSkills(): Promise<Skill[]> {
  const { data, error } = await cloud.database
    .from('skills')
    .select('id, name, icon_text, color, category, description')
    .order('id', { ascending: true })

  if (error) throw new Error(describeCloudError(error, '加载心法图鉴失败'))
  return (data ?? []) as Skill[]
}

/**
 * 新增心法。
 * 对应需求：心法图鉴支持新增心法（名称、图标文字、颜色、分类、说明）。
 * 名称有唯一约束，重名会被数据库拒绝并在 describeCloudError 里转成中文提示。
 */
export async function createSkill(input: SkillInput): Promise<void> {
  const row = normalizeSkillInput(input)

  const { data: createdRows, error } = await cloud.database.from('skills').insert(row).select('id')
  if (error) throw new Error(describeCloudError(error, '新增心法失败'))

  // 写入被权限策略拦截时不会报错，只会返回空数组，这里必须显式提示
  const createdId = (createdRows as Array<{ id: number }> | null)?.[0]?.id
  if (!createdId) {
    throw new Error('新增心法失败：云端未保存成功，请确认已完成登录后再试')
  }
}

/**
 * 编辑心法。
 * 对应需求：心法图鉴支持编辑心法；修改后日程页席位图标、名册标签会随刷新一起更新。
 */
export async function updateSkill(skillId: number, input: SkillInput): Promise<void> {
  const row = normalizeSkillInput(input)

  const { data: updatedRows, error } = await cloud.database
    .from('skills')
    .update({ ...row, updated_at: nowIso() })
    .eq('id', skillId)
    .select('id')

  if (error) throw new Error(describeCloudError(error, '保存心法失败'))

  const updatedId = (updatedRows as Array<{ id: number }> | null)?.[0]?.id
  if (!updatedId) {
    throw new Error('保存失败：云端未更新成功，请确认已完成登录后再试')
  }
}
