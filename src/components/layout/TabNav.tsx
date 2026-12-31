import { cx } from '../../lib/displayUtils'
import type { TabKey, UserRole } from '../../types/models'

interface TabNavProps {
  activeTab: TabKey
  role: UserRole
  onChange: (tab: TabKey) => void
}

/** 导航标签页：我的账号/角色所有人可见；管理后台仅管理员 / 超级管理员可见 */
export function TabNav({ activeTab, role, onChange }: TabNavProps) {
  const isAdmin = role === 'admin' || role === 'super_admin'
  const tabs: Array<{ key: TabKey; label: string }> = [
    { key: 'schedule', label: '群友接打日程' },
    { key: 'roster', label: '角色名册' },
    { key: 'characters', label: '我的账号/角色' },
    { key: 'skills', label: '心法图鉴' },
    ...(isAdmin ? [{ key: 'admin' as TabKey, label: '管理后台' }] : []),
  ]

  return (
    <nav className="tab-nav" aria-label="页面导航">
      {tabs.map((tab) => (
        <button
          key={tab.key}
          type="button"
          className={cx('tab-nav__item', activeTab === tab.key && 'is-active')}
          onClick={() => onChange(tab.key)}
          aria-current={activeTab === tab.key ? 'page' : undefined}
        >
          {tab.label}
        </button>
      ))}
    </nav>
  )
}
