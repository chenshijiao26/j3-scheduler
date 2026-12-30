import { useEffect, useMemo, useState } from 'react'
import { SessionCard } from '../components/schedule/SessionCard'
import { WeekStrip } from '../components/schedule/WeekStrip'
import type { SyncStatus } from '../hooks/useScheduleData'
import {
  WEEKDAY_FULL,
  addDays,
  formatSlashDate,
  getWeekOffsetForDate,
  startOfWeek,
  toDateKey,
} from '../lib/dateUtils'
import type { ResolvedSession } from '../lib/scheduleUtils'

interface SchedulePageProps {
  /** 已解析好的场次（含席位、就位人数） */
  sessions: ResolvedSession[]
  syncStatus: SyncStatus
  syncError: string
  /** 新建场次成功后，通知日程页跳到对应周并定位到该日期（nonce 用于让同一日期也能重复触发） */
  focusTarget: { dateKey: string; nonce: number } | null
  onNewSession: () => void
  onRetrySync: () => void
}

/**
 * 群友接打日程页（第一阶段最小可用版本）：
 * 周历条 + 按日期分组的约战卡片 + 新建场次入口。
 */
export function SchedulePage({
  sessions,
  syncStatus,
  syncError,
  focusTarget,
  onNewSession,
  onRetrySync,
}: SchedulePageProps) {
  const todayKey = toDateKey(new Date())
  const [weekOffset, setWeekOffset] = useState(0)
  const [selectedDateKey, setSelectedDateKey] = useState<string | null>(todayKey)

  const weekStart = useMemo(() => addDays(startOfWeek(new Date()), weekOffset * 7), [weekOffset])
  const weekDays = useMemo(() => Array.from({ length: 7 }, (_, index) => addDays(weekStart, index)), [weekStart])

  // 按日期归档场次；同时得到「某天有几场约战」用于周历条的小蓝点
  const { sessionsByDate, sessionCountByDate } = useMemo(() => {
    const byDate = new Map<string, ResolvedSession[]>()
    const counts: Record<string, number> = {}
    for (const session of sessions) {
      const list = byDate.get(session.play_date) ?? []
      list.push(session)
      byDate.set(session.play_date, list)
      counts[session.play_date] = list.length
    }
    return { sessionsByDate: byDate, sessionCountByDate: counts }
  }, [sessions])

  // 当前展示周里有约战的日期分组（没有约战的日期不单独占一行）
  const dateGroups = useMemo(
    () =>
      weekDays
        .map((day) => {
          const dateKey = toDateKey(day)
          return { day, dateKey, items: sessionsByDate.get(dateKey) ?? [] }
        })
        .filter((group) => group.items.length > 0),
    [weekDays, sessionsByDate],
  )

  // 新建场次成功后：自动切到那场约战所在的周，并高亮、滚动到对应日期
  useEffect(() => {
    if (!focusTarget) return
    setWeekOffset(getWeekOffsetForDate(focusTarget.dateKey))
    setSelectedDateKey(focusTarget.dateKey)
    const timer = window.setTimeout(() => {
      document.getElementById(`day-${focusTarget.dateKey}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    }, 150)
    return () => window.clearTimeout(timer)
  }, [focusTarget])

  function handleSelectDay(day: Date) {
    const dateKey = toDateKey(day)
    setSelectedDateKey(dateKey)
    if (sessionsByDate.has(dateKey)) {
      document.getElementById(`day-${dateKey}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    }
  }

  const isFirstLoading = syncStatus === 'loading' && sessions.length === 0

  return (
    <div className="schedule-page">
      <WeekStrip
        weekStart={weekStart}
        weekDays={weekDays}
        sessionCountByDate={sessionCountByDate}
        selectedDateKey={selectedDateKey}
        todayKey={todayKey}
        isCurrentWeek={weekOffset === 0}
        onPrevWeek={() => {
          setWeekOffset((value) => value - 1)
          setSelectedDateKey(null)
        }}
        onNextWeek={() => {
          setWeekOffset((value) => value + 1)
          setSelectedDateKey(null)
        }}
        onBackToThisWeek={() => {
          setWeekOffset(0)
          setSelectedDateKey(todayKey)
        }}
        onSelectDay={handleSelectDay}
      />

      <div className="schedule-head">
        <div>
          <h2 className="schedule-head__title">日程安排</h2>
          <p className="schedule-head__desc">点选席位查看安排，数据实时同步给所有群友</p>
        </div>
        <button type="button" className="btn btn--primary" onClick={onNewSession}>
          <span className="btn__plus" aria-hidden="true">
            ＋
          </span>
          新建场次
        </button>
      </div>

      {isFirstLoading && (
        <div className="skeleton-stack" aria-label="正在加载日程">
          {[0, 1, 2].map((item) => (
            <div className="skeleton-card" key={item}>
              <div className="skeleton-line skeleton-line--sm" />
              <div className="skeleton-seats">
                <div className="skeleton-seat" />
                <div className="skeleton-seat" />
                <div className="skeleton-seat" />
              </div>
            </div>
          ))}
        </div>
      )}

      {syncStatus === 'error' && sessions.length === 0 && (
        <div className="empty-panel empty-panel--error">
          <strong>日程数据加载失败</strong>
          <p>{syncError || '请检查网络后重试'}</p>
          <button type="button" className="btn btn--soft" onClick={onRetrySync}>
            重新同步
          </button>
        </div>
      )}

      {!isFirstLoading && !(syncStatus === 'error' && sessions.length === 0) && dateGroups.length === 0 && (
        <div className="empty-panel">
          <span className="empty-panel__icon" aria-hidden="true">
            剑
          </span>
          <strong>这一周还没有约战安排</strong>
          <p>点击「新建场次」发起第一场三人约战，或者翻到其他周看看。</p>
          <button type="button" className="btn btn--primary" onClick={onNewSession}>
            ＋ 新建场次
          </button>
        </div>
      )}

      {dateGroups.map(({ day, dateKey, items }) => (
        <section className="date-group" key={dateKey} id={`day-${dateKey}`}>
          <header className="date-group__header">
            <div className="date-group__title">
              <span className="date-group__md">{formatSlashDate(day)}</span>
              <span className="date-group__weekday">{WEEKDAY_FULL[day.getDay()]}</span>
              <span className="date-group__year">{day.getFullYear()}</span>
            </div>
            <span className="count-badge">{items.length} 场约战</span>
          </header>
          <div className="date-group__list">
            {items.map((session) => (
              <SessionCard key={session.id} session={session} />
            ))}
          </div>
        </section>
      ))}
    </div>
  )
}
