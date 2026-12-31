import { useState } from 'react'
import { Modal } from '../common/Modal'

interface ChangePasswordModalProps {
  /** 管理员重置密码或首次登录后强制修改时不允许关闭 */
  mandatory: boolean
  onClose: () => void
  onChangePassword: (oldPassword: string, newPassword: string) => Promise<unknown>
}

/** 修改自己的登录密码 */
export function ChangePasswordModal({ mandatory, onClose, onChangePassword }: ChangePasswordModalProps) {
  const [oldPassword, setOldPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault()
    setError('')
    if (!oldPassword || !newPassword) {
      setError('请填写原密码和新密码')
      return
    }
    if (newPassword.length < 6) {
      setError('新密码至少需要 6 位')
      return
    }
    if (newPassword !== confirmPassword) {
      setError('两次输入的新密码不一致')
      return
    }
    if (newPassword === oldPassword) {
      setError('新密码不能与原密码相同')
      return
    }
    setBusy(true)
    try {
      await onChangePassword(oldPassword, newPassword)
      onClose()
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : '修改密码失败，请稍后重试')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal
      title={mandatory ? '请先修改初始密码' : '修改密码'}
      subtitle={
        mandatory
          ? '当前密码为管理员初始化的默认密码，为保障账号安全，请先修改为自己的密码再继续使用。'
          : '修改后请使用新密码登录，其他已登录会话不受影响。'
      }
      onClose={mandatory ? () => undefined : onClose}
      hideClose={mandatory}
      width={440}
    >
      <form onSubmit={handleSubmit} className="auth-form">
        <div className="form-field">
          <label className="form-field__label" htmlFor="pwd-old">原密码</label>
          <input
            id="pwd-old"
            type="password"
            autoComplete="current-password"
            value={oldPassword}
            disabled={busy}
            onChange={(event) => setOldPassword(event.target.value)}
          />
        </div>
        <div className="form-field">
          <label className="form-field__label" htmlFor="pwd-new">新密码（至少 6 位）</label>
          <input
            id="pwd-new"
            type="password"
            autoComplete="new-password"
            value={newPassword}
            disabled={busy}
            onChange={(event) => setNewPassword(event.target.value)}
          />
        </div>
        <div className="form-field">
          <label className="form-field__label" htmlFor="pwd-confirm">确认新密码</label>
          <input
            id="pwd-confirm"
            type="password"
            autoComplete="new-password"
            value={confirmPassword}
            disabled={busy}
            onChange={(event) => setConfirmPassword(event.target.value)}
          />
        </div>
        {error && (
          <p className="form-hint form-hint--error" role="alert">
            {error}
          </p>
        )}
        <div className="modal__footer modal__footer--inline">
          {!mandatory && (
            <button type="button" className="btn btn--ghost" onClick={onClose} disabled={busy}>
              取消
            </button>
          )}
          <button type="submit" className="btn btn--primary" disabled={busy}>
            {busy ? '保存中…' : '保存新密码'}
          </button>
        </div>
      </form>
    </Modal>
  )
}
