import { useEffect, useMemo, useRef, useState } from 'react'
import { copyTextToClipboard } from '../../lib/clipboard'
import { cx, darkenColor, getInitial, getSeatLabel } from '../../lib/displayUtils'
import { buildCharacterProfile, formatSessionCopyText, formatSessionDateLabel } from '../../lib/characterUtils'
import type { ResolvedSession } from '../../lib/scheduleUtils'
import { getSkillSect, roleTagClass } from '../../lib/skillCatalog'
import { formatServerName } from '../../lib/serverName'
import type { Character, Jx3Account, Skill } from '../../types/models'
import { Modal } from '../common/Modal'

interface CharacterProfileModalProps {
  character: Character
  /** 角色当前心法 */
  skill: Skill | null
  /** 角色所属剑网三账号（只在档案可见；公开排班卡片不展示账号名） */
  account: Jx3Account | null
  /** 全部已解析场次（用于统计参与场次、已排席位与约战安排列表） */
  sessions: ResolvedSession[]
  /** 是否显示「编辑资料」：本人角色或管理员 */
  canEdit: boolean
  onClose: () => void
  /** 点击「编辑资料」：由上层关闭档案并打开编辑表单 */
  onEdit: () => void
  /** 轻提示（复制成功 / 失败） */
  onNotify: (message: string) => void
}

const DEFAULT_AVATAR_COLOR = '#2563eb'

/**
 * 角色档案弹窗（V2.1 阶段 2）：
 * 展示所属用户、剑网三账号、区服、当前心法（含门派 / 定位标签）、
 * 参与场次、已排席位、心法统计（按席位心法快照）与全部排班安排（每条可复制）。
 */
export function CharacterProfileModal({
  character,
  skill,
  account,
  sessions,
  canEdit,
  onClose,
  onEdit,
  onNotify,
}: CharacterProfileModalProps) {
  const [copiedSessionId, setCopiedSessionId] = useState<number | null>(null)
  const copiedTimerRef = useRef<number | null>(null)
  const profile = useMemo(() => buildCharacterProfile(character, sessions), [character, sessions])

  useEffect(() => {
    return () => {
      if (copiedTimerRef.current) window.clearTimeout(copiedTimerRef.current)
    }
  }, [])

  async function handleCopy(session: ResolvedSession) {
    try {
      await copyTextToClipboard(formatSessionCopyText(session))
      setCopiedSessionId(session.id)
      onNotify(`已复制 ${formatSessionDateLabel(session.play_date)} 的约战安排，可直接粘贴到群里`)
      if (copiedTimerRef.current) window.clearTimeout(copiedTimerRef.current)
      copiedTimerRef.current = window.setTimeout(() => setCopiedSessionId(null), 2000)
    } catch {
      onNotify('复制失败，请手动选择文本复制')
    }
  }

  const avatarColor = character.avatar_color || DEFAULT_AVATAR_COLOR
  const snapshotDiffers =
    skill != null && profile.skillStats.some((stat) => stat.skillName !== skill.name && stat.skillName !== '待定心法')

  return (
    <Modal
      title="角色档案"
      subtitle="查看这个角色的排班安排，每条安排都可以一键复制发群"
      onClose={onClose}
      width={640}
      footer={
        <>
          <button type="button" className="btn btn--ghost" onClick={onClose}>
            关闭
          </button>
          {canEdit && (
            <button type="button" className="btn btn--soft" onClick={onEdit}>
              编辑资料
            </button>
          )}
        </>
      }
    >
      <div className="profile">
        <div className="profile__hero">
          <span
            className="profile__avatar"
            style={{ background: `linear-gradient(140deg, ${avatarColor}, ${darkenColor(avatarColor)})` }}
            aria-hidden="true"
          >
            {getInitial(character.nickname)}
          </span>
          <div className="profile__identity">
            <h3 className="profile__name">
              {character.nickname}
              {character.is_archived && <span className="identity-badge identity-badge--archived">已归档</span>}
            </h3>
            <p className="profile__role">
              用户：{character.owner_username} · 剑网三账号：{account?.name ?? character.account_name} · 区服：
              {formatServerName(character.server_name)}
            </p>
          </div>
        </div>

        <div className="profile__stats">
          <div className="profile-stat">
            <span className="profile-stat__value">{profile.sessionCount}</span>
            <span className="profile-stat__label">参与场次</span>
          </div>
          <div className="profile-stat">
            <span className="profile-stat__value">{profile.seatCount}</span>
            <span className="profile-stat__label">已排席位</span>
          </div>
          <div className="profile-stat">
            <span className="profile-stat__value">{profile.skillStats[0]?.count ?? 0}</span>
            <span className="profile-stat__label">常用心法出场</span>
          </div>
        </div>

        <section className="profile__section">
          <h4 className="profile__section-title">当前心法（一角色一心法）</h4>
          {skill ? (
            <div className="profile__skills">
              <span className="skill-tag skill-tag--lg">
                <i style={{ background: skill.color }} aria-hidden="true" />
                {skill.name}
                <span className="skill-card__category">{getSkillSect(skill)}</span>
                {skill.role_tag && (
                  <span className={cx('role-tag role-tag--sm', roleTagClass(skill.role_tag))}>{skill.role_tag}</span>
                )}
              </span>
            </div>
          ) : (
            <p className="profile__empty">心法数据缺失，可点下方「编辑资料」重新选择。</p>
          )}
          {snapshotDiffers && (
            <p className="form-hint form-hint--info">
              角色之后修改过心法：下方历史场次显示的是上阵当时的心法快照，不会被改写。
            </p>
          )}
        </section>

        <section className="profile__section">
          <h4 className="profile__section-title">
            心法统计
            <span className="profile__section-count">按席位心法快照</span>
          </h4>
          {profile.skillStats.length === 0 ? (
            <p className="profile__empty">还没有出场记录，暂无心法统计。</p>
          ) : (
            <div className="profile__skills">
              {profile.skillStats.map((stat) => (
                <span className="skill-tag" key={stat.skillName}>
                  {stat.skillName} × {stat.count}
                </span>
              ))}
            </div>
          )}
        </section>

        <section className="profile__section">
          <h4 className="profile__section-title">
            全部排班安排
            <span className="profile__section-count">{profile.entries.length} 场</span>
          </h4>
          {profile.entries.length === 0 ? (
            <p className="profile__empty">还没有排班安排，去「群友接打日程」新建一场吧。</p>
          ) : (
            <ul className="profile-session-list">
              {profile.entries.map(({ session, seats }) => {
                const copied = copiedSessionId === session.id
                return (
                  <li className="profile-session" key={session.id}>
                    <div className="profile-session__main">
                      <div className="profile-session__time">
                        <span className="profile-session__date">{formatSessionDateLabel(session.play_date)}</span>
                        <span className="profile-session__range">
                          {session.start_time} — {session.end_time}
                        </span>
                      </div>
                      <div className="profile-session__meta">
                        {seats.map((seat) => (
                          <span className="profile-session__seat" key={seat.seatIndex}>
                            {getSeatLabel(seat.seatIndex)}
                            <i aria-hidden="true">·</i>
                            {seat.skillName ?? '待定心法'}
                          </span>
                        ))}
                        <span className="profile-session__creator">由 {session.creator_name} 创建</span>
                      </div>
                      {session.note && <p className="profile-session__note">备注：{session.note}</p>}
                    </div>
                    <button
                      type="button"
                      className={cx('btn btn--sm', copied ? 'btn--primary' : 'btn--soft')}
                      onClick={() => handleCopy(session)}
                      aria-label={`复制 ${formatSessionDateLabel(session.play_date)} 的约战安排`}
                    >
                      {copied ? '已复制' : '复制'}
                    </button>
                  </li>
                )
              })}
            </ul>
          )}
        </section>
      </div>
    </Modal>
  )
}
