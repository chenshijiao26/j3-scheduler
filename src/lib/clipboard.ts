/**
 * 剪贴板工具：复制文本（队友档案里「复制约战安排」使用）。
 * 优先使用现代 Clipboard API；在不支持或非安全上下文时，退回隐藏 textarea + execCommand。
 */
export async function copyTextToClipboard(text: string): Promise<void> {
  if (navigator.clipboard && window.isSecureContext) {
    try {
      await navigator.clipboard.writeText(text)
      return
    } catch {
      // 权限被拒等情况继续尝试后备方案
    }
  }

  const textarea = document.createElement('textarea')
  textarea.value = text
  textarea.setAttribute('readonly', '')
  textarea.style.position = 'fixed'
  textarea.style.top = '-1000px'
  textarea.style.opacity = '0'
  document.body.appendChild(textarea)
  textarea.select()
  try {
    const succeeded = document.execCommand('copy')
    if (!succeeded) throw new Error('浏览器不允许自动复制')
  } finally {
    document.body.removeChild(textarea)
  }
}
