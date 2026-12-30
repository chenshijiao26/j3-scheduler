import { cx, getSeatLabel } from '../../lib/displayUtils'
import type { ResolvedSession } from '../../lib/scheduleUtils'
import { SeatCard } from './SeatCard'

interface SessionCardProps {
  session: ResolvedSession
}

/**
 * 单场约战卡片：
 *  - 左侧：时间段（如 19:00 — 21:00）与就位状态（如 3/3 已就位）
 *  - 中间：三个席位（队员一 / 队员二 / 队员三）
 *  - 底部：创建人（由 XX 创建）与备注
 * 复制 / 编辑 / 删除按钮与创建人权限会在第三阶段加入。
 */
export function SessionCard({ session }: SessionCardProps) {
  const isFull = session.readyCount === 3

  return (
    <article className="session-card" id={`session-${session.id}`}>
      <div className="session-card__time">
        <div className="session-card__range">
          {session.start_time} — {session.end_time}
        </div>
        <div className={cx('session-card__ready', isFull ? 'is-full' : 'is-partial')}>
          {session.readyCount}/3 已就位
        </div>
      </div>

      <div className="session-card__seats">
        {session.seats.map((seat) => (
          <SeatCard key={seat.seatIndex} label={getSeatLabel(seat.seatIndex)} seat={seat} />
        ))}
      </div>

      <footer className="session-card__footer">
        <span className="session-card__creator">
          由 <strong>{session.creator_name}</strong> 创建
        </span>
        {session.note && <span className="session-card__note">备注：{session.note}</span>}
      </footer>
    </article>
  )
}
