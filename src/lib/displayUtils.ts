import type { Skill } from '../types/models'

/** 昵称首字（中文取第一个字，英文取首字母大写），用作头像占位 */
export function getInitial(nickname: string): string {
  const trimmed = nickname.trim()
  if (!trimmed) return '?'
  return Array.from(trimmed)[0].toUpperCase()
}

const CN_DIGITS = ['零', '一', '二', '三', '四', '五', '六', '七', '八', '九']
const CN_TENS = ['', '十', '二十', '三十']

/**
 * 席位名称（V2 阶段 3 支持动态人数）：
 * 1 → 队员一，2 → 队员二 … 10 → 队员十，11 → 队员十一 … 25 → 队员二十五。
 */
export function getSeatLabel(seatIndex: number): string {
  if (!Number.isInteger(seatIndex) || seatIndex < 1 || seatIndex > 99) return `队员${seatIndex}`
  if (seatIndex <= 10) return `队员${seatIndex === 10 ? '十' : CN_DIGITS[seatIndex]}`
  const tens = Math.floor(seatIndex / 10)
  const ones = seatIndex % 10
  return `队员${CN_TENS[tens]}${ones === 0 ? '' : CN_DIGITS[ones]}`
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
