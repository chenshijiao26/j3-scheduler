import type { AuthStatus } from '../../hooks/useAuthSession'
import type { SyncStatus } from '../../hooks/useScheduleData'
import type { Teammate } from '../../types/models'
import { IdentityPicker } from '../identity/IdentityPicker'

export interface ScheduleStats {
  /** 未取消的约战场次数 */
  sessions: number
  /** 已就位的席位数 */
  seats: number
  /** 队友名册人数 */
  teammates: number
  /** 心法图鉴数量 */
  skills: number
}

interface TopBarProps {
  stats: ScheduleStats
  syncStatus: SyncStatus
  lastSyncedAt: number | null
  onRetrySync: () => void
  currentNickname: string
  teammates: Teammate[]
  identityOpen: boolean
  onIdentityOpenChange: (open: boolean) => void
  authStatus: AuthStatus
  authUserLabel: string | null
  onSelectNickname: (nickname: string) => void
  onRequestLogin: () => void
  onSignOut: () => void
}

const STAT_ITEMS: Array<{ key: keyof ScheduleStats; label: string; hint: string }> = [
  { key: 'sessions', label: '场次', hint: '未取消的约战场次数' },
  { key: 'seats', label: '席位', hint: '已经就位的席位数（队友与心法都已确定）' },
  { key: 'teammates', label: '队友', hint: '队友名册人数' },
  { key: 'skills', label: '心法', hint: '心法图鉴数量' },
]

/**
 * 顶部栏：左侧站点标题与副标题，右侧当前身份入口、4 个实时统计数字与同步状态。
 * 对应需求：一、整体页面与视觉布局 · 1. 顶部栏。
 */
export function TopBar({
  stats,
  syncStatus,
  lastSyncedAt,
  onRetrySync,
  currentNickname,
  teammates,
  identityOpen,
  onIdentityOpenChange,
  authStatus,
  authUserLabel,
  onSelectNickname,
  onRequestLogin,
  onSignOut,
}: TopBarProps) {
  const lastSyncText = lastSyncedAt
    ? new Date(lastSyncedAt).toLocaleTimeString('zh-CN', { hour12: false, hour: '2-digit', minute: '2-digit' })
    : null

  return (
    <header className="topbar">
      <div className="topbar__inner">
        <div className="brand">
          <span className="brand__logo" aria-hidden="true">
            剑
          </span>
          <div className="brand__text">
            <h1 className="brand__title">剑三竞技场·群友接打日程</h1>
            <p className="brand__subtitle">三人成队·群友实时协作</p>
          </div>
        </div>

        <div className="topbar__right">
          <IdentityPicker
            open={identityOpen}
            onOpenChange={onIdentityOpenChange}
            currentNickname={currentNickname}
            teammates={teammates}
            authStatus={authStatus}
            authUserLabel={authUserLabel}
            onSelectNickname={onSelectNickname}
            onRequestLogin={onRequestLogin}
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
              title={lastSyncText ? `上次同步：${lastSyncText}，每 10 秒自动刷新` : '正在与云端同步数据'}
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
