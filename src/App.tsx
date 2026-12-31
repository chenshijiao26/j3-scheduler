import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ChangePasswordModal } from './components/auth/ChangePasswordModal'
import { ConfirmDialog } from './components/common/ConfirmDialog'
import { TabNav } from './components/layout/TabNav'
import { TopBar, type ScheduleStats } from './components/layout/TopBar'
import { IdentityFormModal } from './components/roster/IdentityFormModal'
import { IdentityProfileModal } from './components/roster/IdentityProfileModal'
import { SeatSignupModal } from './components/schedule/SeatSignupModal'
import { SessionFormModal } from './components/schedule/SessionFormModal'
import { SkillFormModal } from './components/skills/SkillFormModal'
import { useAuthSession } from './hooks/useAuthSession'
import { useScheduleData } from './hooks/useScheduleData'
import { getSeatLabel } from './lib/displayUtils'
import { buildSkillMap, formatSessionDateLabel, getIdentitySkills, groupSkillIdsByIdentity } from './lib/rosterUtils'
import { resolveSessions, type ResolvedSeat, type ResolvedSession } from './lib/scheduleUtils'
import {
  canManageSession,
  describeIdentityConflict,
  findIdentityConflict,
  isAdminRole,
  isIdentitySeatedInSession,
  isSeatSignedUpByUser,
  isSessionCreator,
  isSessionLocked,
} from './lib/sessionRules'
import { AdminPage } from './pages/AdminPage'
import { LoginPage } from './pages/LoginPage'
import { MyIdentitiesPage } from './pages/MyIdentitiesPage'
import { RosterPage } from './pages/RosterPage'
import { SchedulePage } from './pages/SchedulePage'
import { SkillCatalogPage } from './pages/SkillCatalogPage'
import {
  createIdentity,
  deleteIdentity,
  setIdentityArchived,
  updateIdentity,
} from './services/identityService'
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
import { deleteAdminSkill } from './services/adminService'
import type {
  GameIdentity,
  IdentityInput,
  NewSessionInput,
  Skill,
  SkillInput,
  TabKey,
} from './types/models'

/** 身份表单弹窗的打开状态：新增自己的身份，或编辑某个身份（本人 / 管理员） */
type IdentityFormState = { mode: 'create' } | { mode: 'edit'; identity: GameIdentity } | null

/** 心法表单弹窗的打开状态：新增，或编辑某个心法 */
type SkillFormState = { mode: 'create' } | { mode: 'edit'; skill: Skill } | null

/** 场次表单弹窗的打开状态：新建 / 编辑（创建人或管理员）/ 复制（以原场次为模板新建） */
type SessionFormState =
  | { mode: 'create' }
  | { mode: 'edit'; session: ResolvedSession }
  | { mode: 'copy'; session: ResolvedSession }
  | null

/** 报名 / 调整心法弹窗：signup = 点击空席位报名；adjust = 报名者调整自己席位的心法 */
type SignupTarget = { mode: 'signup' | 'adjust'; session: ResolvedSession; seat: ResolvedSeat }

/**
 * 应用根组件（V2 阶段 2：多游戏身份与同身份不可同队）。
 *
 * - 未登录时只渲染 LoginPage，不发起任何业务数据请求；
 * - 登录后加载「场次 + 游戏身份 + 身份心法 + 心法图鉴」；
 * - 场次席位绑定「身份 + 该身份下的一个心法」，同一身份在同一场约战里只能出现一次；
 * - 身份只能由本人管理，管理员可在管理后台治理任意身份（同样会经过后端强校验）。
 */
export default function App() {
  const [activeTab, setActiveTab] = useState<TabKey>('schedule')
  const [changePasswordOpen, setChangePasswordOpen] = useState(false)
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

  // 身份 / 身份档案 / 心法图鉴相关弹窗状态
  const [profileIdentityId, setProfileIdentityId] = useState<number | null>(null)
  const [identityForm, setIdentityForm] = useState<IdentityFormState>(null)
  const [deletingIdentity, setDeletingIdentity] = useState<GameIdentity | null>(null)
  const [identityDeleteBusy, setIdentityDeleteBusy] = useState(false)
  const [skillForm, setSkillForm] = useState<SkillFormState>(null)
  // 管理员删除心法的二次确认（仅管理后台入口触发）
  const [deletingSkill, setDeletingSkill] = useState<Skill | null>(null)
  const [skillDeleteBusy, setSkillDeleteBusy] = useState(false)

  const [toast, setToast] = useState<string | null>(null)
  const toastTimerRef = useRef<number | null>(null)

  const auth = useAuthSession()
  const authenticated = auth.status === 'authenticated' && auth.user !== null
  const scheduleData = useScheduleData(authenticated)
  const { sessions, identities, identitySkills, skills, status, errorMessage, lastSyncedAt, reload, retry } = scheduleData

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

  // 管理员重置密码 / 默认超级管理员首次登录后强制修改密码
  useEffect(() => {
    if (auth.user?.mustChangePassword) setChangePasswordOpen(true)
  }, [auth.user?.mustChangePassword])

  // 把场次与身份 / 心法关联起来（包含已取消场次，供日程页展示）
  const resolvedSessions = useMemo(() => resolveSessions(sessions, identities, skills), [sessions, identities, skills])
  // 进行中的场次：统计数字、身份档案、心法出场次数只统计这一部分
  const activeSessions = useMemo(() => resolvedSessions.filter((session) => session.status === 'active'), [resolvedSessions])

  // 心法 id 映射、身份 ↔ 心法 id 映射
  const skillMap = useMemo(() => buildSkillMap(skills), [skills])
  const skillIdsByIdentity = useMemo(() => groupSkillIdsByIdentity(identitySkills), [identitySkills])

  const currentUser = auth.user
  const myIdentities = useMemo(
    () => (currentUser ? identities.filter((identity) => identity.user_id === currentUser.id) : []),
    [identities, currentUser],
  )
  /** 当前账号可用（未归档）的身份：报名与创建身份下拉只使用这一部分 */
  const myActiveIdentities = useMemo(() => myIdentities.filter((identity) => !identity.is_archived), [myIdentities])

  // 顶部四个实时统计数字（场次、席位只统计进行中的场次）
  const stats: ScheduleStats = useMemo(
    () => ({
      sessions: activeSessions.length,
      seats: activeSessions.reduce((total, session) => total + session.readyCount, 0),
      identities: identities.length,
      skills: skills.length,
    }),
    [activeSessions, identities.length, skills.length],
  )

  const isAdmin = isAdminRole(currentUser?.role)

  /** 是否有权管理某场约战：创建人本人或管理员（管理员强制调整会由服务端标注「管理员调整」） */
  const canManage = useCallback(
    (session: ResolvedSession) =>
      canManageSession(session, currentUser?.id ?? null, currentUser?.username ?? null, currentUser?.role ?? null),
    [currentUser],
  )

  /** 管理员编辑他人场次（非创建人）时为 true：保留原创建身份并预计会标注「管理员调整」 */
  const isAdminOverrideSession = useCallback(
    (session: ResolvedSession) =>
      isAdmin &&
      !isSessionCreator(session, currentUser?.id ?? null, currentUser?.username ?? null),
    [currentUser, isAdmin],
  )

  /** 是否有权管理某个身份：本人或管理员 */
  const canManageIdentity = useCallback(
    (identity: GameIdentity) => Boolean(currentUser && (identity.user_id === currentUser.id || isAdmin)),
    [currentUser, isAdmin],
  )

  const handleSignOut = useCallback(async () => {
    try {
      await auth.logout()
      setActiveTab('schedule')
      setChangePasswordOpen(false)
      showToast('已退出登录')
    } catch {
      showToast('退出登录失败，请稍后重试')
    }
  }, [auth, showToast])

  const handleChangeTab = useCallback(
    (tab: TabKey) => {
      if (tab === 'admin' && !isAdmin) return
      setActiveTab(tab)
    },
    [isAdmin],
  )

  /* ------------------------------ 身份：我的身份 / 管理后台 ------------------------------ */

  const openAddIdentity = useCallback(() => setIdentityForm({ mode: 'create' }), [])

  const openEditIdentity = useCallback(
    (identity: GameIdentity) => {
      if (!canManageIdentity(identity)) {
        showToast('只能编辑自己名下的游戏身份')
        return
      }
      setProfileIdentityId(null)
      setIdentityForm({ mode: 'edit', identity })
    },
    [canManageIdentity, showToast],
  )

  /** 提交身份表单：新增（归属当前账号）或编辑（本人 / 管理员） */
  const handleSubmitIdentity = useCallback(
    async (input: IdentityInput) => {
      if (!identityForm) return
      const name = input.nickname.trim()
      if (identityForm.mode === 'create') {
        await createIdentity(input)
        showToast(`已新增身份「${name}」，现在可以在排班与报名时使用`)
      } else {
        await updateIdentity(identityForm.identity.id, input)
        showToast(`已保存身份「${name}」的修改`)
      }
      setIdentityForm(null)
      await reload()
    },
    [identityForm, reload, showToast],
  )

  /** 确认删除身份：被历史场次引用时后端会拒绝并提示改用归档 */
  const handleConfirmDeleteIdentity = useCallback(async () => {
    if (!deletingIdentity) return
    setIdentityDeleteBusy(true)
    try {
      await deleteIdentity(deletingIdentity.id)
      showToast(`已删除身份「${deletingIdentity.nickname}」`)
      if (profileIdentityId === deletingIdentity.id) setProfileIdentityId(null)
      setDeletingIdentity(null)
      await reload()
    } catch (error) {
      showToast(error instanceof Error ? error.message : '删除身份失败，请稍后重试')
    } finally {
      setIdentityDeleteBusy(false)
    }
  }, [deletingIdentity, profileIdentityId, reload, showToast])

  /** 归档 / 取消归档：被历史场次引用的身份不能删除时的安全替代方案 */
  const handleToggleArchiveIdentity = useCallback(
    async (identity: GameIdentity) => {
      if (!canManageIdentity(identity)) {
        showToast('只能归档自己名下的游戏身份')
        return
      }
      const nextArchived = !identity.is_archived
      try {
        await setIdentityArchived(identity.id, nextArchived)
        showToast(
          nextArchived
            ? `已归档身份「${identity.nickname}」：历史场次保留，但不能再被排班或报名`
            : `已取消归档身份「${identity.nickname}」，可以重新上阵`,
        )
        await reload()
      } catch (error) {
        showToast(error instanceof Error ? error.message : '操作失败，请稍后重试')
      }
    },
    [canManageIdentity, reload, showToast],
  )

  /** 身份档案里点「编辑资料」：关闭档案，直接打开编辑表单 */
  const handleEditIdentityFromProfile = useCallback(() => {
    if (profileIdentityId == null) return
    const identity = identities.find((item) => item.id === profileIdentityId)
    setProfileIdentityId(null)
    if (identity) openEditIdentity(identity)
  }, [profileIdentityId, identities, openEditIdentity])

  /* ------------------------------ 日程：新建 / 编辑 / 复制 / 删除 / 取消 / 锁定 ------------------------------ */

  /** 新建场次：需要当前账号至少有一个未归档的游戏身份作为创建身份 */
  const handleNewSession = useCallback(() => {
    if (myActiveIdentities.length === 0) {
      showToast('请先在「我的身份」创建游戏身份并绑定心法，再发起场次')
      setActiveTab('identities')
      return
    }
    setSessionForm({ mode: 'create' })
  }, [myActiveIdentities.length, showToast])

  /** 复制场次：所有登录用户都可以用现有场次当模板发起新约战（创建人变成自己，需有自己的创建身份） */
  const handleCopySession = useCallback(
    (session: ResolvedSession) => {
      if (myActiveIdentities.length === 0) {
        showToast('请先在「我的身份」创建游戏身份并绑定心法，再复制场次')
        setActiveTab('identities')
        return
      }
      setSessionForm({ mode: 'copy', session })
    },
    [myActiveIdentities.length, showToast],
  )

  /** 编辑场次：创建人或管理员可操作（管理员调整他人场次会被服务端标注「管理员调整」） */
  const handleEditSession = useCallback(
    (session: ResolvedSession) => {
      if (!canManage(session)) {
        showToast('只有这场约战的创建人或管理员才能编辑')
        return
      }
      setSessionForm({ mode: 'edit', session })
    },
    [canManage, showToast],
  )

  /** 删除场次：创建人或管理员可操作 */
  const handleDeleteSession = useCallback(
    (session: ResolvedSession) => {
      if (!canManage(session)) {
        showToast('只有这场约战的创建人或管理员才能删除')
        return
      }
      setDeletingSession(session)
    },
    [canManage, showToast],
  )

  /** 取消场次：创建人或管理员可操作 */
  const handleCancelSession = useCallback(
    (session: ResolvedSession) => {
      if (!canManage(session)) {
        showToast('只有这场约战的创建人或管理员才能取消场次')
        return
      }
      setCancellingSession(session)
    },
    [canManage, showToast],
  )

  /** 恢复已取消的场次：创建人或管理员可操作 */
  const handleRestoreSession = useCallback(
    async (session: ResolvedSession) => {
      if (!canManage(session)) {
        showToast('只有这场约战的创建人或管理员才能恢复场次')
        return
      }
      try {
        await setSessionStatus(session.id, 'active')
        showToast('场次已恢复，群友可以继续报名了')
        await reload()
      } catch (error) {
        showToast(error instanceof Error ? error.message : '恢复场次失败，请稍后重试')
      }
    },
    [canManage, reload, showToast],
  )

  /** 锁定 / 解除锁定排班：创建人或管理员可操作 */
  const handleToggleLockSession = useCallback(
    async (session: ResolvedSession) => {
      if (!canManage(session)) {
        showToast('只有这场约战的创建人或管理员才能锁定排班')
        return
      }
      const nextLocked = !isSessionLocked(session)
      try {
        await setSessionLock(session.id, nextLocked)
        showToast(
          nextLocked
            ? '已锁定排班：报名者不能再自行取消或调整，以创建人或管理员编辑为准'
            : '已解除锁定排班：报名者可以自行调整心法或取消报名',
        )
        await reload()
      } catch (error) {
        showToast(error instanceof Error ? error.message : '操作失败，请稍后重试')
      }
    },
    [canManage, reload, showToast],
  )

  /**
   * 提交场次表单（新建 / 编辑 / 复制共用）：
   *  - create / copy：创建账号与创建身份由服务端按当前登录账号校验；
   *  - edit：创建人或管理员可操作；管理员调整他人场次时保留原创建身份并标注「管理员调整」。
   */
  const handleSubmitSessionForm = useCallback(
    async (input: NewSessionInput) => {
      if (!sessionForm) return
      if (sessionForm.mode === 'edit') {
        const { session } = sessionForm
        if (!canManage(session)) {
          throw new Error('只有这场约战的创建人或管理员才能编辑')
        }
        const adminOverride = isAdminOverrideSession(session)
        await updateSession(session.id, input)
        setSessionForm(null)
        setFocusTarget({ dateKey: input.playDate, nonce: Date.now() })
        showToast(
          adminOverride
            ? '管理员调整已保存，场次已标注「管理员调整」并同步给所有群友'
            : '场次修改已保存，已同步给所有群友',
        )
        await reload()
        return
      }

      await createSession(input)
      setSessionForm(null)
      setFocusTarget({ dateKey: input.playDate, nonce: Date.now() })
      showToast(sessionForm.mode === 'copy' ? '已复制并创建新场次，已同步给所有群友' : '场次已创建，已同步给所有群友')
      await reload()
    },
    [sessionForm, canManage, isAdminOverrideSession, reload, showToast],
  )

  /** 确认删除场次 */
  const handleConfirmDeleteSession = useCallback(async () => {
    if (!deletingSession) return
    setSessionBusy(true)
    try {
      if (!canManage(deletingSession)) {
        throw new Error('只有这场约战的创建人或管理员才能删除')
      }
      const adminOverride = isAdminOverrideSession(deletingSession)
      await deleteSession(deletingSession.id)
      showToast(adminOverride ? '管理员已删除该场次（已记入审计日志）' : '场次已删除，相关席位与报名记录已一并移除')
      setDeletingSession(null)
      await reload()
    } catch (error) {
      showToast(error instanceof Error ? error.message : '删除场次失败，请稍后重试')
    } finally {
      setSessionBusy(false)
    }
  }, [deletingSession, canManage, isAdminOverrideSession, reload, showToast])

  /** 确认取消场次（标记为已取消，不删数据） */
  const handleConfirmCancelSession = useCallback(async () => {
    if (!cancellingSession) return
    setSessionBusy(true)
    try {
      if (!canManage(cancellingSession)) {
        throw new Error('只有这场约战的创建人或管理员才能取消场次')
      }
      const adminOverride = isAdminOverrideSession(cancellingSession)
      await setSessionStatus(cancellingSession.id, 'cancelled')
      showToast(
        adminOverride
          ? '管理员已取消该场次并标注「管理员调整」，创建人可随时恢复'
          : '场次已取消，群友不能再报名；创建人可随时恢复',
      )
      setCancellingSession(null)
      await reload()
    } catch (error) {
      showToast(error instanceof Error ? error.message : '取消场次失败，请稍后重试')
    } finally {
      setSessionBusy(false)
    }
  }, [cancellingSession, canManage, isAdminOverrideSession, reload, showToast])

  /* ------------------------------ 席位：空位报名 / 报名者调整 / 取消 ------------------------------ */

  /** 点击空席位：当前账号没有可用身份时引导去「我的身份」创建 */
  const handleSignupSeat = useCallback(
    (session: ResolvedSession, seat: ResolvedSeat) => {
      if (myActiveIdentities.length === 0) {
        showToast('你还没有可用的游戏身份，请先到「我的身份」新增一个角色并绑定心法后再报名')
        setActiveTab('identities')
        return
      }
      setSignupTarget({ mode: 'signup', session, seat })
    },
    [myActiveIdentities.length, showToast],
  )

  /** 报名者调整自己席位的心法：必须本人报名且创建人未锁定排班 */
  const handleAdjustSkill = useCallback(
    (session: ResolvedSession, seat: ResolvedSeat) => {
      if (session.status !== 'active') {
        showToast('已取消的场次不能再调整席位')
        return
      }
      if (seat.isLocked) {
        showToast('创建人已锁定排班，需由创建人调整，或请创建人解除锁定')
        return
      }
      if (!isSeatSignedUpByUser(seat, currentUser?.id ?? null, currentUser?.username ?? null)) {
        showToast('只有报名者本人可以调整这个席位的心法')
        return
      }
      if (!seat.identity) return
      setSignupTarget({ mode: 'adjust', session, seat })
    },
    [currentUser, showToast],
  )

  /** 报名者取消自己的报名：席位恢复为空席位，其他群友可以继续报名 */
  const handleCancelSignup = useCallback(
    async (session: ResolvedSession, seat: ResolvedSeat) => {
      if (session.status !== 'active') {
        showToast('已取消的场次不能再操作席位')
        return
      }
      if (seat.isLocked) {
        showToast('创建人已锁定排班，报名者暂不能取消，请联系创建人')
        return
      }
      if (
        !isSeatSignedUpByUser(seat, currentUser?.id ?? null, currentUser?.username ?? null) ||
        seat.identity == null ||
        seat.id == null
      ) {
        showToast('只有报名者本人可以取消这个席位的报名')
        return
      }
      try {
        await cancelSignup(seat.id)
        showToast(`已取消${getSeatLabel(seat.seatIndex)}的报名，席位重新开放给群友`)
        await reload()
      } catch (error) {
        showToast(error instanceof Error ? error.message : '取消报名失败，请稍后重试')
      }
    },
    [currentUser, reload, showToast],
  )

  /** 提交报名 / 调整心法弹窗：先做归属、同身份不可同队与时间冲突校验，再写后端 */
  const handleSubmitSeatAction = useCallback(
    async (identityId: number, skillId: number) => {
      if (!signupTarget) return
      const { mode: actionMode, session, seat } = signupTarget
      const skillName = skillMap.get(skillId)?.name ?? '所选心法'

      if (actionMode === 'signup') {
        const identity = myActiveIdentities.find((item) => item.id === identityId)
        if (!identity) throw new Error('只能使用自己名下的未归档身份报名')
        if (session.status !== 'active') throw new Error('这场约战已取消，不能报名')
        if (seat.isLocked) throw new Error('创建人已锁定排班，暂时不能报名')
        if (isIdentitySeatedInSession(session, identity.id)) {
          throw new Error(`身份「${identity.nickname}」已经在这场约战的其他席位上了，同一身份不能重复上座`)
        }
        if (!(skillIdsByIdentity.get(identity.id) ?? []).includes(skillId)) {
          throw new Error('所选心法不在该身份拥有的心法里，请重新选择')
        }
        // 同一身份同一时间不能参加两场进行中的约战
        const conflict = findIdentityConflict(
          resolvedSessions,
          identity.id,
          session.play_date,
          session.start_time,
          session.end_time,
          session.id,
        )
        if (conflict) throw new Error(describeIdentityConflict(identity.nickname, conflict))

        await signUpSeat(session.id, seat.seatIndex, identity.id, skillId)
        showToast(`报名成功！${getSeatLabel(seat.seatIndex)}由「${identity.nickname}」入座，心法：${skillName}`)
      } else {
        if (seat.id == null || !seat.identity) throw new Error('席位信息不完整，请刷新后重试')
        if (seat.isLocked) throw new Error('创建人已锁定排班，需由创建人调整')
        if (!isSeatSignedUpByUser(seat, currentUser?.id ?? null, currentUser?.username ?? null)) {
          throw new Error('只有报名者本人可以调整这个席位的心法')
        }
        if (!(skillIdsByIdentity.get(seat.identity.id) ?? []).includes(skillId)) {
          throw new Error('所选心法不在该身份拥有的心法里，请重新选择')
        }
        await updateSignupSkill(seat.id, skillId)
        showToast(`已把${getSeatLabel(seat.seatIndex)}的心法调整为「${skillName}」`)
      }

      setSignupTarget(null)
      await reload()
    },
    [signupTarget, myActiveIdentities, skillMap, skillIdsByIdentity, resolvedSessions, currentUser, reload, showToast],
  )

  /* ------------------------------ 心法图鉴：新增 / 编辑 ------------------------------ */

  const openAddSkill = useCallback(() => setSkillForm({ mode: 'create' }), [])
  const openEditSkill = useCallback((skill: Skill) => setSkillForm({ mode: 'edit', skill }), [])

  /** 提交心法表单：根据 mode 决定新增还是编辑，成功后刷新全站数据 */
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

  /** 管理后台删除心法：先弹出二次确认；被身份或历史场次引用时后端会 409 拒绝并提示 */
  const handleConfirmDeleteSkill = useCallback(async () => {
    if (!deletingSkill) return
    setSkillDeleteBusy(true)
    try {
      await deleteAdminSkill(deletingSkill.id)
      showToast(`已删除心法「${deletingSkill.name}」`)
      setDeletingSkill(null)
      await reload()
    } catch (error) {
      showToast(error instanceof Error ? error.message : '删除心法失败，请稍后重试')
    } finally {
      setSkillDeleteBusy(false)
    }
  }, [deletingSkill, reload, showToast])

  /* ------------------------------ 弹窗所需的派生数据 ------------------------------ */

  const profileIdentity = profileIdentityId != null ? identities.find((item) => item.id === profileIdentityId) ?? null : null
  const profileIdentitySkills = profileIdentity
    ? getIdentitySkills(profileIdentity.id, skillIdsByIdentity, skillMap)
    : []

  const editingIdentityId = identityForm?.mode === 'edit' ? identityForm.identity.id : null
  const editingIdentity = identityForm?.mode === 'edit' ? identityForm.identity : null
  // 重名校验只在同一所属账号内进行（不同账号可以各自拥有同名角色）
  const identityExistingNicknames = editingIdentity
    ? identities.filter((item) => item.user_id === editingIdentity.user_id && item.id !== editingIdentity.id).map((item) => item.nickname)
    : myIdentities.map((item) => item.nickname)
  const editingIdentitySkillIds = editingIdentityId != null ? skillIdsByIdentity.get(editingIdentityId) ?? [] : []

  const editingSkillId = skillForm?.mode === 'edit' ? skillForm.skill.id : null
  const skillExistingNames = skills.filter((item) => item.id !== editingSkillId).map((item) => item.name)
  const skillCategories = Array.from(
    new Set(skills.map((item) => item.category).filter((category): category is string => Boolean(category))),
  )

  // 登录墙：未登录状态不渲染任何业务内容，也不发起任何业务数据请求
  if (auth.status === 'initializing') {
    return <div className="auth-loading">正在检查登录状态…</div>
  }
  if (!auth.user) {
    return <LoginPage onLogin={auth.login} onRegister={auth.register} />
  }

  return (
    <div className="app">
      <TopBar
        stats={stats}
        syncStatus={status}
        lastSyncedAt={lastSyncedAt}
        onRetrySync={retry}
        user={auth.user}
        onOpenAdmin={() => handleChangeTab('admin')}
        onChangePassword={() => setChangePasswordOpen(true)}
        onSignOut={handleSignOut}
      />

      <main className="app-main">
        <div className="app-container">
          <TabNav activeTab={activeTab} role={auth.user.role} onChange={handleChangeTab} />

          {activeTab === 'schedule' && (
            <SchedulePage
              sessions={resolvedSessions}
              currentUserId={auth.user.id}
              currentUsername={auth.user.username}
              currentRole={auth.user.role}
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
              identities={identities}
              identitySkills={identitySkills}
              skills={skills}
              sessions={activeSessions}
              currentUserId={auth.user.id}
              syncStatus={status}
              syncError={errorMessage}
              onAddIdentity={openAddIdentity}
              onEditIdentity={openEditIdentity}
              onDeleteIdentity={setDeletingIdentity}
              onToggleArchive={handleToggleArchiveIdentity}
              onOpenProfile={(identity) => setProfileIdentityId(identity.id)}
              onRetrySync={retry}
            />
          )}

          {activeTab === 'identities' && (
            <MyIdentitiesPage
              identities={myIdentities}
              identitySkills={identitySkills}
              skills={skills}
              sessions={activeSessions}
              syncStatus={status}
              syncError={errorMessage}
              onAddIdentity={openAddIdentity}
              onEditIdentity={openEditIdentity}
              onDeleteIdentity={setDeletingIdentity}
              onToggleArchive={handleToggleArchiveIdentity}
              onOpenProfile={(identity) => setProfileIdentityId(identity.id)}
              onRetrySync={retry}
            />
          )}

          {activeTab === 'skills' && (
            <SkillCatalogPage
              skills={skills}
              identitySkills={identitySkills}
              sessions={activeSessions}
              syncStatus={status}
              syncError={errorMessage}
              onAddSkill={openAddSkill}
              onEditSkill={openEditSkill}
              onRetrySync={retry}
            />
          )}

          {activeTab === 'admin' && isAdmin && (
            <AdminPage
              currentUser={auth.user}
              identities={identities}
              identitySkills={identitySkills}
              skills={skills}
              sessions={resolvedSessions}
              onNotify={showToast}
              onEditIdentity={openEditIdentity}
              onDeleteIdentity={setDeletingIdentity}
              onToggleArchive={handleToggleArchiveIdentity}
              onEditSession={handleEditSession}
              onDeleteSession={handleDeleteSession}
              onCancelSession={handleCancelSession}
              onRestoreSession={handleRestoreSession}
              onToggleLockSession={handleToggleLockSession}
              onAddSkill={openAddSkill}
              onEditSkill={openEditSkill}
              onDeleteSkill={setDeletingSkill}
            />
          )}
        </div>
      </main>

      {/* 修改自己的密码（默认管理员 / 重置密码后强制弹出，无法关闭） */}
      {changePasswordOpen && (
        <ChangePasswordModal
          mandatory={auth.user.mustChangePassword}
          onClose={() => setChangePasswordOpen(false)}
          onChangePassword={auth.changePassword}
        />
      )}

      {/* 新建 / 编辑 / 复制场次弹窗 */}
      {sessionForm && (
        <SessionFormModal
          mode={sessionForm.mode}
          sourceSession={sessionForm.mode === 'create' ? undefined : sessionForm.session}
          identities={identities}
          identitySkills={identitySkills}
          skills={skills}
          myIdentities={myIdentities}
          allSessions={resolvedSessions}
          currentUsername={auth.user.username}
          creatorLocked={
            sessionForm.mode === 'edit' && isAdminOverrideSession(sessionForm.session)
          }
          onClose={() => setSessionForm(null)}
          onSubmit={handleSubmitSessionForm}
        />
      )}

      {/* 报名空席位 / 调整心法弹窗 */}
      {signupTarget && (
        <SeatSignupModal
          mode={signupTarget.mode}
          session={signupTarget.session}
          seat={signupTarget.seat}
          myIdentities={myActiveIdentities}
          skillIdsByIdentity={skillIdsByIdentity}
          skillMap={skillMap}
          currentUsername={auth.user.username}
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
            <li>该场次的全部 {deletingSession.team_size} 个席位（{getSeatLabel(1)} 至 {getSeatLabel(deletingSession.team_size)}）与群友报名记录会一并删除；</li>
            <li>删除后无法恢复，如果想保留记录可以改用「取消场次」；</li>
            <li>只有创建人「{deletingSession.creator_name}」或管理员可以删除这场约战。</li>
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
            <li>创建人「{cancellingSession.creator_name}」或管理员可以取消这场约战；管理员操作他人场次会标注「管理员调整」。</li>
          </ul>
          <p className="confirm-dialog__hint">取消后所有群友都会看到「已取消」标记。</p>
        </ConfirmDialog>
      )}

      {/* 身份档案弹窗 */}
      {profileIdentity && (
        <IdentityProfileModal
          identity={profileIdentity}
          skills={profileIdentitySkills}
          sessions={activeSessions}
          canEdit={canManageIdentity(profileIdentity)}
          onClose={() => setProfileIdentityId(null)}
          onEdit={handleEditIdentityFromProfile}
          onNotify={showToast}
        />
      )}

      {/* 新增 / 编辑游戏身份弹窗 */}
      {identityForm && (
        <IdentityFormModal
          mode={identityForm.mode}
          identity={identityForm.mode === 'edit' ? identityForm.identity : undefined}
          initialSkillIds={editingIdentitySkillIds}
          skills={skills}
          existingNicknames={identityExistingNicknames}
          ownerHint={editingIdentity && editingIdentity.user_id !== auth.user.id ? editingIdentity.owner_username : undefined}
          onClose={() => setIdentityForm(null)}
          onSubmit={handleSubmitIdentity}
        />
      )}

      {/* 删除身份二次确认 */}
      {deletingIdentity && (
        <ConfirmDialog
          title="删除游戏身份"
          confirmText="确认删除"
          danger
          busy={identityDeleteBusy}
          onCancel={() => {
            if (!identityDeleteBusy) setDeletingIdentity(null)
          }}
          onConfirm={handleConfirmDeleteIdentity}
        >
          <p className="confirm-dialog__lead">
            确定要删除身份「<strong>{deletingIdentity.nickname}</strong>」（所属账号：{deletingIdentity.owner_username}）吗？
          </p>
          <ul className="confirm-dialog__list">
            <li>该身份绑定的心法关联会一并删除；</li>
            <li>若该身份已被历史场次引用，系统会拒绝删除并提示改用「归档」，以保护排班数据；</li>
            <li>归档后历史场次记录保留，但该身份不能再被安排或报名。</li>
          </ul>
          <p className="confirm-dialog__hint">建议已被引用过的身份使用「归档」而不是删除。</p>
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

      {/* 管理员删除心法二次确认 */}
      {deletingSkill && (
        <ConfirmDialog
          title="删除心法"
          confirmText="确认删除"
          danger
          busy={skillDeleteBusy}
          onCancel={() => {
            if (!skillDeleteBusy) setDeletingSkill(null)
          }}
          onConfirm={handleConfirmDeleteSkill}
        >
          <p className="confirm-dialog__lead">
            确定要删除心法「<strong>{deletingSkill.name}</strong>」吗？
          </p>
          <ul className="confirm-dialog__list">
            <li>若该心法已被身份绑定或被历史场次席位引用，系统会拒绝删除，避免排班数据损坏；</li>
            <li>未被引用的心法删除后无法恢复，请确认没有身份再需要使用它；</li>
            <li>本次操作会记入审计日志。</li>
          </ul>
          <p className="confirm-dialog__hint">建议先确认该心法没有出现在任何身份与场次中。</p>
        </ConfirmDialog>
      )}

      {toast && (
        <div className="toast" role="status">
          {toast}
        </div>
      )}
    </div>
  )
}
