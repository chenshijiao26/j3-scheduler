import type { ReactNode } from 'react'
import { Modal } from './Modal'

interface ConfirmDialogProps {
  title: string
  /** 确认说明（可以放多段文字或一个列表） */
  children: ReactNode
  confirmText?: string
  cancelText?: string
  /** 危险操作（删除）时确认按钮显示为红色 */
  danger?: boolean
  /** 正在提交时禁用按钮，并阻止关闭弹窗 */
  busy?: boolean
  onCancel: () => void
  onConfirm: () => void
}

/**
 * 通用二次确认弹窗：删除队友等不可撤销操作前使用，避免误触。
 */
export function ConfirmDialog({
  title,
  children,
  confirmText = '确认',
  cancelText = '取消',
  danger = false,
  busy = false,
  onCancel,
  onConfirm,
}: ConfirmDialogProps) {
  return (
    <Modal
      title={title}
      width={430}
      onClose={() => {
        if (!busy) onCancel()
      }}
      footer={
        <>
          <button type="button" className="btn btn--ghost" onClick={onCancel} disabled={busy}>
            {cancelText}
          </button>
          <button
            type="button"
            className={danger ? 'btn btn--danger' : 'btn btn--primary'}
            onClick={onConfirm}
            disabled={busy}
          >
            {busy ? '正在处理…' : confirmText}
          </button>
        </>
      }
    >
      <div className="confirm-dialog">{children}</div>
    </Modal>
  )
}
