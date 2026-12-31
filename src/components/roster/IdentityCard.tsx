import { cx, darkenColor, getInitial } from '../../lib/displayUtils'
import type { GameIdentity, Skill } from '../../types/models'

interface IdentityCardProps {
  identity: GameIdentity
  /** 该身份拥有的全部心法 */
  skills: Skill[]
  /** 该身份参与的约战场次数（来自身份档案统计） */
  sessionCount: number
  /** 是否允许编辑 / 归档 / 删除：本人身份为 true，管理员在管理后台也可操作 */
  canEdit: boolean
  onOpenProfile: (identity: GameIdentity) => void
  onEdit?: (identity: GameIdentity) => void
  onToggleArchive?: (identity: GameIdentity) => void
  onDelete?: (identity: GameIdentity) => void
}

/** 卡片上最多展示的心法标签数量，超出的用「+N」收起 */
const MAX_VISIBLE_SKILLS = 3
const DEFAULT_AVATAR_COLOR = '#2563eb'

/**
 * 游戏身份卡片（复用了原队友卡片的视觉样式类名 teammate-card）。
 * 展示：头像（首字 + 底色）、身份昵称、所属账号、绑定角色 / 账号、心法标签、参与场次；
 * 点击卡片主体打开「身份档案」，有权限时底部出现编辑 / 归档 / 删除按钮。
 */
export function IdentityCard({
  identity,
  skills,
  sessionCount,
  canEdit,
  onOpenProfile,
  onEdit,
  onToggleArchive,
  onDelete,
}: IdentityCardProps) {
  const avatarColor = identity.avatar_color || DEFAULT_AVATAR_COLOR
  const visibleSkills = skills.slice(0, MAX_VISIBLE_SKILLS)
  const moreCount = skills.length - visibleSkills.length
  const binding = identity.server_name || identity.game_account || '未绑定区服角色'

  return (
    <article className={cx('teammate-card', identity.is_archived && 'teammate-card--archived')}>
      <button
        type="button"
        className="teammate-card__main"
        onClick={() => onOpenProfile(identity)}
        aria-label={`查看 ${identity.nickname} 的身份档案`}
      >
        <span className="teammate-card__top">
          <span
            className="teammate-card__avatar"
            style={{ background: `linear-gradient(140deg, ${avatarColor}, ${darkenColor(avatarColor)})` }}
            aria-hidden="true"
          >
            {getInitial(identity.nickname)}
          </span>
          <span className="teammate-card__identity">
            <span className="teammate-card__name">
              {identity.nickname}
              {identity.is_archived && <span className="identity-badge identity-badge--archived">已归档</span>}
            </span>
            <span className="identity-owner">所属账号：{identity.owner_username}</span>
            <span className="teammate-card__role">{binding}</span>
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
          {skills.length === 0 && <span className="teammate-card__no-skill">暂未绑定心法</span>}
        </span>
      </button>

      <footer className="teammate-card__actions">
        <span className="teammate-card__hint">点击卡片查看档案</span>
        {canEdit ? (
          <span className="teammate-card__buttons">
            <button type="button" className="btn btn--soft btn--sm" onClick={() => onEdit?.(identity)}>
              编辑
            </button>
            <button type="button" className="btn btn--ghost btn--sm" onClick={() => onToggleArchive?.(identity)}>
              {identity.is_archived ? '取消归档' : '归档'}
            </button>
            <button
              type="button"
              className="btn btn--ghost btn--sm btn--danger-text"
              onClick={() => onDelete?.(identity)}
            >
              删除
            </button>
          </span>
        ) : (
          <span className="identity-readonly-hint">仅本人可管理</span>
        )}
      </footer>
    </article>
  )
}
