import { cx } from '../../lib/displayUtils'
import type { TabKey } from '../../types/models'

interface TabNavProps {
  activeTab: TabKey
  onChange: (tab: TabKey) => void
}

const TABS: Array<{ key: TabKey; label: string }> = [
  { key: 'schedule', label: '群友接打日程' },
  { key: 'roster', label: '队友名册' },
  { key: 'skills', label: '心法图鉴' },
]

/** 导航标签页：群友接打日程 / 队友名册 / 心法图鉴 */
export function TabNav({ activeTab, onChange }: TabNavProps) {
  return (
    <nav className="tab-nav" aria-label="页面导航">
      {TABS.map((tab) => (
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
