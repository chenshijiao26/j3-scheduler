import { WEEKDAY_SHORT, formatWeekRange, toDateKey } from '../../lib/dateUtils'
import { cx } from '../../lib/displayUtils'

interface WeekStripProps {
  /** 当前展示周的周日 */
  weekStart: Date
  /** 当前展示周的 7 天（周日至周六） */
  weekDays: Date[]
  /** 每天的约战场次数（用于显示日期下方的小蓝点） */
  sessionCountByDate: Record<string, number>
  /** 当前高亮的日期（YYYY-MM-DD），默认是今天 */
  selectedDateKey: string | null
  todayKey: string
  isCurrentWeek: boolean
  onPrevWeek: () => void
  onNextWeek: () => void
  onBackToThisWeek: () => void
  onSelectDay: (date: Date) => void
}

/**
 * 周历条：显示某一周的日期范围（如 12月27日 - 1月2日）与周日~周六的日期格。
 * 有约战安排的日期下方显示小蓝点；点击某个日期会滚动到对应的日程分组。
 */
export function WeekStrip({
  weekStart,
  weekDays,
  sessionCountByDate,
  selectedDateKey,
  todayKey,
  isCurrentWeek,
  onPrevWeek,
  onNextWeek,
  onBackToThisWeek,
  onSelectDay,
}: WeekStripProps) {
  return (
    <section className="week-strip" aria-label="周历">
      <div className="week-strip__top">
        <div className="week-strip__nav">
          <button type="button" className="week-arrow" aria-label="上一周" onClick={onPrevWeek}>
            ‹
          </button>
          <span className="week-strip__range">{formatWeekRange(weekStart)}</span>
          <button type="button" className="week-arrow" aria-label="下一周" onClick={onNextWeek}>
            ›
          </button>
        </div>
        <button type="button" className="ghost-link" onClick={onBackToThisWeek} disabled={isCurrentWeek}>
          回到本周
        </button>
      </div>

      <div className="week-strip__days">
        {weekDays.map((day) => {
          const dateKey = toDateKey(day)
          const isActive = dateKey === selectedDateKey
          const isToday = dateKey === todayKey
          const sessionCount = sessionCountByDate[dateKey] ?? 0

          return (
            <button
              key={dateKey}
              type="button"
              className={cx('day-cell', isActive && 'is-active', isToday && 'is-today', sessionCount > 0 && 'has-sessions')}
              onClick={() => onSelectDay(day)}
              aria-label={`${day.getMonth() + 1}月${day.getDate()}日 ${WEEKDAY_SHORT[day.getDay()]}${sessionCount > 0 ? `，${sessionCount} 场约战` : ''}`}
              aria-pressed={isActive}
            >
              <span className="day-cell__weekday">{WEEKDAY_SHORT[day.getDay()]}</span>
              <span className="day-cell__number">{day.getDate()}</span>
              <span className="day-cell__dot" aria-hidden="true" />
            </button>
          )
        })}
      </div>
    </section>
  )
}
