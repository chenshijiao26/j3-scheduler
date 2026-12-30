import { useCallback, useEffect, useRef, useState } from 'react'
import { listSessions } from '../services/sessionService'
import { listTeammates, listTeammateSkills } from '../services/teammateService'
import { listSkills } from '../services/skillService'
import type { ArenaSession, Skill, Teammate, TeammateSkill } from '../types/models'

export type SyncStatus = 'loading' | 'synced' | 'error'

/** 定时轮询间隔：让其他群友的改动在 10 秒内自动出现在页面上 */
const POLL_INTERVAL_MS = 10_000

/**
 * 页面需要的全部云端数据：场次 + 队友 + 心法 + 队友擅长心法关联。
 *（日程页、队友名册页、心法图鉴页共用这一份数据，任何页面写入后 reload() 即可全站一致）
 *
 * 同步方式（云 SDK 没有提供实时订阅，采用简单可靠的「轮询 + 聚焦刷新」）：
 *  - 首次进入：加载并显示 loading；
 *  - 每 10 秒静默刷新一次；页面不可见时暂停轮询，节省请求；
 *  - 切回标签页 / 窗口重新获得焦点时立即刷新；
 *  - 新建、编辑等写操作成功后，由调用方主动调用 reload() 立即拉取最新数据。
 */
export function useScheduleData() {
  const [sessions, setSessions] = useState<ArenaSession[]>([])
  const [teammates, setTeammates] = useState<Teammate[]>([])
  const [teammateSkills, setTeammateSkills] = useState<TeammateSkill[]>([])
  const [skills, setSkills] = useState<Skill[]>([])
  const [status, setStatus] = useState<SyncStatus>('loading')
  const [errorMessage, setErrorMessage] = useState('')
  const [lastSyncedAt, setLastSyncedAt] = useState<number | null>(null)
  const loadedOnceRef = useRef(false)

  const loadAll = useCallback(async (showLoading: boolean) => {
    if (showLoading) setStatus('loading')

    try {
      // 四张表并行读取；全部成功才一起更新，避免页面出现半新半旧的数据
      const [nextSessions, nextTeammates, nextTeammateSkills, nextSkills] = await Promise.all([
        listSessions(),
        listTeammates(),
        listTeammateSkills(),
        listSkills(),
      ])
      setSessions(nextSessions)
      setTeammates(nextTeammates)
      setTeammateSkills(nextTeammateSkills)
      setSkills(nextSkills)
      setStatus('synced')
      setErrorMessage('')
      setLastSyncedAt(Date.now())
      loadedOnceRef.current = true
    } catch (error) {
      // 刷新失败时保留上一次成功的数据，只把同步状态标成异常，页面顶部可点击重试
      setStatus('error')
      setErrorMessage(error instanceof Error ? error.message : '同步数据失败，请稍后重试')
    }
  }, [])

  useEffect(() => {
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
  }, [loadAll])

  return {
    sessions,
    teammates,
    teammateSkills,
    skills,
    status,
    errorMessage,
    lastSyncedAt,
    /** 写操作成功后立即刷新 */
    reload: useCallback(() => loadAll(false), [loadAll]),
    /** 同步异常时用户点击重试 */
    retry: useCallback(() => loadAll(!loadedOnceRef.current), [loadAll]),
  }
}
