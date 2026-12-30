import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { LoginModal } from './components/auth/LoginModal'
import { ConfirmDialog } from './components/common/ConfirmDialog'
import { TabNav } from './components/layout/TabNav'
import { TopBar, type ScheduleStats } from './components/layout/TopBar'
import { TeammateFormModal } from './components/roster/TeammateFormModal'
import { TeammateProfileModal } from './components/roster/TeammateProfileModal'
import { SeatSignupModal } from './components/schedule/SeatSignupModal'
import { SessionFormModal } from './components/schedule/SessionFormModal'
import { SkillFormModal } from './components/skills/SkillFormModal'
import { useAuthSession } from './hooks/useAuthSession'
import { useCurrentIdentity } from './hooks/useCurrentIdentity'
import { useScheduleData } from './hooks/useScheduleData'
import { getSeatLabel } from './lib/displayUtils'
import { buildSkillMap, formatSessionDateLabel, getTeammateSkills, groupSkillIdsByTeammate } from './lib/rosterUtils'
import { resolveSessions, type ResolvedSeat, type ResolvedSession } from './lib/scheduleUtils'
import {
  describeTeammateConflict,
  findTeammateConflict,
  isSessionCreator,
  isSessionLocked,
  isTeammateSeatedInSession,
} from './lib/sessionRules'
import { RosterPage } from './pages/RosterPage'
import { SchedulePage } from './pages/SchedulePage'
import { SkillCatalogPage } from './pages/SkillCatalogPage'
import {
  cancelSignup,
  createSession,
  deleteSession,
  setSessionLock,
  setSessionStatus,
  signUpSeat,
  updateSession,
  updateSignupSkill,
} from './services/sessionService'
import { createSkill, updateSkill } from './services/skillService'
import { createTeammate, deleteTeammate, updateTeammate } from './services/teammateService'
import type { NewSessionInput, Skill, SkillInput, TabKey, Teammate, TeammateInput } from './types/models'

/** 队友表单弹窗的打开状态：新增，或编辑某位队友 */
type TeammateFormState = { mode: 'create' } | { mode: 'edit'; teammate: Teammate } | null

/** 心法表单弹窗的打开状态：新增，或编辑某个心法 */
type SkillFormState = { mode: 'create' } | { mode: 'edit'; skill: Skill } | null

/** 场次表单弹窗的打开状态：新建 / 编辑（仅创建人）/ 复制（以原场次为模板新建） */
type SessionFormState =
  | { mode: 'create' }
  | { mode: 'edit'; session: ResolvedSession }
  | { mode: 'copy'; session: ResolvedSession }
  | null

/** 报名 / 调整心法弹窗：signup = 点击空席位报名；adjust = 报名者调整自己席位的心法 */
type SignupTarget = { mode: 'signup' | 'adjust'; session: ResolvedSession; seat: ResolvedSeat }

/**
 * 应用根组件：负责把「身份 / 登录态 / 云端数据」三份状态串起来，
 * 并按当前标签页渲染对应页面（日程 / 队友名册 / 心法图鉴）。
 *
 * 第三阶段的协作权限（创建人才能编辑 / 删除 / 取消 / 锁定，报名者才能调整 / 取消自己的席位）
 * 统一在这里做业务层校验；页面只负责渲染有权限看到的按钮。
 */
export default function App() {
  const [activeTab, setActiveTab] = useState<TabKey>('schedule')
  const [identityOpen, setIdentityOpen] = useState(false)
  const [loginModalOpen, setLoginModalOpen] = useState(false)
  const [loginReason, setLoginReason] = useState<string | null>(null)
  // 场次表单弹窗（新建 / 编辑 / 复制共用）
  const [sessionForm, setSessionForm] = useState<SessionFormState>(null)
  // 删除 / 取消确认弹窗
  const [deletingSession, setDeletingSession] = useState<ResolvedSession | null>(null)
  const [cancellingSession, setCancellingSession] = useState<ResolvedSession | null>(null)
  const [sessionBusy, setSessionBusy] = useState(false)
  // 报名 / 调整心法弹窗
  const [signupTarget, setSignupTarget] = useState<SignupTarget | null>(null)
  // 新建 / 编辑 / 复制成功后，通知日程页跳到对应日期（nonce 保证同一日期也能重复触发）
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

  // 把场次与队友 / 心法关联起来，得到卡片直接可用的展示数据（包含已取消场次，供日程页展示）
  const resolvedSessions = useMemo(() => resolveSessions(sessions, teammates, skills), [sessions, teammates, skills])
  // 进行中的场次：统计数字、队友档案、心法出场次数只统计这一部分
  const activeSessions = useMemo(() => resolvedSessions.filter((session) => session.status === 'active'), [resolvedSessions])

  // 队友 ↔ 擅长心法：id 映射，供名册、档案、编辑表单共用
  const skillMap = useMemo(() => buildSkillMap(skills), [skills])
  const skillIdsByTeammate = useMemo(() => groupSkillIdsByTeammate(teammateSkills), [teammateSkills])

  // 顶部四个实时统计数字（只统计进行中的场次）
  const stats: ScheduleStats = useMemo(
    () => ({
      sessions: activeSessions.length,
      seats: activeSessions.reduce((total, session) => total + session.readyCount, 0),
      teammates: teammates.length,
      skills: skills.length,
    }),
    [activeSessions, teammates.length, skills.length],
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
   * 写操作共用的登录检查：云端策略只允许已登录（authenticated）用户写入，
   * 未登录时先弹出免密登录并返回 false。
   */
  const ensureSignedIn = useCallback(
    (reason: string): boolean => {
      if (auth.status === 'authenticated') return true
      requestLogin(reason)
      return false
    },
    [auth.status, requestLogin],
  )

  /**
   * 写操作共用的群友身份检查：创建人 / 报名人都依赖当前昵称，
   * 还没有选择昵称时弹出右上角身份入口并返回 null。
   */
  const ensureIdentity = useCallback(
    (prompt?: string): string | null => {
      if (identity.hasIdentity) return identity.currentNickname
      setIdentityOpen(true)
      showToast(prompt ?? '请先在右上角选择或填写你的群友昵称')
      return null
    },
    [identity.currentNickname, identity.hasIdentity, showToast],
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

  /* ------------------------------ 日程：新建 / 编辑 / 复制 / 删除 / 取消 / 锁定 ------------------------------ */

  /**
   * 点击「新建场次」：
   *  1. 还没有群友身份 → 弹出右上角身份选择；
   *  2. 还没有云服务登录 → 弹出免密登录弹窗（云端只允许已登录用户写入）；
   *  3. 条件都满足 → 打开新建场次表单。
   */
  const handleNewSession = useCallback(() => {
    if (!ensureIdentity()) return
    if (!ensureSignedIn('创建场次需要先完成一次免密登录，登录后即可把安排保存到云端。')) return
    setSessionForm({ mode: 'create' })
  }, [ensureIdentity, ensureSignedIn])

  /** 复制场次：所有群友都可以用现有场次当模板发起新约战（创建人变成自己） */
  const handleCopySession = useCallback(
    (session: ResolvedSession) => {
      if (!ensureIdentity()) return
      if (!ensureSignedIn('复制场次需要先完成一次免密登录，保存后所有群友都能看到。')) return
      setSessionForm({ mode: 'copy', session })
    },
    [ensureIdentity, ensureSignedIn],
  )

  /** 编辑场次：只有创建人可见、可操作；这里再次校验创建人身份 */
  const handleEditSession = useCallback(
    (session: ResolvedSession) => {
      const nickname = ensureIdentity()
      if (!nickname) return
      if (!isSessionCreator(session, nickname)) {
        showToast('只有这场约战的创建人才能编辑')
        return
      }
      if (!ensureSignedIn('编辑场次需要先完成一次免密登录。')) return
      setSessionForm({ mode: 'edit', session })
    },
    [ensureIdentity, ensureSignedIn, showToast],
  )

  /** 删除场次：只有创建人可见、可操作；先打开二次确认 */
  const handleDeleteSession = useCallback(
    (session: ResolvedSession) => {
      const nickname = ensureIdentity()
      if (!nickname) return
      if (!isSessionCreator(session, nickname)) {
        showToast('只有这场约战的创建人才能删除')
        return
      }
      if (!ensureSignedIn('删除场次需要先完成一次免密登录。')) return
      setDeletingSession(session)
    },
    [ensureIdentity, ensureSignedIn, showToast],
  )

  /** 取消场次：只有创建人可见、可操作；先打开二次确认 */
  const handleCancelSession = useCallback(
    (session: ResolvedSession) => {
      const nickname = ensureIdentity()
      if (!nickname) return
      if (!isSessionCreator(session, nickname)) {
        showToast('只有这场约战的创建人才能取消场次')
        return
      }
      if (!ensureSignedIn('取消场次需要先完成一次免密登录。')) return
      setCancellingSession(session)
    },
    [ensureIdentity, ensureSignedIn, showToast],
  )

  /** 恢复已取消的场次：只有创建人可操作 */
  const handleRestoreSession = useCallback(
    async (session: ResolvedSession) => {
      const nickname = ensureIdentity()
      if (!nickname) return
      if (!isSessionCreator(session, nickname)) {
        showToast('只有这场约战的创建人才能恢复场次')
        return
      }
      if (!ensureSignedIn('恢复场次需要先完成一次免密登录。')) return
      try {
        await setSessionStatus(session.id, 'active')
        showToast('场次已恢复，群友可以继续报名了')
        await reload()
      } catch (error) {
        showToast(error instanceof Error ? error.message : '恢复场次失败，请稍后重试')
      }
    },
    [ensureIdentity, ensureSignedIn, reload, showToast],
  )

  /** 锁定 / 解除锁定排班：只有创建人可操作；锁定后报名者不能再自行取消 / 调整席位 */
  const handleToggleLockSession = useCallback(
    async (session: ResolvedSession) => {
      const nickname = ensureIdentity()
      if (!nickname) return
      if (!isSessionCreator(session, nickname)) {
        showToast('只有这场约战的创建人才能锁定排班')
        return
      }
      if (!ensureSignedIn('锁定排班需要先完成一次免密登录。')) return
      const nextLocked = !isSessionLocked(session)
      try {
        await setSessionLock(session.id, nextLocked)
        showToast(
          nextLocked
            ? '已锁定排班：报名者不能再自行取消或调整，以创建人编辑为准'
            : '已解除锁定排班：报名者可以自行调整心法或取消报名',
        )
        await reload()
      } catch (error) {
        showToast(error instanceof Error ? error.message : '操作失败，请稍后重试')
      }
    },
    [ensureIdentity, ensureSignedIn, reload, showToast],
  )

  /**
   * 提交场次表单（新建 / 编辑 / 复制共用）：
   *  - create：创建人 = 当前群友昵称；
   *  - copy：同样以当前群友昵称作为新场次的创建人；
   *  - edit：再次校验创建人身份，只有创建人能保存修改。
   */
  const handleSubmitSessionForm = useCallback(
    async (input: NewSessionInput) => {
      if (!sessionForm) return
      const nickname = ensureIdentity()
      if (!nickname) throw new Error('请先选择你的群友昵称')

      if (sessionForm.mode === 'edit') {
        const { session } = sessionForm
        if (!isSessionCreator(session, nickname)) throw new Error('只有这场约战的创建人才能编辑')
        await updateSession(session.id, input)
        setSessionForm(null)
        setFocusTarget({ dateKey: input.playDate, nonce: Date.now() })
        showToast('场次修改已保存，已同步给所有群友')
        await reload()
        return
      }

      const creatorTeammate = teammates.find((teammate) => teammate.nickname === nickname) ?? null
      await createSession(input, nickname, creatorTeammate?.id ?? null)
      setSessionForm(null)
      setFocusTarget({ dateKey: input.playDate, nonce: Date.now() })
      showToast(sessionForm.mode === 'copy' ? '已复制并创建新场次，已同步给所有群友' : '场次已创建，已同步给所有群友')
      await reload()
    },
    [sessionForm, ensureIdentity, teammates, reload, showToast],
  )

  /** 确认删除场次 */
  const handleConfirmDeleteSession = useCallback(async () => {
    if (!deletingSession) return
    setSessionBusy(true)
    try {
      if (!isSessionCreator(deletingSession, identity.currentNickname)) {
        throw new Error('只有这场约战的创建人才能删除')
      }
      await deleteSession(deletingSession.id)
      showToast('场次已删除，相关席位与报名记录已一并移除')
      setDeletingSession(null)
      await reload()
    } catch (error) {
      showToast(error instanceof Error ? error.message : '删除场次失败，请稍后重试')
    } finally {
      setSessionBusy(false)
    }
  }, [deletingSession, identity.currentNickname, reload, showToast])

  /** 确认取消场次（标记为已取消，不删数据） */
  const handleConfirmCancelSession = useCallback(async () => {
    if (!cancellingSession) return
    setSessionBusy(true)
    try {
      if (!isSessionCreator(cancellingSession, identity.currentNickname)) {
        throw new Error('只有这场约战的创建人才能取消场次')
      }
      await setSessionStatus(cancellingSession.id, 'cancelled')
      showToast('场次已取消，群友不能再报名；创建人可随时恢复')
      setCancellingSession(null)
      await reload()
    } catch (error) {
      showToast(error instanceof Error ? error.message : '取消场次失败，请稍后重试')
    } finally {
      setSessionBusy(false)
    }
  }, [cancellingSession, identity.currentNickname, reload, showToast])

  /* ------------------------------ 席位：空位报名 / 报名者调整 / 取消 ------------------------------ */

  /** 点击空席位：校验昵称、登录与名册资料后打开报名弹窗 */
  const handleSignupSeat = useCallback(
    (session: ResolvedSession, seat: ResolvedSeat) => {
      const nickname = ensureIdentity()
      if (!nickname) return
      if (!ensureSignedIn('报名空席位需要先完成一次免密登录，报名后所有群友都能看到。')) return
      const teammate = teammates.find((item) => item.nickname === nickname)
      if (!teammate) {
        showToast(`「${nickname}」还不在队友名册里，请先到「队友名册」新增自己后再报名`)
        return
      }
      setSignupTarget({ mode: 'signup', session, seat })
    },
    [ensureIdentity, ensureSignedIn, teammates, showToast],
  )

  /** 报名者调整自己席位的心法：必须本人报名且创建人未锁定排班 */
  const handleAdjustSkill = useCallback(
    (session: ResolvedSession, seat: ResolvedSeat) => {
      const nickname = ensureIdentity()
      if (!nickname) return
      if (!ensureSignedIn('调整心法需要先完成一次免密登录。')) return
      if (session.status !== 'active') {
        showToast('已取消的场次不能再调整席位')
        return
      }
      if (seat.isLocked) {
        showToast('创建人已锁定排班，需由创建人调整，或请创建人解除锁定')
        return
      }
      if (seat.signedUpBy !== nickname) {
        showToast('只有报名者本人可以调整这个席位的心法')
        return
      }
      if (!seat.teammate) return
      setSignupTarget({ mode: 'adjust', session, seat })
    },
    [ensureIdentity, ensureSignedIn, showToast],
  )

  /** 报名者取消自己的报名：席位恢复为空席位，其他群友可以继续报名 */
  const handleCancelSignup = useCallback(
    async (session: ResolvedSession, seat: ResolvedSeat) => {
      const nickname = ensureIdentity()
      if (!nickname) return
      if (!ensureSignedIn('取消报名需要先完成一次免密登录。')) return
      if (session.status !== 'active') {
        showToast('已取消的场次不能再操作席位')
        return
      }
      if (seat.isLocked) {
        showToast('创建人已锁定排班，报名者暂不能取消，请联系创建人')
        return
      }
      if (seat.signedUpBy !== nickname || seat.teammate == null || seat.id == null) {
        showToast('只有报名者本人可以取消这个席位的报名')
        return
      }
      try {
        await cancelSignup(seat.id, seat.teammate.id, nickname)
        showToast(`已取消${getSeatLabel(seat.seatIndex)}的报名，席位重新开放给群友`)
        await reload()
      } catch (error) {
        showToast(error instanceof Error ? error.message : '取消报名失败，请稍后重试')
      }
    },
    [ensureIdentity, ensureSignedIn, reload, showToast],
  )

  /** 提交报名 / 调整心法弹窗：先做冲突与权限校验，再写云端 */
  const handleSubmitSeatAction = useCallback(
    async (skillId: number) => {
      if (!signupTarget) return
      const { mode: actionMode, session, seat } = signupTarget
      const nickname = identity.currentNickname
      if (!nickname) throw new Error('请先选择你的群友昵称')
      const skill = skills.find((item) => item.id === skillId)
      const skillName = skill?.name ?? '所选心法'

      if (actionMode === 'signup') {
        const teammate = teammates.find((item) => item.nickname === nickname)
        if (!teammate) throw new Error(`「${nickname}」还不在队友名册里，请先到「队友名册」新增自己后再报名`)
        if (session.status !== 'active') throw new Error('这场约战已取消，不能报名')
        if (seat.isLocked) throw new Error('创建人已锁定排班，暂时不能报名')
        if (isTeammateSeatedInSession(session, teammate.id)) {
          throw new Error('你已经在这场约战的其他席位上了，不能重复报名')
        }
        // 同一时间段不能同时参加两场进行中的约战
        const conflict = findTeammateConflict(
          resolvedSessions,
          teammate.id,
          session.play_date,
          session.start_time,
          session.end_time,
          session.id,
        )
        if (conflict) throw new Error(describeTeammateConflict(teammate.nickname, conflict))

        await signUpSeat(session.id, seat.seatIndex, teammate.id, skillId, nickname)
        showToast(`报名成功！${getSeatLabel(seat.seatIndex)}已入座，心法：${skillName}`)
      } else {
        if (seat.id == null || seat.teammate == null || !seat.signedUpBy) {
          throw new Error('席位信息不完整，请刷新后重试')
        }
        if (seat.isLocked) throw new Error('创建人已锁定排班，需由创建人调整')
        if (seat.signedUpBy !== nickname) throw new Error('只有报名者本人可以调整这个席位的心法')

        await updateSignupSkill(seat.id, seat.teammate.id, skillId, nickname)
        showToast(`已把${getSeatLabel(seat.seatIndex)}的心法调整为「${skillName}」`)
      }

      setSignupTarget(null)
      await reload()
    },
    [signupTarget, identity.currentNickname, skills, teammates, resolvedSessions, reload, showToast],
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

  // 报名 / 调整心法弹窗对应的队友：报名时取当前昵称在名册里的资料，调整时取席位上的队友
  const signupTeammate = signupTarget
    ? signupTarget.mode === 'adjust'
      ? signupTarget.seat.teammate
      : teammates.find((item) => item.nickname === identity.currentNickname) ?? null
    : null
  const signupFavoriteSkillIds = signupTeammate ? skillIdsByTeammate.get(signupTeammate.id) ?? [] : []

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
              currentNickname={identity.currentNickname}
              syncStatus={status}
              syncError={errorMessage}
              focusTarget={focusTarget}
              onNewSession={handleNewSession}
              onRetrySync={retry}
              onCopySession={handleCopySession}
              onEditSession={handleEditSession}
              onDeleteSession={handleDeleteSession}
              onCancelSession={handleCancelSession}
              onRestoreSession={handleRestoreSession}
              onToggleLockSession={handleToggleLockSession}
              onSignupSeat={handleSignupSeat}
              onAdjustSkill={handleAdjustSkill}
              onCancelSignup={handleCancelSignup}
            />
          )}

          {activeTab === 'roster' && (
            <RosterPage
              teammates={teammates}
              teammateSkills={teammateSkills}
              skills={skills}
              sessions={activeSessions}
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
              sessions={activeSessions}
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

      {/* 新建 / 编辑 / 复制场次弹窗 */}
      {sessionForm && (
        <SessionFormModal
          mode={sessionForm.mode}
          sourceSession={sessionForm.mode === 'create' ? undefined : sessionForm.session}
          teammates={teammates}
          skills={skills}
          allSessions={resolvedSessions}
          currentNickname={identity.currentNickname}
          onClose={() => setSessionForm(null)}
          onSubmit={handleSubmitSessionForm}
        />
      )}

      {/* 报名空席位 / 调整心法弹窗 */}
      {signupTarget && signupTeammate && (
        <SeatSignupModal
          mode={signupTarget.mode}
          session={signupTarget.session}
          seat={signupTarget.seat}
          teammate={signupTeammate}
          skills={skills}
          favoriteSkillIds={signupFavoriteSkillIds}
          onClose={() => setSignupTarget(null)}
          onSubmit={handleSubmitSeatAction}
        />
      )}

      {/* 删除场次二次确认 */}
      {deletingSession && (
        <ConfirmDialog
          title="删除场次"
          confirmText="确认删除"
          danger
          busy={sessionBusy}
          onCancel={() => {
            if (!sessionBusy) setDeletingSession(null)
          }}
          onConfirm={handleConfirmDeleteSession}
        >
          <p className="confirm-dialog__lead">
            确定要删除 <strong>{formatSessionDateLabel(deletingSession.play_date)}</strong>{' '}
            {deletingSession.start_time}-{deletingSession.end_time} 这场约战吗？
          </p>
          <ul className="confirm-dialog__list">
            <li>该场次的三个席位与群友报名记录会一并删除；</li>
            <li>删除后无法恢复，如果想保留记录可以改用「取消场次」；</li>
            <li>只有创建人「{deletingSession.creator_name}」可以删除这场约战。</li>
          </ul>
          <p className="confirm-dialog__hint">删除后所有群友将不再看到这场约战。</p>
        </ConfirmDialog>
      )}

      {/* 取消场次二次确认 */}
      {cancellingSession && (
        <ConfirmDialog
          title="取消场次"
          confirmText="确认取消"
          danger
          busy={sessionBusy}
          onCancel={() => {
            if (!sessionBusy) setCancellingSession(null)
          }}
          onConfirm={handleConfirmCancelSession}
        >
          <p className="confirm-dialog__lead">
            确定要取消 <strong>{formatSessionDateLabel(cancellingSession.play_date)}</strong>{' '}
            {cancellingSession.start_time}-{cancellingSession.end_time} 这场约战吗？
          </p>
          <ul className="confirm-dialog__list">
            <li>场次会标记为「已取消」，群友不能再报名或调整席位；</li>
            <li>已有席位与报名记录会保留，取消后可以随时点「恢复场次」重新开放；</li>
            <li>只有创建人「{cancellingSession.creator_name}」可以取消这场约战。</li>
          </ul>
          <p className="confirm-dialog__hint">取消后所有群友都会看到「已取消」标记。</p>
        </ConfirmDialog>
      )}

      {/* 队友档案弹窗 */}
      {profileTeammate && (
        <TeammateProfileModal
          teammate={profileTeammate}
          skills={profileTeammateSkills}
          sessions={activeSessions}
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
