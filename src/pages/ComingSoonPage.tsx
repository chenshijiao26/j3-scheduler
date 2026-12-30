interface ComingSoonPageProps {
  icon: string
  title: string
  description: string
  stageLabel: string
}

/**
 * 第二阶段才会上线的页面占位（队友名册 / 心法图鉴）。
 * 第一阶段先把导航与页面骨架搭好，避免一次性堆完所有功能。
 */
export function ComingSoonPage({ icon, title, description, stageLabel }: ComingSoonPageProps) {
  return (
    <section className="coming-soon">
      <span className="coming-soon__icon" aria-hidden="true">
        {icon}
      </span>
      <span className="coming-soon__badge">{stageLabel}</span>
      <h2 className="coming-soon__title">{title}</h2>
      <p className="coming-soon__desc">{description}</p>
    </section>
  )
}
