import { useMemo } from 'react'
import { SkillCard } from '../components/skills/SkillCard'
import type { SyncStatus } from '../hooks/useScheduleData'
import type { ResolvedSession } from '../lib/scheduleUtils'
import type { Skill, TeammateSkill } from '../types/models'

interface SkillCatalogPageProps {
  skills: Skill[]
  teammateSkills: TeammateSkill[]
  /** 已解析场次：用于统计每个心法在约战中的出场次数 */
  sessions: ResolvedSession[]
  syncStatus: SyncStatus
  syncError: string
  onAddSkill: () => void
  onEditSkill: (skill: Skill) => void
  onRetrySync: () => void
}

/**
 * 心法图鉴页：
 *  - 展示全部心法的图标（颜色 + 1~2 字）、名称、所属门派与说明；
 *  - 支持新增与编辑心法；
 *  - 卡片底部展示「几位队友擅长 / 几次约战出场」，数据分别来自 teammate_skills 与 session_seats。
 */
export function SkillCatalogPage({
  skills,
  teammateSkills,
  sessions,
  syncStatus,
  syncError,
  onAddSkill,
  onEditSkill,
  onRetrySync,
}: SkillCatalogPageProps) {
  const { teammateCountBySkill, seatCountBySkill } = useMemo(() => {
    const teammateCounts = new Map<number, number>()
    for (const row of teammateSkills) {
      teammateCounts.set(row.skill_id, (teammateCounts.get(row.skill_id) ?? 0) + 1)
    }

    const seatCounts = new Map<number, number>()
    for (const session of sessions) {
      for (const seat of session.seats) {
        if (!seat.skill) continue
        seatCounts.set(seat.skill.id, (seatCounts.get(seat.skill.id) ?? 0) + 1)
      }
    }

    return { teammateCountBySkill: teammateCounts, seatCountBySkill: seatCounts }
  }, [teammateSkills, sessions])

  const isFirstLoading = syncStatus === 'loading' && skills.length === 0

  return (
    <div className="skill-page">
      <div className="schedule-head">
        <div>
          <h2 className="schedule-head__title">心法图鉴</h2>
          <p className="schedule-head__desc">
            共 {skills.length} 个心法 · 按图标与颜色快速识别，支持新增和编辑心法
          </p>
        </div>
        <button type="button" className="btn btn--primary" onClick={onAddSkill}>
          <span className="btn__plus" aria-hidden="true">
            ＋
          </span>
          新增心法
        </button>
      </div>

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

      {skills.length > 0 && (
        <div className="skill-grid">
          {skills.map((skill) => (
            <SkillCard
              key={skill.id}
              skill={skill}
              teammateCount={teammateCountBySkill.get(skill.id) ?? 0}
              seatCount={seatCountBySkill.get(skill.id) ?? 0}
              onEdit={onEditSkill}
            />
          ))}
        </div>
      )}
    </div>
  )
}
