import { useState, type FormEvent } from 'react'
import type { AccountInput, Jx3Account } from '../../types/models'
import { Modal } from '../common/Modal'

interface AccountFormModalProps {
  mode: 'create' | 'edit'
  account?: Jx3Account
  /** 同一用户名下已有的其他账号名称（编辑时不含自己），用于前端重名校验 */
  existingNames: string[]
  /** 管理员编辑他人账号时提示所属用户 */
  ownerHint?: string
  onClose: () => void
  onSubmit: (input: AccountInput) => Promise<void>
}

/**
 * 新增 / 重命名剑网三账号弹窗（V2.1 阶段 2）：
 * 账号名称 / 备注完全自定义，不需要与真实剑三账号一致，仅用于内部逻辑分组与「同账号互斥」；
 * 不会展示在公开排班卡片上。
 */
export function AccountFormModal({
  mode,
  account,
  existingNames,
  ownerHint,
  onClose,
  onSubmit,
}: AccountFormModalProps) {
  const isEdit = mode === 'edit'
  const [name, setName] = useState(account?.name ?? '')
  const [note, setNote] = useState(account?.note ?? '')
  const [errorMessage, setErrorMessage] = useState('')
  const [submitting, setSubmitting] = useState(false)

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    const trimmed = name.trim()
    if (!trimmed) {
      setErrorMessage('请填写剑网三账号名称（可自定义，如「大号」「小号」）')
      return
    }
    if (Array.from(trimmed).length > 30) {
      setErrorMessage('剑网三账号名称最多 30 个字')
      return
    }
    if (existingNames.includes(trimmed)) {
      setErrorMessage(`已经有一个名为「${trimmed}」的剑网三账号了，换个名称吧`)
      return
    }
    setErrorMessage('')
    setSubmitting(true)
    try {
      await onSubmit({ name: trimmed, note })
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : '保存剑网三账号失败，请稍后重试')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <Modal
      title={isEdit ? '重命名剑网三账号' : '新建剑网三账号'}
      subtitle={
        isEdit
          ? `修改账号名称 / 备注${ownerHint ? `（所属用户：${ownerHint}）` : ''}；不会影响历史排班的角色与心法显示`
          : '账号名称 / 备注可自定义，仅用于内部分组与同账号互斥校验，不会显示在公开排班卡片上'
      }
      onClose={() => {
        if (!submitting) onClose()
      }}
      width={520}
      footer={
        <>
          <button type="button" className="btn btn--ghost" onClick={onClose} disabled={submitting}>
            取消
          </button>
          <button type="submit" form="account-form" className="btn btn--primary" disabled={submitting}>
            {submitting ? '正在保存…' : isEdit ? '保存修改' : '创建账号'}
          </button>
        </>
      }
    >
      <form id="account-form" className="session-form" onSubmit={handleSubmit} noValidate>
        <label className="form-field" htmlFor="account-name">
          <span className="form-field__label">剑网三账号名称（必填 · 同一用户下不重名）</span>
          <input
            id="account-name"
            type="text"
            value={name}
            maxLength={30}
            placeholder="例如：大号 / 小号 / 固定队账号"
            onChange={(event) => {
              setErrorMessage('')
              setName(event.target.value)
            }}
          />
          <span className="form-hint">同一个剑网三账号下的多个角色不能同时进同一队，也不能同时参加同一时间段的两场约战。</span>
        </label>

        <label className="form-field" htmlFor="account-note">
          <span className="form-field__label">备注（选填）</span>
          <input
            id="account-note"
            type="text"
            value={note}
            maxLength={100}
            placeholder="例如：点卡账号 / 主要玩奶"
            onChange={(event) => setNote(event.target.value)}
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
