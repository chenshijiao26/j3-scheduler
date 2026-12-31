import { useMemo, useState } from 'react'
import { cx } from '../../lib/displayUtils'
import { filterSkills, groupSkillsBySect, roleTagClass } from '../../lib/skillCatalog'
import type { Skill } from '../../types/models'

interface SkillPickerProps {
  skills: Skill[]
  /** 已选中的心法 id 列表（单选时传 [id] 或空数组） */
  selectedIds: number[]
  /** 点击某个心法：由上层根据单选 / 多选模式更新 selectedIds */
  onToggle: (skillId: number) => void
  /** 单选模式下已选项再点一次不取消（保持必选语义）；多选模式可取消 */
  multiple?: boolean
  disabled?: boolean
  /** 搜索框占位文案 */
  searchPlaceholder?: string
  /** aria-label 前缀，便于自动化测试与无障碍 */
  label?: string
}

/**
 * 心法选择器（V2.1 阶段 1）：按 19 门派 + 无相楼流派分组展示，支持按名称 / 门派 / 定位搜索。
 * 单选（报名席位、调整心法）与多选（旧版身份绑定心法）共用同一组件。
 */
export function SkillPicker({
  skills,
  selectedIds,
  onToggle,
  multiple = false,
  disabled = false,
  searchPlaceholder = '搜索心法名称 / 门派 / 定位…',
  label = '选择心法',
}: SkillPickerProps) {
  const [keyword, setKeyword] = useState('')
  const filtered = useMemo(() => filterSkills(skills, keyword), [skills, keyword])
  const groups = useMemo(() => groupSkillsBySect(filtered), [filtered])

  return (
    <div className="skill-picker skill-picker--grouped" role="group" aria-label={label}>
      <div className="skill-picker__search">
        <input
          type="search"
          value={keyword}
          placeholder={searchPlaceholder}
          aria-label={`${label}：搜索`}
          disabled={disabled}
          onChange={(event) => setKeyword(event.target.value)}
        />
      </div>

      {groups.length === 0 && (
        <p className="form-hint skill-picker__empty">没有匹配的心法，换个关键词再试试。</p>
      )}

      {groups.map((group) => (
        <div className="skill-picker__group" key={group.sect} data-sect={group.sect}>
          <div className="skill-picker__group-head">
            <span className="skill-picker__sect">{group.sect}</span>
            {group.kind === '流派' && <span className="sect-kind sect-kind--style">流派</span>}
            <span className="skill-picker__group-count">{group.skills.length}</span>
          </div>
          <div className="skill-picker__options">
            {group.skills.map((skill) => {
              const active = selectedIds.includes(skill.id)
              return (
                <button
                  key={skill.id}
                  type="button"
                  className={cx('skill-option', active && 'is-active')}
                  aria-pressed={active}
                  disabled={disabled}
                  data-skill-id={skill.id}
                  onClick={() => {
                    if (!multiple && active) return
                    onToggle(skill.id)
                  }}
                >
                  <i style={{ background: skill.color }} aria-hidden="true" />
                  <span className="skill-option__name">{skill.name}</span>
                  {skill.role_tag && (
                    <span className={cx('role-tag role-tag--sm', roleTagClass(skill.role_tag))}>{skill.role_tag}</span>
                  )}
                  {active && (
                    <span className="skill-option__check" aria-hidden="true">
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
  )
}
