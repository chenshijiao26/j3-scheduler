/**
 * 心法图鉴数据访问层：列表读取已合并到 /api/bootstrap，这里只保留新增与编辑。
 */
import { apiPost, apiPut } from '../lib/apiClient'
import type { SkillInput } from '../types/models'

/** 新增心法 */
export async function createSkill(input: SkillInput): Promise<void> {
  await apiPost('/api/skills', {
    name: input.name.trim(),
    iconText: input.iconText.trim(),
    color: input.color.trim(),
    sect: input.sect.trim(),
    roleTag: input.roleTag,
    description: input.description.trim(),
  })
}

/** 编辑心法 */
export async function updateSkill(skillId: number, input: SkillInput): Promise<void> {
  await apiPut(`/api/skills/${skillId}`, {
    name: input.name.trim(),
    iconText: input.iconText.trim(),
    color: input.color.trim(),
    sect: input.sect.trim(),
    roleTag: input.roleTag,
    description: input.description.trim(),
  })
}
