import { useMemo, useState, type FormEvent } from 'react'
import { cx, getSeatLabel } from '../../lib/displayUtils'
import { formatSessionDateLabel } from '../../lib/characterUtils'
import type { ResolvedSeat, ResolvedSession } from '../../lib/scheduleUtils'
import { describeAccountConflict, findAccountConflict } from '../../lib/sessionRules'
import { getSkillSect, roleTagClass } from '../../lib/skillCatalog'
import type { Character, Jx3Account, Skill } from '../../types/models'
import { CharacterPicker } from '../characters/CharacterPicker'
import { Modal } from '../common/Modal'

interface SeatSignupModalProps {
  session: ResolvedSession
  seat: ResolvedSeat
  /** 当前账号名下的剑网三账号（只展示自己的账号与角色） */
  myAccounts: Jx3Account[]
  /** 当前账号名下未归档的角色：报名时只能从这些角色里选 */
  myCharacters: Character[]
  skills: Skill[]
  /** 全部场次：用于同账号同时间段跨场次冲突校验 */
  allSessions: ResolvedSession[]
  /** 当前登录账号用户名（仅用于提示文案） */
  currentUsername: string
  onClose: () => void
  onSubmit: (characterId: number) => Promise<void>
}

/**
 * 报名空席位弹窗（V2.1 阶段 2：选择自己的一个角色入座）。
 *  - 按「用户 → 剑网三账号 → 角色」分组展示自己的角色，可搜索；
 *  - 同一个剑网三账号已在本队伍中时置灰并提示「该剑网三账号已在本队伍中」；
 *  - 同一账号在相同日期且时间段重叠的其他约战中有角色上阵时置灰并提示冲突场次（首尾相接不算冲突）；
 *  - 角色为一角色一心法，选中后自动展示该角色的心法（含门派 / 定位），不可改选。
 */
export function SeatSignupModal({
  session,
  seat,
  myAccounts,
  myCharacters,
  skills,
  allSessions,
  currentUsername,
  onClose,
  onSubmit,
}: SeatSignupModalProps) {
  /** 本队伍已占用的剑网三账号 → 占用该账号的角色昵称（仅用于提示，不展示账号名） */
  const teamAccountUse = useMemo(() => {
    const map = new Map<number, string>()
    for (const item of session.seats) {
      if (item.character) map.set(item.character.jx3_account_id, item.character.nickname)
    }
    return map
  }, [session])

  const getDisabledReason = useMemo(() => {
    return (character: Character): string | null => {
      const occupiedBy = teamAccountUse.get(character.jx3_account_id)
      if (occupiedBy) return `该剑网三账号已在本队伍中（${occupiedBy} 已上阵）`
      const conflict = findAccountConflict(
        allSessions,
        character.jx3_account_id,
        session.play_date,
        session.start_time,
        session.end_time,
        session.id,
      )
      return conflict ? describeAccountConflict(conflict) : null
    }
  }, [teamAccountUse, allSessions, session])

  const selectableCharacters = useMemo(
    () => myCharacters.filter((character) => !character.is_archived),
    [myCharacters],
  )

  const initialCharacterId = useMemo(() => {
    const available = selectableCharacters.find((character) => !getDisabledReason(character))
    return available?.id ?? null
  }, [selectableCharacters, getDisabledReason])

  const [selectedCharacterId, setSelectedCharacterId] = useState<number | null>(initialCharacterId)
  const [errorMessage, setErrorMessage] = useState('')
  const [submitting, setSubmitting] = useState(false)

  const skillMap = useMemo(() => new Map(skills.map((skill) => [skill.id, skill])), [skills])
  const selectedCharacter = selectableCharacters.find((character) => character.id === selectedCharacterId) ?? null
  const selectedSkill = selectedCharacter ? skillMap.get(selectedCharacter.skill_id) ?? null : null

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    if (selectedCharacterId == null) {
      setErrorMessage('请先选择一个要上阵的角色')
      return
    }
    setErrorMessage('')
    setSubmitting(true)
    try {
      await onSubmit(selectedCharacterId)
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : '报名失败，请稍后重试')
    } finally {
      setSubmitting(false)
    }
  }

  const seatLabel = getSeatLabel(seat.seatIndex)
  const dateLabel = formatSessionDateLabel(session.play_date)

  return (
    <Modal
      title="报名空席位"
      subtitle={`${dateLabel} ${session.start_time}-${session.end_time} · ${seatLabel}`}
      onClose={() => {
        if (!submitting) onClose()
      }}
      width={620}
      footer={
        <>
          <button type="button" className="btn btn--ghost" onClick={onClose} disabled={submitting}>
            取消
          </button>
          <button
            type="submit"
            form="seat-signup-form"
            className="btn btn--primary"
            disabled={submitting || selectedCharacterId == null}
          >
            {submitting ? '正在报名…' : '确认报名'}
          </button>
        </>
      }
    >
      <form id="seat-signup-form" className="session-form" onSubmit={handleSubmit} noValidate>
        <div className="signup-summary">
          <span className="signup-summary__label">正在报名的席位</span>
          <span className="signup-summary__body">
            以你的角色入座 {seatLabel}，报名者记为当前账号「{currentUsername}」
          </span>
        </div>

        <div className="form-field">
          <span className="form-field__label">选择上阵的角色（只能选自己名下的角色，按用户 → 剑网三账号 → 角色分组）</span>
          {selectableCharacters.length === 0 ? (
            <p className="form-hint form-hint--error">
              你还没有可用的角色，请先到「我的账号/角色」创建账号并添加角色后再报名。
            </p>
          ) : (
            <CharacterPicker
              accounts={myAccounts}
              characters={selectableCharacters}
              skills={skills}
              selectedCharacterId={selectedCharacterId}
              getDisabledReason={getDisabledReason}
              onSelect={(character) => {
                setErrorMessage('')
                setSelectedCharacterId(character.id)
              }}
              disabled={submitting}
              label="选择上阵角色"
            />
          )}
        </div>

        {selectedCharacter && (
          <div className="signup-summary signup-summary--soft">
            <span className="signup-summary__label">将上阵的角色与心法</span>
            <span className="signup-summary__body">
              <strong>{selectedCharacter.nickname}</strong>
              {selectedSkill ? (
                <>
                  {' · '}
                  {getSkillSect(selectedSkill)} · {selectedSkill.name}
                  {selectedSkill.role_tag && (
                    <span className={cx('role-tag role-tag--sm', roleTagClass(selectedSkill.role_tag))}>
                      {selectedSkill.role_tag}
                    </span>
                  )}
                </>
              ) : (
                ' · 心法数据缺失，请先编辑角色'
              )}
            </span>
          </div>
        )}

        <p className="form-hint form-hint--info">
          角色为一角色一心法，席位会自动使用该角色的心法。同一剑网三账号下的任何角色不能同时进同一队，也不能同时参加同一时间段（日期相同且时段有重叠）的两场约战；确认后可在创建人锁定排班前自行取消报名。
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
