import { useMemo, useState, type FormEvent } from 'react'
import { addDays, parseDateKey, toDateKey } from '../../lib/dateUtils'
import { cx, darkenColor, getInitial, getSeatLabel } from '../../lib/displayUtils'
import { ApiError } from '../../lib/apiClient'
import type { ResolvedSession } from '../../lib/scheduleUtils'
import { describeAccountConflict, findAccountConflict } from '../../lib/sessionRules'
import { getSkillSect, roleTagClass } from '../../lib/skillCatalog'
import { formatServerName } from '../../lib/serverName'
import { clampTeamSize, findTeamMode, groupTeamModesBySize } from '../../lib/teamModes'
import type {
  Character,
  Jx3Account,
  NewSessionInput,
  SeatDraft,
  Skill,
  TeamModeKey,
} from '../../types/models'
import { CharacterPicker } from '../characters/CharacterPicker'
import { ConfirmDialog } from '../common/ConfirmDialog'
import { Modal } from '../common/Modal'

/** 表单模式：新建 / 编辑（创建人或管理员）/ 复制（以原场次为模板新建一场） */
export type SessionFormMode = 'create' | 'edit' | 'copy'

interface SessionFormModalProps {
  mode: SessionFormMode
  /** 编辑 / 复制时的原场次；新建时不传 */
  sourceSession?: ResolvedSession
  /** 全站剑网三账号 / 角色（选择器按用户 → 账号 → 角色分组） */
  accounts: Jx3Account[]
  characters: Character[]
  skills: Skill[]
  /** 当前账号名下的角色（创建角色下拉） */
  myCharacters: Character[]
  /** 用于同账号互斥校验的场次列表（同日期 + 时段有交集才算冲突，首尾相接不算） */
  allSessions: ResolvedSession[]
  currentUsername: string
  /** 当前登录账号是否为管理员：管理员遇到互斥冲突可二次确认后强制覆盖 */
  isAdmin: boolean
  /** 管理员编辑他人场次时为 true：保留原创建角色并提示会标注「管理员调整」 */
  creatorLocked: boolean
  onClose: () => void
  onSubmit: (input: NewSessionInput, options?: { force?: boolean }) => Promise<void>
}

/** 常用时间段快捷填充 */
const TIME_PRESETS = [
  { label: '19:00–21:00', start: '19:00', end: '21:00' },
  { label: '20:00–22:00', start: '20:00', end: '22:00' },
  { label: '21:00–23:00', start: '21:00', end: '23:00' },
]

/** 生成 count 个空席位草稿 */
function createEmptySeats(count: number): SeatDraft[] {
  return Array.from({ length: count }, () => ({ characterId: null }))
}

/** 把原场次的席位转换成表单草稿（按原场次实际队伍人数动态取前 N 个席位） */
function seatsFromSession(session: ResolvedSession, teamSize: number): SeatDraft[] {
  return Array.from({ length: teamSize }, (_, index) => {
    const seat = session.seats.find((item) => item.seatIndex === index + 1)
    return { characterId: seat?.character?.id ?? null }
  })
}

/**
 * 场次表单弹窗（新建 / 编辑 / 复制共用，V2.1 阶段 2）。
 * 关键规则：
 *  - 组队模式与动态人数：22PVP 固定 2 人；其余模式可自定义 2 ~ 上限；席位随人数动态生成（队员一 … 队员N）；
 *  - 席位绑定「角色」，选择器按「用户 → 剑网三账号 → 角色」分组，支持按角色昵称 / 区服 / 心法搜索；
 *  - 同队互斥：同一场约战内同一个剑网三账号只能出现一次，已占用的账号在列表里置灰并提示「该剑网三账号已在本队伍中」；
 *  - 同时间段互斥：同一日期且时段有交集的其他进行中场次里，同账号不能重复出现（首尾相接不算冲突）；
 *  - 管理员受同样限制；确需强制覆盖时必须二次确认，提交 force:true 并写入审计日志；
 *  - 场次记录创建角色（创建角色只能选自己名下的角色；管理员调整他人场次时保留原创建角色）。
 */
export function SessionFormModal({
  mode,
  sourceSession,
  accounts,
  characters,
  skills,
  myCharacters,
  allSessions,
  currentUsername,
  isAdmin,
  creatorLocked,
  onClose,
  onSubmit,
}: SessionFormModalProps) {
  const isEdit = mode === 'edit'

  const characterById = useMemo(() => new Map(characters.map((item) => [item.id, item])), [characters])
  const skillById = useMemo(() => new Map(skills.map((item) => [item.id, item])), [skills])
  const modeGroups = useMemo(() => groupTeamModesBySize(), [])

  // 创建角色下拉：当前账号未归档角色 + 编辑时原创建角色（即使已归档或属于他人，管理员调整时保留）
  const creatorOptions = useMemo(() => {
    const originalId = sourceSession?.creator_character_id ?? null
    const ownActive = myCharacters.filter((character) => !character.is_archived)
    if (creatorLocked) {
      const original = originalId != null ? characterById.get(originalId) ?? null : null
      if (original) return [original]
      return ownActive
    }
    if (originalId != null && !ownActive.some((character) => character.id === originalId)) {
      const original = characterById.get(originalId)
      if (original) return [original, ...ownActive]
    }
    return ownActive
  }, [myCharacters, characterById, sourceSession, creatorLocked])
  const creatorSelectDisabled = creatorLocked && sourceSession?.creator_character_id != null

  // 初始组队模式与队伍人数（新建默认 33PVP 3 人；编辑 / 复制沿用原场次；历史场次缺失时回退）
  const initialMode = findTeamMode(sourceSession?.mode)
  const initialTeamSize = clampTeamSize(initialMode, sourceSession ? sourceSession.team_size : initialMode.maxSize)

  const [playDate, setPlayDate] = useState(() => {
    if (!sourceSession) return toDateKey(new Date())
    if (mode === 'copy') {
      return toDateKey(addDays(parseDateKey(sourceSession.play_date), 1))
    }
    return sourceSession.play_date
  })
  const [startTime, setStartTime] = useState(sourceSession?.start_time ?? '19:00')
  const [endTime, setEndTime] = useState(sourceSession?.end_time ?? '21:00')
  const [note, setNote] = useState(sourceSession?.note ?? '')
  const [modeKey, setModeKey] = useState<TeamModeKey>(initialMode.key)
  const [teamSize, setTeamSize] = useState<number>(initialTeamSize)
  const [seats, setSeats] = useState<SeatDraft[]>(() =>
    sourceSession ? seatsFromSession(sourceSession, initialTeamSize) : createEmptySeats(initialTeamSize),
  )
  const [creatorCharacterId, setCreatorCharacterId] = useState<number | null>(() => {
    const preferred = sourceSession?.creator_character_id ?? null
    if (preferred != null && creatorOptions.some((item) => item.id === preferred)) return preferred
    return creatorOptions[0]?.id ?? null
  })
  const [activeSeatIndex, setActiveSeatIndex] = useState<number | null>(null)
  const [errorMessage, setErrorMessage] = useState('')
  const [submitting, setSubmitting] = useState(false)
  /** 管理员遇到互斥冲突时展示的二次确认（记录冲突说明） */
  const [forceConfirm, setForceConfirm] = useState<string[] | null>(null)

  const currentMode = findTeamMode(modeKey)
  const excludeSessionId = isEdit ? sourceSession?.id : undefined

  /** 调整队伍人数并同步增删席位草稿（减少时截断后面的席位） */
  function applyTeamSize(nextSize: number) {
    setTeamSize(nextSize)
    setSeats((previous) => {
      if (nextSize === previous.length) return previous
      if (nextSize < previous.length) return previous.slice(0, nextSize)
      return [...previous, ...createEmptySeats(nextSize - previous.length)]
    })
    if (activeSeatIndex != null && activeSeatIndex >= nextSize) setActiveSeatIndex(null)
  }

  function handleModeChange(nextKey: TeamModeKey) {
    setErrorMessage('')
    const nextMode = findTeamMode(nextKey)
    setModeKey(nextMode.key)
    // 切换模式时按新玩法的标准人数重置席位：22PVP 固定 2 人，其余默认按该玩法上限人数
    applyTeamSize(nextMode.maxSize)
  }

  function handleTeamSizeChange(rawSize: number) {
    setErrorMessage('')
    applyTeamSize(clampTeamSize(currentMode, rawSize))
  }

  function updateSeat(index: number, patch: Partial<SeatDraft>) {
    setErrorMessage('')
    setSeats((previous) => previous.map((seat, seatIndex) => (seatIndex === index ? { ...seat, ...patch } : seat)))
  }

  function handleSelectCharacter(index: number, character: Character) {
    updateSeat(index, { characterId: character.id })
    setActiveSeatIndex(null)
  }

  function clearSeat(index: number) {
    updateSeat(index, { characterId: null })
  }

  /** 某个席位当前显示的心法：编辑时若角色未变且原席位有心法快照，则沿用快照，否则取角色当前心法 */
  function seatSkillAt(index: number): Skill | null {
    const seat = seats[index]
    const character = seat?.characterId != null ? characterById.get(seat.characterId) ?? null : null
    if (!character) return null
    if (isEdit && sourceSession) {
      const sourceSeat = sourceSession.seats.find((item) => item.seatIndex === index + 1)
      if (sourceSeat?.character?.id === character.id && sourceSeat.skill) return sourceSeat.skill
    }
    return skillById.get(character.skill_id) ?? null
  }

  /** 本场其它席位已占用的剑网三账号 → 占用角色昵称 */
  const teamAccountUsage = useMemo(() => {
    const map = new Map<number, { seatIndex: number; nickname: string }>()
    seats.forEach((seat, index) => {
      if (seat.characterId == null) return
      const character = characterById.get(seat.characterId)
      if (!character) return
      if (!map.has(character.jx3_account_id)) {
        map.set(character.jx3_account_id, { seatIndex: index, nickname: character.nickname })
      }
    })
    return map
  }, [seats, characterById])

  /** 角色选择器禁用原因：已归档 / 该账号已在本队伍中 / 同时段已有其他约战 */
  function getDisabledReasonForSeat(index: number, character: Character): string | null {
    if (character.is_archived) {
      const currentSeat = seats[index]
      if (currentSeat?.characterId !== character.id) return '该角色已归档，不能再安排上阵'
    }
    const usage = teamAccountUsage.get(character.jx3_account_id)
    if (usage && usage.seatIndex !== index) {
      return `该剑网三账号已在本队伍中（${usage.nickname} 已上阵）`
    }
    const conflict = findAccountConflict(
      allSessions,
      character.jx3_account_id,
      playDate,
      startTime,
      endTime,
      excludeSessionId,
    )
    if (conflict) return describeAccountConflict(conflict)
    return null
  }

  /** 汇总当前表单的互斥冲突（同队重复账号 + 同时段跨场次），用于提交前校验与管理员强制覆盖确认 */
  function collectConflicts(): string[] {
    const conflicts: string[] = []
    const seenAccounts = new Map<number, { index: number; nickname: string }>()
    for (let index = 0; index < seats.length; index += 1) {
      const seat = seats[index]
      if (seat.characterId == null) continue
      const character = characterById.get(seat.characterId)
      if (!character) continue
      const previous = seenAccounts.get(character.jx3_account_id)
      if (previous) {
        conflicts.push(
          `同一剑网三账号不能在同一场约战中出现多次：${getSeatLabel(previous.index + 1)}「${previous.nickname}」与 ${getSeatLabel(index + 1)}「${character.nickname}」属于同一账号`,
        )
      } else {
        seenAccounts.set(character.jx3_account_id, { index, nickname: character.nickname })
      }
    }
    const reported = new Set<string>()
    for (let index = 0; index < seats.length; index += 1) {
      const seat = seats[index]
      if (seat.characterId == null) continue
      const character = characterById.get(seat.characterId)
      if (!character) continue
      const conflict = findAccountConflict(
        allSessions,
        character.jx3_account_id,
        playDate,
        startTime,
        endTime,
        excludeSessionId,
      )
      if (!conflict) continue
      const key = `${character.jx3_account_id}:${conflict.id}`
      if (reported.has(key)) continue
      reported.add(key)
      conflicts.push(`${getSeatLabel(index + 1)}：${describeAccountConflict(conflict)}`)
    }
    return conflicts
  }

  /** 基础校验（不含互斥）：日期时间、人数席位、创建角色、已归档角色 */
  function validateBasics(): string | null {
    if (!playDate) return '请选择约战日期'
    if (!startTime || !endTime) return '请填写开始时间和结束时间'
    if (startTime >= endTime) return '结束时间必须晚于开始时间'
    if (seats.length !== teamSize) return '席位数量与队伍人数不一致，请重新选择队伍人数'
    if (creatorCharacterId == null) return '请选择创建角色（可在「我的账号/角色」中创建）'
    for (let index = 0; index < seats.length; index += 1) {
      const seat = seats[index]
      if (seat.characterId == null) continue
      const label = getSeatLabel(index + 1)
      const character = characterById.get(seat.characterId)
      if (!character) return `${label}：所选角色不存在，请重新选择`
      const isOriginalSeat =
        isEdit && sourceSession?.seats.find((item) => item.seatIndex === index + 1)?.character?.id === character.id
      if (character.is_archived && !isOriginalSeat) {
        return `${label}：角色「${character.nickname}」已归档，不能再安排上阵`
      }
    }
    return null
  }

  function buildInput(): NewSessionInput {
    return { playDate, startTime, endTime, note, mode: modeKey, teamSize, creatorCharacterId, seats }
  }

  async function submitWithForce(force: boolean) {
    setErrorMessage('')
    setSubmitting(true)
    try {
      await onSubmit(buildInput(), force ? { force: true } : undefined)
      setForceConfirm(null)
    } catch (error) {
      // 兜底：客户端漏判 / 并发导致服务端返回互斥冲突时，管理员仍可二次确认强制覆盖
      if (error instanceof ApiError && error.code === 'MUTEX_CONFLICT' && isAdmin) {
        setForceConfirm([error.message])
        return
      }
      setForceConfirm(null)
      setErrorMessage(error instanceof Error ? error.message : `${isEdit ? '保存场次' : '创建场次'}失败，请稍后重试`)
    } finally {
      setSubmitting(false)
    }
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    const basicError = validateBasics()
    if (basicError) {
      setErrorMessage(basicError)
      return
    }
    const conflicts = collectConflicts()
    if (conflicts.length > 0) {
      if (isAdmin) {
        setForceConfirm(conflicts)
      } else {
        setErrorMessage(conflicts[0])
      }
      return
    }
    await submitWithForce(false)
  }

  const title = isEdit ? (creatorLocked ? '管理员调整场次' : '编辑场次') : mode === 'copy' ? '复制场次' : '新建场次'
  const subtitle = isEdit
    ? creatorLocked
      ? '管理员调整他人场次会保留原创建角色并标注「管理员调整」；同样受同账号互斥限制，确需覆盖要二次确认并记入审计日志'
      : '只有创建人或管理员可以修改这场约战；保存后所有群友立即看到最新安排'
    : mode === 'copy'
      ? `以「${currentUsername}」的账号复制原场次内容，可调整模式、人数与席位后创建新约战`
      : `以「${currentUsername}」的账号创建，保存后所有群友都能看到`
  const submitText = isEdit ? '保存修改' : mode === 'copy' ? '创建复制场次' : '创建场次'
  const submittingText = isEdit ? '正在保存…' : '正在创建…'
  const noCreatorCharacter = creatorCharacterId == null
  const seatRangeText = `${getSeatLabel(1)} 至 ${getSeatLabel(teamSize)}`
  const sizeOptions = Array.from({ length: currentMode.maxSize - 1 }, (_, index) => index + 2)

  return (
    <>
      <Modal
        title={title}
        subtitle={subtitle}
        onClose={() => {
          if (!submitting) onClose()
        }}
        width={760}
        footer={
          <>
            <button type="button" className="btn btn--ghost" onClick={onClose} disabled={submitting}>
              取消
            </button>
            <button type="submit" form="session-form" className="btn btn--primary" disabled={submitting || noCreatorCharacter}>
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

          {/* 组队模式 + 实际队伍人数（2 人模式固定 2 人，其余可自定义 2 ~ 上限） */}
          <div className="form-row form-row--even">
            <label className="form-field" htmlFor="session-mode">
              <span className="form-field__label">组队模式</span>
              <select
                id="session-mode"
                value={modeKey}
                disabled={submitting}
                onChange={(event) => handleModeChange(event.target.value as TeamModeKey)}
              >
                {modeGroups.map((group) => (
                  <optgroup key={group.groupSize} label={`${group.groupSize} 人玩法`}>
                    {group.modes.map((modeOption) => (
                      <option key={modeOption.key} value={modeOption.key}>
                        {modeOption.name}
                        {modeOption.fixedSize ? `（固定 ${modeOption.maxSize} 人）` : `（上限 ${modeOption.maxSize} 人）`}
                      </option>
                    ))}
                  </optgroup>
                ))}
              </select>
              <span className="form-hint">{currentMode.hint}</span>
            </label>
            <label className="form-field" htmlFor="session-team-size">
              <span className="form-field__label">
                {currentMode.fixedSize
                  ? `实际队伍人数（${currentMode.name} 固定 ${currentMode.maxSize} 人）`
                  : `实际队伍人数（2~${currentMode.maxSize} 人，可自定义）`}
              </span>
              <select
                id="session-team-size"
                value={teamSize}
                disabled={submitting || currentMode.fixedSize}
                onChange={(event) => handleTeamSizeChange(Number(event.target.value))}
              >
                {sizeOptions.map((size) => (
                  <option key={size} value={size}>
                    {size} 人（{getSeatLabel(1)} 至 {getSeatLabel(size)}）
                  </option>
                ))}
              </select>
              <span className="form-hint">
                {currentMode.fixedSize
                  ? '该模式不支持自定义人数，席位固定为 2 个'
                  : `将按 ${teamSize} 人动态生成 ${teamSize} 个席位，可随时改人数重新生成`}
              </span>
            </label>
          </div>

          <div className="form-row form-row--even">
            <label className="form-field" htmlFor="session-creator-character">
              <span className="form-field__label">
                {creatorLocked && sourceSession?.creator_character_id != null
                  ? '创建角色（管理员调整保留原创建角色）'
                  : '创建角色（记录在「由 XX 创建」里）'}
              </span>
              <select
                id="session-creator-character"
                value={creatorCharacterId ?? ''}
                disabled={submitting || creatorSelectDisabled}
                onChange={(event) => {
                  setErrorMessage('')
                  setCreatorCharacterId(event.target.value ? Number(event.target.value) : null)
                }}
              >
                {creatorOptions.length === 0 && <option value="">你还没有角色</option>}
                {creatorOptions.map((character) => {
                  const skill = skillById.get(character.skill_id)
                  const isOwn = myCharacters.some((item) => item.id === character.id)
                  return (
                    <option key={character.id} value={character.id}>
                      {character.nickname} · {formatServerName(character.server_name)}
                      {skill ? ` · ${skill.name}` : ''}
                      {character.is_archived ? '（已归档）' : ''}
                      {creatorLocked || !isOwn ? ' · 原创建角色' : ''}
                    </option>
                  )
                })}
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

          {noCreatorCharacter && (
            <p className="form-hint form-hint--error" role="alert">
              当前账号还没有可用的角色，请先到「我的账号/角色」创建账号并添加角色后再创建场次。
            </p>
          )}

          <div className="form-field">
            <span className="form-field__label">
              {teamSize} 个席位的角色（{seatRangeText}，可暂空由群友报名；同一剑网三账号一场约战只能上场一次）
            </span>
            <div className={cx('seat-form-list', teamSize >= 8 && 'seat-form-list--scroll')}>
              {seats.map((seat, index) => {
                const character = seat.characterId != null ? characterById.get(seat.characterId) ?? null : null
                const skill = seatSkillAt(index)
                const pickerOpen = activeSeatIndex === index
                const accountDuplicate = character
                  ? seats.some((other, otherIndex) => {
                      if (otherIndex === index || other.characterId == null) return false
                      const otherChar = characterById.get(other.characterId)
                      return otherChar != null && otherChar.jx3_account_id === character.jx3_account_id
                    })
                  : false
                const timeConflict = character
                  ? findAccountConflict(allSessions, character.jx3_account_id, playDate, startTime, endTime, excludeSessionId)
                  : null
                const avatarColor = character?.avatar_color || '#2563EB'
                return (
                  <div className={cx('seat-form-row', 'seat-form-row--character', pickerOpen && 'is-picking')} key={index}>
                    <span className="seat-form-row__label">{getSeatLabel(index + 1)}</span>
                    {character ? (
                      <div className="seat-picked">
                        <span
                          className="seat-picked__avatar"
                          style={{ background: `linear-gradient(140deg, ${avatarColor}, ${darkenColor(avatarColor)})` }}
                          aria-hidden="true"
                        >
                          {getInitial(character.nickname)}
                        </span>
                        <span className="seat-picked__text">
                          <strong>
                            {character.nickname}
                            {character.is_archived && <span className="identity-badge identity-badge--archived">已归档</span>}
                          </strong>
                          <small>
                            {formatServerName(character.server_name)}
                            {skill ? ` · ${skill.name}` : ' · 待定心法'}
                            {skill?.role_tag && (
                              <span className={cx('role-tag role-tag--sm', roleTagClass(skill.role_tag))}>
                                {skill.role_tag}
                              </span>
                            )}
                            {' · 用户 '}
                            {character.owner_username}
                            {skill?.sect ? ` · ${getSkillSect(skill)}` : ''}
                          </small>
                        </span>
                      </div>
                    ) : (
                      <span className="seat-empty-hint">暂未安排角色</span>
                    )}
                    <div className="seat-form-row__actions">
                      <button
                        type="button"
                        className="btn btn--soft btn--sm"
                        disabled={submitting}
                        onClick={() => setActiveSeatIndex(pickerOpen ? null : index)}
                      >
                        {pickerOpen ? '收起选择器' : character ? '更换角色' : '选择角色'}
                      </button>
                      {character && (
                        <button
                          type="button"
                          className="btn btn--ghost btn--sm"
                          title="清空该席位"
                          aria-label={`清空${getSeatLabel(index + 1)}`}
                          onClick={() => clearSeat(index)}
                          disabled={submitting}
                        >
                          清空
                        </button>
                      )}
                    </div>
                    {(accountDuplicate || timeConflict) && (
                      <p className="form-hint form-hint--error seat-form-row__error">
                        {accountDuplicate
                          ? '该剑网三账号已在本队伍中：同一账号即使换角色 / 心法也不能同时上场。'
                          : describeAccountConflict(timeConflict!)}
                      </p>
                    )}
                    {pickerOpen && (
                      <div className="seat-form-row__picker">
                        <CharacterPicker
                          accounts={accounts}
                          characters={characters}
                          skills={skills}
                          selectedCharacterId={seat.characterId}
                          getDisabledReason={(item) => getDisabledReasonForSeat(index, item)}
                          onSelect={(item) => handleSelectCharacter(index, item)}
                          disabled={submitting}
                          label={`${getSeatLabel(index + 1)}选择角色`}
                        />
                      </div>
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
          <p className="form-hint form-hint--info">
            {isAdmin
              ? '你当前是管理员：遇到同账号互斥冲突时可以二次确认强制覆盖，强制覆盖会写入审计日志；历史场次显示上阵当时的心法快照。'
              : '同一剑网三账号下的角色不能同时进同一队，也不能同时参加同日期且时间段有重叠的两场约战（首尾相接不算冲突）。'}
          </p>
        </form>
      </Modal>

      {/* 管理员强制覆盖互斥限制的二次确认 */}
      {forceConfirm && (
        <ConfirmDialog
          title="强制覆盖同账号互斥限制"
          confirmText="确认强制保存"
          danger
          busy={submitting}
          onCancel={() => {
            if (!submitting) setForceConfirm(null)
          }}
          onConfirm={() => void submitWithForce(true)}
        >
          <p className="confirm-dialog__lead">
            当前排班与同账号互斥规则冲突，确定以<strong>管理员身份强制覆盖</strong>并保存吗？
          </p>
          <ul className="confirm-dialog__list">
            {forceConfirm.map((message) => (
              <li key={message}>{message}</li>
            ))}
            <li>强制覆盖会同时写入审计日志（动作：管理员强制覆盖互斥限制），可在管理后台审计日志中查询；</li>
            <li>该场次也会标注「管理员调整」。</li>
          </ul>
          <p className="confirm-dialog__hint">建议仅在确认群友实际能协调好的情况下使用强制覆盖。</p>
        </ConfirmDialog>
      )}
    </>
  )
}
