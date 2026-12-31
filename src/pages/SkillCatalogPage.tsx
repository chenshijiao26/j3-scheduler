import { useMemo, useState } from 'react'
import { SkillCard } from '../components/skills/SkillCard'
import type { SyncStatus } from '../hooks/useScheduleData'
import type { ResolvedSession } from '../lib/scheduleUtils'
import { SKILL_ROLE_TAGS, filterSkills, groupSkillsBySect, summarizeRoleTags } from '../lib/skillCatalog'
import type { IdentitySkill, RoleTag, Skill } from '../types/models'

interface SkillCatalogPageProps {
  skills: Skill[]
  identitySkills: IdentitySkill[]
  /** 已解析场次：用于统计每个心法在约战中的出场次数 */
  sessions: ResolvedSession[]
  syncStatus: SyncStatus
  syncError: string
  onAddSkill: () => void
  onEditSkill: (skill: Skill) => void
  onRetrySync: () => void
}

/**
 * 心法图鉴页（V2.1 阶段 1：按门派分组 + 搜索 + 定位标签）：
 *  - 按 19 个门派 + 无相楼流派分组展示全部心法卡片，每个心法显示图标、名称、门派、定位标签（输出 / 奶 / T）与说明；
 *  - 顶部支持按名称 / 门派 / 定位 / 说明搜索，以及按定位标签（输出 / 奶 / T）过滤；
 *  - 卡片底部展示「几个身份拥有 / 几次约战出场」，数据分别来自 identity_skills 与 session_seats。
 */
export function SkillCatalogPage({
  skills,
  identitySkills,
  sessions,
  syncStatus,
  syncError,
  onAddSkill,
  onEditSkill,
  onRetrySync,
}: SkillCatalogPageProps) {
  const [keyword, setKeyword] = useState('')
  const [roleFilter, setRoleFilter] = useState<RoleTag | 'all'>('all')

  const { ownerCountBySkill, seatCountBySkill } = useMemo(() => {
    const ownerCounts = new Map<number, number>()
    for (const row of identitySkills) {
      ownerCounts.set(row.skill_id, (ownerCounts.get(row.skill_id) ?? 0) + 1)
    }

    const seatCounts = new Map<number, number>()
    for (const session of sessions) {
      for (const seat of session.seats) {
        if (!seat.skill) continue
        seatCounts.set(seat.skill.id, (seatCounts.get(seat.skill.id) ?? 0) + 1)
      }
    }

    return { ownerCountBySkill: ownerCounts, seatCountBySkill: seatCounts }
  }, [identitySkills, sessions])

  const filteredSkills = useMemo(() => filterSkills(skills, keyword, roleFilter), [skills, keyword, roleFilter])
  const groupedSkills = useMemo(() => groupSkillsBySect(filteredSkills), [filteredSkills])
  const allGroups = useMemo(() => groupSkillsBySect(skills), [skills])
  const roleCounts = useMemo(() => {
    const counts: Record<string, number> = { all: skills.length }
    for (const tag of SKILL_ROLE_TAGS) counts[tag] = skills.filter((skill) => skill.role_tag === tag).length
    return counts
  }, [skills])

  const isFirstLoading = syncStatus === 'loading' && skills.length === 0
  const hasFilter = keyword.trim().length > 0 || roleFilter !== 'all'

  return (
    <div className="skill-page">
      <div className="schedule-head">
        <div>
          <h2 className="schedule-head__title">心法图鉴</h2>
          <p className="schedule-head__desc">
            共 {skills.length} 个心法 · {allGroups.length} 个门派 / 流派（19 门派 + 无相楼流派）· 按门派分组展示，支持搜索与定位筛选
          </p>
        </div>
        <button type="button" className="btn btn--primary" onClick={onAddSkill}>
          <span className="btn__plus" aria-hidden="true">
            ＋
          </span>
          新增心法
        </button>
      </div>

      {skills.length > 0 && (
        <div className="skill-toolbar">
          <div className="skill-search">
            <input
              type="search"
              className="skill-search__input"
              placeholder="搜索心法名称 / 门派 / 定位（如：奶、T、输出）"
              aria-label="搜索心法"
              value={keyword}
              onChange={(event) => setKeyword(event.target.value)}
            />
          </div>
          <div className="filter-chips" role="group" aria-label="按定位标签筛选">
            <button
              type="button"
              className={`filter-chip ${roleFilter === 'all' ? 'is-active' : ''}`}
              aria-pressed={roleFilter === 'all'}
              onClick={() => setRoleFilter('all')}
            >
              全部 <span className="filter-chip__count">{roleCounts.all}</span>
            </button>
            {SKILL_ROLE_TAGS.map((tag) => (
              <button
                key={tag}
                type="button"
                className={`filter-chip ${roleFilter === tag ? 'is-active' : ''}`}
                aria-pressed={roleFilter === tag}
                onClick={() => setRoleFilter(tag)}
              >
                {tag} <span className="filter-chip__count">{roleCounts[tag] ?? 0}</span>
              </button>
            ))}
          </div>
          {hasFilter && (
            <span className="skill-toolbar__result">
              筛选结果：{filteredSkills.length} 个心法
            </span>
          )}
        </div>
      )}

      {isFirstLoading && (
        <div className="skill-grid" aria-label="正在加载心法图鉴">
          {[0, 1, 2, 3, 4, 5].map((item) => (
            <div className="skill-card skill-card--skeleton" key={item}>
              <div className="teammate-card__sk-top">
                <div className="skeleton-circle" />
                <div className="teammate-card__sk-lines">
                  <div className="skeleton-line" />
                  <div className="skeleton-line skeleton-line--short" />
                </div>
              </div>
              <div className="skeleton-line skeleton-line--sm" />
            </div>
          ))}
        </div>
      )}

      {syncStatus === 'error' && skills.length === 0 && (
        <div className="empty-panel empty-panel--error">
          <strong>心法图鉴加载失败</strong>
          <p>{syncError || '请检查网络后重试'}</p>
          <button type="button" className="btn btn--soft" onClick={onRetrySync}>
            重新同步
          </button>
        </div>
      )}

      {!isFirstLoading && !(syncStatus === 'error' && skills.length === 0) && skills.length === 0 && (
        <div className="empty-panel">
          <span className="empty-panel__icon" aria-hidden="true">
            诀
          </span>
          <strong>图鉴里还没有心法</strong>
          <p>点击「新增心法」录入第一门心法，之后在名册标注擅长心法、新建场次选择心法时都能用到。</p>
          <button type="button" className="btn btn--primary" onClick={onAddSkill}>
            ＋ 新增心法
          </button>
        </div>
      )}

      {skills.length > 0 && filteredSkills.length === 0 && (
        <div className="empty-panel">
          <span className="empty-panel__icon" aria-hidden="true">
            寻
          </span>
          <strong>没有找到匹配的心法</strong>
          <p>换一个关键词，或把定位筛选切回「全部」再试试。</p>
          <button
            type="button"
            className="btn btn--soft"
            onClick={() => {
              setKeyword('')
              setRoleFilter('all')
            }}
          >
            清空筛选
          </button>
        </div>
      )}

      {groupedSkills.map((group) => (
        <section className="sect-group" key={group.sect} data-sect={group.sect}>
          <header className="sect-group__head">
            <div className="sect-group__title">
              <h3 className="sect-group__name">{group.sect}</h3>
              <span className={`sect-kind ${group.kind === '流派' ? 'sect-kind--style' : ''}`}>{group.kind}</span>
              <span className="sect-group__count">{group.skills.length} 个心法</span>
              {summarizeRoleTags(group.skills) && <span className="sect-group__summary">{summarizeRoleTags(group.skills)}</span>}
            </div>
          </header>
          <div className="skill-grid">
            {group.skills.map((skill) => (
              <SkillCard
                key={skill.id}
                skill={skill}
                ownerCount={ownerCountBySkill.get(skill.id) ?? 0}
                seatCount={seatCountBySkill.get(skill.id) ?? 0}
                onEdit={onEditSkill}
              />
            ))}
          </div>
        </section>
      ))}
    </div>
  )
}
