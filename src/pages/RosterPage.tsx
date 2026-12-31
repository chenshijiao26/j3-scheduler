import { useMemo } from 'react'
import { IdentityCard } from '../components/roster/IdentityCard'
import type { SyncStatus } from '../hooks/useScheduleData'
import { buildIdentityProfile, buildSkillMap, getIdentitySkills, groupSkillIdsByIdentity } from '../lib/rosterUtils'
import type { ResolvedSession } from '../lib/scheduleUtils'
import type { GameIdentity, IdentitySkill, Skill } from '../types/models'

interface RosterPageProps {
  identities: GameIdentity[]
  identitySkills: IdentitySkill[]
  skills: Skill[]
  /** 已解析场次：用于统计每个身份参与的场次数，并作为身份档案的数据来源 */
  sessions: ResolvedSession[]
  /** 当前登录账号 id：只有本人名下身份才显示编辑 / 归档 / 删除 */
  currentUserId: number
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
 * 身份名册页（原「队友名册」）：
 *  - 卡片网格展示全站所有游戏身份：所属账号、身份昵称、绑定角色、心法标签、参与场次；
 *  - 只有本人名下的身份在这里可编辑 / 归档 / 删除，其他人的身份只读；管理员可在管理后台治理任意身份；
 *  - 点击卡片打开「身份档案」弹窗（含所属账号、绑定角色、心法、排班安排与复制）。
 */
export function RosterPage({
  identities,
  identitySkills,
  skills,
  sessions,
  currentUserId,
  syncStatus,
  syncError,
  onAddIdentity,
  onEditIdentity,
  onDeleteIdentity,
  onToggleArchive,
  onOpenProfile,
  onRetrySync,
}: RosterPageProps) {
  const skillMap = useMemo(() => buildSkillMap(skills), [skills])
  const skillIdsByIdentity = useMemo(() => groupSkillIdsByIdentity(identitySkills), [identitySkills])

  // 未归档的排前面，归档的排后面；同组按 id 保持稳定顺序
  const sortedIdentities = useMemo(
    () => [...identities].sort((a, b) => Number(a.is_archived) - Number(b.is_archived) || a.id - b.id),
    [identities],
  )

  const rosterItems = useMemo(
    () =>
      sortedIdentities.map((identity) => ({
        identity,
        skills: getIdentitySkills(identity.id, skillIdsByIdentity, skillMap),
        sessionCount: buildIdentityProfile(identity, sessions).sessionCount,
      })),
    [sortedIdentities, skillIdsByIdentity, skillMap, sessions],
  )

  const isFirstLoading = syncStatus === 'loading' && identities.length === 0

  return (
    <div className="roster-page">
      <div className="schedule-head">
        <div>
          <h2 className="schedule-head__title">身份名册</h2>
          <p className="schedule-head__desc">
            共 {identities.length} 个游戏身份 · 点击卡片查看身份档案（所属账号、绑定角色、心法与排班），约战安排可一键复制发群
          </p>
        </div>
        <button type="button" className="btn btn--primary" onClick={onAddIdentity}>
          <span className="btn__plus" aria-hidden="true">
            ＋
          </span>
          新增我的身份
        </button>
      </div>

      {isFirstLoading && (
        <div className="roster-grid" aria-label="正在加载身份名册">
          {[0, 1, 2, 3, 4, 5].map((item) => (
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
          <strong>身份名册加载失败</strong>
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
          <strong>名册里还没有游戏身份</strong>
          <p>点击「新增我的身份」创建你的第一个角色并绑定心法，之后就能在排班与报名时选择上阵。</p>
          <button type="button" className="btn btn--primary" onClick={onAddIdentity}>
            ＋ 新增我的身份
          </button>
        </div>
      )}

      {rosterItems.length > 0 && (
        <div className="roster-grid">
          {rosterItems.map(({ identity, skills: identitySkillList, sessionCount }) => (
            <IdentityCard
              key={identity.id}
              identity={identity}
              skills={identitySkillList}
              sessionCount={sessionCount}
              canEdit={identity.user_id === currentUserId}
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
