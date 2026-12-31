import { cx, darkenColor, getSkillBadgeText } from '../../lib/displayUtils'
import type { ResolvedSeat } from '../../lib/scheduleUtils'
import { isSeatReady } from '../../lib/scheduleUtils'
import { isSeatSignedUpByUser } from '../../lib/sessionRules'

interface SeatCardProps {
  /** 队员一 … 队员N（按场次实际队伍人数动态生成） */
  label: string
  seat: ResolvedSeat
  /** 所属场次状态：已取消的场次不再允许报名 / 调整 */
  sessionStatus: 'active' | 'cancelled'
  /** 当前登录账号：用于判断这个席位是不是自己报名入座的 */
  currentUserId: number | null
  currentUsername: string | null
  /** 点击空席位报名 */
  onSignup: (seat: ResolvedSeat) => void
  /** 报名者调整自己席位的心法 */
  onAdjustSkill: (seat: ResolvedSeat) => void
  /** 报名者取消自己的报名 */
  onCancelSignup: (seat: ResolvedSeat) => void
}

/**
 * 单个席位卡片（V2 阶段 2：席位绑定「游戏身份 + 该身份拥有的心法」）。
 *  - 展示心法图标、身份昵称、心法名称、就位小绿点，悬停可见所属账号；
 *  - 空席位可点击报名（报名时选择自己的身份与该身份拥有的心法）；
 *  - 已报名席位只有报名者账号本人可「调整心法 / 取消报名」，创建人锁定排班后不可操作。
 */
export function SeatCard({
  label,
  seat,
  sessionStatus,
  currentUserId,
  currentUsername,
  onSignup,
  onAdjustSkill,
  onCancelSignup,
}: SeatCardProps) {
  const ready = isSeatReady(seat)
  const identity = seat.identity
  const skill = seat.skill
  const isLocked = seat.isLocked
  const sessionActive = sessionStatus === 'active'

  // 这个席位是否由当前账号报名入座，且可以自行调整 / 取消（未锁定、场次仍在进行中）
  const isMySignup = Boolean(sessionActive && isSeatSignedUpByUser(seat, currentUserId, currentUsername))
  const canManageSignup = isMySignup && !isLocked && Boolean(identity)

  // 空席位（没有身份）且场次进行中、未锁定时，整块席位可点击报名
  const canSignup = sessionActive && !identity && !isLocked

  return (
    <div
      className={cx(
        'seat-card',
        ready ? 'is-ready' : 'is-empty',
        isLocked && 'is-locked',
        sessionStatus === 'cancelled' && 'is-cancelled',
      )}
    >
      <span className="seat-card__label">{label}</span>

      {isLocked && (
        <span className="seat-card__tag seat-card__tag--lock" title="创建人已锁定排班，以创建人编辑为准">
          已锁定
        </span>
      )}
      {!isLocked && isMySignup && (
        <span className="seat-card__tag seat-card__tag--signup" title={`你已报名入座（报名账号：${seat.signedUpBy ?? ''}）`}>
          我的报名
        </span>
      )}

      {ready && identity && skill ? (
        <>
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
                <span className="seat-card__name" title={`${identity.nickname}（账号：${identity.owner_username}）`}>
                  {identity.nickname}
                </span>
                <span className="seat-card__ready-dot" title="已就位" aria-label="已就位" />
              </span>
              <span className="seat-card__skill" title={skill.name}>
                {skill.name}
              </span>
            </span>
          </div>

          {canManageSignup && (
            <div className="seat-card__actions">
              <button type="button" className="btn btn--ghost btn--sm" onClick={() => onAdjustSkill(seat)}>
                调整心法
              </button>
              <button
                type="button"
                className="btn btn--ghost btn--sm btn--danger-text"
                onClick={() => onCancelSignup(seat)}
              >
                取消报名
              </button>
            </div>
          )}
          {isMySignup && isLocked && (
            <p className="seat-card__locked-hint">创建人已锁定排班，调整请联系创建人</p>
          )}
        </>
      ) : canSignup ? (
        <button
          type="button"
          className="seat-card__empty seat-card__empty--action"
          onClick={() => onSignup(seat)}
          aria-label={`${label}空席位，点击报名`}
        >
          <span className="seat-card__plus" aria-hidden="true">
            +
          </span>
          <span className="seat-card__empty-text">空席位 · 点击报名</span>
        </button>
      ) : (
        <div className="seat-card__empty">
          <span className="seat-card__plus" aria-hidden="true">
            +
          </span>
          <span className="seat-card__empty-text">
            {identity ? `${identity.nickname} · 待定心法` : sessionActive ? '已锁定 · 暂不可报名' : '空席位 · 暂不可报名'}
          </span>
        </div>
      )}
    </div>
  )
}
