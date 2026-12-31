import { useMemo, useState } from 'react'
import { CharacterCard } from '../components/characters/CharacterCard'
import type { SyncStatus } from '../hooks/useScheduleData'
import {
  buildCharacterProfile,
  buildRosterGroups,
  buildSkillMap,
  getCharacterSkill,
} from '../lib/characterUtils'
import type { ResolvedSession } from '../lib/scheduleUtils'
import type { Character, Jx3Account, Skill } from '../types/models'

interface RosterPageProps {
  accounts: Jx3Account[]
  characters: Character[]
  skills: Skill[]
  /** 已解析进行中场次：用于统计每个角色参与的场次数，并作为档案的数据来源 */
  sessions: ResolvedSession[]
  syncStatus: SyncStatus
  syncError: string
  /** 点击角色卡片查看角色档案 */
  onOpenProfile: (character: Character) => void
  /** 点击用户名查看用户档案 */
  onOpenUser: (userId: number, ownerUsername: string) => void
  /** 前往「我的账号/角色」管理自己的账号与角色 */
  onGoManage: () => void
  onRetrySync: () => void
}

/**
 * 角色名册页（V2.1 阶段 2）：
 *  - 按「用户 → 剑网三账号 → 角色」分组展示全站角色（含已归档，归档排后）；
 *  - 支持按用户 / 账号名称 / 角色昵称 / 区服 / 心法搜索；
 *  - 点击用户名查看用户档案，点击角色卡片查看角色档案（参与场次、已排席位、心法统计与全部排班安排，可复制）；
 *  - 名册只读；本人维护去「我的账号/角色」，管理员在管理后台治理任意账号与角色。
 */
export function RosterPage({
  accounts,
  characters,
  skills,
  sessions,
  syncStatus,
  syncError,
  onOpenProfile,
  onOpenUser,
  onGoManage,
  onRetrySync,
}: RosterPageProps) {
  const [keyword, setKeyword] = useState('')
  const skillMap = useMemo(() => buildSkillMap(skills), [skills])
  const groups = useMemo(() => buildRosterGroups(accounts, characters), [accounts, characters])

  const sessionCountByCharacter = useMemo(() => {
    const map = new Map<number, number>()
    for (const character of characters) map.set(character.id, buildCharacterProfile(character, sessions).sessionCount)
    return map
  }, [characters, sessions])

  const normalized = keyword.trim().toLowerCase()
  const filteredGroups = useMemo(() => {
    if (!normalized) return groups
    return groups
      .map((userGroup) => {
        const accountsFiltered = userGroup.accounts
          .map(({ account, characters: accountChars }) => {
            const chars = accountChars.filter((character) => {
              const skill = skillMap.get(character.skill_id)
              const haystack = [
                character.nickname,
                character.server_name ?? '',
                skill?.name ?? '',
                skill?.sect ?? '',
                userGroup.ownerUsername,
                account.name,
                account.note ?? '',
              ]
                .join(' ')
                .toLowerCase()
              return haystack.includes(normalized)
            })
            return { account, characters: chars }
          })
          .filter((entry) => entry.characters.length > 0)
        return { ...userGroup, accounts: accountsFiltered }
      })
      .filter((userGroup) => userGroup.accounts.length > 0)
  }, [groups, normalized, skillMap])

  const totalMatches = filteredGroups.reduce(
    (sum, userGroup) => sum + userGroup.accounts.reduce((acc, item) => acc + item.characters.length, 0),
    0,
  )
  const isFirstLoading = syncStatus === 'loading' && characters.length === 0

  return (
    <div className="roster-page">
      <div className="schedule-head">
        <div>
          <h2 className="schedule-head__title">角色名册</h2>
          <p className="schedule-head__desc">
            共 {accounts.length} 个剑网三账号 · {characters.length} 个角色 · 按「用户 → 剑网三账号 → 角色」分组，点击角色或用户查看档案与全部排班
          </p>
        </div>
        <button type="button" className="btn btn--soft" onClick={onGoManage}>
          管理我的账号/角色
        </button>
      </div>

      {characters.length > 0 && (
        <div className="roster-toolbar">
          <input
            type="search"
            className="roster-toolbar__search"
            placeholder="搜索用户 / 剑网三账号 / 角色昵称 / 区服 / 心法…"
            aria-label="搜索角色名册"
            value={keyword}
            onChange={(event) => setKeyword(event.target.value)}
          />
          {normalized && (
            <span className="roster-toolbar__result">
              匹配 {totalMatches} 个角色
              <button type="button" className="btn btn--ghost btn--sm" onClick={() => setKeyword('')}>
                清空
              </button>
            </span>
          )}
        </div>
      )}

      {isFirstLoading && (
        <div className="roster-grid" aria-label="正在加载角色名册">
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

      {syncStatus === 'error' && characters.length === 0 && (
        <div className="empty-panel empty-panel--error">
          <strong>角色名册加载失败</strong>
          <p>{syncError || '请检查网络后重试'}</p>
          <button type="button" className="btn btn--soft" onClick={onRetrySync}>
            重新同步
          </button>
        </div>
      )}

      {!isFirstLoading && !(syncStatus === 'error' && characters.length === 0) && characters.length === 0 && (
        <div className="empty-panel">
          <span className="empty-panel__icon" aria-hidden="true">
            角
          </span>
          <strong>名册里还没有角色</strong>
          <p>去「我的账号/角色」创建剑网三账号并添加角色（角色昵称 · 区服 · 心法），之后就能在排班与报名时选用。</p>
          <button type="button" className="btn btn--primary" onClick={onGoManage}>
            ＋ 去创建角色
          </button>
        </div>
      )}

      {characters.length > 0 && totalMatches === 0 && (
        <div className="empty-panel">
          <span className="empty-panel__icon" aria-hidden="true">
            寻
          </span>
          <strong>没有找到匹配的角色</strong>
          <p>换一个关键词（角色昵称、区服、心法、用户或账号名）再试试。</p>
          <button type="button" className="btn btn--soft" onClick={() => setKeyword('')}>
            清空搜索
          </button>
        </div>
      )}

      {filteredGroups.map((userGroup) => (
        <section className="roster-user-group" key={userGroup.userId} data-user={userGroup.ownerUsername}>
          <header className="roster-user-group__head">
            <button
              type="button"
              className="roster-user-group__user"
              onClick={() => onOpenUser(userGroup.userId, userGroup.ownerUsername)}
              title={`查看 ${userGroup.ownerUsername} 的用户档案`}
            >
              <span className="roster-user-group__avatar" aria-hidden="true">
                {userGroup.ownerUsername.slice(0, 1).toUpperCase()}
              </span>
              <span className="roster-user-group__text">
                <strong>用户：{userGroup.ownerUsername}</strong>
                <small>
                  {userGroup.accounts.length} 个剑网三账号 · {userGroup.characters.length} 个角色 · 点击查看用户档案
                </small>
              </span>
            </button>
          </header>

          {userGroup.accounts.map(({ account, characters: accountChars }) => (
            <div className="roster-account-group" key={account.id} data-account={account.id}>
              <div className="roster-account-group__head">
                <span className="roster-account-group__label">剑网三账号</span>
                <strong>{account.name}</strong>
                {account.note && <span className="roster-account-group__note">{account.note}</span>}
                <span className="roster-account-group__count">{accountChars.length} 个角色</span>
              </div>
              <div className="roster-grid">
                {accountChars.map((character) => (
                  <CharacterCard
                    key={character.id}
                    character={character}
                    skill={getCharacterSkill(character, skillMap)}
                    sessionCount={sessionCountByCharacter.get(character.id) ?? 0}
                    canEdit={false}
                    onOpenProfile={onOpenProfile}
                  />
                ))}
              </div>
            </div>
          ))}
        </section>
      ))}
    </div>
  )
}
