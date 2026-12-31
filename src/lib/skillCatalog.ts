/**
 * 心法图鉴展示常量与工具（V2.1 阶段 1）。
 * 与后端 server/skillCatalog.mjs 保持一致：19 个门派 + 1 个流派（无相楼），共 32 个标准心法。
 */
import type { RoleTag, Skill } from '../types/models'

/** 门派 / 流派展示顺序：与后端标准目录一致，无相楼为流派 */
export const SKILL_SECTS: ReadonlyArray<{ name: string; kind: '门派' | '流派' }> = [
  { name: '七秀', kind: '门派' },
  { name: '万花', kind: '门派' },
  { name: '少林', kind: '门派' },
  { name: '纯阳', kind: '门派' },
  { name: '天策', kind: '门派' },
  { name: '藏剑', kind: '门派' },
  { name: '五毒', kind: '门派' },
  { name: '唐门', kind: '门派' },
  { name: '丐帮', kind: '门派' },
  { name: '明教', kind: '门派' },
  { name: '苍云', kind: '门派' },
  { name: '长歌', kind: '门派' },
  { name: '霸刀', kind: '门派' },
  { name: '蓬莱', kind: '门派' },
  { name: '凌雪', kind: '门派' },
  { name: '衍天', kind: '门派' },
  { name: '药宗', kind: '门派' },
  { name: '刀宗', kind: '门派' },
  { name: '万灵', kind: '门派' },
  { name: '无相楼', kind: '流派' },
]

export const SKILL_ROLE_TAGS: readonly RoleTag[] = ['输出', '奶', 'T']

const SECT_ORDER = new Map(SKILL_SECTS.map((item, index) => [item.name, index]))

/** 心法所属门派：优先 sect，历史数据回退 category，再缺省为「未分类」 */
export function getSkillSect(skill: Pick<Skill, 'sect' | 'category'>): string {
  return (skill.sect || skill.category || '').trim() || '未分类'
}

/** 门派类型：无相楼为「流派」，其余（含自定义）按门派展示 */
export function getSectKind(sect: string): '门派' | '流派' {
  return sect === '无相楼' ? '流派' : '门派'
}

/** 定位标签样式类：输出=红、奶=绿、T=蓝（仅用于标签配色，不代表涨跌） */
export function roleTagClass(roleTag: RoleTag | null | undefined): string {
  if (roleTag === '奶') return 'role-tag--heal'
  if (roleTag === 'T') return 'role-tag--tank'
  return 'role-tag--dps'
}

export interface SkillSectGroup {
  sect: string
  kind: '门派' | '流派'
  skills: Skill[]
}

/**
 * 按门派分组并排序：标准 20 个门派 / 流派按固定顺序，额外自定义门派排在后面（按名称）；
 * 组内心法保持传入顺序（通常按 id）。
 */
export function groupSkillsBySect(skills: Skill[]): SkillSectGroup[] {
  const map = new Map<string, Skill[]>()
  for (const skill of skills) {
    const sect = getSkillSect(skill)
    const list = map.get(sect) ?? []
    list.push(skill)
    map.set(sect, list)
  }
  return Array.from(map.entries())
    .map(([sect, list]) => ({ sect, kind: getSectKind(sect), skills: list }))
    .sort((a, b) => {
      const orderA = SECT_ORDER.get(a.sect)
      const orderB = SECT_ORDER.get(b.sect)
      if (orderA != null && orderB != null) return orderA - orderB
      if (orderA != null) return -1
      if (orderB != null) return 1
      return a.sect.localeCompare(b.sect, 'zh-Hans-CN')
    })
}

/** 心法搜索：匹配名称 / 门派 / 定位标签 / 图标文字 / 说明（忽略大小写与首尾空格） */
export function matchesSkillKeyword(skill: Skill, rawKeyword: string): boolean {
  const keyword = rawKeyword.trim().toLowerCase()
  if (!keyword) return true
  const haystack = [skill.name, getSkillSect(skill), skill.role_tag ?? '', skill.icon_text, skill.description ?? '']
    .join(' ')
    .toLowerCase()
  return haystack.includes(keyword)
}

/** 过滤并保持原有顺序 */
export function filterSkills(skills: Skill[], rawKeyword: string, roleTagFilter: RoleTag | 'all' = 'all'): Skill[] {
  return skills.filter((skill) => {
    if (roleTagFilter !== 'all' && skill.role_tag !== roleTagFilter) return false
    return matchesSkillKeyword(skill, rawKeyword)
  })
}

/** 门派下拉选项：标准门派在前，额外自定义门派追加在后 */
export function getSectOptions(existingSects: string[] = []): string[] {
  const merged = [...SKILL_SECTS.map((item) => item.name)]
  for (const sect of existingSects) {
    if (sect && sect !== '未分类' && !merged.includes(sect)) merged.push(sect)
  }
  return merged
}

/** 定位标签统计：用于图鉴页 / 分组头部「输出 2 · 奶 1」这类的概览 */
export function summarizeRoleTags(skills: Skill[]): string {
  const counts = new Map<RoleTag, number>()
  for (const skill of skills) {
    if (!skill.role_tag) continue
    counts.set(skill.role_tag, (counts.get(skill.role_tag) ?? 0) + 1)
  }
  return SKILL_ROLE_TAGS.filter((tag) => counts.has(tag))
    .map((tag) => `${tag} ${counts.get(tag)}`)
    .join(' · ')
}
