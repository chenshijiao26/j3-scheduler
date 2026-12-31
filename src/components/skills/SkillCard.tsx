import { cx, darkenColor, getSkillBadgeText } from '../../lib/displayUtils'
import { getSkillSect, roleTagClass } from '../../lib/skillCatalog'
import type { Skill } from '../../types/models'

interface SkillCardProps {
  skill: Skill
  /** 拥有该心法的角色数量（来自 characters.skill_id） */
  ownerCount: number
  /** 该心法在约战中的出场席位次数（来自 session_seats） */
  seatCount: number
  onEdit: (skill: Skill) => void
}

/**
 * 心法图鉴里的单个心法卡片（V2.1 阶段 1）：
 * 图标（圆形渐变 + 1~2 字）、名称、所属门派 / 流派、定位标签（输出 / 奶 / T）、说明，
 * 以及使用情况统计与「编辑」入口。
 */
export function SkillCard({ skill, ownerCount, seatCount, onEdit }: SkillCardProps) {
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
          <span className="skill-card__meta-row">
            <span className="skill-card__category">{getSkillSect(skill)}</span>
            {skill.role_tag && <span className={cx('role-tag', roleTagClass(skill.role_tag))}>{skill.role_tag}</span>}
          </span>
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
          <strong>{ownerCount}</strong> 个角色拥有
        </span>
        <span className="skill-card__stat">
          <strong>{seatCount}</strong> 次约战出场
        </span>
      </footer>
    </article>
  )
}
