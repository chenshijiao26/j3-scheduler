/** 头像底色 / 心法主色的预置色板（与云数据库现有数据色调保持一致，也可用取色器自定义） */
export const COLOR_PALETTE = [
  '#2563EB',
  '#4F46E5',
  '#7C3AED',
  '#DB2777',
  '#E11D48',
  '#D97706',
  '#16A34A',
  '#0F766E',
  '#0891B2',
  '#475569',
] as const

/** 十六进制颜色是否合法（#RGB 或 #RRGGBB） */
export function isValidHexColor(value: string): boolean {
  return /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(value.trim())
}
