import { useEffect, useMemo, useRef, useState } from 'react'
import { copyTextToClipboard } from '../../lib/clipboard'
import { cx, darkenColor, getInitial, getSeatLabel } from '../../lib/displayUtils'
import { buildIdentityProfile, formatSessionCopyText, formatSessionDateLabel } from '../../lib/rosterUtils'
import type { ResolvedSession } from '../../lib/scheduleUtils'
import type { GameIdentity, Skill } from '../../types/models'
import { Modal } from '../common/Modal'

interface IdentityProfileModalProps {
  identity: GameIdentity
  /** 该身份拥有的全部心法 */
  skills: Skill[]
  /** 全部已解析场次（用于统计参与场次、已排席位与约战安排列表） */
  sessions: ResolvedSession[]
  /** 是否显示「编辑资料」：本人身份或管理员 */
  canEdit: boolean
  onClose: () => void
  /** 点击「编辑资料」：由上层关闭档案并打开编辑表单 */
  onEdit: () => void
  /** 轻提示（复制成功 / 失败） */
  onNotify: (message: string) => void
}

const DEFAULT_AVATAR_COLOR = '#2563eb'

/**
 * 身份档案弹窗。
 * 按身份展示：所属账号、绑定角色 / 剑三账号、心法、参与场次、已排席位与全部排班安排（每条可复制）。
 */
export function IdentityProfileModal({
  identity,
  skills,
  sessions,
  canEdit,
  onClose,
  onEdit,
  onNotify,
}: IdentityProfileModalProps) {
  const [copiedSessionId, setCopiedSessionId] = useState<number | null>(null)
  const copiedTimerRef = useRef<number | null>(null)

  const profile = useMemo(() => buildIdentityProfile(identity, sessions), [identity, sessions])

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

  const avatarColor = identity.avatar_color || DEFAULT_AVATAR_COLOR
  const bindingParts = [identity.server_name, identity.game_account ? `账号：${identity.game_account}` : null].filter(Boolean)

  return (
    <Modal
      title="身份档案"
      subtitle="查看这个游戏身份的排班安排，每条安排都可以一键复制发群"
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
            {getInitial(identity.nickname)}
          </span>
          <div className="profile__identity">
            <h3 className="profile__name">
              {identity.nickname}
              {identity.is_archived && <span className="identity-badge identity-badge--archived">已归档</span>}
            </h3>
            <p className="profile__role">
              所属账号：{identity.owner_username} ·{' '}
              {bindingParts.length > 0 ? bindingParts.join(' · ') : '未绑定区服角色 / 剑三账号'}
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
            <span className="profile-stat__value">{skills.length}</span>
            <span className="profile-stat__label">拥有心法</span>
          </div>
        </div>

        <section className="profile__section">
          <h4 className="profile__section-title">该身份拥有的心法</h4>
          {skills.length > 0 ? (
            <div className="profile__skills">
              {skills.map((skill) => (
                <span className="skill-tag skill-tag--lg" key={skill.id}>
                  <i style={{ background: skill.color }} aria-hidden="true" />
                  {skill.name}
                </span>
              ))}
            </div>
          ) : (
            <p className="profile__empty">还没有绑定心法，可点下方「编辑资料」补充。</p>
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
