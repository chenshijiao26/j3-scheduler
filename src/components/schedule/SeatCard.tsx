import { cx, darkenColor, getSkillBadgeText } from '../../lib/displayUtils'
import type { ResolvedSeat } from '../../lib/scheduleUtils'
import { isSeatReady } from '../../lib/scheduleUtils'
import { roleTagClass } from '../../lib/skillCatalog'
import { formatServerName } from '../../lib/serverName'
import { isSeatSignedUpByUser } from '../../lib/sessionRules'

interface SeatCardProps {
  /** 队员一 … 队员N（按场次实际队伍人数动态生成） */
  label: string
  seat: ResolvedSeat
  /** 所属场次状态：已取消的场次不再允许报名 / 取消 */
  sessionStatus: 'active' | 'cancelled'
  /** 当前登录账号：用于判断这个席位是不是自己报名入座的 */
  currentUserId: number | null
  currentUsername: string | null
  /** 点击空席位报名 */
  onSignup: (seat: ResolvedSeat) => void
  /** 报名者取消自己的报名 */
  onCancelSignup: (seat: ResolvedSeat) => void
}

/**
 * 单个席位卡片（V2.1 阶段 2：席位绑定「角色」+ 心法快照）。
 *  - 公开卡片只展示：用户（注册昵称）、角色昵称、区服、心法（图标 + 名称 + 定位标签）；
 *    剑网三账号名称不在公开排班卡片上展示，仅用于内部互斥校验；
 *  - 空席位可点击报名（报名时选择自己的角色）；
 *  - 已报名席位只有报名者账号本人可「取消报名」，创建人锁定排班后不可操作。
 */
export function SeatCard({
  label,
  seat,
  sessionStatus,
  currentUserId,
  currentUsername,
  onSignup,
  onCancelSignup,
}: SeatCardProps) {
  const ready = isSeatReady(seat)
  const character = seat.character
  const skill = seat.skill
  const isLocked = seat.isLocked
  const sessionActive = sessionStatus === 'active'

  // 这个席位是否由当前账号报名入座，且可以自行取消（未锁定、场次仍在进行中）
  const isMySignup = Boolean(sessionActive && isSeatSignedUpByUser(seat, currentUserId, currentUsername))
  const canCancelSignup = isMySignup && !isLocked && Boolean(character)

  // 空席位（没有角色）且场次进行中、未锁定时，整块席位可点击报名
  const canSignup = sessionActive && !character && !isLocked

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

      {ready && character && skill ? (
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
                <span className="seat-card__name" title={`${character.nickname} · ${formatServerName(character.server_name)}`}>
                  {character.nickname}
                </span>
                <span className="seat-card__ready-dot" title="已就位" aria-label="已就位" />
              </span>
              <span className="seat-card__skill" title={`${formatServerName(character.server_name)} · ${skill.name}`}>
                <span className="seat-card__server">{formatServerName(character.server_name)}</span>
                {' · '}
                {skill.name}
                {skill.role_tag && (
                  <span className={cx('role-tag role-tag--sm', roleTagClass(skill.role_tag))}>{skill.role_tag}</span>
                )}
              </span>
              <span className="seat-card__owner" title={`注册用户：${character.owner_username}`}>
                用户：{character.owner_username}
              </span>
            </span>
          </div>

          {canCancelSignup && (
            <div className="seat-card__actions">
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
            <p className="seat-card__locked-hint">创建人已锁定排班，取消请联系创建人</p>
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
            {character ? `${character.nickname} · 待定心法` : sessionActive ? '已锁定 · 暂不可报名' : '空席位 · 暂不可报名'}
          </span>
        </div>
      )}
    </div>
  )
}
