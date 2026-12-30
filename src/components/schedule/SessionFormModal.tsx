import { useState, type FormEvent } from 'react'
import { addDays, parseDateKey, toDateKey } from '../../lib/dateUtils'
import { cx, getSeatLabel } from '../../lib/displayUtils'
import type { ResolvedSession } from '../../lib/scheduleUtils'
import { describeTeammateConflict, findTeammateConflict } from '../../lib/sessionRules'
import type { NewSessionInput, SeatDraft, Skill, Teammate } from '../../types/models'
import { Modal } from '../common/Modal'

/** 表单模式：新建 / 编辑（仅创建人）/ 复制（以原场次为模板新建一场） */
export type SessionFormMode = 'create' | 'edit' | 'copy'

interface SessionFormModalProps {
  mode: SessionFormMode
  /** 编辑 / 复制时的原场次；新建时不传 */
  sourceSession?: ResolvedSession
  teammates: Teammate[]
  skills: Skill[]
  /** 用于冲突校验的场次列表（同一队友同一时间段不能同时出现在两场进行中的约战里） */
  allSessions: ResolvedSession[]
  /** 当前群友昵称：作为这场约战的创建人 */
  currentNickname: string
  onClose: () => void
  onSubmit: (input: NewSessionInput) => Promise<void>
}

const EMPTY_SEATS: [SeatDraft, SeatDraft, SeatDraft] = [
  { teammateId: null, skillId: null },
  { teammateId: null, skillId: null },
  { teammateId: null, skillId: null },
]

/** 常用时间段快捷填充 */
const TIME_PRESETS = [
  { label: '19:00–21:00', start: '19:00', end: '21:00' },
  { label: '20:00–22:00', start: '20:00', end: '22:00' },
  { label: '21:00–23:00', start: '21:00', end: '23:00' },
]

/** 把原场次的席位转换成表单里的 SeatDraft 三元组 */
function seatsFromSession(session: ResolvedSession): [SeatDraft, SeatDraft, SeatDraft] {
  return [1, 2, 3].map((seatIndex) => {
    const seat = session.seats.find((item) => item.seatIndex === seatIndex)
    return { teammateId: seat?.teammate?.id ?? null, skillId: seat?.skill?.id ?? null }
  }) as [SeatDraft, SeatDraft, SeatDraft]
}

/** 校验表单基础规则，返回错误文案；全部通过返回 null */
function validateForm(playDate: string, startTime: string, endTime: string, seats: SeatDraft[]): string | null {
  if (!playDate) return '请选择约战日期'
  if (!startTime || !endTime) return '请填写开始时间和结束时间'
  if (startTime >= endTime) return '结束时间必须晚于开始时间'

  const usedTeammateIds = new Map<number, number>()
  for (let index = 0; index < seats.length; index += 1) {
    const seat = seats[index]
    const label = getSeatLabel(index + 1)
    if (seat.teammateId != null && seat.skillId == null) return `${label}：请为已选队友选择心法`
    if (seat.teammateId == null && seat.skillId != null) return `${label}：请选择队友，或清空心法`
    if (seat.teammateId != null) {
      const firstSeatIndex = usedTeammateIds.get(seat.teammateId)
      if (firstSeatIndex != null) {
        return `${label}：该队友已安排在${getSeatLabel(firstSeatIndex)}，同一场约战不能重复上阵`
      }
      usedTeammateIds.set(seat.teammateId, index + 1)
    }
  }
  return null
}

/**
 * 校验席位冲突：同一队友在同一日期、时间段有重叠的另一场进行中约战里已占席位时，不允许再排。
 * 编辑场次时排除自己（excludeSessionId）。
 */
function validateConflicts(
  playDate: string,
  startTime: string,
  endTime: string,
  seats: SeatDraft[],
  allSessions: ResolvedSession[],
  teammates: Teammate[],
  excludeSessionId?: number,
): string | null {
  const nicknameMap = new Map(teammates.map((teammate) => [teammate.id, teammate.nickname]))
  for (let index = 0; index < seats.length; index += 1) {
    const teammateId = seats[index].teammateId
    if (teammateId == null) continue
    const conflict = findTeammateConflict(allSessions, teammateId, playDate, startTime, endTime, excludeSessionId)
    if (conflict) {
      const name = nicknameMap.get(teammateId) ?? '该队友'
      return `${getSeatLabel(index + 1)}：${describeTeammateConflict(name, conflict)}`
    }
  }
  return null
}

/**
 * 场次表单弹窗（新建 / 编辑 / 复制共用）。
 * 对应需求：
 *  - 新建：所有群友都可以发起约战，记录创建人；
 *  - 编辑：创建人可以修改时间、备注、队员与心法（包括已锁定排班的场次）；
 *  - 复制：以现有场次为模板快速新建一场，创建人变成当前群友。
 */
export function SessionFormModal({
  mode,
  sourceSession,
  teammates,
  skills,
  allSessions,
  currentNickname,
  onClose,
  onSubmit,
}: SessionFormModalProps) {
  const [playDate, setPlayDate] = useState(() => {
    if (!sourceSession) return toDateKey(new Date())
    if (mode === 'copy') {
      // 复制时默认排到原场次的第二天，避免与原场次时间冲突，仍可手动调整
      return toDateKey(addDays(parseDateKey(sourceSession.play_date), 1))
    }
    return sourceSession.play_date
  })
  const [startTime, setStartTime] = useState(sourceSession?.start_time ?? '19:00')
  const [endTime, setEndTime] = useState(sourceSession?.end_time ?? '21:00')
  const [note, setNote] = useState(sourceSession?.note ?? '')
  const [seats, setSeats] = useState<[SeatDraft, SeatDraft, SeatDraft]>(() =>
    sourceSession ? seatsFromSession(sourceSession) : (EMPTY_SEATS.map((seat) => ({ ...seat })) as [SeatDraft, SeatDraft, SeatDraft]),
  )
  const [errorMessage, setErrorMessage] = useState('')
  const [submitting, setSubmitting] = useState(false)

  const isEdit = mode === 'edit'

  function updateSeat(index: number, patch: Partial<SeatDraft>) {
    setErrorMessage('')
    setSeats((previous) => {
      const next = previous.map((seat, seatIndex) => (seatIndex === index ? { ...seat, ...patch } : seat)) as [
        SeatDraft,
        SeatDraft,
        SeatDraft,
      ]
      return next
    })
  }

  function clearSeat(index: number) {
    updateSeat(index, { teammateId: null, skillId: null })
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    const validationError = validateForm(playDate, startTime, endTime, seats)
    if (validationError) {
      setErrorMessage(validationError)
      return
    }

    const conflictError = validateConflicts(
      playDate,
      startTime,
      endTime,
      seats,
      allSessions,
      teammates,
      isEdit ? sourceSession?.id : undefined,
    )
    if (conflictError) {
      setErrorMessage(conflictError)
      return
    }

    setErrorMessage('')
    setSubmitting(true)
    try {
      await onSubmit({ playDate, startTime, endTime, note, seats })
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : `${isEdit ? '保存场次' : '创建场次'}失败，请稍后重试`)
    } finally {
      setSubmitting(false)
    }
  }

  const title = isEdit ? '编辑场次' : mode === 'copy' ? '复制场次' : '新建场次'
  const subtitle = isEdit
    ? '只有创建人可以修改这场约战；保存后所有群友立即看到最新安排'
    : mode === 'copy'
      ? `以「${currentNickname}」的身份复制原场次内容，可调整后创建新约战`
      : `以「${currentNickname}」的身份创建，保存后所有群友都能看到`
  const submitText = isEdit ? '保存修改' : mode === 'copy' ? '创建复制场次' : '创建场次'
  const submittingText = isEdit ? '正在保存到云端…' : '正在创建到云端…'

  return (
    <Modal
      title={title}
      subtitle={subtitle}
      onClose={() => {
        if (!submitting) onClose()
      }}
      width={640}
      footer={
        <>
          <button type="button" className="btn btn--ghost" onClick={onClose} disabled={submitting}>
            取消
          </button>
          <button type="submit" form="session-form" className="btn btn--primary" disabled={submitting}>
            {submitting ? submittingText : submitText}
          </button>
        </>
      }
    >
      <form id="session-form" className="session-form" onSubmit={handleSubmit} noValidate>
        <div className="form-row">
          <label className="form-field form-field--date">
            <span className="form-field__label">约战日期</span>
            <input
              type="date"
              value={playDate}
              onChange={(event) => {
                setErrorMessage('')
                setPlayDate(event.target.value)
              }}
              required
            />
          </label>
          <div className="form-field form-field--time">
            <span className="form-field__label">起止时间</span>
            <div className="time-range-inputs">
              <input
                type="time"
                aria-label="开始时间"
                value={startTime}
                onChange={(event) => {
                  setErrorMessage('')
                  setStartTime(event.target.value)
                }}
                required
              />
              <span className="time-range-inputs__sep">至</span>
              <input
                type="time"
                aria-label="结束时间"
                value={endTime}
                onChange={(event) => {
                  setErrorMessage('')
                  setEndTime(event.target.value)
                }}
                required
              />
            </div>
            <div className="time-presets">
              {TIME_PRESETS.map((preset) => {
                const active = startTime === preset.start && endTime === preset.end
                return (
                  <button
                    key={preset.label}
                    type="button"
                    className={cx('time-preset', active && 'is-active')}
                    onClick={() => {
                      setErrorMessage('')
                      setStartTime(preset.start)
                      setEndTime(preset.end)
                    }}
                  >
                    {preset.label}
                  </button>
                )
              })}
            </div>
          </div>
        </div>

        <div className="form-field">
          <span className="form-field__label">备注（选填）</span>
          <textarea
            value={note}
            onChange={(event) => setNote(event.target.value)}
            placeholder="例如：固定队上分，来熟手，缺一位治疗"
            rows={2}
            maxLength={120}
          />
        </div>

        <div className="form-field">
          <span className="form-field__label">三个席位的队友与心法（可暂空，之后由群友报名）</span>
          <div className="seat-form-list">
            {seats.map((seat, index) => (
              <div className="seat-form-row" key={index}>
                <span className="seat-form-row__label">{getSeatLabel(index + 1)}</span>
                <select
                  aria-label={`${getSeatLabel(index + 1)}的队友`}
                  value={seat.teammateId ?? ''}
                  onChange={(event) => {
                    const teammateId = event.target.value ? Number(event.target.value) : null
                    // 清空队友时一并清空心法，避免出现「有心法没队友」的无效组合
                    updateSeat(index, teammateId == null ? { teammateId: null, skillId: null } : { teammateId })
                  }}
                >
                  <option value="">暂不安排队友</option>
                  {teammates.map((teammate) => (
                    <option key={teammate.id} value={teammate.id}>
                      {teammate.nickname}
                    </option>
                  ))}
                </select>
                <select
                  aria-label={`${getSeatLabel(index + 1)}的心法`}
                  value={seat.skillId ?? ''}
                  onChange={(event) => updateSeat(index, { skillId: event.target.value ? Number(event.target.value) : null })}
                >
                  <option value="">暂不安排心法</option>
                  {skills.map((skill) => (
                    <option key={skill.id} value={skill.id}>
                      {skill.name}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  className="icon-btn icon-btn--sm"
                  title="清空该席位"
                  aria-label={`清空${getSeatLabel(index + 1)}`}
                  onClick={() => clearSeat(index)}
                  disabled={seat.teammateId == null && seat.skillId == null}
                >
                  ↺
                </button>
              </div>
            ))}
          </div>
        </div>

        {errorMessage && (
          <p className="form-hint form-hint--error" role="alert">
            {errorMessage}
          </p>
        )}
      </form>
    </Modal>
  )
}
