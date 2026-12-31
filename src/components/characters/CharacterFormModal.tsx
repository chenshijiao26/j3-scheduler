import { useMemo, useState, type FormEvent } from 'react'
import { COLOR_PALETTE, isValidHexColor } from '../../lib/colorPalette'
import { cx, darkenColor, getInitial } from '../../lib/displayUtils'
import { JX3_SERVER_PRESETS, validateServerName } from '../../lib/serverName'
import type { Character, CharacterInput, Jx3Account, Skill } from '../../types/models'
import { Modal } from '../common/Modal'
import { SkillPicker } from '../skills/SkillPicker'

interface CharacterFormModalProps {
  mode: 'create' | 'edit'
  /** 编辑时传入被编辑的角色 */
  character?: Character
  /** 创建时可选的剑网三账号（当前用户名下的账号）；编辑时用于展示所属账号名称 */
  accounts: Jx3Account[]
  /** 创建时默认选中的账号 id */
  initialAccountId?: number | null
  /** 全部角色：用于校验同一账号下角色昵称不重复 */
  characters: Character[]
  skills: Skill[]
  /** 管理员编辑他人角色时提示所属用户 */
  ownerHint?: string
  onClose: () => void
  onSubmit: (input: CharacterInput) => Promise<void>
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
 * 新增 / 编辑角色弹窗（V2.1 阶段 2）：
 * 字段：所属剑网三账号（创建时可选自己的账号，编辑时不可更改）、角色昵称、区服（常见区服下拉 + 自定义）、
 * 单个心法（一角色一心法，从 32 心法里按门派分组搜索选择）、头像底色。
 * 修改区服 / 心法只影响之后的排班；历史场次保留当时的心法与角色快照。
 */
export function CharacterFormModal({
  mode,
  character,
  accounts,
  initialAccountId,
  characters,
  skills,
  ownerHint,
  onClose,
  onSubmit,
}: CharacterFormModalProps) {
  const isEdit = mode === 'edit'
  const defaultAccountId = character?.jx3_account_id ?? initialAccountId ?? accounts[0]?.id ?? null
  const [accountId, setAccountId] = useState<number | null>(defaultAccountId)
  const [nickname, setNickname] = useState(character?.nickname ?? '')
  const [serverName, setServerName] = useState(character?.server_name ?? '')
  const [skillId, setSkillId] = useState<number | null>(character?.skill_id ?? null)
  const [avatarColor, setAvatarColor] = useState(character?.avatar_color || DEFAULT_AVATAR_COLOR)
  const [errorMessage, setErrorMessage] = useState('')
  const [submitting, setSubmitting] = useState(false)

  const selectedAccount = useMemo(
    () =>
      isEdit && character
        ? { id: character.jx3_account_id, name: character.account_name, owner_username: character.owner_username }
        : accounts.find((account) => account.id === accountId) ?? null,
    [isEdit, character, accounts, accountId],
  )

  const siblingNicknames = useMemo(() => {
    const targetAccountId = isEdit ? character?.jx3_account_id ?? accountId : accountId
    return characters
      .filter((item) => item.jx3_account_id === targetAccountId && item.id !== character?.id)
      .map((item) => item.nickname)
  }, [characters, accountId, character, isEdit])

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    const trimmedNickname = nickname.trim()
    if (!isEdit && accountId == null) {
      setErrorMessage('请先在「我的账号/角色」新建一个剑网三账号，再把角色放进去')
      return
    }
    if (!trimmedNickname) {
      setErrorMessage('请填写角色昵称')
      return
    }
    if (siblingNicknames.includes(trimmedNickname)) {
      setErrorMessage(`这个剑网三账号下已有名为「${trimmedNickname}」的角色，换个昵称或直接编辑它`)
      return
    }
    const serverError = validateServerName(serverName)
    if (serverError) {
      setErrorMessage(serverError)
      return
    }
    if (skillId == null) {
      setErrorMessage('请为该角色选择 1 个心法（一角色一心法）')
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
        jx3AccountId: isEdit ? character?.jx3_account_id ?? accountId : accountId,
        nickname: trimmedNickname,
        serverName: serverName.trim(),
        skillId,
        avatarColor: avatarColor.toUpperCase(),
      })
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : '保存角色失败，请稍后重试')
    } finally {
      setSubmitting(false)
    }
  }

  const previewInitial = getInitial(nickname || character?.nickname || '角')

  return (
    <Modal
      title={isEdit ? '编辑角色' : '新增角色'}
      subtitle={
        isEdit
          ? `修改「${character?.nickname ?? ''}」的昵称 / 区服 / 心法${ownerHint ? `（所属用户：${ownerHint}）` : ''}；历史场次保留当时的心法快照`
          : '角色属于某个剑网三账号，默认一角色一心法（同一角色要切心法可在同一账号下再建一个角色）'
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
          <button type="submit" form="character-form" className="btn btn--primary" disabled={submitting}>
            {submitting ? '正在保存…' : isEdit ? '保存修改' : '新增角色'}
          </button>
        </>
      }
    >
      <form id="character-form" className="session-form" onSubmit={handleSubmit} noValidate>
        <label className="form-field" htmlFor="character-account">
          <span className="form-field__label">所属剑网三账号（决定同账号互斥范围）</span>
          {isEdit ? (
            <input
              id="character-account"
              type="text"
              value={`${selectedAccount?.name ?? ''}${ownerHint ? `（用户 ${ownerHint}）` : ''}`}
              disabled
            />
          ) : accounts.length === 0 ? (
            <p className="form-hint form-hint--error">你还没有剑网三账号，请先在「我的账号/角色」新建账号后再添加角色。</p>
          ) : (
            <select
              id="character-account"
              value={accountId ?? ''}
              disabled={submitting}
              onChange={(event) => {
                setErrorMessage('')
                setAccountId(event.target.value ? Number(event.target.value) : null)
              }}
            >
              {accounts.map((account) => (
                <option key={account.id} value={account.id}>
                  {account.name}
                  {account.note ? `（${account.note}）` : ''}
                </option>
              ))}
            </select>
          )}
          {isEdit && (
            <span className="form-hint">所属剑网三账号创建后不可更改（避免历史排班的账号归属被改写）；需要换账号可新建角色后停用旧角色。</span>
          )}
        </label>

        <div className="form-row">
          <label className="form-field" htmlFor="character-nickname">
            <span className="form-field__label">角色昵称（必填 · 同账号不重名）</span>
            <input
              id="character-nickname"
              type="text"
              value={nickname}
              maxLength={24}
              placeholder="例如：青衫酌酒"
              onChange={(event) => {
                setErrorMessage('')
                setNickname(event.target.value)
              }}
            />
          </label>
          <label className="form-field" htmlFor="character-server">
            <span className="form-field__label">区服（必填 · 填具体区服名，下拉可选也可自定义）</span>
            <input
              id="character-server"
              type="text"
              list="jx3-server-options"
              value={serverName}
              maxLength={12}
              placeholder="例如：梦江南"
              onChange={(event) => {
                setErrorMessage('')
                setServerName(event.target.value)
              }}
            />
            <datalist id="jx3-server-options">
              {JX3_SERVER_PRESETS.map((server) => (
                <option key={server} value={server} />
              ))}
            </datalist>
            <span className="form-hint">请填写「梦江南、唯我独尊、飞龙在天」这类区服名，不要填「电信区 / 双线区」等大区。</span>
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
                  onChange={(event) => {
                    if (isValidHexColor(event.target.value)) setAvatarColor(event.target.value.toUpperCase())
                  }}
                />
              </label>
            </div>
          </div>
        </div>

        <div className="form-field">
          <span className="form-field__label">
            角色心法（一角色一心法，按门派分组可搜索；{skillId != null ? '已选 1 个' : '请选择 1 个'}）
          </span>
          <SkillPicker
            skills={skills}
            selectedIds={skillId != null ? [skillId] : []}
            onToggle={(nextSkillId) => {
              setErrorMessage('')
              setSkillId(nextSkillId)
            }}
            disabled={submitting}
            label="选择角色心法"
          />
          {skills.length === 0 && (
            <p className="form-hint">心法图鉴里还没有心法，可先到「心法图鉴」新增心法后再来创建角色。</p>
          )}
          <p className="form-hint form-hint--info">
            {isEdit
              ? '修改心法只影响之后的新排班；历史场次席位保留当时上阵的心法快照。'
              : '排班与报名时席位自动使用该角色的心法；同账号互斥按「剑网三账号」维度生效（同一场 / 同一时间段只能上一个角色）。'}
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
