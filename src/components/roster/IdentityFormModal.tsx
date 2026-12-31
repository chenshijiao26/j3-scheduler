import { useState, type FormEvent } from 'react'
import { COLOR_PALETTE, isValidHexColor } from '../../lib/colorPalette'
import { cx, darkenColor, getInitial } from '../../lib/displayUtils'
import type { GameIdentity, IdentityInput, Skill } from '../../types/models'
import { Modal } from '../common/Modal'

interface IdentityFormModalProps {
  mode: 'create' | 'edit'
  /** 编辑时传入被编辑的身份 */
  identity?: GameIdentity
  /** 编辑时该身份当前拥有的心法 id */
  initialSkillIds?: number[]
  skills: Skill[]
  /** 同一账号下已有的其他身份昵称（编辑时不含自己），用于前端重名校验 */
  existingNicknames: string[]
  /** 编辑他人身份时，提示正在为哪个账号编辑（管理员场景） */
  ownerHint?: string
  onClose: () => void
  onSubmit: (input: IdentityInput) => Promise<void>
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
 * 新增 / 编辑游戏身份弹窗。
 * 字段：身份昵称 / 角色名（同一账号下唯一）、可选绑定的剑三账号与区服角色、头像底色、
 * 该身份拥有的心法（多选，至少 1 个；席位只能从这些心法里选）。
 */
export function IdentityFormModal({
  mode,
  identity,
  initialSkillIds = [],
  skills,
  existingNicknames,
  ownerHint,
  onClose,
  onSubmit,
}: IdentityFormModalProps) {
  const isEdit = mode === 'edit'

  const [nickname, setNickname] = useState(identity?.nickname ?? '')
  const [serverName, setServerName] = useState(identity?.server_name ?? '')
  const [gameAccount, setGameAccount] = useState(identity?.game_account ?? '')
  const [avatarColor, setAvatarColor] = useState(identity?.avatar_color || DEFAULT_AVATAR_COLOR)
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
    if (isValidHexColor(value)) setAvatarColor(value.toUpperCase())
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()

    const trimmedNickname = nickname.trim()
    if (!trimmedNickname) {
      setErrorMessage('请填写身份昵称 / 角色名')
      return
    }
    if (existingNicknames.some((name) => name === trimmedNickname)) {
      setErrorMessage(`当前账号下已有「${trimmedNickname}」这个身份，换个名字或直接编辑它`)
      return
    }
    if (!isValidHexColor(avatarColor)) {
      setErrorMessage('头像底色格式不正确，请从色板里重新选择')
      return
    }
    if (selectedSkillIds.length === 0) {
      setErrorMessage('请至少选择一个该身份拥有的心法，之后报名/排班时才能绑定心法')
      return
    }

    setErrorMessage('')
    setSubmitting(true)
    try {
      await onSubmit({
        nickname: trimmedNickname,
        gameAccount,
        serverName,
        avatarColor: avatarColor.toUpperCase(),
        skillIds: selectedSkillIds,
      })
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : '保存身份失败，请稍后重试')
    } finally {
      setSubmitting(false)
    }
  }

  const previewInitial = getInitial(nickname || identity?.nickname || '身')

  return (
    <Modal
      title={isEdit ? '编辑游戏身份' : '新增游戏身份'}
      subtitle={
        isEdit
          ? `修改「${identity?.nickname ?? ''}」的绑定信息与心法${ownerHint ? `（所属账号：${ownerHint}）` : ''}`
          : '同一个账号可以拥有多个游戏身份，创建后可在排班与报名时选择使用'
      }
      onClose={() => {
        if (!submitting) onClose()
      }}
      width={600}
      footer={
        <>
          <button type="button" className="btn btn--ghost" onClick={onClose} disabled={submitting}>
            取消
          </button>
          <button type="submit" form="identity-form" className="btn btn--primary" disabled={submitting}>
            {submitting ? '正在保存…' : isEdit ? '保存修改' : '新增身份'}
          </button>
        </>
      }
    >
      <form id="identity-form" className="session-form" onSubmit={handleSubmit} noValidate>
        <div className="form-row">
          <label className="form-field" htmlFor="identity-nickname">
            <span className="form-field__label">身份昵称 / 角色名（必填·同账号不重名）</span>
            <input
              id="identity-nickname"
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
          <label className="form-field" htmlFor="identity-server">
            <span className="form-field__label">区服 / 角色信息（选填，可不绑定）</span>
            <input
              id="identity-server"
              type="text"
              value={serverName}
              maxLength={30}
              placeholder="例如：蝶恋花·青衫客"
              onChange={(event) => setServerName(event.target.value)}
            />
          </label>
        </div>

        <label className="form-field" htmlFor="identity-account">
          <span className="form-field__label">剑三账号（选填，可不绑定；同一账号不同心法不能同时组队）</span>
          <input
            id="identity-account"
            type="text"
            value={gameAccount}
            maxLength={40}
            placeholder="例如：138****8000 或账号备注"
            onChange={(event) => setGameAccount(event.target.value)}
          />
        </label>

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
          <span className="form-field__label">
            该身份拥有的心法（可多选，至少 1 个；已选 {selectedSkillIds.length} 个）
          </span>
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
              <p className="form-hint">心法图鉴里还没有心法，可先到「心法图鉴」新增心法后再来绑定。</p>
            )}
          </div>
          <p className="form-hint form-hint--info">
            排班与报名时，席位只能绑定「该身份 + 它拥有的一个心法」；同一身份在一场约战里只能出现一次。
          </p>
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
