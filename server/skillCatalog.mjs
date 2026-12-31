/**
 * 剑三门派 / 流派与心法标准目录（V2.1 阶段 1）。
 *
 * 口径：19 个门派 + 1 个流派（无相楼），共 32 个心法。
 *  - 每个心法包含：名称、所属门派（sect）、定位标签（roleTag：输出 / 奶 / T）、
 *    图标占位文字（iconText，1~2 字）、主色（color，用于生成图标渐变）与一句话说明；
 *  - `legacyNames` 记录历史名称：迁移时原地改名（保留原 id 与所有排班引用，不产生孤儿数据）；
 *  - 该文件同时被迁移脚本（幂等补齐）与接口校验使用，前端展示常量见 src/lib/skillCatalog.ts。
 */

/** 门派展示顺序：按官方/常用顺序排列；最后是流派「无相楼」 */
export const SKILL_SECTS = [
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

/** 定位标签可选值 */
export const SKILL_ROLE_TAGS = ['输出', '奶', 'T']

/** 旧版 category 里的门派别名 → 标准门派名（迁移时规范化） */
export const LEGACY_SECT_ALIASES = {
  凌雪阁: '凌雪',
  北天药宗: '药宗',
  万灵山庄: '万灵',
}

/**
 * 32 个标准心法。
 * 已有 26 个沿用 V1/V2 的 id、图标文字、配色与说明（保证历史排班引用不变），
 * 缺失的 6 个（唐门 2、明教 2、衍天 1、无相楼 1）使用清晰的文字图标占位与统一配色。
 */
export const CANONICAL_SKILLS = [
  // 万花
  { id: 1, name: '离经易道', sect: '万花', roleTag: '奶', iconText: '离经', color: '#7C5CC4', description: '万花治疗心法，团队里的主奶' },
  { id: 2, name: '花间游', sect: '万花', roleTag: '输出', iconText: '花间', color: '#9333EA', description: '万花内功输出心法' },
  // 纯阳
  { id: 3, name: '紫霞功', sect: '纯阳', roleTag: '输出', iconText: '紫霞', color: '#6366F1', description: '纯阳内功输出心法，气纯' },
  { id: 4, name: '太虚剑意', sect: '纯阳', roleTag: '输出', iconText: '太虚', color: '#2563EB', description: '纯阳外功输出心法，剑纯' },
  // 七秀
  { id: 5, name: '云裳心经', sect: '七秀', roleTag: '奶', iconText: '云裳', color: '#EC4899', description: '七秀治疗心法' },
  { id: 6, name: '冰心诀', sect: '七秀', roleTag: '输出', iconText: '冰心', color: '#0891B2', description: '七秀内功输出心法' },
  // 藏剑
  { id: 7, name: '问水诀', sect: '藏剑', roleTag: '输出', iconText: '问水', color: '#0EA5E9', description: '藏剑轻剑输出心法' },
  { id: 8, name: '山居剑意', sect: '藏剑', roleTag: '输出', iconText: '山居', color: '#B45309', description: '藏剑重剑输出心法' },
  // 凌雪
  { id: 9, name: '隐龙诀', sect: '凌雪', roleTag: '输出', iconText: '隐龙', color: '#4F46E5', description: '凌雪输出心法' },
  // 刀宗
  { id: 10, name: '孤锋诀', sect: '刀宗', roleTag: '输出', iconText: '孤锋', color: '#0F766E', description: '刀宗输出心法' },
  // 霸刀
  { id: 11, name: '北傲诀', sect: '霸刀', roleTag: '输出', iconText: '北傲', color: '#1D4ED8', description: '霸刀输出心法' },
  // 五毒
  { id: 12, name: '毒经', sect: '五毒', roleTag: '输出', iconText: '毒经', color: '#7E22CE', description: '五毒内功输出心法' },
  { id: 13, name: '补天诀', sect: '五毒', roleTag: '奶', iconText: '补天', color: '#059669', description: '五毒治疗心法' },
  // 苍云
  { id: 14, name: '分山劲', sect: '苍云', roleTag: '输出', iconText: '分山', color: '#991B1B', description: '苍云输出心法' },
  { id: 15, name: '铁骨衣', sect: '苍云', roleTag: 'T', iconText: '铁骨', color: '#78716C', description: '苍云防御心法，主T' },
  // 丐帮
  { id: 16, name: '笑尘诀', sect: '丐帮', roleTag: '输出', iconText: '笑尘', color: '#EA580C', description: '丐帮输出心法' },
  // 蓬莱
  { id: 17, name: '凌海诀', sect: '蓬莱', roleTag: '输出', iconText: '凌海', color: '#0369A1', description: '蓬莱输出心法' },
  // 长歌
  { id: 18, name: '莫问', sect: '长歌', roleTag: '输出', iconText: '莫问', color: '#475569', description: '长歌输出心法' },
  { id: 19, name: '相知', sect: '长歌', roleTag: '奶', iconText: '相知', color: '#0D9488', description: '长歌治疗心法' },
  // 天策
  { id: 20, name: '傲血战意', sect: '天策', roleTag: '输出', iconText: '傲血', color: '#DC2626', description: '天策输出心法' },
  { id: 21, name: '铁牢律', sect: '天策', roleTag: 'T', iconText: '铁牢', color: '#57534E', description: '天策防御心法，主T' },
  // 药宗
  { id: 22, name: '无方', sect: '药宗', roleTag: '输出', iconText: '无方', color: '#16A34A', description: '药宗输出心法' },
  { id: 23, name: '灵素', sect: '药宗', roleTag: '奶', iconText: '灵素', color: '#65A30D', description: '药宗治疗心法' },
  // 万灵（原「山海源流」改名，保留 id=24 与历史引用）
  { id: 24, name: '山海心诀', sect: '万灵', roleTag: '输出', iconText: '山海', color: '#14B8A6', description: '万灵输出心法', legacyNames: ['山海源流'] },
  // 少林
  { id: 25, name: '易筋经', sect: '少林', roleTag: '输出', iconText: '易筋', color: '#D97706', description: '少林输出心法' },
  { id: 26, name: '洗髓经', sect: '少林', roleTag: 'T', iconText: '洗髓', color: '#A16207', description: '少林防御心法，主T' },
  // 唐门（V2.1 补全）
  { id: 27, name: '惊羽诀', sect: '唐门', roleTag: '输出', iconText: '惊羽', color: '#2B6CB0', description: '唐门远程外功输出心法' },
  { id: 28, name: '天罗诡道', sect: '唐门', roleTag: '输出', iconText: '天罗', color: '#155E75', description: '唐门机关毒伤输出心法' },
  // 明教（V2.1 补全）
  { id: 29, name: '焚影圣诀', sect: '明教', roleTag: '输出', iconText: '焚影', color: '#E11D48', description: '明教近战输出心法' },
  { id: 30, name: '明尊琉璃体', sect: '明教', roleTag: 'T', iconText: '明尊', color: '#9A3412', description: '明教防御心法，主T' },
  // 衍天（V2.1 补全）
  { id: 31, name: '太玄经', sect: '衍天', roleTag: '输出', iconText: '太玄', color: '#7C3AED', description: '衍天输出心法' },
  // 无相楼（流派，V2.1 补全）
  { id: 32, name: '幽罗引', sect: '无相楼', roleTag: '输出', iconText: '幽罗', color: '#475569', description: '无相楼流派输出心法' },
]

/** 标准门派名称集合（校验用） */
export const SKILL_SECT_NAMES = SKILL_SECTS.map((item) => item.name)

export function isValidSkillSect(sect) {
  return SKILL_SECT_NAMES.includes(sect)
}

export function isValidRoleTag(roleTag) {
  return SKILL_ROLE_TAGS.includes(roleTag)
}
