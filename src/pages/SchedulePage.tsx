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
import type { ResolvedSeat, ResolvedSession } from '../lib/scheduleUtils'
import type { UserRole } from '../types/models'

interface SchedulePageProps {
  /** 已解析好的场次（含席位、就位人数；包含已取消的场次，用于展示已取消记录） */
  sessions: ResolvedSession[]
  /** 当前登录账号：决定每张卡片上能看到哪些操作按钮与「我的报名」归属 */
  currentUserId: number | null
  currentUsername: string | null
  /** 当前登录账号角色：管理员可强制调整任意场次并看到「管理员调整」入口 */
  currentRole: UserRole | null
  syncStatus: SyncStatus
  syncError: string
  /** 新建场次成功后，通知日程页跳到对应周并定位到该日期（nonce 用于让同一日期也能重复触发） */
  focusTarget: { dateKey: string; nonce: number } | null
  onNewSession: () => void
  onRetrySync: () => void
  /* 第三阶段：场次操作（权限校验统一在 App 里做，这里只负责把点击事件转出去） */
  onCopySession: (session: ResolvedSession) => void
  onEditSession: (session: ResolvedSession) => void
  onDeleteSession: (session: ResolvedSession) => void
  onCancelSession: (session: ResolvedSession) => void
  onRestoreSession: (session: ResolvedSession) => void
  onToggleLockSession: (session: ResolvedSession) => void
  onSignupSeat: (session: ResolvedSession, seat: ResolvedSeat) => void
  onAdjustSkill: (session: ResolvedSession, seat: ResolvedSeat) => void
  onCancelSignup: (session: ResolvedSession, seat: ResolvedSeat) => void
}

/**
 * 群友接打日程页：
 * 周历条 + 按日期分组的约战卡片 + 新建场次入口；
 * 场次卡片上支持复制、编辑、删除、取消 / 恢复、锁定排班与空席位报名。
 */
export function SchedulePage({
  sessions,
  currentUserId,
  currentUsername,
  currentRole,
  syncStatus,
  syncError,
  focusTarget,
  onNewSession,
  onRetrySync,
  onCopySession,
  onEditSession,
  onDeleteSession,
  onCancelSession,
  onRestoreSession,
  onToggleLockSession,
  onSignupSeat,
  onAdjustSkill,
  onCancelSignup,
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
          <p className="schedule-head__desc">
            支持 2 / 3 / 5 / 10 / 25 人玩法：点空席位可直接报名，创建人可编辑 / 取消 / 锁定自己的场次，管理员可强制调整
          </p>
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
          <p>点击「新建场次」发起第一场约战，可选 2 / 3 / 5 / 10 / 25 人玩法并自定义实际人数。</p>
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
              <SessionCard
                key={session.id}
                session={session}
                currentUserId={currentUserId}
                currentUsername={currentUsername}
                currentRole={currentRole}
                onCopy={onCopySession}
                onEdit={onEditSession}
                onDelete={onDeleteSession}
                onCancel={onCancelSession}
                onRestore={onRestoreSession}
                onToggleLock={onToggleLockSession}
                onSignup={onSignupSeat}
                onAdjustSkill={onAdjustSkill}
                onCancelSignup={onCancelSignup}
              />
            ))}
          </div>
        </section>
      ))}
    </div>
  )
}
