import { useState, type FormEvent } from 'react'
import { COLOR_PALETTE, isValidHexColor } from '../../lib/colorPalette'
import { cx, darkenColor } from '../../lib/displayUtils'
import { SKILL_ROLE_TAGS, getSectOptions, roleTagClass } from '../../lib/skillCatalog'
import type { RoleTag, Skill, SkillInput } from '../../types/models'
import { Modal } from '../common/Modal'

interface SkillFormModalProps {
  mode: 'create' | 'edit'
  /** 编辑时传入被编辑的心法 */
  skill?: Skill
  /** 图鉴里已有的心法名称（编辑时不含自己），用于前端重名校验 */
  existingNames: string[]
  /** 图鉴里已有的门派（含自定义门派），与标准 20 个门派 / 流派合并成下拉选项 */
  existingSects: string[]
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
 * 新增 / 编辑心法弹窗（V2.1 阶段 1）。
 * 字段：名称、图标文字、颜色、所属门派 / 流派（必选，标准 20 个 + 自定义）、定位标签（输出 / 奶 / T，必选）、说明。
 */
export function SkillFormModal({ mode, skill, existingNames, existingSects, onClose, onSubmit }: SkillFormModalProps) {
  const isEdit = mode === 'edit'

  const [name, setName] = useState(skill?.name ?? '')
  const [iconText, setIconText] = useState(skill?.icon_text ?? '')
  const [color, setColor] = useState(skill?.color || DEFAULT_SKILL_COLOR)
  const [sect, setSect] = useState(skill?.sect || skill?.category || '')
  const [roleTag, setRoleTag] = useState<RoleTag>(skill?.role_tag ?? '输出')
  const [description, setDescription] = useState(skill?.description ?? '')
  const [errorMessage, setErrorMessage] = useState('')
  const [submitting, setSubmitting] = useState(false)

  const sectOptions = getSectOptions(existingSects)

  function handleColorInput(value: string) {
    if (isValidHexColor(value)) setColor(value.toUpperCase())
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()

    const trimmedName = name.trim()
    const trimmedIcon = iconText.trim()
    const trimmedSect = sect.trim()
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
    if (!trimmedSect) {
      setErrorMessage('请选择所属门派 / 流派')
      return
    }
    if (!SKILL_ROLE_TAGS.includes(roleTag)) {
      setErrorMessage('请选择定位标签（输出 / 奶 / T）')
      return
    }

    setErrorMessage('')
    setSubmitting(true)
    try {
      await onSubmit({
        name: trimmedName,
        iconText: trimmedIcon,
        color: color.toUpperCase(),
        sect: trimmedSect,
        roleTag,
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
      subtitle={isEdit ? `修改「${skill?.name ?? ''}」的显示信息，图鉴与选择器会同步更新` : '新增后会出现在心法图鉴、按门派分组的选择器与排班心法中'}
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
            {submitting ? '正在保存…' : isEdit ? '保存修改' : '新增心法'}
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
            <span>
              {sect.trim() || '所属门派'} · <span className={cx('role-tag', roleTagClass(roleTag))}>{roleTag}</span>
            </span>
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

        <div className="form-row form-row--even">
          <label className="form-field" htmlFor="skill-sect">
            <span className="form-field__label">所属门派 / 流派（必选）</span>
            <select
              id="skill-sect"
              value={sect}
              onChange={(event) => {
                setErrorMessage('')
                setSect(event.target.value)
              }}
            >
              <option value="">请选择门派 / 流派</option>
              {sectOptions.map((item) => (
                <option key={item} value={item}>
                  {item}
                  {item === '无相楼' ? '（流派）' : ''}
                </option>
              ))}
            </select>
          </label>
          <div className="form-field">
            <span className="form-field__label">定位标签（必选）</span>
            <div className="role-tag-picker" role="group" aria-label="选择定位标签">
              {SKILL_ROLE_TAGS.map((tag) => {
                const active = roleTag === tag
                return (
                  <button
                    key={tag}
                    type="button"
                    className={cx('role-tag-option', roleTagClass(tag), active && 'is-active')}
                    aria-pressed={active}
                    onClick={() => setRoleTag(tag)}
                  >
                    {tag}
                  </button>
                )
              })}
            </div>
          </div>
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
