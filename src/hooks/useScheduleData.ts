import { useCallback, useEffect, useRef, useState } from 'react'
import { POLL_INTERVAL_MS, apiGet } from '../lib/apiClient'
import type { ArenaSession, GameIdentity, IdentitySkill, Skill } from '../types/models'

export type SyncStatus = 'loading' | 'synced' | 'error'

interface BootstrapPayload {
  sessions: ArenaSession[]
  identities: GameIdentity[]
  identitySkills: IdentitySkill[]
  skills: Skill[]
}

/**
 * 登录后需要的数据：场次 + 游戏身份 + 身份心法 + 心法图鉴。
 *
 * 同步方式（自建后端，一次请求拿全量数据，默认每 30 秒轮询）：
 *  - 未登录时 enabled=false，完全不请求业务数据；
 *  - 页面不可见时暂停轮询，切回标签页 / 窗口聚焦立即刷新；
 *  - 写操作成功后由调用方 reload() 主动拉取最新数据。
 */
export function useScheduleData(enabled: boolean) {
  const [sessions, setSessions] = useState<ArenaSession[]>([])
  const [identities, setIdentities] = useState<GameIdentity[]>([])
  const [identitySkills, setIdentitySkills] = useState<IdentitySkill[]>([])
  const [skills, setSkills] = useState<Skill[]>([])
  const [status, setStatus] = useState<SyncStatus>('loading')
  const [errorMessage, setErrorMessage] = useState('')
  const [lastSyncedAt, setLastSyncedAt] = useState<number | null>(null)
  const loadedOnceRef = useRef(false)

  const loadAll = useCallback(async (showLoading: boolean) => {
    if (!enabled) return
    if (showLoading) setStatus('loading')

    try {
      const payload = await apiGet<BootstrapPayload>('/api/bootstrap')
      setSessions(payload.sessions)
      setIdentities(payload.identities)
      setIdentitySkills(payload.identitySkills)
      setSkills(payload.skills)
      setStatus('synced')
      setErrorMessage('')
      setLastSyncedAt(Date.now())
      loadedOnceRef.current = true
    } catch (error) {
      // 刷新失败时保留上一次成功的数据，只把同步状态标成异常
      setStatus('error')
      setErrorMessage(error instanceof Error ? error.message : '同步数据失败，请稍后重试')
    }
  }, [enabled])

  useEffect(() => {
    if (!enabled) {
      setSessions([])
      setIdentities([])
      setIdentitySkills([])
      setSkills([])
      setStatus('loading')
      setErrorMessage('')
      loadedOnceRef.current = false
      return
    }

    void loadAll(true)
    const timer = window.setInterval(() => {
      if (document.hidden) return
      void loadAll(!loadedOnceRef.current)
    }, POLL_INTERVAL_MS)

    const handleVisibilityChange = () => {
      if (!document.hidden) void loadAll(false)
    }
    const handleFocus = () => {
      void loadAll(false)
    }

    document.addEventListener('visibilitychange', handleVisibilityChange)
    window.addEventListener('focus', handleFocus)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', handleVisibilityChange)
      window.removeEventListener('focus', handleFocus)
    }
  }, [enabled, loadAll])

  return {
    sessions,
    identities,
    identitySkills,
    skills,
    status,
    errorMessage,
    lastSyncedAt,
    reload: useCallback(() => loadAll(false), [loadAll]),
    retry: useCallback(() => loadAll(!loadedOnceRef.current), [loadAll]),
  }
}
