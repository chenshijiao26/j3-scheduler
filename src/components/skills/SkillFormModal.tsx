import { useState, type FormEvent } from 'react'
import { COLOR_PALETTE, isValidHexColor } from '../../lib/colorPalette'
import { cx, darkenColor } from '../../lib/displayUtils'
import type { Skill, SkillInput } from '../../types/models'
import { Modal } from '../common/Modal'

interface SkillFormModalProps {
  mode: 'create' | 'edit'
  /** 编辑时传入被编辑的心法 */
  skill?: Skill
  /** 图鉴里已有的心法名称（编辑时不含自己），用于前端重名校验 */
  existingNames: string[]
  /** 现有门派列表，用作「所属门派」输入框的候选 */
  categories: string[]
  onClose: () => void
  onSubmit: (input: SkillInput) => Promise<void>
}

const DEFAULT_SKILL_COLOR = COLOR_PALETTE[0]

/** input[type=color] 只接受 6 位十六进制，这里把 3 位写法展开、非法值回退为默认色 */
function toSixDigitHex(color: string, fallback = DEFAULT_SKILL_COLOR): string {
  const value = color.trim()
  if (/^#[0-9a-fA-F]{6}$/.test(value)) return value
  if (/^#[0-9a-fA-F]{3}$/.test(value)) {
    const [r, g, b] = value.slice(1).split('')
    return `#${r}${r}${g}${g}${b}${b}`
  }
  return fallback
}

/**
 * 新增 / 编辑心法弹窗。
 * 对应需求：心法图鉴支持新增和编辑心法 —— 名称、图标文字、颜色标识、所属门派、一句话说明。
 */
export function SkillFormModal({ mode, skill, existingNames, categories, onClose, onSubmit }: SkillFormModalProps) {
  const isEdit = mode === 'edit'

  const [name, setName] = useState(skill?.name ?? '')
  const [iconText, setIconText] = useState(skill?.icon_text ?? '')
  const [color, setColor] = useState(skill?.color || DEFAULT_SKILL_COLOR)
  const [category, setCategory] = useState(skill?.category ?? '')
  const [description, setDescription] = useState(skill?.description ?? '')
  const [errorMessage, setErrorMessage] = useState('')
  const [submitting, setSubmitting] = useState(false)

  function handleColorInput(value: string) {
    if (isValidHexColor(value)) setColor(value.toUpperCase())
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()

    const trimmedName = name.trim()
    const trimmedIcon = iconText.trim()
    if (!trimmedName) {
      setErrorMessage('请填写心法名称')
      return
    }
    if (existingNames.some((item) => item === trimmedName)) {
      setErrorMessage(`图鉴里已经有「${trimmedName}」了，换个名称或直接编辑那个心法`)
      return
    }
    if (!trimmedIcon) {
      setErrorMessage('请填写图标文字（1~2 个字，例如「离经」）')
      return
    }
    if (Array.from(trimmedIcon).length > 2) {
      setErrorMessage('图标文字最多 2 个字，图标里放不下更多啦')
      return
    }
    if (!isValidHexColor(color)) {
      setErrorMessage('心法颜色格式不正确，请从色板里重新选择')
      return
    }

    setErrorMessage('')
    setSubmitting(true)
    try {
      await onSubmit({
        name: trimmedName,
        iconText: trimmedIcon,
        color: color.toUpperCase(),
        category,
        description,
      })
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : '保存心法失败，请稍后重试')
    } finally {
      setSubmitting(false)
    }
  }

  // 实时预览：图标文字缺省时取名称前两个字，和日程页席位图标的显示规则一致
  const previewIcon = Array.from(iconText.trim() || name.trim()).slice(0, 2).join('') || '诀'

  return (
    <Modal
      title={isEdit ? '编辑心法' : '新增心法'}
      subtitle={isEdit ? `修改「${skill?.name ?? ''}」的显示信息，日程页与名册会同步更新` : '新增后会出现在心法图鉴、擅长心法选择与排班心法下拉里'}
      onClose={() => {
        if (!submitting) onClose()
      }}
      width={600}
      footer={
        <>
          <button type="button" className="btn btn--ghost" onClick={onClose} disabled={submitting}>
            取消
          </button>
          <button type="submit" form="skill-form" className="btn btn--primary" disabled={submitting}>
            {submitting ? '正在保存到云端…' : isEdit ? '保存修改' : '新增心法'}
          </button>
        </>
      }
    >
      <form id="skill-form" className="session-form" onSubmit={handleSubmit} noValidate>
        <div className="skill-form__preview" aria-hidden="true">
          <span
            className="skill-form__preview-badge"
            style={{ background: `linear-gradient(140deg, ${color}, ${darkenColor(color)})` }}
          >
            {previewIcon}
          </span>
          <span className="skill-form__preview-text">
            <strong>{name.trim() || '心法名称预览'}</strong>
            <span>{category.trim() || '所属门派'}</span>
          </span>
          <span className="skill-form__preview-tip">实时预览</span>
        </div>

        <div className="form-row form-row--even">
          <label className="form-field" htmlFor="skill-name">
            <span className="form-field__label">心法名称（必填·不可重名）</span>
            <input
              id="skill-name"
              type="text"
              value={name}
              maxLength={12}
              placeholder="例如：离经易道"
              onChange={(event) => {
                setErrorMessage('')
                setName(event.target.value)
              }}
            />
          </label>
          <label className="form-field" htmlFor="skill-icon">
            <span className="form-field__label">图标文字（1~2 个字）</span>
            <input
              id="skill-icon"
              type="text"
              value={iconText}
              maxLength={2}
              placeholder="例如：离经"
              onChange={(event) => {
                setErrorMessage('')
                setIconText(event.target.value)
              }}
            />
          </label>
        </div>

        <div className="form-field">
          <span className="form-field__label">颜色标识</span>
          <div className="color-picker">
            <span
              className="color-picker__preview"
              style={{ background: `linear-gradient(140deg, ${color}, ${darkenColor(color)})` }}
              aria-hidden="true"
            >
              {previewIcon}
            </span>
            <div className="color-picker__swatches" role="group" aria-label="选择心法颜色">
              {COLOR_PALETTE.map((paletteColor) => {
                const active = color.toUpperCase() === paletteColor
                return (
                  <button
                    key={paletteColor}
                    type="button"
                    className={cx('color-swatch', active && 'is-active')}
                    style={{ background: paletteColor }}
                    aria-label={`心法颜色 ${paletteColor}`}
                    aria-pressed={active}
                    onClick={() => setColor(paletteColor)}
                  >
                    {active && <span aria-hidden="true">✓</span>}
                  </button>
                )
              })}
              <label className="color-swatch color-swatch--custom" title="自定义颜色">
                <input
                  type="color"
                  value={toSixDigitHex(color)}
                  aria-label="自定义心法颜色"
                  onChange={(event) => handleColorInput(event.target.value)}
                />
              </label>
            </div>
          </div>
        </div>

        <label className="form-field" htmlFor="skill-category">
          <span className="form-field__label">所属门派（选填）</span>
          <input
            id="skill-category"
            type="text"
            list="skill-category-options"
            value={category}
            maxLength={10}
            placeholder="例如：万花"
            onChange={(event) => setCategory(event.target.value)}
          />
          <datalist id="skill-category-options">
            {categories.map((item) => (
              <option key={item} value={item} />
            ))}
          </datalist>
        </label>

        <label className="form-field" htmlFor="skill-description">
          <span className="form-field__label">一句话说明（选填）</span>
          <textarea
            id="skill-description"
            value={description}
            rows={2}
            maxLength={60}
            placeholder="例如：万花治疗心法，擅长奶量与驱散"
            onChange={(event) => setDescription(event.target.value)}
          />
        </label>

        {errorMessage && (
          <p className="form-hint form-hint--error" role="alert">
            {errorMessage}
          </p>
        )}
      </form>
    </Modal>
  )
}
