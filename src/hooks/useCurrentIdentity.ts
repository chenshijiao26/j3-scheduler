import { useCallback, useState } from 'react'

/** 当前群友昵称保存在 localStorage 的键名（刷新后自动恢复） */
const NICKNAME_STORAGE_KEY = 'j3-scheduler:current-nickname'

function readStoredNickname(): string {
  try {
    return window.localStorage.getItem(NICKNAME_STORAGE_KEY) ?? ''
  } catch {
    // 隐私模式等场景下 localStorage 不可用，退化为仅本次会话有效
    return ''
  }
}

/**
 * 当前群友身份（轻量级身份切换）。
 *
 * 对应需求：每个群友可在右上角选择或填写自己的群友昵称作为「当前登录身份」，
 * 刷新后应记住当前选择。
 *
 * 说明：这个昵称就是业务上的「创建人 / 报名人」标识，写入 localStorage；
 * 它不等同于云服务登录账号（后者只负责拿到云数据库的写入权限）。
 */
export function useCurrentIdentity() {
  const [currentNickname, setCurrentNicknameState] = useState<string>(() => readStoredNickname())

  const setCurrentNickname = useCallback((nickname: string) => {
    const trimmed = nickname.trim()
    setCurrentNicknameState(trimmed)
    try {
      if (trimmed) {
        window.localStorage.setItem(NICKNAME_STORAGE_KEY, trimmed)
      } else {
        window.localStorage.removeItem(NICKNAME_STORAGE_KEY)
      }
    } catch {
      // localStorage 不可用时忽略持久化失败，内存里的选择仍然生效
    }
  }, [])

  return {
    currentNickname,
    hasIdentity: currentNickname.length > 0,
    setCurrentNickname,
  }
}
