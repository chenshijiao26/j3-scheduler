import { cx, darkenColor, getSkillBadgeText } from '../../lib/displayUtils'
import type { ResolvedSeat } from '../../lib/scheduleUtils'
import { isSeatReady } from '../../lib/scheduleUtils'

interface SeatCardProps {
  /** 队员一 / 队员二 / 队员三 */
  label: string
  seat: ResolvedSeat
}

/**
 * 单个席位卡片。
 * 对应需求：每个席位展示心法图标、队友昵称、心法名称、就位小绿点；
 * 空席位显示虚位以待（第三阶段会在这里加入「点击空席位报名」）。
 */
export function SeatCard({ label, seat }: SeatCardProps) {
  const ready = isSeatReady(seat)
  const teammate = seat.teammate
  const skill = seat.skill

  return (
    <div className={cx('seat-card', ready ? 'is-ready' : 'is-empty')}>
      <span className="seat-card__label">{label}</span>

      {ready && teammate && skill ? (
        <div className="seat-card__body">
          <span
            className="seat-card__icon"
            style={{
              background: `linear-gradient(140deg, ${skill.color}, ${darkenColor(skill.color)})`,
            }}
            aria-hidden="true"
          >
            {getSkillBadgeText(skill)}
          </span>
          <span className="seat-card__info">
            <span className="seat-card__name-row">
              <span className="seat-card__name" title={teammate.nickname}>
                {teammate.nickname}
              </span>
              <span className="seat-card__ready-dot" title="已就位" aria-label="已就位" />
            </span>
            <span className="seat-card__skill" title={skill.name}>
              {skill.name}
            </span>
          </span>
        </div>
      ) : (
        <div className="seat-card__empty">
          <span className="seat-card__plus" aria-hidden="true">
            +
          </span>
          <span className="seat-card__empty-text">
            {teammate ? `${teammate.nickname} · 待定心法` : '空席位 · 虚位以待'}
          </span>
        </div>
      )}
    </div>
  )
}
