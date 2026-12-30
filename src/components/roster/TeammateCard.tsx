import { cx, darkenColor, getInitial } from '../../lib/displayUtils'
import type { Skill, Teammate } from '../../types/models'

interface TeammateCardProps {
  teammate: Teammate
  /** 该队友擅长的全部心法 */
  skills: Skill[]
  /** 该队友参与的约战场次数（来自队友档案统计） */
  sessionCount: number
  onOpenProfile: (teammate: Teammate) => void
  onEdit: (teammate: Teammate) => void
  onDelete: (teammate: Teammate) => void
}

/** 卡片上最多展示的擅长心法标签数量，超出的用「+N」收起 */
const MAX_VISIBLE_SKILLS = 3
const DEFAULT_AVATAR_COLOR = '#2563eb'

/**
 * 队友名册里的单人卡片：
 * 头像（首字 + 底色）、昵称、关联角色、擅长心法标签；
 * 点击卡片主体打开「队友档案」，底部是编辑 / 删除按钮。
 */
export function TeammateCard({ teammate, skills, sessionCount, onOpenProfile, onEdit, onDelete }: TeammateCardProps) {
  const avatarColor = teammate.avatar_color || DEFAULT_AVATAR_COLOR
  const visibleSkills = skills.slice(0, MAX_VISIBLE_SKILLS)
  const moreCount = skills.length - visibleSkills.length

  return (
    <article className="teammate-card">
      <button
        type="button"
        className="teammate-card__main"
        onClick={() => onOpenProfile(teammate)}
        aria-label={`查看 ${teammate.nickname} 的队友档案`}
      >
        <span className="teammate-card__top">
          <span
            className="teammate-card__avatar"
            style={{ background: `linear-gradient(140deg, ${avatarColor}, ${darkenColor(avatarColor)})` }}
            aria-hidden="true"
          >
            {getInitial(teammate.nickname)}
          </span>
          <span className="teammate-card__identity">
            <span className="teammate-card__name">{teammate.nickname}</span>
            <span className="teammate-card__role">{teammate.role_name || '未填写关联角色'}</span>
          </span>
          <span className={cx('teammate-card__count', sessionCount > 0 && 'has-sessions')}>{sessionCount} 场约战</span>
        </span>

        <span className="teammate-card__skills">
          {visibleSkills.map((skill) => (
            <span className="skill-tag" key={skill.id}>
              <i style={{ background: skill.color }} aria-hidden="true" />
              {skill.name}
            </span>
          ))}
          {moreCount > 0 && <span className="skill-tag skill-tag--more">+{moreCount}</span>}
          {skills.length === 0 && <span className="teammate-card__no-skill">暂未标注擅长心法</span>}
        </span>
      </button>

      <footer className="teammate-card__actions">
        <span className="teammate-card__hint">点击卡片查看档案</span>
        <span className="teammate-card__buttons">
          <button type="button" className="btn btn--soft btn--sm" onClick={() => onEdit(teammate)}>
            编辑
          </button>
          <button
            type="button"
            className="btn btn--ghost btn--sm btn--danger-text"
            onClick={() => onDelete(teammate)}
          >
            删除
          </button>
        </span>
      </footer>
    </article>
  )
}
