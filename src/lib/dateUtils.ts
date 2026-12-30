/**
 * 日期工具：统一按「本地时区」处理，避免 toISOString 带来的时区偏移。
 * 一周从周日开始（与周历条的 周日 ~ 周六 对应）。
 */

export const WEEKDAY_SHORT = ['周日', '周一', '周二', '周三', '周四', '周五', '周六']
export const WEEKDAY_FULL = ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六']

/** 取某天所在周的周日（00:00:00） */
export function startOfWeek(date: Date): Date {
  const copy = new Date(date.getFullYear(), date.getMonth(), date.getDate())
  copy.setDate(copy.getDate() - copy.getDay())
  return copy
}

/** 日期加减天数，返回新 Date */
export function addDays(date: Date, days: number): Date {
  const copy = new Date(date.getFullYear(), date.getMonth(), date.getDate())
  copy.setDate(copy.getDate() + days)
  return copy
}

/** 把 Date 格式化成 YYYY-MM-DD（本地日期） */
export function toDateKey(date: Date): string {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

/** 把 YYYY-MM-DD 解析成本地 Date（也会兼容带时间后缀的日期字符串） */
export function parseDateKey(dateKey: string): Date {
  const [year, month, day] = dateKey.slice(0, 10).split('-').map(Number)
  return new Date(year, month - 1, day)
}

/** 12月27日 */
export function formatMonthDay(date: Date): string {
  return `${date.getMonth() + 1}月${date.getDate()}日`
}

/** 12/27 */
export function formatSlashDate(date: Date): string {
  return `${date.getMonth() + 1}/${date.getDate()}`
}

/** 周范围文案：同月「12月6日 - 12日」，跨月「12月27日 - 1月2日」 */
export function formatWeekRange(weekStart: Date): string {
  const weekEnd = addDays(weekStart, 6)
  if (weekStart.getMonth() === weekEnd.getMonth()) {
    return `${formatMonthDay(weekStart)} - ${weekEnd.getDate()}日`
  }
  return `${formatMonthDay(weekStart)} - ${formatMonthDay(weekEnd)}`
}

/** 两个日期是否是同一天 */
export function isSameDay(a: Date, b: Date): boolean {
  return toDateKey(a) === toDateKey(b)
}

/** 计算某个日期相对「本周」相差几周（用于新建场次后自动跳到对应周） */
export function getWeekOffsetForDate(dateKey: string): number {
  const targetWeekStart = startOfWeek(parseDateKey(dateKey))
  const currentWeekStart = startOfWeek(new Date())
  const oneWeek = 7 * 24 * 60 * 60 * 1000
  return Math.round((targetWeekStart.getTime() - currentWeekStart.getTime()) / oneWeek)
}
