import type { Skill } from '../types/models'

/** 昵称首字（中文取第一个字，英文取首字母大写），用作头像占位 */
export function getInitial(nickname: string): string {
  const trimmed = nickname.trim()
  if (!trimmed) return '?'
  return Array.from(trimmed)[0].toUpperCase()
}

/** 席位名称：1 → 队员一，2 → 队员二，3 → 队员三 */
export function getSeatLabel(seatIndex: number): string {
  return ['队员一', '队员二', '队员三'][seatIndex - 1] ?? `队员${seatIndex}`
}

/** 心法图标里的文字，缺省取名称前两个字 */
export function getSkillBadgeText(skill: Skill): string {
  if (skill.icon_text && skill.icon_text.trim()) return skill.icon_text.trim().slice(0, 2)
  return skill.name.slice(0, 2)
}

/** 把十六进制颜色压暗，用来给图标做渐变的第二个色标（非法值回退到主色） */
export function darkenColor(hex: string, ratio = 0.32): string {
  const normalized = hex.replace('#', '')
  if (!/^[0-9a-fA-F]{6}$/.test(normalized)) return hex
  const channels = [0, 2, 4].map((offset) => {
    const value = parseInt(normalized.slice(offset, offset + 2), 16)
    return Math.max(0, Math.round(value * (1 - ratio)))
      .toString(16)
      .padStart(2, '0')
  })
  return `#${channels.join('')}`
}

/** 用 join 拼接 className，自动忽略 false / null / undefined */
export function cx(...classNames: Array<string | false | null | undefined>): string {
  return classNames.filter(Boolean).join(' ')
}
