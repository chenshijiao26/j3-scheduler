import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { LoginModal } from './components/auth/LoginModal'
import { ConfirmDialog } from './components/common/ConfirmDialog'
import { TabNav } from './components/layout/TabNav'
import { TopBar, type ScheduleStats } from './components/layout/TopBar'
import { TeammateFormModal } from './components/roster/TeammateFormModal'
import { TeammateProfileModal } from './components/roster/TeammateProfileModal'
import { SessionFormModal } from './components/schedule/SessionFormModal'
import { SkillFormModal } from './components/skills/SkillFormModal'
import { useAuthSession } from './hooks/useAuthSession'
import { useCurrentIdentity } from './hooks/useCurrentIdentity'
import { useScheduleData } from './hooks/useScheduleData'
import { toDateKey } from './lib/dateUtils'
import { buildSkillMap, getTeammateSkills, groupSkillIdsByTeammate } from './lib/rosterUtils'
import { resolveSessions } from './lib/scheduleUtils'
import { RosterPage } from './pages/RosterPage'
import { SchedulePage } from './pages/SchedulePage'
import { SkillCatalogPage } from './pages/SkillCatalogPage'
import { createSession } from './services/sessionService'
import { createSkill, updateSkill } from './services/skillService'
import { createTeammate, deleteTeammate, updateTeammate } from './services/teammateService'
import type { NewSessionInput, Skill, SkillInput, TabKey, Teammate, TeammateInput } from './types/models'

/** 队友表单弹窗的打开状态：新增，或编辑某位队友 */
type TeammateFormState = { mode: 'create' } | { mode: 'edit'; teammate: Teammate } | null

/** 心法表单弹窗的打开状态：新增，或编辑某个心法 */
type SkillFormState = { mode: 'create' } | { mode: 'edit'; skill: Skill } | null

/**
 * 应用根组件：负责把「身份 / 登录态 / 云端数据」三份状态串起来，
 * 并按当前标签页渲染对应页面（日程 / 队友名册 / 心法图鉴）。
 */
export default function App() {
  const [activeTab, setActiveTab] = useState<TabKey>('schedule')
  const [identityOpen, setIdentityOpen] = useState(false)
  const [loginModalOpen, setLoginModalOpen] = useState(false)
  const [loginReason, setLoginReason] = useState<string | null>(null)
  const [createModalOpen, setCreateModalOpen] = useState(false)
  // 新建场次成功后，通知日程页跳到对应日期（nonce 保证同一日期也能重复触发）
  const [focusTarget, setFocusTarget] = useState<{ dateKey: string; nonce: number } | null>(null)

  // 第二阶段：队友名册 / 队友档案 / 心法图鉴相关弹窗状态
  const [profileTeammateId, setProfileTeammateId] = useState<number | null>(null)
  const [teammateForm, setTeammateForm] = useState<TeammateFormState>(null)
  const [deletingTeammate, setDeletingTeammate] = useState<Teammate | null>(null)
  const [deleteBusy, setDeleteBusy] = useState(false)
  const [skillForm, setSkillForm] = useState<SkillFormState>(null)

  const [toast, setToast] = useState<string | null>(null)
  const toastTimerRef = useRef<number | null>(null)

  const auth = useAuthSession()
  const identity = useCurrentIdentity()
  const scheduleData = useScheduleData()
  const { sessions, teammates, teammateSkills, skills, status, errorMessage, lastSyncedAt, reload, retry } = scheduleData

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

  // 队友 ↔ 擅长心法：id 映射，供名册、档案、编辑表单共用
  const skillMap = useMemo(() => buildSkillMap(skills), [skills])
  const skillIdsByTeammate = useMemo(() => groupSkillIdsByTeammate(teammateSkills), [teammateSkills])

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

  /**
   * 第二阶段所有写操作（队友 / 心法的增删改）共用的登录检查：
   * 云端策略只允许已登录（authenticated）用户写入，未登录时先弹出免密登录并返回 false。
   */
  const ensureSignedIn = useCallback(
    (reason: string): boolean => {
      if (auth.status === 'authenticated') return true
      requestLogin(reason)
      return false
    },
    [auth.status, requestLogin],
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

  /* ------------------------------ 队友名册：新增 / 编辑 / 删除 ------------------------------ */

  const openAddTeammate = useCallback(() => {
    if (!ensureSignedIn('新增队友需要先完成一次免密登录，保存后所有群友都能看到。')) return
    setTeammateForm({ mode: 'create' })
  }, [ensureSignedIn])

  const openEditTeammate = useCallback(
    (teammate: Teammate) => {
      if (!ensureSignedIn('编辑队友资料需要先完成一次免密登录。')) return
      setTeammateForm({ mode: 'edit', teammate })
    },
    [ensureSignedIn],
  )

  const openDeleteTeammate = useCallback(
    (teammate: Teammate) => {
      if (!ensureSignedIn('删除队友需要先完成一次免密登录。')) return
      setDeletingTeammate(teammate)
    },
    [ensureSignedIn],
  )

  /** 提交队友表单：根据 mode 决定新增还是编辑，成功后关闭弹窗并刷新全站数据 */
  const handleSubmitTeammate = useCallback(
    async (input: TeammateInput) => {
      if (!teammateForm) return
      const nickname = input.nickname.trim()

      if (teammateForm.mode === 'create') {
        await createTeammate(input)
        showToast(`已新增队友「${nickname}」，已同步给所有群友`)
      } else {
        await updateTeammate(teammateForm.teammate.id, input)
        showToast(`已保存「${nickname}」的修改`)
      }
      setTeammateForm(null)
      await reload()
    },
    [teammateForm, reload, showToast],
  )

  /** 确认删除队友：先清空其已排席位，再删除队友行 */
  const handleConfirmDeleteTeammate = useCallback(async () => {
    if (!deletingTeammate) return
    setDeleteBusy(true)
    try {
      await deleteTeammate(deletingTeammate.id)
      showToast(`已删除队友「${deletingTeammate.nickname}」，其已排席位已变为空席位`)
      if (profileTeammateId === deletingTeammate.id) setProfileTeammateId(null)
      setDeletingTeammate(null)
      await reload()
    } catch (error) {
      showToast(error instanceof Error ? error.message : '删除队友失败，请稍后重试')
    } finally {
      setDeleteBusy(false)
    }
  }, [deletingTeammate, profileTeammateId, reload, showToast])

  /** 队友档案里点「编辑资料」：关闭档案，直接打开编辑表单 */
  const handleEditFromProfile = useCallback(() => {
    if (profileTeammateId == null) return
    const teammate = teammates.find((item) => item.id === profileTeammateId)
    if (!teammate) {
      setProfileTeammateId(null)
      return
    }
    setProfileTeammateId(null)
    setTeammateForm({ mode: 'edit', teammate })
  }, [profileTeammateId, teammates])

  /* ------------------------------ 心法图鉴：新增 / 编辑 ------------------------------ */

  const openAddSkill = useCallback(() => {
    if (!ensureSignedIn('新增心法需要先完成一次免密登录，保存后所有群友都能看到。')) return
    setSkillForm({ mode: 'create' })
  }, [ensureSignedIn])

  const openEditSkill = useCallback(
    (skill: Skill) => {
      if (!ensureSignedIn('编辑心法需要先完成一次免密登录。')) return
      setSkillForm({ mode: 'edit', skill })
    },
    [ensureSignedIn],
  )

  /** 提交心法表单：根据 mode 决定新增还是编辑，成功后关闭弹窗并刷新全站数据 */
  const handleSubmitSkill = useCallback(
    async (input: SkillInput) => {
      if (!skillForm) return
      const name = input.name.trim()

      if (skillForm.mode === 'create') {
        await createSkill(input)
        showToast(`已新增心法「${name}」，已同步给所有群友`)
      } else {
        await updateSkill(skillForm.skill.id, input)
        showToast(`已保存心法「${name}」的修改`)
      }
      setSkillForm(null)
      await reload()
    },
    [skillForm, reload, showToast],
  )

  /* ------------------------------ 弹窗所需的派生数据 ------------------------------ */

  const profileTeammate = profileTeammateId != null ? teammates.find((item) => item.id === profileTeammateId) ?? null : null
  const profileTeammateSkills = profileTeammate
    ? getTeammateSkills(profileTeammate.id, skillIdsByTeammate, skillMap)
    : []

  const editingTeammateId = teammateForm?.mode === 'edit' ? teammateForm.teammate.id : null
  const teammateExistingNicknames = teammates
    .filter((item) => item.id !== editingTeammateId)
    .map((item) => item.nickname)
  const editingTeammateSkillIds = editingTeammateId != null ? skillIdsByTeammate.get(editingTeammateId) ?? [] : []

  const editingSkillId = skillForm?.mode === 'edit' ? skillForm.skill.id : null
  const skillExistingNames = skills.filter((item) => item.id !== editingSkillId).map((item) => item.name)
  const skillCategories = Array.from(
    new Set(skills.map((item) => item.category).filter((category): category is string => Boolean(category))),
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
            <RosterPage
              teammates={teammates}
              teammateSkills={teammateSkills}
              skills={skills}
              sessions={resolvedSessions}
              syncStatus={status}
              syncError={errorMessage}
              onAddTeammate={openAddTeammate}
              onEditTeammate={openEditTeammate}
              onDeleteTeammate={openDeleteTeammate}
              onOpenProfile={(teammate) => setProfileTeammateId(teammate.id)}
              onRetrySync={retry}
            />
          )}

          {activeTab === 'skills' && (
            <SkillCatalogPage
              skills={skills}
              teammateSkills={teammateSkills}
              sessions={resolvedSessions}
              syncStatus={status}
              syncError={errorMessage}
              onAddSkill={openAddSkill}
              onEditSkill={openEditSkill}
              onRetrySync={retry}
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

      {/* 队友档案弹窗 */}
      {profileTeammate && (
        <TeammateProfileModal
          teammate={profileTeammate}
          skills={profileTeammateSkills}
          sessions={resolvedSessions}
          onClose={() => setProfileTeammateId(null)}
          onEdit={handleEditFromProfile}
          onNotify={showToast}
        />
      )}

      {/* 新增 / 编辑队友弹窗 */}
      {teammateForm && (
        <TeammateFormModal
          mode={teammateForm.mode}
          teammate={teammateForm.mode === 'edit' ? teammateForm.teammate : undefined}
          initialSkillIds={editingTeammateSkillIds}
          skills={skills}
          existingNicknames={teammateExistingNicknames}
          onClose={() => setTeammateForm(null)}
          onSubmit={handleSubmitTeammate}
        />
      )}

      {/* 删除队友二次确认 */}
      {deletingTeammate && (
        <ConfirmDialog
          title="删除队友"
          confirmText="确认删除"
          danger
          busy={deleteBusy}
          onCancel={() => {
            if (!deleteBusy) setDeletingTeammate(null)
          }}
          onConfirm={handleConfirmDeleteTeammate}
        >
          <p className="confirm-dialog__lead">
            确定要删除队友「<strong>{deletingTeammate.nickname}</strong>」吗？
          </p>
          <ul className="confirm-dialog__list">
            <li>该队友的擅长心法标注会一并删除；</li>
            <li>TA 已排的约战席位会变成空席位，可由其他群友补位；</li>
            <li>TA 创建过的场次会保留，创建人仍显示为「{deletingTeammate.nickname}」。</li>
          </ul>
          <p className="confirm-dialog__hint">删除后无法恢复，请确认后再操作。</p>
        </ConfirmDialog>
      )}

      {/* 新增 / 编辑心法弹窗 */}
      {skillForm && (
        <SkillFormModal
          mode={skillForm.mode}
          skill={skillForm.mode === 'edit' ? skillForm.skill : undefined}
          existingNames={skillExistingNames}
          categories={skillCategories}
          onClose={() => setSkillForm(null)}
          onSubmit={handleSubmitSkill}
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
