import { useMemo, useState, type FormEvent } from 'react'
import { cx, darkenColor, getInitial, getSeatLabel } from '../../lib/displayUtils'
import { formatSessionDateLabel } from '../../lib/rosterUtils'
import type { ResolvedSeat, ResolvedSession } from '../../lib/scheduleUtils'
import { isIdentitySeatedInSession } from '../../lib/sessionRules'
import type { GameIdentity, Skill } from '../../types/models'
import { Modal } from '../common/Modal'

interface SeatSignupModalProps {
  /** signup：空席位报名；adjust：报名者调整自己席位的心法 */
  mode: 'signup' | 'adjust'
  session: ResolvedSession
  seat: ResolvedSeat
  /** 当前账号名下未归档的游戏身份：报名时只能从这些身份里选 */
  myIdentities: GameIdentity[]
  /** 身份 id → 该身份拥有的心法 id 列表 */
  skillIdsByIdentity: Map<number, number[]>
  skillMap: Map<number, Skill>
  /** 当前登录账号用户名（仅用于提示文案） */
  currentUsername: string
  onClose: () => void
  onSubmit: (identityId: number, skillId: number) => Promise<void>
}

const DEFAULT_AVATAR_COLOR = '#2563eb'

function skillsOfIdentity(identityId: number | null, skillIdsByIdentity: Map<number, number[]>, skillMap: Map<number, Skill>): Skill[] {
  if (identityId == null) return []
  const ids = skillIdsByIdentity.get(identityId) ?? []
  return ids.map((id) => skillMap.get(id)).filter((skill): skill is Skill => Boolean(skill))
}

/**
 * 报名空席位 / 调整心法弹窗（V2 阶段 2）：
 *  - 席位绑定「游戏身份 + 该身份拥有的一个心法」；
 *  - 报名只能使用自己名下的身份；已被本队其他席位占用的身份会置灰并提示原因（同身份不可重复同队）；
 *  - 报名者本人调整心法时只能从该席位身份的可用心法里选择。
 */
export function SeatSignupModal({
  mode,
  session,
  seat,
  myIdentities,
  skillIdsByIdentity,
  skillMap,
  currentUsername,
  onClose,
  onSubmit,
}: SeatSignupModalProps) {
  const isAdjust = mode === 'adjust'
  const fixedIdentity = isAdjust ? seat.identity : null

  // 报名默认选中第一个「还没在本队上阵」的身份
  const initialIdentityId = useMemo(() => {
    if (isAdjust) return seat.identity?.id ?? null
    const available = myIdentities.find((identity) => !isIdentitySeatedInSession(session, identity.id))
    return available?.id ?? null
  }, [isAdjust, seat.identity?.id, myIdentities, session])

  const [selectedIdentityId, setSelectedIdentityId] = useState<number | null>(initialIdentityId)
  const [selectedSkillId, setSelectedSkillId] = useState<number | null>(() => {
    if (isAdjust && seat.skill?.id != null) return seat.skill.id
    const identityId = isAdjust ? seat.identity?.id ?? null : initialIdentityId
    return skillsOfIdentity(identityId, skillIdsByIdentity, skillMap)[0]?.id ?? null
  })
  const [errorMessage, setErrorMessage] = useState('')
  const [submitting, setSubmitting] = useState(false)

  const activeIdentityId = fixedIdentity?.id ?? selectedIdentityId
  const skillOptions = useMemo(
    () => skillsOfIdentity(activeIdentityId, skillIdsByIdentity, skillMap),
    [activeIdentityId, skillIdsByIdentity, skillMap],
  )

  function handleSelectIdentity(identity: GameIdentity) {
    if (isIdentitySeatedInSession(session, identity.id)) return
    setErrorMessage('')
    setSelectedIdentityId(identity.id)
    // 切换身份后默认选中该身份的第一个心法，避免出现「心法不属于该身份」的无效组合
    setSelectedSkillId(skillsOfIdentity(identity.id, skillIdsByIdentity, skillMap)[0]?.id ?? null)
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    if (activeIdentityId == null) {
      setErrorMessage('请先选择要上阵的游戏身份')
      return
    }
    if (selectedSkillId == null) {
      setErrorMessage('请先选择一个该身份拥有的心法')
      return
    }
    setErrorMessage('')
    setSubmitting(true)
    try {
      await onSubmit(activeIdentityId, selectedSkillId)
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : `${isAdjust ? '调整心法' : '报名'}失败，请稍后重试`)
    } finally {
      setSubmitting(false)
    }
  }

  const seatLabel = getSeatLabel(seat.seatIndex)
  const dateLabel = formatSessionDateLabel(session.play_date)

  return (
    <Modal
      title={isAdjust ? '调整心法' : '报名空席位'}
      subtitle={`${dateLabel} ${session.start_time}-${session.end_time} · ${seatLabel}`}
      onClose={() => {
        if (!submitting) onClose()
      }}
      width={580}
      footer={
        <>
          <button type="button" className="btn btn--ghost" onClick={onClose} disabled={submitting}>
            取消
          </button>
          <button
            type="submit"
            form="seat-signup-form"
            className="btn btn--primary"
            disabled={submitting || activeIdentityId == null || selectedSkillId == null}
          >
            {submitting ? '正在保存…' : isAdjust ? '保存心法' : '确认报名'}
          </button>
        </>
      }
    >
      <form id="seat-signup-form" className="session-form" onSubmit={handleSubmit} noValidate>
        <div className="signup-summary">
          <span className="signup-summary__label">{isAdjust ? '正在调整心法的席位' : '正在报名的席位'}</span>
          <span className="signup-summary__body">
            {isAdjust && seat.identity ? (
              <>
                <strong>{seat.identity.nickname}</strong>
                {` 调整自己在 ${seatLabel} 的心法（当前：${seat.skill?.name ?? '未定'}），报名者仍为 ${currentUsername}`}
              </>
            ) : (
              <>以你的身份入座 {seatLabel}，报名者记为当前账号「{currentUsername}」</>
            )}
          </span>
        </div>

        {!isAdjust && (
          <div className="form-field">
            <span className="form-field__label">选择上阵的游戏身份（只能选自己名下的身份）</span>
            {myIdentities.length === 0 ? (
              <p className="form-hint form-hint--error">
                你还没有游戏身份，请先到「我的身份」新增一个角色并绑定心法后再报名。
              </p>
            ) : (
              <div className="identity-pick-list" role="group" aria-label="选择游戏身份">
                {myIdentities.map((identity) => {
                  const seated = isIdentitySeatedInSession(session, identity.id)
                  const active = selectedIdentityId === identity.id && !seated
                  const avatarColor = identity.avatar_color || DEFAULT_AVATAR_COLOR
                  return (
                    <button
                      key={identity.id}
                      type="button"
                      className={cx('identity-pick', active && 'is-active', seated && 'is-disabled')}
                      aria-pressed={active}
                      disabled={seated || submitting}
                      title={seated ? '该身份已经在本场约战的其他席位上了，同一身份不能重复上阵' : identity.nickname}
                      onClick={() => handleSelectIdentity(identity)}
                    >
                      <span
                        className="identity-pick__avatar"
                        style={{ background: `linear-gradient(140deg, ${avatarColor}, ${darkenColor(avatarColor)})` }}
                        aria-hidden="true"
                      >
                        {getInitial(identity.nickname)}
                      </span>
                      <span className="identity-pick__text">
                        <strong>{identity.nickname}</strong>
                        <small>
                          {seated
                            ? '已在本队其他席位，同一身份不能重复上阵'
                            : identity.server_name || '未绑定区服角色'}
                        </small>
                      </span>
                      {active && (
                        <span className="identity-pick__check" aria-hidden="true">
                          ✓
                        </span>
                      )}
                    </button>
                  )
                })}
              </div>
            )}
          </div>
        )}

        {isAdjust && fixedIdentity && (
          <div className="signup-summary signup-summary--soft">
            <span className="signup-summary__label">席位绑定的身份</span>
            <span className="signup-summary__body">
              <strong>{fixedIdentity.nickname}</strong>
              {`（所属账号：${fixedIdentity.owner_username}）· 只能调整为该身份拥有的心法`}
            </span>
          </div>
        )}

        <div className="form-field">
          <span className="form-field__label">
            {isAdjust ? '选择新的心法' : '绑定的心法（只能选该身份拥有的心法）'}
          </span>
          {skillOptions.length === 0 ? (
            <p className="form-hint form-hint--info">
              {activeIdentityId == null
                ? '请先选择上阵身份。'
                : '这个身份还没有绑定心法，请先到「我的身份」编辑补充心法后再报名。'}
            </p>
          ) : (
            <div className="skill-picker" role="group" aria-label="选择心法">
              {skillOptions.map((skill) => {
                const active = selectedSkillId === skill.id
                return (
                  <button
                    key={skill.id}
                    type="button"
                    className={cx('skill-option', active && 'is-active')}
                    aria-pressed={active}
                    disabled={submitting}
                    onClick={() => {
                      setErrorMessage('')
                      setSelectedSkillId(skill.id)
                    }}
                  >
                    <i style={{ background: skill.color }} aria-hidden="true" />
                    {skill.name}
                    {active && (
                      <span className="skill-option__check" aria-hidden="true">
                        ✓
                      </span>
                    )}
                  </button>
                )
              })}
            </div>
          )}
        </div>

        <p className="form-hint form-hint--info">
          {isAdjust
            ? '调整后只影响这个席位的心法，报名者仍是你本人；创建人锁定排班后需由创建人调整。'
            : '同一身份在一场约战里只能出现一次，即使选不同心法也不行（对应剑三同一账号不同心法不能同时组队）；确认后可在创建人锁定排班前自行调整心法或取消报名。'}
        </p>

        {errorMessage && (
          <p className="form-hint form-hint--error" role="alert">
            {errorMessage}
          </p>
        )}
      </form>
    </Modal>
  )
}
