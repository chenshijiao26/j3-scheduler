/** 把云服务 / 网络异常转成给群友看的中文提示 */
export function describeCloudError(error: unknown, fallback: string): string {
  if (!error) return fallback
  if (typeof error === 'string') return error
  const detail = error as { message?: string; code?: string; kind?: string }

  // 42501：数据库权限不足（通常是未登录就尝试写入，或 RLS 拦截）
  if (detail.code === '42501') {
    return '当前没有写入权限：请先完成右上角的免密登录后再试'
  }
  // 23505：唯一约束冲突
  if (detail.code === '23505') {
    return '保存失败：已存在同名记录，请换一个名称'
  }
  // 42P01：表不存在（环境未初始化）
  if (detail.code === '42P01') {
    return '云端数据表尚未初始化，请检查云数据库配置'
  }
  if (detail.kind === 'network') {
    return '网络连接失败，请检查网络后重试'
  }
  if (detail.message) return detail.message
  return fallback
}
