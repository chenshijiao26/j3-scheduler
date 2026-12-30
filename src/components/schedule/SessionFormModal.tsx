import { useState, type FormEvent } from 'react'
import { cx, getSeatLabel } from '../../lib/displayUtils'
import type { NewSessionInput, SeatDraft, Skill, Teammate } from '../../types/models'
import { Modal } from '../common/Modal'

interface SessionFormModalProps {
  /** 默认日期（今天，YYYY-MM-DD） */
  defaultDateKey: string
  teammates: Teammate[]
  skills: Skill[]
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

/** 校验表单，返回错误文案；全部通过返回 null */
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
 * 新建场次弹窗。
 * 对应需求：选择日期、起止时间、备注，并依次选择三个席位的队友与心法。
 */
export function SessionFormModal({
  defaultDateKey,
  teammates,
  skills,
  currentNickname,
  onClose,
  onSubmit,
}: SessionFormModalProps) {
  const [playDate, setPlayDate] = useState(defaultDateKey)
  const [startTime, setStartTime] = useState('19:00')
  const [endTime, setEndTime] = useState('21:00')
  const [note, setNote] = useState('')
  const [seats, setSeats] = useState<[SeatDraft, SeatDraft, SeatDraft]>(EMPTY_SEATS.map((seat) => ({ ...seat })) as [SeatDraft, SeatDraft, SeatDraft])
  const [errorMessage, setErrorMessage] = useState('')
  const [submitting, setSubmitting] = useState(false)

  function updateSeat(index: number, patch: Partial<SeatDraft>) {
    setErrorMessage('')
    setSeats((previous) => {
      const next = previous.map((seat, seatIndex) => (seatIndex === index ? { ...seat, ...patch } : seat)) as [SeatDraft, SeatDraft, SeatDraft]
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

    setErrorMessage('')
    setSubmitting(true)
    try {
      await onSubmit({ playDate, startTime, endTime, note, seats })
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : '创建场次失败，请稍后重试')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <Modal
      title="新建场次"
      subtitle={`以「${currentNickname}」的身份创建，保存后所有群友都能看到`}
      onClose={onClose}
      width={640}
      footer={
        <>
          <button type="button" className="btn btn--ghost" onClick={onClose} disabled={submitting}>
            取消
          </button>
          <button type="submit" form="session-form" className="btn btn--primary" disabled={submitting}>
            {submitting ? '正在保存到云端…' : '创建场次'}
          </button>
        </>
      }
    >
      <form id="session-form" className="session-form" onSubmit={handleSubmit} noValidate>
        <div className="form-row">
          <label className="form-field form-field--date">
            <span className="form-field__label">约战日期</span>
            <input type="date" value={playDate} onChange={(event) => setPlayDate(event.target.value)} required />
          </label>
          <div className="form-field form-field--time">
            <span className="form-field__label">起止时间</span>
            <div className="time-range-inputs">
              <input type="time" aria-label="开始时间" value={startTime} onChange={(event) => setStartTime(event.target.value)} required />
              <span className="time-range-inputs__sep">至</span>
              <input type="time" aria-label="结束时间" value={endTime} onChange={(event) => setEndTime(event.target.value)} required />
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
                  onChange={(event) => updateSeat(index, { teammateId: event.target.value ? Number(event.target.value) : null })}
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
