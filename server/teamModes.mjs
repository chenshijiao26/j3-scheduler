/**
 * 组队模式目录（服务端权威定义，前端 src/lib/teamModes.ts 保持一致）。
 *
 * 规则（V2 阶段 3）：
 *  - 2 人模式（22PVP）固定 2 人，不可自定义；
 *  - 其余模式上限为 maxSize，创建时允许自定义实际队伍人数（2 ~ maxSize）；
 *  - 场次席位按实际队伍人数动态生成（队员一 … 队员N）。
 */
export const TEAM_MODES = [
  { key: '22PVP', name: '22PVP模式', groupSize: 2, maxSize: 2, fixedSize: true },
  { key: '33PVP', name: '33PVP模式', groupSize: 3, maxSize: 3, fixedSize: false },
  { key: 'YANGDAO', name: '扬刀大会', groupSize: 3, maxSize: 3, fixedSize: false },
  { key: '55PVP', name: '55PVP模式', groupSize: 5, maxSize: 5, fixedSize: false },
  { key: 'JUEJING', name: '绝境战场', groupSize: 5, maxSize: 5, fixedSize: false },
  { key: 'DUNGEON10', name: '10人周常副本', groupSize: 10, maxSize: 10, fixedSize: false },
  { key: 'RAID25_NORMAL', name: '25人普通周常', groupSize: 25, maxSize: 25, fixedSize: false },
  { key: 'RAID25_CHALLENGE', name: '25挑战周常', groupSize: 25, maxSize: 25, fixedSize: false },
]

export const DEFAULT_TEAM_MODE_KEY = '33PVP'

const MODES_BY_KEY = new Map(TEAM_MODES.map((mode) => [mode.key, mode]))

/** 按 key 查找组队模式；不存在返回 null（由调用方给出中文报错） */
export function findTeamMode(key) {
  return MODES_BY_KEY.get(String(key || '').trim()) || null
}

/** 取默认模式（找不到时回退到 33PVP） */
export function getTeamModeOrDefault(key) {
  return findTeamMode(key) || MODES_BY_KEY.get(DEFAULT_TEAM_MODE_KEY)
}

/** 把实际队伍人数收敛到该模式允许的范围：固定模式强制为上限，其余为 2 ~ maxSize */
export function clampTeamSize(mode, rawSize) {
  if (mode.fixedSize) return mode.maxSize
  const size = Number(rawSize)
  if (!Number.isFinite(size)) return mode.maxSize
  const rounded = Math.round(size)
  return Math.min(mode.maxSize, Math.max(2, rounded))
}

const CN_DIGITS = ['零', '一', '二', '三', '四', '五', '六', '七', '八', '九']
const CN_TENS = ['', '十', '二十', '三十']

/** 席位中文名：1 → 队员一，10 → 队员十，21 → 队员二十一，25 → 队员二十五 */
export function getSeatLabel(seatIndex) {
  const index = Number(seatIndex)
  if (!Number.isInteger(index) || index < 1 || index > 99) return `队员${seatIndex}`
  if (index <= 10) return `队员${index === 10 ? '十' : CN_DIGITS[index]}`
  const tens = Math.floor(index / 10)
  const ones = index % 10
  return `队员${CN_TENS[tens]}${ones === 0 ? '' : CN_DIGITS[ones]}`
}
