import { cx, darkenColor, getSkillBadgeText } from '../../lib/displayUtils'
import type { Skill } from '../../types/models'

interface SkillCardProps {
  skill: Skill
  /** 擅长该心法的队友人数（来自 teammate_skills） */
  teammateCount: number
  /** 该心法在约战中的出场席位次数（来自 session_seats） */
  seatCount: number
  onEdit: (skill: Skill) => void
}

/**
 * 心法图鉴里的单个心法卡片：
 * 图标（圆形渐变 + 1~2 字）、名称、所属门派、说明，以及使用情况统计与「编辑」入口。
 */
export function SkillCard({ skill, teammateCount, seatCount, onEdit }: SkillCardProps) {
  return (
    <article className="skill-card">
      <div className="skill-card__head">
        <span
          className="skill-card__badge"
          style={{ background: `linear-gradient(140deg, ${skill.color}, ${darkenColor(skill.color)})` }}
          aria-hidden="true"
        >
          {getSkillBadgeText(skill)}
        </span>
        <div className="skill-card__title">
          <h3 className="skill-card__name">{skill.name}</h3>
          <span className="skill-card__category">{skill.category || '未分类'}</span>
        </div>
        <button type="button" className="btn btn--soft btn--sm" onClick={() => onEdit(skill)}>
          编辑
        </button>
      </div>

      <p className={cx('skill-card__desc', !skill.description && 'is-placeholder')}>
        {skill.description || '还没有填写心法说明，点「编辑」补充一句介绍。'}
      </p>

      <footer className="skill-card__meta">
        <span className="skill-card__stat">
          <strong>{teammateCount}</strong> 位队友擅长
        </span>
        <span className="skill-card__stat">
          <strong>{seatCount}</strong> 次约战出场
        </span>
      </footer>
    </article>
  )
}
