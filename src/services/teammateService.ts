import { cloud } from '../lib/cloudClient'
import { describeCloudError } from '../lib/errorUtils'
import type { Teammate } from '../types/models'

/**
 * 读取队友名册（按 id 升序）。
 * 第一阶段只用到「读取」；新增 / 编辑 / 删除会在第二阶段补齐。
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
