import { cloud } from '../lib/cloudClient'
import { describeCloudError } from '../lib/errorUtils'
import type { Skill } from '../types/models'

/**
 * 读取全部心法（按 id 升序）。
 * 第一阶段只用到「读取」；新增 / 编辑会在第二阶段补齐。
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
