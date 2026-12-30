import { useState, type FormEvent } from 'react'
import { COLOR_PALETTE, isValidHexColor } from '../../lib/colorPalette'
import { cx, darkenColor, getInitial } from '../../lib/displayUtils'
import type { Skill, Teammate, TeammateInput } from '../../types/models'
import { Modal } from '../common/Modal'

interface TeammateFormModalProps {
  mode: 'create' | 'edit'
  /** 编辑时传入被编辑的队友 */
  teammate?: Teammate
  /** 编辑时该队友当前擅长的若干心法 */
  initialSkillIds?: number[]
  skills: Skill[]
  /** 名册里已有的昵称（编辑时不含自己），用于前端重名校验 */
  existingNicknames: string[]
  onClose: () => void
  onSubmit: (input: TeammateInput) => Promise<void>
}

const DEFAULT_AVATAR_COLOR = COLOR_PALETTE[0]

/** input[type=color] 只接受 6 位十六进制，这里把 3 位写法展开、非法值回退为默认色 */
function toSixDigitHex(color: string, fallback = DEFAULT_AVATAR_COLOR): string {
  const value = color.trim()
  if (/^#[0-9a-fA-F]{6}$/.test(value)) return value
  if (/^#[0-9a-fA-F]{3}$/.test(value)) {
    const [r, g, b] = value.slice(1).split('')
    return `#${r}${r}${g}${g}${b}${b}`
  }
  return fallback
}

/**
 * 新增 / 编辑队友弹窗。
 * 对应需求：队友名册支持增删改 —— 这里填写昵称、关联角色、头像底色与擅长心法（多选）。
 */
export function TeammateFormModal({
  mode,
  teammate,
  initialSkillIds = [],
  skills,
  existingNicknames,
  onClose,
  onSubmit,
}: TeammateFormModalProps) {
  const isEdit = mode === 'edit'

  const [nickname, setNickname] = useState(teammate?.nickname ?? '')
  const [roleName, setRoleName] = useState(teammate?.role_name ?? '')
  const [avatarColor, setAvatarColor] = useState(teammate?.avatar_color || DEFAULT_AVATAR_COLOR)
  const [selectedSkillIds, setSelectedSkillIds] = useState<number[]>(initialSkillIds)
  const [errorMessage, setErrorMessage] = useState('')
  const [submitting, setSubmitting] = useState(false)

  function toggleSkill(skillId: number) {
    setErrorMessage('')
    setSelectedSkillIds((previous) =>
      previous.includes(skillId) ? previous.filter((id) => id !== skillId) : [...previous, skillId],
    )
  }

  function handleColorInput(value: string) {
    // 取色器返回合法 6 位色值；自定义色板按钮则直接使用预置色
    if (isValidHexColor(value)) setAvatarColor(value.toUpperCase())
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()

    const trimmedNickname = nickname.trim()
    if (!trimmedNickname) {
      setErrorMessage('请填写队友昵称')
      return
    }
    if (existingNicknames.some((name) => name === trimmedNickname)) {
      setErrorMessage(`名册里已经有「${trimmedNickname}」了，换个昵称或直接编辑那位队友`)
      return
    }
    if (!isValidHexColor(avatarColor)) {
      setErrorMessage('头像底色格式不正确，请从色板里重新选择')
      return
    }

    setErrorMessage('')
    setSubmitting(true)
    try {
      await onSubmit({
        nickname: trimmedNickname,
        roleName,
        avatarColor: avatarColor.toUpperCase(),
        skillIds: selectedSkillIds,
      })
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : '保存队友失败，请稍后重试')
    } finally {
      setSubmitting(false)
    }
  }

  const previewInitial = getInitial(nickname || teammate?.nickname || '友')

  return (
    <Modal
      title={isEdit ? '编辑队友' : '新增队友'}
      subtitle={isEdit ? `修改「${teammate?.nickname ?? ''}」的资料与擅长心法` : '保存后会同步到所有群友的队友名册'}
      onClose={() => {
        if (!submitting) onClose()
      }}
      width={600}
      footer={
        <>
          <button type="button" className="btn btn--ghost" onClick={onClose} disabled={submitting}>
            取消
          </button>
          <button type="submit" form="teammate-form" className="btn btn--primary" disabled={submitting}>
            {submitting ? '正在保存到云端…' : isEdit ? '保存修改' : '新增队友'}
          </button>
        </>
      }
    >
      <form id="teammate-form" className="session-form" onSubmit={handleSubmit} noValidate>
        <div className="form-row">
          <label className="form-field" htmlFor="teammate-nickname">
            <span className="form-field__label">群友昵称（必填·不可重名）</span>
            <input
              id="teammate-nickname"
              type="text"
              value={nickname}
              maxLength={20}
              placeholder="例如：青衫酌酒"
              onChange={(event) => {
                setErrorMessage('')
                setNickname(event.target.value)
              }}
            />
          </label>
          <label className="form-field" htmlFor="teammate-role">
            <span className="form-field__label">关联角色（选填）</span>
            <input
              id="teammate-role"
              type="text"
              value={roleName}
              maxLength={30}
              placeholder="例如：蝶恋花·青衫客"
              onChange={(event) => setRoleName(event.target.value)}
            />
          </label>
        </div>

        <div className="form-field">
          <span className="form-field__label">头像底色</span>
          <div className="color-picker">
            <span
              className="color-picker__preview"
              style={{ background: `linear-gradient(140deg, ${avatarColor}, ${darkenColor(avatarColor)})` }}
              aria-hidden="true"
            >
              {previewInitial}
            </span>
            <div className="color-picker__swatches" role="group" aria-label="选择头像底色">
              {COLOR_PALETTE.map((color) => {
                const active = avatarColor.toUpperCase() === color
                return (
                  <button
                    key={color}
                    type="button"
                    className={cx('color-swatch', active && 'is-active')}
                    style={{ background: color }}
                    aria-label={`头像底色 ${color}`}
                    aria-pressed={active}
                    onClick={() => setAvatarColor(color)}
                  >
                    {active && <span aria-hidden="true">✓</span>}
                  </button>
                )
              })}
              <label className="color-swatch color-swatch--custom" title="自定义颜色">
                <input
                  type="color"
                  value={toSixDigitHex(avatarColor)}
                  aria-label="自定义头像底色"
                  onChange={(event) => handleColorInput(event.target.value)}
                />
              </label>
            </div>
          </div>
        </div>

        <div className="form-field">
          <span className="form-field__label">擅长心法（可多选，已选 {selectedSkillIds.length} 个）</span>
          <div className="skill-picker">
            {skills.map((skill) => {
              const active = selectedSkillIds.includes(skill.id)
              return (
                <button
                  key={skill.id}
                  type="button"
                  className={cx('skill-option', active && 'is-active')}
                  aria-pressed={active}
                  onClick={() => toggleSkill(skill.id)}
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
            {skills.length === 0 && (
              <p className="form-hint">心法图鉴里还没有心法，可先到「心法图鉴」新增心法后再来标注。</p>
            )}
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
