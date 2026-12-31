import { useMemo, useState, type FormEvent } from 'react'
import { addDays, parseDateKey, toDateKey } from '../../lib/dateUtils'
import { cx, getSeatLabel } from '../../lib/displayUtils'
import type { ResolvedSession } from '../../lib/scheduleUtils'
import { describeIdentityConflict, findIdentityConflict } from '../../lib/sessionRules'
import type { GameIdentity, IdentitySkill, NewSessionInput, SeatDraft, Skill } from '../../types/models'
import { Modal } from '../common/Modal'

/** 表单模式：新建 / 编辑（仅创建人）/ 复制（以原场次为模板新建一场） */
export type SessionFormMode = 'create' | 'edit' | 'copy'

interface SessionFormModalProps {
  mode: SessionFormMode
  /** 编辑 / 复制时的原场次；新建时不传 */
  sourceSession?: ResolvedSession
  /** 全站所有游戏身份（包含已归档，用于展示历史席位） */
  identities: GameIdentity[]
  identitySkills: IdentitySkill[]
  skills: Skill[]
  /** 当前账号名下未归档的身份：用作「创建身份」下拉 */
  myIdentities: GameIdentity[]
  /** 用于冲突校验的场次列表（同一身份同一时间不能同时出现在两场进行中的约战里） */
  allSessions: ResolvedSession[]
  currentUsername: string
  onClose: () => void
  onSubmit: (input: NewSessionInput) => Promise<void>
}

const EMPTY_SEATS: [SeatDraft, SeatDraft, SeatDraft] = [
  { identityId: null, skillId: null },
  { identityId: null, skillId: null },
  { identityId: null, skillId: null },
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
    return { identityId: seat?.identity?.id ?? null, skillId: seat?.skill?.id ?? null }
  }) as [SeatDraft, SeatDraft, SeatDraft]
}

/**
 * 场次表单弹窗（新建 / 编辑 / 复制共用，V2 阶段 2）。
 * 关键规则：
 *  - 场次记录创建账号与创建身份（创建身份只能从当前账号名下的身份里选）；
 *  - 每个席位绑定「身份 + 该身份拥有的一个心法」；
 *  - 同一场约战内同一个身份只能出现一次（即使选不同心法也不行），已占用的身份在下拉里置灰并提示原因；
 *  - 同一身份在同一时间段不能同时参加两场进行中的约战。
 */
export function SessionFormModal({
  mode,
  sourceSession,
  identities,
  identitySkills,
  skills,
  myIdentities,
  allSessions,
  currentUsername,
  onClose,
  onSubmit,
}: SessionFormModalProps) {
  const isEdit = mode === 'edit'

  const skillIdsByIdentity = useMemo(() => {
    const map = new Map<number, number[]>()
    for (const row of identitySkills) {
      const list = map.get(row.identity_id) ?? []
      list.push(row.skill_id)
      map.set(row.identity_id, list)
    }
    return map
  }, [identitySkills])

  const identityById = useMemo(() => new Map(identities.map((item) => [item.id, item])), [identities])
  const skillById = useMemo(() => new Map(skills.map((item) => [item.id, item])), [skills])

  /** 取某个身份拥有的心法对象列表 */
  function skillsForIdentity(identityId: number | null): Skill[] {
    if (identityId == null) return []
    const ids = skillIdsByIdentity.get(identityId) ?? []
    return ids.map((id) => skillById.get(id)).filter((skill): skill is Skill => Boolean(skill))
  }

  // 可被排进席位的身份：未归档的全部身份 + 原场次里已归档但仍在上面的身份（编辑/复制时保留展示）
  const selectableIdentities = useMemo(() => {
    const keepIds = new Set<number>((sourceSession?.seats ?? []).map((seat) => seat.identity?.id).filter((id): id is number => id != null))
    return identities
      .filter((identity) => !identity.is_archived || keepIds.has(identity.id))
      .sort((a, b) => a.id - b.id)
  }, [identities, sourceSession])

  // 创建身份下拉：当前账号未归档的身份 + 编辑时原创建身份（即使已归档也可保留）
  const creatorOptions = useMemo(() => {
    const keepArchivedId = sourceSession?.creator_identity_id ?? null
    return myIdentities.filter((identity) => !identity.is_archived || identity.id === keepArchivedId)
  }, [myIdentities, sourceSession])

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
  const [creatorIdentityId, setCreatorIdentityId] = useState<number | null>(() => {
    if (sourceSession?.creator_identity_id != null && creatorOptions.some((item) => item.id === sourceSession.creator_identity_id)) {
      return sourceSession.creator_identity_id
    }
    return creatorOptions[0]?.id ?? null
  })
  const [seats, setSeats] = useState<[SeatDraft, SeatDraft, SeatDraft]>(() =>
    sourceSession ? seatsFromSession(sourceSession) : (EMPTY_SEATS.map((seat) => ({ ...seat })) as [SeatDraft, SeatDraft, SeatDraft]),
  )
  const [errorMessage, setErrorMessage] = useState('')
  const [submitting, setSubmitting] = useState(false)

  function updateSeat(index: number, patch: Partial<SeatDraft>) {
    setErrorMessage('')
    setSeats((previous) => previous.map((seat, seatIndex) => (seatIndex === index ? { ...seat, ...patch } : seat)) as [SeatDraft, SeatDraft, SeatDraft])
  }

  function handleIdentityChange(index: number, identityId: number | null) {
    if (identityId == null) {
      updateSeat(index, { identityId: null, skillId: null })
      return
    }
    // 换身份时自动选一个该身份拥有的心法（只有一个就直接选中），避免保留不属于新身份的心法
    const identitySkillList = skillsForIdentity(identityId)
    const previousSkillId = seats[index].skillId
    const keepPrevious = previousSkillId != null && identitySkillList.some((skill) => skill.id === previousSkillId)
    const nextSkillId = keepPrevious ? previousSkillId : identitySkillList.length === 1 ? identitySkillList[0].id : null
    updateSeat(index, { identityId, skillId: nextSkillId })
  }

  function clearSeat(index: number) {
    updateSeat(index, { identityId: null, skillId: null })
  }

  /** 某个身份是否已被其他席位占用（用于置灰下拉项并提示原因） */
  function seatedElsewhere(index: number, identityId: number): boolean {
    return seats.some((seat, seatIndex) => seatIndex !== index && seat.identityId === identityId)
  }

  /** 校验表单基础规则：身份与心法成对、心法属于该身份、同一场约战身份不可重复 */
  function validateForm(): string | null {
    if (!playDate) return '请选择约战日期'
    if (!startTime || !endTime) return '请填写开始时间和结束时间'
    if (startTime >= endTime) return '结束时间必须晚于开始时间'
    if (creatorIdentityId == null) return '请选择创建身份（可在「我的身份」中创建）'

    const usedIdentityIds = new Set<number>()
    for (let index = 0; index < seats.length; index += 1) {
      const seat = seats[index]
      const label = getSeatLabel(index + 1)
      if (seat.identityId != null && seat.skillId == null) return `${label}：请为已选身份选择一个它拥有的心法`
      if (seat.identityId == null && seat.skillId != null) return `${label}：请选择身份，或清空心法`
      if (seat.identityId != null) {
        if (usedIdentityIds.has(seat.identityId)) {
          return `同一身份不能在同一场约战中出现多次（同一账号下不同心法也不能同时组队）：${label} 重复选择了「${identityById.get(seat.identityId)?.nickname ?? '该身份'}」`
        }
        usedIdentityIds.add(seat.identityId)
        const owned = skillIdsByIdentity.get(seat.identityId) ?? []
        if (seat.skillId == null || !owned.includes(seat.skillId)) {
          return `${label}：所选心法不在该身份拥有的心法里，请重新选择`
        }
      }
    }
    return null
  }

  /** 校验同一身份在同一时间段是否与其他进行中场次冲突 */
  function validateConflicts(excludeSessionId?: number): string | null {
    for (let index = 0; index < seats.length; index += 1) {
      const identityId = seats[index].identityId
      if (identityId == null) continue
      const conflict = findIdentityConflict(allSessions, identityId, playDate, startTime, endTime, excludeSessionId)
      if (conflict) {
        const name = identityById.get(identityId)?.nickname ?? '该身份'
        return `${getSeatLabel(index + 1)}：${describeIdentityConflict(name, conflict)}`
      }
    }
    return null
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    const validationError = validateForm()
    if (validationError) {
      setErrorMessage(validationError)
      return
    }
    const conflictError = validateConflicts(isEdit ? sourceSession?.id : undefined)
    if (conflictError) {
      setErrorMessage(conflictError)
      return
    }

    setErrorMessage('')
    setSubmitting(true)
    try {
      await onSubmit({ playDate, startTime, endTime, note, creatorIdentityId, seats })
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
      ? `以「${currentUsername}」的账号复制原场次内容，可调整后创建新约战`
      : `以「${currentUsername}」的账号创建，保存后所有群友都能看到`
  const submitText = isEdit ? '保存修改' : mode === 'copy' ? '创建复制场次' : '创建场次'
  const submittingText = isEdit ? '正在保存…' : '正在创建…'
  const noCreatorIdentity = creatorIdentityId == null

  return (
    <Modal
      title={title}
      subtitle={subtitle}
      onClose={() => {
        if (!submitting) onClose()
      }}
      width={680}
      footer={
        <>
          <button type="button" className="btn btn--ghost" onClick={onClose} disabled={submitting}>
            取消
          </button>
          <button type="submit" form="session-form" className="btn btn--primary" disabled={submitting || noCreatorIdentity}>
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

        <div className="form-row form-row--even">
          <label className="form-field" htmlFor="session-creator-identity">
            <span className="form-field__label">创建身份（记录在「由 XX 创建」里）</span>
            <select
              id="session-creator-identity"
              value={creatorIdentityId ?? ''}
              disabled={submitting || creatorOptions.length === 0}
              onChange={(event) => {
                setErrorMessage('')
                setCreatorIdentityId(event.target.value ? Number(event.target.value) : null)
              }}
            >
              {creatorOptions.length === 0 && <option value="">你还没有游戏身份</option>}
              {creatorOptions.map((identity) => (
                <option key={identity.id} value={identity.id}>
                  {identity.nickname}
                  {identity.is_archived ? '（已归档）' : identity.server_name ? ` · ${identity.server_name}` : ''}
                </option>
              ))}
            </select>
          </label>
          <label className="form-field" htmlFor="session-note">
            <span className="form-field__label">备注（选填）</span>
            <input
              id="session-note"
              type="text"
              value={note}
              onChange={(event) => setNote(event.target.value)}
              placeholder="例如：固定队上分，来熟手，缺一位治疗"
              maxLength={120}
            />
          </label>
        </div>

        {noCreatorIdentity && (
          <p className="form-hint form-hint--error" role="alert">
            当前账号还没有可用的游戏身份，请先到「我的身份」新增一个角色并绑定心法后再创建场次。
          </p>
        )}

        <div className="form-field">
          <span className="form-field__label">三个席位的身份与心法（可暂空，之后由群友报名；同一身份一场约战只能上场一次）</span>
          <div className="seat-form-list">
            {seats.map((seat, index) => {
              const ownedSkills = skillsForIdentity(seat.identityId)
              const currentIdentity = seat.identityId != null ? identityById.get(seat.identityId) : null
              return (
                <div className="seat-form-row" key={index}>
                  <span className="seat-form-row__label">{getSeatLabel(index + 1)}</span>
                  <select
                    aria-label={`${getSeatLabel(index + 1)}的身份`}
                    value={seat.identityId ?? ''}
                    disabled={submitting}
                    onChange={(event) => handleIdentityChange(index, event.target.value ? Number(event.target.value) : null)}
                  >
                    <option value="">暂不安排身份</option>
                    {selectableIdentities.map((identity) => {
                      const used = seatedElsewhere(index, identity.id)
                      return (
                        <option key={identity.id} value={identity.id} disabled={used}>
                          {identity.nickname}（{identity.owner_username}）{identity.is_archived ? ' · 已归档' : ''}
                          {used ? ' · 已在本队其他席位' : ''}
                        </option>
                      )
                    })}
                  </select>
                  <select
                    aria-label={`${getSeatLabel(index + 1)}的心法`}
                    value={seat.skillId ?? ''}
                    disabled={submitting || seat.identityId == null || ownedSkills.length === 0}
                    onChange={(event) => updateSeat(index, { skillId: event.target.value ? Number(event.target.value) : null })}
                  >
                    {seat.identityId == null && <option value="">请先选择身份</option>}
                    {seat.identityId != null && ownedSkills.length === 0 && <option value="">该身份暂无可用心法</option>}
                    {seat.identityId != null && ownedSkills.length > 0 && <option value="">选择心法</option>}
                    {ownedSkills.map((skill) => (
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
                    disabled={submitting || (seat.identityId == null && seat.skillId == null)}
                  >
                    ↺
                  </button>
                  {currentIdentity && seatedElsewhere(index, currentIdentity.id) && (
                    <p className="form-hint form-hint--error seat-form-row__error">
                      这个身份已被本队其他席位占用：同一身份即使换心法也不能同时上场。
                    </p>
                  )}
                </div>
              )
            })}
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
