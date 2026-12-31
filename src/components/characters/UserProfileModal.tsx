import { useEffect, useMemo, useRef, useState } from 'react'
import { copyTextToClipboard } from '../../lib/clipboard'
import { cx, getSeatLabel } from '../../lib/displayUtils'
import { buildUserProfile, formatSessionCopyText, formatSessionDateLabel } from '../../lib/characterUtils'
import type { ResolvedSession } from '../../lib/scheduleUtils'
import { formatServerName } from '../../lib/serverName'
import type { Character, Jx3Account, Skill } from '../../types/models'
import { Modal } from '../common/Modal'

interface UserProfileModalProps {
  /** 被查看的用户 id（登录账号 id） */
  userId: number
  ownerUsername: string
  /** 该用户名下的剑网三账号与角色 */
  accounts: Jx3Account[]
  characters: Character[]
  skills: Skill[]
  sessions: ResolvedSession[]
  onClose: () => void
  onNotify: (message: string) => void
}

/**
 * 用户档案弹窗（V2.1 阶段 2）：
 * 点击名册里的用户查看其名下全部剑网三账号与角色、参与场次、已排席位、心法统计和全部排班安排。
 */
export function UserProfileModal({
  userId,
  ownerUsername,
  accounts,
  characters,
  skills,
  sessions,
  onClose,
  onNotify,
}: UserProfileModalProps) {
  const [copiedSessionId, setCopiedSessionId] = useState<number | null>(null)
  const copiedTimerRef = useRef<number | null>(null)
  const skillMap = useMemo(() => new Map(skills.map((skill) => [skill.id, skill])), [skills])
  const profile = useMemo(() => buildUserProfile(userId, sessions), [userId, sessions])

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

  return (
    <Modal
      title="用户档案"
      subtitle="查看该用户名下的剑网三账号、角色与全部排班安排"
      onClose={onClose}
      width={660}
      footer={
        <button type="button" className="btn btn--ghost" onClick={onClose}>
          关闭
        </button>
      }
    >
      <div className="profile">
        <div className="profile__hero">
          <span className="profile__avatar profile__avatar--user" aria-hidden="true">
            {ownerUsername.slice(0, 1).toUpperCase()}
          </span>
          <div className="profile__identity">
            <h3 className="profile__name">{ownerUsername}</h3>
            <p className="profile__role">
              共 {accounts.length} 个剑网三账号 · {characters.length} 个角色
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
            <span className="profile-stat__value">{accounts.length}</span>
            <span className="profile-stat__label">剑网三账号</span>
          </div>
        </div>

        <section className="profile__section">
          <h4 className="profile__section-title">
            名下账号与角色
            <span className="profile__section-count">{characters.length} 个角色</span>
          </h4>
          {characters.length === 0 ? (
            <p className="profile__empty">该用户还没有创建角色。</p>
          ) : (
            <div className="profile-account-list">
              {accounts.map((account) => {
                const accountChars = characters.filter((character) => character.jx3_account_id === account.id)
                return (
                  <div className="profile-account" key={account.id}>
                    <div className="profile-account__head">
                      <strong>{account.name}</strong>
                      {account.note && <span className="profile-account__note">{account.note}</span>}
                      <span className="profile-account__count">{accountChars.length} 个角色</span>
                    </div>
                    <div className="profile__skills">
                      {accountChars.map((character) => {
                        const skill = skillMap.get(character.skill_id)
                        return (
                          <span className="skill-tag" key={character.id}>
                            <i style={{ background: skill?.color ?? '#94A3B8' }} aria-hidden="true" />
                            {character.nickname}
                            <span className="profile-account__server">{formatServerName(character.server_name)}</span>
                            {skill ? ` · ${skill.name}` : ''}
                            {character.is_archived && <span className="identity-badge identity-badge--archived">已归档</span>}
                          </span>
                        )
                      })}
                      {accountChars.length === 0 && <span className="profile__empty">该账号下暂未创建角色</span>}
                    </div>
                  </div>
                )
              })}
            </div>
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
            <p className="profile__empty">该用户还没有参与任何约战。</p>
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
                            {seat.characterName}
                            {seat.skillName ? `（${seat.skillName}）` : ''}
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
