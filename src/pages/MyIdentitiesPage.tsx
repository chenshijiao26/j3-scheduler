import { useMemo } from 'react'
import { IdentityCard } from '../components/roster/IdentityCard'
import type { SyncStatus } from '../hooks/useScheduleData'
import { buildIdentityProfile, buildSkillMap, getIdentitySkills, groupSkillIdsByIdentity } from '../lib/rosterUtils'
import type { ResolvedSession } from '../lib/scheduleUtils'
import type { GameIdentity, IdentitySkill, Skill } from '../types/models'

interface MyIdentitiesPageProps {
  /** 当前登录账号名下的全部游戏身份（含已归档） */
  identities: GameIdentity[]
  identitySkills: IdentitySkill[]
  skills: Skill[]
  sessions: ResolvedSession[]
  syncStatus: SyncStatus
  syncError: string
  onAddIdentity: () => void
  onEditIdentity: (identity: GameIdentity) => void
  onDeleteIdentity: (identity: GameIdentity) => void
  onToggleArchive: (identity: GameIdentity) => void
  onOpenProfile: (identity: GameIdentity) => void
  onRetrySync: () => void
}

/**
 * 我的身份页：
 *  - 只展示当前账号名下的游戏身份，本人可以新增、编辑、归档 / 取消归档、删除；
 *  - 提醒核心规则：一个账号可以有多个身份，但同一身份（同账号心法）不能在同一场约战里出现多次。
 */
export function MyIdentitiesPage({
  identities,
  identitySkills,
  skills,
  sessions,
  syncStatus,
  syncError,
  onAddIdentity,
  onEditIdentity,
  onDeleteIdentity,
  onToggleArchive,
  onOpenProfile,
  onRetrySync,
}: MyIdentitiesPageProps) {
  const skillMap = useMemo(() => buildSkillMap(skills), [skills])
  const skillIdsByIdentity = useMemo(() => groupSkillIdsByIdentity(identitySkills), [identitySkills])
  const items = useMemo(
    () =>
      identities.map((identity) => ({
        identity,
        skills: getIdentitySkills(identity.id, skillIdsByIdentity, skillMap),
        sessionCount: buildIdentityProfile(identity, sessions).sessionCount,
      })),
    [identities, skillIdsByIdentity, skillMap, sessions],
  )
  const isFirstLoading = syncStatus === 'loading' && identities.length === 0

  return (
    <div className="roster-page">
      <div className="schedule-head">
        <div>
          <h2 className="schedule-head__title">我的身份</h2>
          <p className="schedule-head__desc">
            共 {identities.length} 个游戏身份 · 报名和排班按「身份 + 该身份拥有的心法」绑定；同一身份在同一场约战里只能出现一次
          </p>
        </div>
        <button type="button" className="btn btn--primary" onClick={onAddIdentity}>
          <span className="btn__plus" aria-hidden="true">
            ＋
          </span>
          新增身份
        </button>
      </div>

      {isFirstLoading && (
        <div className="roster-grid" aria-label="正在加载我的身份">
          {[0, 1].map((item) => (
            <div className="teammate-card teammate-card--skeleton" key={item}>
              <div className="teammate-card__sk-top">
                <div className="skeleton-circle" />
                <div className="teammate-card__sk-lines">
                  <div className="skeleton-line" />
                  <div className="skeleton-line skeleton-line--short" />
                </div>
              </div>
              <div className="skeleton-line skeleton-line--sm" />
            </div>
          ))}
        </div>
      )}

      {syncStatus === 'error' && identities.length === 0 && (
        <div className="empty-panel empty-panel--error">
          <strong>身份数据加载失败</strong>
          <p>{syncError || '请检查网络后重试'}</p>
          <button type="button" className="btn btn--soft" onClick={onRetrySync}>
            重新同步
          </button>
        </div>
      )}

      {!isFirstLoading && !(syncStatus === 'error' && identities.length === 0) && identities.length === 0 && (
        <div className="empty-panel">
          <span className="empty-panel__icon" aria-hidden="true">
            身
          </span>
          <strong>你还没有游戏身份</strong>
          <p>先创建一个身份（填角色名、绑定心法），之后就能在排班里上阵或报名空席位。</p>
          <button type="button" className="btn btn--primary" onClick={onAddIdentity}>
            ＋ 新增身份
          </button>
        </div>
      )}

      {items.length > 0 && (
        <div className="roster-grid">
          {items.map(({ identity, skills: identitySkillList, sessionCount }) => (
            <IdentityCard
              key={identity.id}
              identity={identity}
              skills={identitySkillList}
              sessionCount={sessionCount}
              canEdit
              onOpenProfile={onOpenProfile}
              onEdit={onEditIdentity}
              onToggleArchive={onToggleArchive}
              onDelete={onDeleteIdentity}
            />
          ))}
        </div>
      )}
    </div>
  )
}
