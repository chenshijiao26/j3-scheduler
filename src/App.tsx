import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { LoginModal } from './components/auth/LoginModal'
import { TabNav } from './components/layout/TabNav'
import { TopBar, type ScheduleStats } from './components/layout/TopBar'
import { SessionFormModal } from './components/schedule/SessionFormModal'
import { useAuthSession } from './hooks/useAuthSession'
import { useCurrentIdentity } from './hooks/useCurrentIdentity'
import { useScheduleData } from './hooks/useScheduleData'
import { toDateKey } from './lib/dateUtils'
import { resolveSessions } from './lib/scheduleUtils'
import { ComingSoonPage } from './pages/ComingSoonPage'
import { SchedulePage } from './pages/SchedulePage'
import { createSession } from './services/sessionService'
import type { NewSessionInput, TabKey } from './types/models'

/**
 * 应用根组件：负责把「身份 / 登录态 / 云端数据」三份状态串起来，
 * 并按当前标签页渲染对应页面。
 */
export default function App() {
  const [activeTab, setActiveTab] = useState<TabKey>('schedule')
  const [identityOpen, setIdentityOpen] = useState(false)
  const [loginModalOpen, setLoginModalOpen] = useState(false)
  const [loginReason, setLoginReason] = useState<string | null>(null)
  const [createModalOpen, setCreateModalOpen] = useState(false)
  // 新建场次成功后，通知日程页跳到对应日期（nonce 保证同一日期也能重复触发）
  const [focusTarget, setFocusTarget] = useState<{ dateKey: string; nonce: number } | null>(null)
  const [toast, setToast] = useState<string | null>(null)
  const toastTimerRef = useRef<number | null>(null)

  const auth = useAuthSession()
  const identity = useCurrentIdentity()
  const scheduleData = useScheduleData()
  const { sessions, teammates, skills, status, errorMessage, lastSyncedAt, reload, retry } = scheduleData

  /** 顶部轻提示 */
  const showToast = useCallback((message: string) => {
    setToast(message)
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current)
    toastTimerRef.current = window.setTimeout(() => setToast(null), 3200)
  }, [])

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current)
    }
  }, [])

  // 把场次与队友 / 心法关联起来，得到卡片直接可用的展示数据
  const resolvedSessions = useMemo(() => resolveSessions(sessions, teammates, skills), [sessions, teammates, skills])

  // 顶部四个实时统计数字
  const stats: ScheduleStats = useMemo(
    () => ({
      sessions: resolvedSessions.length,
      seats: resolvedSessions.reduce((total, session) => total + session.readyCount, 0),
      teammates: teammates.length,
      skills: skills.length,
    }),
    [resolvedSessions, teammates.length, skills.length],
  )

  const authUserLabel = auth.session?.user
    ? auth.session.user.name || auth.session.user.email || '已登录'
    : null

  /** 打开云服务登录弹窗（已登录时直接忽略） */
  const requestLogin = useCallback(
    (reason?: string) => {
      if (auth.status === 'authenticated') return
      if (auth.status === 'initializing') {
        showToast('正在恢复登录状态，请稍候再试')
        return
      }
      setLoginReason(reason ?? null)
      setLoginModalOpen(true)
    },
    [auth.status, showToast],
  )

  const handleSelectNickname = useCallback(
    (nickname: string) => {
      identity.setCurrentNickname(nickname)
      showToast(`当前身份已切换为「${nickname}」`)
    },
    [identity, showToast],
  )

  const handleSignOut = useCallback(async () => {
    try {
      await auth.signOut()
      showToast('已退出云服务登录，当前为只读状态')
    } catch {
      showToast('退出登录失败，请稍后重试')
    }
  }, [auth, showToast])

  /**
   * 点击「新建场次」：
   *  1. 还没有群友身份 → 弹出右上角身份选择；
   *  2. 还没有云服务登录 → 弹出免密登录弹窗（云端只允许已登录用户写入）；
   *  3. 条件都满足 → 打开新建场次表单。
   */
  const handleNewSession = useCallback(() => {
    if (!identity.hasIdentity) {
      setIdentityOpen(true)
      showToast('请先在右上角选择或填写你的群友昵称')
      return
    }
    if (auth.status !== 'authenticated') {
      requestLogin('创建场次需要先完成一次免密登录，登录后即可把安排保存到云端。')
      return
    }
    setCreateModalOpen(true)
  }, [auth.status, identity.hasIdentity, requestLogin, showToast])

  /**
   * 提交新建场次表单：写入云端数据库。
   * 创建人 = 当前群友昵称（用于第三阶段的创建人权限判断）。
   */
  const handleCreateSession = useCallback(
    async (input: NewSessionInput) => {
      if (!identity.currentNickname) throw new Error('请先选择你的群友昵称')
      const creatorTeammate = teammates.find((teammate) => teammate.nickname === identity.currentNickname) ?? null

      const created = await createSession(input, identity.currentNickname, creatorTeammate?.id ?? null)

      setCreateModalOpen(false)
      setFocusTarget({ dateKey: created.play_date, nonce: Date.now() })
      showToast('场次已创建，已同步给所有群友')
      await reload()
    },
    [identity.currentNickname, teammates, reload, showToast],
  )

  return (
    <div className="app">
      <TopBar
        stats={stats}
        syncStatus={status}
        lastSyncedAt={lastSyncedAt}
        onRetrySync={retry}
        currentNickname={identity.currentNickname}
        teammates={teammates}
        identityOpen={identityOpen}
        onIdentityOpenChange={setIdentityOpen}
        authStatus={auth.status}
        authUserLabel={authUserLabel}
        onSelectNickname={handleSelectNickname}
        onRequestLogin={() => requestLogin('登录后即可新建、编辑场次并参与报名。')}
        onSignOut={handleSignOut}
      />

      <main className="app-main">
        <div className="app-container">
          <TabNav activeTab={activeTab} onChange={setActiveTab} />

          {auth.callbackError && (
            <div className="alert-banner" role="alert">
              <span>{auth.callbackError}</span>
              <button type="button" onClick={auth.clearCallbackError}>
                知道了
              </button>
            </div>
          )}

          {activeTab === 'schedule' && (
            <SchedulePage
              sessions={resolvedSessions}
              syncStatus={status}
              syncError={errorMessage}
              focusTarget={focusTarget}
              onNewSession={handleNewSession}
              onRetrySync={retry}
            />
          )}

          {activeTab === 'roster' && (
            <ComingSoonPage
              icon="友"
              stageLabel="第二阶段上线"
              title="队友名册"
              description="这里会展示所有群友卡片：头像、昵称、关联角色与擅长心法，支持新增、编辑、删除队友，以及点击卡片查看「队友档案」。"
            />
          )}

          {activeTab === 'skills' && (
            <ComingSoonPage
              icon="诀"
              stageLabel="第二阶段上线"
              title="心法图鉴"
              description="这里会展示全部心法名称与颜色标识，支持新增和编辑心法，排班时即可在下拉或点选中使用。"
            />
          )}
        </div>
      </main>

      {loginModalOpen && (
        <LoginModal
          reason={loginReason}
          onClose={() => setLoginModalOpen(false)}
          onSignedIn={() => {
            setLoginModalOpen(false)
            setLoginReason(null)
            showToast('登录成功，可以继续协作啦')
          }}
          signInWithWorkBuddy={auth.signInWithWorkBuddy}
        />
      )}

      {createModalOpen && (
        <SessionFormModal
          defaultDateKey={toDateKey(new Date())}
          teammates={teammates}
          skills={skills}
          currentNickname={identity.currentNickname}
          onClose={() => setCreateModalOpen(false)}
          onSubmit={handleCreateSession}
        />
      )}

      {toast && (
        <div className="toast" role="status">
          {toast}
        </div>
      )}
    </div>
  )
}
