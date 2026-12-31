import { cx, getSeatLabel } from '../../lib/displayUtils'
import { isLargeSession, type ResolvedSeat, type ResolvedSession } from '../../lib/scheduleUtils'
import { canManageSession, isSessionLocked } from '../../lib/sessionRules'
import { getTeamModeName } from '../../lib/teamModes'
import type { UserRole } from '../../types/models'
import { SeatCard } from './SeatCard'

interface SessionCardProps {
  session: ResolvedSession
  /** 当前登录账号：决定能看到哪些操作（编辑 / 删除 / 取消 / 锁定仅创建人或管理员可见） */
  currentUserId: number | null
  currentUsername: string | null
  /** 当前登录账号角色：管理员可强制调整任意场次（服务端会标注「管理员调整」） */
  currentRole: UserRole | null
  /** 复制场次：所有登录用户都可用，用来快速发起一场相同配置的新约战 */
  onCopy: (session: ResolvedSession) => void
  /** 编辑场次：创建人或管理员可见 */
  onEdit: (session: ResolvedSession) => void
  /** 删除场次：创建人或管理员可见 */
  onDelete: (session: ResolvedSession) => void
  /** 取消场次：创建人或管理员可见 */
  onCancel: (session: ResolvedSession) => void
  /** 恢复已取消的场次：创建人或管理员可见 */
  onRestore: (session: ResolvedSession) => void
  /** 锁定 / 解除锁定排班：创建人或管理员可见 */
  onToggleLock: (session: ResolvedSession) => void
  /** 空席位报名 */
  onSignup: (session: ResolvedSession, seat: ResolvedSeat) => void
  /** 报名者调整心法 */
  onAdjustSkill: (session: ResolvedSession, seat: ResolvedSeat) => void
  /** 报名者取消报名 */
  onCancelSignup: (session: ResolvedSession, seat: ResolvedSeat) => void
}

/**
 * 单场约战卡片（V2 阶段 3：支持 2/3/5/10/25 人组队模式与动态席位）：
 *  - 左侧：时间段（如 19:00 — 21:00）、就位状态（如 3/5 已就位）与状态徽标（模式 / 已取消 / 已锁定排班 / 管理员调整）
 *  - 中间：按实际队伍人数动态生成的席位（队员一 … 队员N），每席绑定「游戏身份 + 心法」；
 *    10 人 / 25 人场次使用紧凑网格布局，避免卡片过长
 *  - 底部：创建身份（由 XX 创建）、备注与操作按钮
 *
 * 权限规则：复制所有人可用；编辑 / 删除 / 取消（恢复）/ 锁定排班只有创建人或管理员可见。
 */
export function SessionCard({
  session,
  currentUserId,
  currentUsername,
  currentRole,
  onCopy,
  onEdit,
  onDelete,
  onCancel,
  onRestore,
  onToggleLock,
  onSignup,
  onAdjustSkill,
  onCancelSignup,
}: SessionCardProps) {
  const teamSize = session.team_size
  const isFull = session.readyCount === teamSize
  const isCancelled = session.status === 'cancelled'
  const isLocked = isSessionLocked(session)
  const canManage = canManageSession(session, currentUserId, currentUsername, currentRole)
  const isCompact = isLargeSession(session)
  const isMulti = teamSize > 3
  const modeName = getTeamModeName(session.mode)

  return (
    <article
      className={cx(
        'session-card',
        isCancelled && 'is-cancelled',
        isLocked && 'is-locked',
        isMulti && 'session-card--multi',
        isCompact && 'session-card--compact',
      )}
      id={`session-${session.id}`}
    >
      <div className="session-card__time">
        <div className="session-card__range">
          {session.start_time} — {session.end_time}
        </div>
        <div className="session-card__badges">
          <span className="mode-pill" title={`${modeName} · 实际队伍 ${teamSize} 人`}>
            {modeName} · {teamSize}人
          </span>
          {isCancelled ? (
            <span className="status-pill status-pill--cancelled">已取消</span>
          ) : (
            <div className={cx('session-card__ready', isFull ? 'is-full' : 'is-partial')}>
              {session.readyCount}/{teamSize} 已就位
            </div>
          )}
          {!isCancelled && isLocked && <span className="status-pill status-pill--locked">已锁定排班</span>}
          {session.admin_adjusted && (
            <span
              className="status-pill status-pill--admin"
              title={`管理员${session.admin_adjusted_by ? ` ${session.admin_adjusted_by} ` : ''}调整过这场约战`}
            >
              管理员调整
            </span>
          )}
        </div>
      </div>

      <div
        className={cx(
          'session-card__seats',
          isMulti && 'session-card__seats--multi',
          isCompact && 'session-card__seats--compact',
        )}
      >
        {session.seats.map((seat) => (
          <SeatCard
            key={seat.seatIndex}
            label={getSeatLabel(seat.seatIndex)}
            seat={seat}
            sessionStatus={session.status}
            currentUserId={currentUserId}
            currentUsername={currentUsername}
            onSignup={(target) => onSignup(session, target)}
            onAdjustSkill={(target) => onAdjustSkill(session, target)}
            onCancelSignup={(target) => onCancelSignup(session, target)}
          />
        ))}
      </div>

      <footer className="session-card__footer">
        <span className="session-card__creator">
          由 <strong>{session.creator_name}</strong> 创建
        </span>
        {session.note && <span className="session-card__note">备注：{session.note}</span>}

        <div className="session-card__actions">
          {isCancelled ? (
            canManage && (
              <>
                <button type="button" className="btn btn--soft btn--sm" onClick={() => onRestore(session)}>
                  恢复场次
                </button>
                <button
                  type="button"
                  className="btn btn--ghost btn--sm btn--danger-text"
                  onClick={() => onDelete(session)}
                >
                  删除
                </button>
              </>
            )
          ) : (
            <>
              <button type="button" className="btn btn--ghost btn--sm" onClick={() => onCopy(session)}>
                复制
              </button>
              {canManage && (
                <>
                  <button type="button" className="btn btn--soft btn--sm" onClick={() => onEdit(session)}>
                    {currentRole === 'admin' || currentRole === 'super_admin' ? '编辑 / 调整' : '编辑'}
                  </button>
                  <button type="button" className="btn btn--ghost btn--sm" onClick={() => onToggleLock(session)}>
                    {isLocked ? '解除锁定' : '锁定排班'}
                  </button>
                  <button type="button" className="btn btn--ghost btn--sm" onClick={() => onCancel(session)}>
                    取消场次
                  </button>
                  <button
                    type="button"
                    className="btn btn--ghost btn--sm btn--danger-text"
                    onClick={() => onDelete(session)}
                  >
                    删除
                  </button>
                </>
              )}
            </>
          )}
        </div>
      </footer>
    </article>
  )
}
