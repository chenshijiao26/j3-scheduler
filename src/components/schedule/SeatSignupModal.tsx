import { useState, type FormEvent } from 'react'
import { getSeatLabel } from '../../lib/displayUtils'
import { formatSessionDateLabel } from '../../lib/rosterUtils'
import type { ResolvedSeat, ResolvedSession } from '../../lib/scheduleUtils'
import type { Skill, Teammate } from '../../types/models'
import { Modal } from '../common/Modal'

interface SeatSignupModalProps {
  /** signup：空席位报名；adjust：报名者调整自己的心法 */
  mode: 'signup' | 'adjust'
  session: ResolvedSession
  seat: ResolvedSeat
  /** 报名 / 调整的队友（当前群友在名册里的资料） */
  teammate: Teammate
  skills: Skill[]
  /** 该队友擅长的心法 id：会排在前面并标注「擅长」 */
  favoriteSkillIds: number[]
  onClose: () => void
  onSubmit: (skillId: number) => Promise<void>
}

/**
 * 报名空席位 / 调整心法弹窗（第三阶段）。
 * 对应需求：未满员场次普通群友可点空席位报名并绑定心法；已报名席位报名者本人可调整心法。
 */
export function SeatSignupModal({
  mode,
  session,
  seat,
  teammate,
  skills,
  favoriteSkillIds,
  onClose,
  onSubmit,
}: SeatSignupModalProps) {
  const isAdjust = mode === 'adjust'
  // 擅长心法排在前面，其余心法保持图鉴原有顺序
  const orderedSkills = [...skills].sort((a, b) => {
    const aFav = favoriteSkillIds.includes(a.id) ? 0 : 1
    const bFav = favoriteSkillIds.includes(b.id) ? 0 : 1
    return aFav - bFav
  })

  const [selectedSkillId, setSelectedSkillId] = useState<number | null>(() => {
    if (seat.skill?.id != null) return seat.skill.id
    const firstFavorite = orderedSkills.find((skill) => favoriteSkillIds.includes(skill.id))
    return firstFavorite?.id ?? null
  })
  const [errorMessage, setErrorMessage] = useState('')
  const [submitting, setSubmitting] = useState(false)

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    if (selectedSkillId == null) {
      setErrorMessage('请先选择一个心法')
      return
    }

    setErrorMessage('')
    setSubmitting(true)
    try {
      await onSubmit(selectedSkillId)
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
      width={560}
      footer={
        <>
          <button type="button" className="btn btn--ghost" onClick={onClose} disabled={submitting}>
            取消
          </button>
          <button type="submit" form="seat-signup-form" className="btn btn--primary" disabled={submitting}>
            {submitting ? '正在保存到云端…' : isAdjust ? '保存心法' : '确认报名'}
          </button>
        </>
      }
    >
      <form id="seat-signup-form" className="session-form" onSubmit={handleSubmit} noValidate>
        <div className="signup-summary">
          <span className="signup-summary__label">{isAdjust ? '正在调整心法的席位' : '正在报名的席位'}</span>
          <span className="signup-summary__body">
            <strong>{teammate.nickname}</strong>
            {isAdjust
              ? ` 调整自己在 ${seatLabel} 的心法（当前：${seat.skill?.name ?? '未定'}）`
              : ` 将报名入座 ${seatLabel}，报名者记为你的昵称`}
          </span>
        </div>

        <div className="form-field">
          <span className="form-field__label">
            {isAdjust ? '选择新的心法' : '报名时绑定的心法（必选）'}
            {favoriteSkillIds.length > 0 && ' · 擅长心法已排在前面'}
          </span>
          <div className="skill-picker" role="group" aria-label="选择心法">
            {orderedSkills.map((skill) => {
              const active = selectedSkillId === skill.id
              const isFavorite = favoriteSkillIds.includes(skill.id)
              return (
                <button
                  key={skill.id}
                  type="button"
                  className={`skill-option${active ? ' is-active' : ''}`}
                  aria-pressed={active}
                  onClick={() => {
                    setErrorMessage('')
                    setSelectedSkillId(skill.id)
                  }}
                >
                  <i style={{ background: skill.color }} aria-hidden="true" />
                  {skill.name}
                  {isFavorite && <span className="skill-option__fav">擅长</span>}
                  {active && (
                    <span className="skill-option__check" aria-hidden="true">
                      ✓
                    </span>
                  )}
                </button>
              )
            })}
          </div>
          {favoriteSkillIds.length === 0 && (
            <p className="form-hint form-hint--info">
              你还没有标注擅长心法，可以直接选择任意心法；也可以到「队友名册」编辑资料补充擅长心法。
            </p>
          )}
        </div>

        <p className="form-hint form-hint--info">
          {isAdjust
            ? '调整后只影响这一个席位的心法，报名者仍是你本人；创建人锁定排班后需由创建人调整。'
            : '确认后这个席位会记在你的昵称名下，你可以在创建人锁定排班前自行调整心法或取消报名。'}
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
