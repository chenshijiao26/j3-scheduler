import { POLL_INTERVAL_MS } from '../../lib/apiClient'
import type { SyncStatus } from '../../hooks/useScheduleData'
import type { AuthUser } from '../../types/models'
import { AccountMenu } from './AccountMenu'

export interface ScheduleStats {
  /** 未取消的约战场次数 */
  sessions: number
  /** 已就位的席位数 */
  seats: number
  /** 游戏身份数量（含已归档，按身份名册统计） */
  identities: number
  /** 心法图鉴数量 */
  skills: number
}

interface TopBarProps {
  stats: ScheduleStats
  syncStatus: SyncStatus
  lastSyncedAt: number | null
  onRetrySync: () => void
  user: AuthUser
  onOpenAdmin: () => void
  onChangePassword: () => void
  onSignOut: () => void
}

const STAT_ITEMS: Array<{ key: keyof ScheduleStats; label: string; hint: string }> = [
  { key: 'sessions', label: '场次', hint: '未取消的约战场次数' },
  { key: 'seats', label: '席位', hint: '已经就位的席位数（队友与心法都已确定）' },
  { key: 'identities', label: '身份', hint: '游戏身份数量（按身份名册统计）' },
  { key: 'skills', label: '心法', hint: '心法图鉴数量' },
]

/** 顶部栏：站点标题、账号入口、4 个实时统计与同步状态 */
export function TopBar({
  stats,
  syncStatus,
  lastSyncedAt,
  onRetrySync,
  user,
  onOpenAdmin,
  onChangePassword,
  onSignOut,
}: TopBarProps) {
  const lastSyncText = lastSyncedAt
    ? new Date(lastSyncedAt).toLocaleTimeString('zh-CN', { hour12: false, hour: '2-digit', minute: '2-digit' })
    : null
  const pollSeconds = Math.round(POLL_INTERVAL_MS / 1000)

  return (
    <header className="topbar">
      <div className="topbar__inner">
        <div className="brand">
          <span className="brand__logo" aria-hidden="true">
            剑
          </span>
          <div className="brand__text">
            <h1 className="brand__title">剑三竞技场·群友接打日程</h1>
            <p className="brand__subtitle">多玩法开团·群友实时协作</p>
          </div>
        </div>

        <div className="topbar__right">
          <AccountMenu
            user={user}
            onOpenAdmin={onOpenAdmin}
            onChangePassword={onChangePassword}
            onSignOut={onSignOut}
          />

          <div className="topbar__stats" aria-label="实时统计">
            {STAT_ITEMS.map((item) => (
              <div className="stat-item" key={item.key} title={item.hint}>
                <span className="stat-item__value">{stats[item.key]}</span>
                <span className="stat-item__label">{item.label}</span>
              </div>
            ))}
          </div>

          {syncStatus === 'error' ? (
            <button type="button" className="sync-badge sync-badge--error" onClick={onRetrySync} title="点击重新同步">
              <i aria-hidden="true" />
              同步异常·点击重试
            </button>
          ) : (
            <span
              className={`sync-badge ${syncStatus === 'loading' ? 'sync-badge--loading' : 'sync-badge--ok'}`}
              title={lastSyncText ? `上次同步：${lastSyncText}，每 ${pollSeconds} 秒自动刷新` : '正在同步数据'}
            >
              <i aria-hidden="true" />
              {syncStatus === 'loading' ? '正在同步…' : '已同步·群友可见'}
            </span>
          )}
        </div>
      </div>
    </header>
  )
}
