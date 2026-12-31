import { useMemo, useState } from 'react'
import { cx, darkenColor, getInitial } from '../../lib/displayUtils'
import { buildSkillMap, buildRosterGroups } from '../../lib/characterUtils'
import { roleTagClass } from '../../lib/skillCatalog'
import { formatServerName } from '../../lib/serverName'
import type { Character, Jx3Account, Skill } from '../../types/models'

interface CharacterPickerProps {
  accounts: Jx3Account[]
  characters: Character[]
  skills: Skill[]
  /** 当前已选中的角色 id（单选） */
  selectedCharacterId?: number | null
  /** 返回该角色的禁用原因（null / undefined 表示可选），例如「该剑网三账号已在本队伍中」 */
  getDisabledReason?: (character: Character) => string | null
  onSelect: (character: Character) => void
  disabled?: boolean
  searchPlaceholder?: string
  /** aria-label 前缀 */
  label?: string
}

/**
 * 角色选择器（V2.1 阶段 2）：按「用户 → 剑网三账号 → 角色」分组展示，可搜索。
 *  - 支持按角色昵称、区服、心法、用户名、账号名称搜索；
 *  - 通过 getDisabledReason 置灰并提示原因：「该剑网三账号已在本队伍中」/ 同时段其他约战冲突 / 已归档；
 *  - 选中后由上层回填到席位或报名表单。
 */
export function CharacterPicker({
  accounts,
  characters,
  skills,
  selectedCharacterId = null,
  getDisabledReason,
  onSelect,
  disabled = false,
  searchPlaceholder = '搜索角色昵称 / 区服 / 心法 / 用户…',
  label = '选择角色',
}: CharacterPickerProps) {
  const [keyword, setKeyword] = useState('')
  const skillMap = useMemo(() => buildSkillMap(skills), [skills])
  const groups = useMemo(() => buildRosterGroups(accounts, characters), [accounts, characters])

  const normalized = keyword.trim().toLowerCase()
  const filteredGroups = useMemo(() => {
    return groups
      .map((userGroup) => {
        const matchedAccounts = userGroup.accounts
          .map(({ account, characters: accountChars }) => {
            const matchedChars = accountChars.filter((character) => {
              if (!normalized) return true
              const skill = skillMap.get(character.skill_id)
              const haystack = [
                character.nickname,
                character.server_name ?? '',
                skill?.name ?? '',
                skill?.sect ?? '',
                character.owner_username,
                account.name,
              ]
                .join(' ')
                .toLowerCase()
              return haystack.includes(normalized)
            })
            return { account, characters: matchedChars }
          })
          .filter((entry) => entry.characters.length > 0)
        return { ...userGroup, accounts: matchedAccounts }
      })
      .filter((userGroup) => userGroup.accounts.length > 0)
  }, [groups, normalized, skillMap])

  const totalMatches = filteredGroups.reduce(
    (sum, userGroup) => sum + userGroup.accounts.reduce((acc, item) => acc + item.characters.length, 0),
    0,
  )

  return (
    <div className="char-picker" role="group" aria-label={label}>
      <div className="char-picker__search">
        <input
          type="search"
          value={keyword}
          placeholder={searchPlaceholder}
          aria-label={`${label}：搜索`}
          disabled={disabled}
          onChange={(event) => setKeyword(event.target.value)}
        />
      </div>

      {totalMatches === 0 && (
        <p className="form-hint char-picker__empty">没有匹配的角色，换个关键词再试试。</p>
      )}

      {filteredGroups.map((userGroup) => (
        <div className="char-picker__user" key={userGroup.userId} data-user={userGroup.ownerUsername}>
          <div className="char-picker__user-head">
            <span className="char-picker__user-label">用户</span>
            <strong>{userGroup.ownerUsername}</strong>
          </div>
          {userGroup.accounts.map(({ account, characters: accountChars }) => (
            <div className="char-picker__account" key={account.id} data-account={account.id}>
              <div className="char-picker__account-head">
                <span className="char-picker__account-label">剑网三账号</span>
                <span className="char-picker__account-name">{account.name}</span>
              </div>
              <div className="char-picker__options">
                {accountChars.map((character) => {
                  const skill = skillMap.get(character.skill_id)
                  const reason = getDisabledReason?.(character) ?? null
                  const active = selectedCharacterId === character.id
                  const blocked = Boolean(reason) || disabled || character.is_archived
                  const avatarColor = character.avatar_color || '#2563EB'
                  return (
                    <button
                      key={character.id}
                      type="button"
                      className={cx('char-picker__option', active && 'is-active', blocked && 'is-disabled')}
                      aria-pressed={active}
                      disabled={blocked}
                      title={reason || character.nickname}
                      onClick={() => onSelect(character)}
                    >
                      <span
                        className="char-picker__avatar"
                        style={{ background: `linear-gradient(140deg, ${avatarColor}, ${darkenColor(avatarColor)})` }}
                        aria-hidden="true"
                      >
                        {getInitial(character.nickname)}
                      </span>
                      <span className="char-picker__text">
                        <strong>
                          {character.nickname}
                          {character.is_archived && <span className="identity-badge identity-badge--archived">已归档</span>}
                        </strong>
                        <small>
                          {formatServerName(character.server_name)}
                          {skill ? ` · ${skill.name}` : ' · 未设置心法'}
                          {skill?.role_tag && (
                            <span className={cx('role-tag role-tag--sm', roleTagClass(skill.role_tag))}>{skill.role_tag}</span>
                          )}
                        </small>
                        {reason && <em className="char-picker__reason">{reason}</em>}
                      </span>
                      {active && (
                        <span className="char-picker__check" aria-hidden="true">
                          ✓
                        </span>
                      )}
                    </button>
                  )
                })}
              </div>
            </div>
          ))}
        </div>
      ))}
    </div>
  )
}
