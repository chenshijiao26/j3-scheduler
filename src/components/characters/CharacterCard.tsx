import { cx, darkenColor, getInitial } from '../../lib/displayUtils'
import { roleTagClass } from '../../lib/skillCatalog'
import { formatServerName } from '../../lib/serverName'
import type { Character, Skill } from '../../types/models'

interface CharacterCardProps {
  character: Character
  /** 角色当前心法 */
  skill: Skill | null
  /** 该角色参与的约战场次数（来自角色档案统计） */
  sessionCount: number
  /** 是否允许编辑 / 归档 / 删除：本人角色为 true，管理员在管理后台也可操作 */
  canEdit: boolean
  /** 是否在卡片上展示所属用户（名册按用户分组时可省略） */
  showOwner?: boolean
  onOpenProfile: (character: Character) => void
  onEdit?: (character: Character) => void
  onToggleArchive?: (character: Character) => void
  onDelete?: (character: Character) => void
}

const DEFAULT_AVATAR_COLOR = '#2563eb'

/**
 * 角色卡片（V2.1 阶段 2，复用原队友卡片样式）：
 * 展示头像、角色昵称、区服、当前心法（含定位标签）、参与场次；点击卡片主体打开「角色档案」。
 * 公开卡片不展示剑网三账号名称（账号名称只在「我的账号/角色」、名册分组标题、档案与管理后台可见）。
 */
export function CharacterCard({
  character,
  skill,
  sessionCount,
  canEdit,
  showOwner = false,
  onOpenProfile,
  onEdit,
  onToggleArchive,
  onDelete,
}: CharacterCardProps) {
  const avatarColor = character.avatar_color || DEFAULT_AVATAR_COLOR

  return (
    <article className={cx('teammate-card', character.is_archived && 'teammate-card--archived')}>
      <button
        type="button"
        className="teammate-card__main"
        onClick={() => onOpenProfile(character)}
        aria-label={`查看 ${character.nickname} 的角色档案`}
      >
        <span className="teammate-card__top">
          <span
            className="teammate-card__avatar"
            style={{ background: `linear-gradient(140deg, ${avatarColor}, ${darkenColor(avatarColor)})` }}
            aria-hidden="true"
          >
            {getInitial(character.nickname)}
          </span>
          <span className="teammate-card__identity">
            <span className="teammate-card__name">
              {character.nickname}
              {character.is_archived && <span className="identity-badge identity-badge--archived">已归档</span>}
            </span>
            <span className="teammate-card__role">{formatServerName(character.server_name)}</span>
            {showOwner && <span className="identity-owner">用户：{character.owner_username}</span>}
          </span>
          <span className={cx('teammate-card__count', sessionCount > 0 && 'has-sessions')}>{sessionCount} 场约战</span>
        </span>

        <span className="teammate-card__skills">
          {skill ? (
            <span className="skill-tag">
              <i style={{ background: skill.color }} aria-hidden="true" />
              {skill.name}
              {skill.role_tag && (
                <span className={cx('role-tag role-tag--sm', roleTagClass(skill.role_tag))}>{skill.role_tag}</span>
              )}
            </span>
          ) : (
            <span className="teammate-card__no-skill">心法数据缺失，请编辑角色重新选择</span>
          )}
        </span>
      </button>

      <footer className="teammate-card__actions">
        <span className="teammate-card__hint">点击卡片查看档案</span>
        {canEdit ? (
          <span className="teammate-card__buttons">
            <button type="button" className="btn btn--soft btn--sm" onClick={() => onEdit?.(character)}>
              编辑
            </button>
            <button type="button" className="btn btn--ghost btn--sm" onClick={() => onToggleArchive?.(character)}>
              {character.is_archived ? '取消归档' : '归档'}
            </button>
            <button
              type="button"
              className="btn btn--ghost btn--sm btn--danger-text"
              onClick={() => onDelete?.(character)}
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
