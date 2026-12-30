import { cx, darkenColor, getSkillBadgeText } from '../../lib/displayUtils'
import type { ResolvedSeat } from '../../lib/scheduleUtils'
import { isSeatReady } from '../../lib/scheduleUtils'

interface SeatCardProps {
  /** 队员一 / 队员二 / 队员三 */
  label: string
  seat: ResolvedSeat
  /** 所属场次状态：已取消的场次不再允许报名 / 调整 */
  sessionStatus: 'active' | 'cancelled'
  /** 当前群友昵称：用于判断这个席位是不是自己报名入座的 */
  currentNickname: string | null
  /** 点击空席位报名 */
  onSignup: (seat: ResolvedSeat) => void
  /** 报名者调整自己席位的心法 */
  onAdjustSkill: (seat: ResolvedSeat) => void
  /** 报名者取消自己的报名 */
  onCancelSignup: (seat: ResolvedSeat) => void
}

/**
 * 单个席位卡片。
 * 对应需求：
 *  - 每个席位展示心法图标、队友昵称、心法名称、就位小绿点；
 *  - 空席位可点击报名并绑定心法（第三阶段）；
 *  - 已报名席位只有报名者本人可「调整心法 / 取消报名」；创建人锁定排班后报名者不能再自行操作；
 *  - 其他群友看到的已排席位不出现任何操作按钮。
 */
export function SeatCard({
  label,
  seat,
  sessionStatus,
  currentNickname,
  onSignup,
  onAdjustSkill,
  onCancelSignup,
}: SeatCardProps) {
  const ready = isSeatReady(seat)
  const teammate = seat.teammate
  const skill = seat.skill
  const isLocked = seat.isLocked
  const sessionActive = sessionStatus === 'active'

  // 这个席位是否由当前群友报名入座，且可以自行调整 / 取消（未锁定、场次仍在进行中）
  const isMySignup = Boolean(
    sessionActive && currentNickname && seat.signedUpBy && seat.signedUpBy === currentNickname,
  )
  const canManageSignup = isMySignup && !isLocked && Boolean(teammate)

  // 空席位（没有队友）且场次进行中、未锁定时，整块席位可点击报名
  const canSignup = sessionActive && !teammate && !isLocked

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
        <span className="seat-card__tag seat-card__tag--signup" title={`你已报名入座（报名者：${seat.signedUpBy}）`}>
          我的报名
        </span>
      )}

      {ready && teammate && skill ? (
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
            {teammate ? `${teammate.nickname} · 待定心法` : sessionActive ? '已锁定 · 暂不可报名' : '空席位 · 暂不可报名'}
          </span>
        </div>
      )}
    </div>
  )
}
