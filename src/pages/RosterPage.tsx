import { useMemo } from 'react'
import { TeammateCard } from '../components/roster/TeammateCard'
import type { SyncStatus } from '../hooks/useScheduleData'
import { buildSkillMap, buildTeammateProfile, getTeammateSkills, groupSkillIdsByTeammate } from '../lib/rosterUtils'
import type { ResolvedSession } from '../lib/scheduleUtils'
import type { Skill, Teammate, TeammateSkill } from '../types/models'

interface RosterPageProps {
  teammates: Teammate[]
  teammateSkills: TeammateSkill[]
  skills: Skill[]
  /** 已解析场次：用于统计每位队友参与的场次数，并作为队友档案的数据来源 */
  sessions: ResolvedSession[]
  syncStatus: SyncStatus
  syncError: string
  onAddTeammate: () => void
  onEditTeammate: (teammate: Teammate) => void
  onDeleteTeammate: (teammate: Teammate) => void
  onOpenProfile: (teammate: Teammate) => void
  onRetrySync: () => void
}

/**
 * 队友名册页：
 *  - 卡片网格展示所有群友：头像（首字 + 底色）、昵称、关联角色、擅长心法标签；
 *  - 支持新增、编辑、删除队友；
 *  - 点击卡片打开「队友档案」弹窗。
 */
export function RosterPage({
  teammates,
  teammateSkills,
  skills,
  sessions,
  syncStatus,
  syncError,
  onAddTeammate,
  onEditTeammate,
  onDeleteTeammate,
  onOpenProfile,
  onRetrySync,
}: RosterPageProps) {
  // 心法 id → 心法对象、队友 id → 擅长心法 id 列表
  const skillMap = useMemo(() => buildSkillMap(skills), [skills])
  const skillIdsByTeammate = useMemo(() => groupSkillIdsByTeammate(teammateSkills), [teammateSkills])

  // 每位队友的擅长心法与参与场次数（一次算好，避免每张卡片重复遍历场次）
  const rosterItems = useMemo(
    () =>
      teammates.map((teammate) => ({
        teammate,
        skills: getTeammateSkills(teammate.id, skillIdsByTeammate, skillMap),
        sessionCount: buildTeammateProfile(teammate, sessions).sessionCount,
      })),
    [teammates, skillIdsByTeammate, skillMap, sessions],
  )

  const isFirstLoading = syncStatus === 'loading' && teammates.length === 0

  return (
    <div className="roster-page">
      <div className="schedule-head">
        <div>
          <h2 className="schedule-head__title">队友名册</h2>
          <p className="schedule-head__desc">
            共 {teammates.length} 位群友 · 点击卡片查看队友档案，档案里的约战安排可一键复制发群
          </p>
        </div>
        <button type="button" className="btn btn--primary" onClick={onAddTeammate}>
          <span className="btn__plus" aria-hidden="true">
            ＋
          </span>
          新增队友
        </button>
      </div>

      {isFirstLoading && (
        <div className="roster-grid" aria-label="正在加载队友名册">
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

      {syncStatus === 'error' && teammates.length === 0 && (
        <div className="empty-panel empty-panel--error">
          <strong>队友名册加载失败</strong>
          <p>{syncError || '请检查网络后重试'}</p>
          <button type="button" className="btn btn--soft" onClick={onRetrySync}>
            重新同步
          </button>
        </div>
      )}

      {!isFirstLoading && !(syncStatus === 'error' && teammates.length === 0) && teammates.length === 0 && (
        <div className="empty-panel">
          <span className="empty-panel__icon" aria-hidden="true">
            友
          </span>
          <strong>名册里还没有队友</strong>
          <p>点击「新增队友」把常一起打竞技场的群友加进来，之后就能在新建场次时直接选到他们。</p>
          <button type="button" className="btn btn--primary" onClick={onAddTeammate}>
            ＋ 新增队友
          </button>
        </div>
      )}

      {rosterItems.length > 0 && (
        <div className="roster-grid">
          {rosterItems.map(({ teammate, skills: teammateSkillList, sessionCount }) => (
            <TeammateCard
              key={teammate.id}
              teammate={teammate}
              skills={teammateSkillList}
              sessionCount={sessionCount}
              onOpenProfile={onOpenProfile}
              onEdit={onEditTeammate}
              onDelete={onDeleteTeammate}
            />
          ))}
        </div>
      )}
    </div>
  )
}
