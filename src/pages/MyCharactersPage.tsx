import { useMemo } from 'react'
import { CharacterCard } from '../components/characters/CharacterCard'
import type { SyncStatus } from '../hooks/useScheduleData'
import { buildCharacterProfile, buildSkillMap, getCharacterSkill } from '../lib/characterUtils'
import type { ResolvedSession } from '../lib/scheduleUtils'
import { needsServerFix } from '../lib/serverName'
import type { Character, Jx3Account, Skill } from '../types/models'

interface MyCharactersPageProps {
  /** 当前登录账号名下的剑网三账号 */
  accounts: Jx3Account[]
  /** 当前登录账号名下的全部角色（含已归档） */
  characters: Character[]
  skills: Skill[]
  /** 已解析的进行中场次 */
  sessions: ResolvedSession[]
  syncStatus: SyncStatus
  syncError: string
  onCreateAccount: () => void
  onEditAccount: (account: Jx3Account) => void
  onDeleteAccount: (account: Jx3Account) => void
  onAddCharacter: (accountId: number) => void
  onEditCharacter: (character: Character) => void
  onDeleteCharacter: (character: Character) => void
  onToggleArchive: (character: Character) => void
  onOpenProfile: (character: Character) => void
  onRetrySync: () => void
}

/**
 * 我的账号/角色页（V2.1 阶段 2）：
 *  - 层级：用户 → 剑网三账号（可自定义名称 / 备注）→ 角色（角色昵称 · 区服 · 单个心法）；
 *  - 本人可新建 / 重命名 / 删除账号，新增 / 编辑 / 归档 / 删除角色；
 *  - 被历史场次引用的账号 / 角色不能直接删除（后端 409 拒绝），请改用角色归档；
 *  - 旧身份迁移来的角色如果区服为空或不规范，顶部会提醒补全区服。
 */
export function MyCharactersPage({
  accounts,
  characters,
  skills,
  sessions,
  syncStatus,
  syncError,
  onCreateAccount,
  onEditAccount,
  onDeleteAccount,
  onAddCharacter,
  onEditCharacter,
  onDeleteCharacter,
  onToggleArchive,
  onOpenProfile,
  onRetrySync,
}: MyCharactersPageProps) {
  const skillMap = useMemo(() => buildSkillMap(skills), [skills])
  const sessionCountByCharacter = useMemo(() => {
    const map = new Map<number, number>()
    for (const character of characters) map.set(character.id, buildCharacterProfile(character, sessions).sessionCount)
    return map
  }, [characters, sessions])

  const sortedAccounts = useMemo(() => [...accounts].sort((a, b) => a.id - b.id), [accounts])
  const needServerFix = useMemo(
    () => characters.filter((character) => needsServerFix(character.server_name)),
    [characters],
  )
  const isFirstLoading = syncStatus === 'loading' && accounts.length === 0 && characters.length === 0

  return (
    <div className="roster-page my-characters-page">
      <div className="schedule-head">
        <div>
          <h2 className="schedule-head__title">我的账号/角色</h2>
          <p className="schedule-head__desc">
            共 {accounts.length} 个剑网三账号 · {characters.length} 个角色 · 同一剑网三账号下的角色不能同时进同一队，也不能同时参加同一时间段的两场约战
          </p>
        </div>
        <button type="button" className="btn btn--primary" onClick={onCreateAccount}>
          <span className="btn__plus" aria-hidden="true">
            ＋
          </span>
          新建剑网三账号
        </button>
      </div>

      {needServerFix.length > 0 && (
        <div className="my-characters-notice" role="status">
          <strong>有 {needServerFix.length} 个角色需要补全 / 规范区服：</strong>
          {needServerFix.map((character) => character.nickname).join('、')}
          <span>
            这些角色多来自旧身份自动迁移（原身份名已作为角色昵称），请点击对应角色的「编辑」把区服填写为具体区服名（例如 梦江南、唯我独尊、飞龙在天）。
          </span>
        </div>
      )}

      {isFirstLoading && (
        <div className="roster-grid" aria-label="正在加载我的账号与角色">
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

      {syncStatus === 'error' && accounts.length === 0 && characters.length === 0 && (
        <div className="empty-panel empty-panel--error">
          <strong>账号与角色数据加载失败</strong>
          <p>{syncError || '请检查网络后重试'}</p>
          <button type="button" className="btn btn--soft" onClick={onRetrySync}>
            重新同步
          </button>
        </div>
      )}

      {!isFirstLoading &&
        !(syncStatus === 'error' && accounts.length === 0 && characters.length === 0) &&
        accounts.length === 0 && (
          <div className="empty-panel">
            <span className="empty-panel__icon" aria-hidden="true">
              号
            </span>
            <strong>你还没有剑网三账号</strong>
            <p>
              先新建一个剑网三账号（名称 / 备注可自定义，仅用于内部分组与同账号互斥，不会显示在公开排班卡片上），再在账号下添加角色。
            </p>
            <button type="button" className="btn btn--primary" onClick={onCreateAccount}>
              ＋ 新建剑网三账号
            </button>
          </div>
        )}

      {sortedAccounts.map((account) => {
        const accountChars = characters
          .filter((character) => character.jx3_account_id === account.id)
          .sort((a, b) => Number(a.is_archived) - Number(b.is_archived) || a.id - b.id)
        return (
          <section className="my-account-panel" key={account.id} data-account={account.id}>
            <header className="my-account-panel__head">
              <div className="my-account-panel__title">
                <span className="roster-account-group__label">剑网三账号</span>
                <h3>{account.name}</h3>
                {account.note && <span className="my-account-panel__note">{account.note}</span>}
                <span className="roster-account-group__count">{accountChars.length} 个角色</span>
              </div>
              <div className="my-account-panel__actions">
                <button type="button" className="btn btn--soft btn--sm" onClick={() => onAddCharacter(account.id)}>
                  ＋ 添加角色
                </button>
                <button type="button" className="btn btn--ghost btn--sm" onClick={() => onEditAccount(account)}>
                  重命名 / 备注
                </button>
                <button
                  type="button"
                  className="btn btn--ghost btn--sm btn--danger-text"
                  onClick={() => onDeleteAccount(account)}
                >
                  删除账号
                </button>
              </div>
            </header>
            <p className="my-account-panel__hint">
              账号名称仅用于内部分组与同账号互斥校验，不会展示在公开排班卡片上；公开卡片只显示用户、角色昵称、区服与心法。
            </p>
            {accountChars.length === 0 ? (
              <div className="my-account-panel__empty">
                <span>这个账号下还没有角色。</span>
                <button type="button" className="btn btn--primary btn--sm" onClick={() => onAddCharacter(account.id)}>
                  ＋ 添加第一个角色
                </button>
              </div>
            ) : (
              <div className="roster-grid">
                {accountChars.map((character) => (
                  <CharacterCard
                    key={character.id}
                    character={character}
                    skill={getCharacterSkill(character, skillMap)}
                    sessionCount={sessionCountByCharacter.get(character.id) ?? 0}
                    canEdit
                    onOpenProfile={onOpenProfile}
                    onEdit={onEditCharacter}
                    onToggleArchive={onToggleArchive}
                    onDelete={onDeleteCharacter}
                  />
                ))}
              </div>
            )}
          </section>
        )
      })}
    </div>
  )
}
