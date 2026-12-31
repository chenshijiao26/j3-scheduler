import type { TeamModeKey } from '../types/models'

/** 组队模式定义（与服务端 server/teamModes.mjs 保持一致，服务端会再次校验） */
export interface TeamMode {
  key: TeamModeKey
  /** 展示名称，如「33PVP模式」 */
  name: string
  /** 所属人数档位：2 / 3 / 5 / 10 / 25 */
  groupSize: number
  /** 该模式允许的队伍人数上限 */
  maxSize: number
  /** 是否固定人数（2 人模式固定 2 人，不可自定义） */
  fixedSize: boolean
  /** 玩法简短说明（展示在表单下方） */
  hint: string
}

/**
 * 组队模式目录（V2 阶段 3）：
 *  - 2 人：22PVP模式（固定 2 人）
 *  - 3 人：33PVP模式、扬刀大会（上限 3，可自定义 2~3 人）
 *  - 5 人：55PVP模式、绝境战场（上限 5，可自定义 2~5 人）
 *  - 10 人：10人周常副本（上限 10，可自定义 2~10 人）
 *  - 25 人：25人普通周常、25挑战周常（上限 25，可自定义 2~25 人）
 */
export const TEAM_MODES: TeamMode[] = [
  { key: '22PVP', name: '22PVP模式', groupSize: 2, maxSize: 2, fixedSize: true, hint: '2 人竞技场，固定 2 人上阵' },
  { key: '33PVP', name: '33PVP模式', groupSize: 3, maxSize: 3, fixedSize: false, hint: '3 人竞技场，默认 3 人，也可只组 2 人' },
  { key: 'YANGDAO', name: '扬刀大会', groupSize: 3, maxSize: 3, fixedSize: false, hint: '3 人玩法，可自定义 2~3 人' },
  { key: '55PVP', name: '55PVP模式', groupSize: 5, maxSize: 5, fixedSize: false, hint: '5 人竞技场，可自定义 2~5 人' },
  { key: 'JUEJING', name: '绝境战场', groupSize: 5, maxSize: 5, fixedSize: false, hint: '5 人战场玩法，可自定义 2~5 人' },
  { key: 'DUNGEON10', name: '10人周常副本', groupSize: 10, maxSize: 10, fixedSize: false, hint: '10 人周常副本，可自定义 2~10 人' },
  { key: 'RAID25_NORMAL', name: '25人普通周常', groupSize: 25, maxSize: 25, fixedSize: false, hint: '25 人团队副本（普通），可自定义 2~25 人' },
  { key: 'RAID25_CHALLENGE', name: '25挑战周常', groupSize: 25, maxSize: 25, fixedSize: false, hint: '25 人团队副本（挑战），可自定义 2~25 人' },
]

export const DEFAULT_TEAM_MODE_KEY: TeamModeKey = '33PVP'

const MODE_BY_KEY = new Map(TEAM_MODES.map((mode) => [mode.key, mode]))

/** 按 key 查找组队模式；历史数据缺少 mode 或未知 key 时回退到默认 33PVP */
export function findTeamMode(key: string | null | undefined): TeamMode {
  return MODE_BY_KEY.get(key as TeamModeKey) ?? MODE_BY_KEY.get(DEFAULT_TEAM_MODE_KEY)!
}

/** 取模式展示名称（未知模式回退默认模式名称） */
export function getTeamModeName(key: string | null | undefined): string {
  return findTeamMode(key).name
}

/**
 * 把队伍人数收敛到该模式允许的范围：
 * 固定模式（22PVP）强制为上限；其余为 2 ~ maxSize，非法值回退为上限。
 */
export function clampTeamSize(mode: TeamMode, rawSize: number | null | undefined): number {
  if (mode.fixedSize) return mode.maxSize
  const size = Number(rawSize)
  if (!Number.isFinite(size)) return mode.maxSize
  return Math.min(mode.maxSize, Math.max(2, Math.round(size)))
}

/** 表单里按人数档位分组的模式列表（用于 optgroup 展示） */
export function groupTeamModesBySize(): Array<{ groupSize: number; modes: TeamMode[] }> {
  const sizes = Array.from(new Set(TEAM_MODES.map((mode) => mode.groupSize)))
  return sizes.map((groupSize) => ({
    groupSize,
    modes: TEAM_MODES.filter((mode) => mode.groupSize === groupSize),
  }))
}
