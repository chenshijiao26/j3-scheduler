import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ChangePasswordModal } from './components/auth/ChangePasswordModal'
import { AccountFormModal } from './components/characters/AccountFormModal'
import { CharacterFormModal } from './components/characters/CharacterFormModal'
import { CharacterProfileModal } from './components/characters/CharacterProfileModal'
import { UserProfileModal } from './components/characters/UserProfileModal'
import { ConfirmDialog } from './components/common/ConfirmDialog'
import { TabNav } from './components/layout/TabNav'
import { TopBar, type ScheduleStats } from './components/layout/TopBar'
import { SeatSignupModal } from './components/schedule/SeatSignupModal'
import { SessionFormModal } from './components/schedule/SessionFormModal'
import { SkillFormModal } from './components/skills/SkillFormModal'
import { useAuthSession } from './hooks/useAuthSession'
import { useScheduleData } from './hooks/useScheduleData'
import { buildSkillMap, formatSessionDateLabel } from './lib/characterUtils'
import { getSeatLabel } from './lib/displayUtils'
import { resolveSessions, type ResolvedSeat, type ResolvedSession } from './lib/scheduleUtils'
import {
  canManageSession,
  describeAccountConflict,
  findAccountConflict,
  isAdminRole,
  isSeatSignedUpByUser,
  isSessionCreator,
  isSessionLocked,
} from './lib/sessionRules'
import { AdminPage } from './pages/AdminPage'
import { LoginPage } from './pages/LoginPage'
import { MyCharactersPage } from './pages/MyCharactersPage'
import { RosterPage } from './pages/RosterPage'
import { SchedulePage } from './pages/SchedulePage'
import { SkillCatalogPage } from './pages/SkillCatalogPage'
import {
  createAccount,
  createCharacter,
  deleteAccount,
  deleteCharacter,
  setCharacterArchived,
  updateAccount,
  updateCharacter,
} from './services/characterService'
import {
  cancelSignup,
  createSession,
  deleteSession,
  setSessionLock,
  setSessionStatus,
  signUpSeat,
  updateSession,
} from './services/sessionService'
import { createSkill, updateSkill } from './services/skillService'
import { deleteAdminSkill } from './services/adminService'
import type {
  AccountInput,
  Character,
  CharacterInput,
  Jx3Account,
  NewSessionInput,
  Skill,
  SkillInput,
  TabKey,
} from './types/models'

/** 剑网三账号表单弹窗状态：新增自己的账号，或编辑某个账号（本人 / 管理员） */
type AccountFormState = { mode: 'create' } | { mode: 'edit'; account: Jx3Account } | null

/** 角色表单弹窗状态：在某账号下新增角色，或编辑某个角色（本人 / 管理员） */
type CharacterFormState =
  | { mode: 'create'; accountId: number | null }
  | { mode: 'edit'; character: Character }
  | null

/** 心法表单弹窗的打开状态：新增，或编辑某个心法 */
type SkillFormState = { mode: 'create' } | { mode: 'edit'; skill: Skill } | null

/** 场次表单弹窗的打开状态：新建 / 编辑（创建人或管理员）/ 复制（以原场次为模板新建） */
type SessionFormState =
  | { mode: 'create' }
  | { mode: 'edit'; session: ResolvedSession }
  | { mode: 'copy'; session: ResolvedSession }
  | null

/** 报名弹窗：点击空席位报名 */
type SignupTarget = { session: ResolvedSession; seat: ResolvedSeat }

/** 正在查看的用户档案 */
type ProfileUser = { userId: number; username: string }

/**
 * 应用根组件（V2.1 阶段 2：用户 → 剑网三账号 → 角色 + 同账号互斥）。
 *
 * - 未登录时只渲染 LoginPage，不发起任何业务数据请求；
 * - 登录后加载「场次 + 剑网三账号 + 角色 + 心法图鉴」；
 * - 席位绑定「角色」（一角色一心法，席位保留当时的心法快照）；
 * - 同队互斥：同一场约战内同一剑网三账号只能出现一次；
 * - 同时段互斥：同一日期且时间段有重叠（首尾相接不算）的进行中场次内，同一账号只能出现一次；
 * - 管理员调整同样受互斥限制，强制覆盖需在表单里二次确认，后端写审计日志。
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
  // 报名弹窗
  const [signupTarget, setSignupTarget] = useState<SignupTarget | null>(null)
  // 新建 / 编辑 / 复制成功后，通知日程页跳到对应日期
  const [focusTarget, setFocusTarget] = useState<{ dateKey: string; nonce: number } | null>(null)

  // 账号 / 角色 / 档案 / 心法相关弹窗状态
  const [profileCharacterId, setProfileCharacterId] = useState<number | null>(null)
  const [profileUser, setProfileUser] = useState<ProfileUser | null>(null)
  const [accountForm, setAccountForm] = useState<AccountFormState>(null)
  const [characterForm, setCharacterForm] = useState<CharacterFormState>(null)
  const [deletingAccount, setDeletingAccount] = useState<Jx3Account | null>(null)
  const [accountDeleteBusy, setAccountDeleteBusy] = useState(false)
  const [deletingCharacter, setDeletingCharacter] = useState<Character | null>(null)
  const [characterDeleteBusy, setCharacterDeleteBusy] = useState(false)
  const [skillForm, setSkillForm] = useState<SkillFormState>(null)
  // 管理员删除心法的二次确认
  const [deletingSkill, setDeletingSkill] = useState<Skill | null>(null)
  const [skillDeleteBusy, setSkillDeleteBusy] = useState(false)

  const [toast, setToast] = useState<string | null>(null)
  const toastTimerRef = useRef<number | null>(null)

  const auth = useAuthSession()
  const authenticated = auth.status === 'authenticated' && auth.user !== null
  const scheduleData = useScheduleData(authenticated)
  const { sessions, accounts, characters, skills, status, errorMessage, lastSyncedAt, reload, retry } = scheduleData

  /** 顶部轻提示 */
  const showToast = useCallback((message: string) => {
    setToast(message)
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current)
    toastTimerRef.current = window.setTimeout(() => setToast(null), 3600)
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

  // 把场次与角色 / 心法关联起来（包含已取消场次，供日程页展示）
  const resolvedSessions = useMemo(() => resolveSessions(sessions, characters, skills), [sessions, characters, skills])
  // 进行中的场次：统计数字、角色档案、心法出场次数只统计这一部分
  const activeSessions = useMemo(() => resolvedSessions.filter((session) => session.status === 'active'), [resolvedSessions])

  const skillMap = useMemo(() => buildSkillMap(skills), [skills])

  const currentUser = auth.user
  const myAccounts = useMemo(
    () => (currentUser ? accounts.filter((account) => account.user_id === currentUser.id) : []),
    [accounts, currentUser],
  )
  const myCharacters = useMemo(
    () => (currentUser ? characters.filter((character) => character.user_id === currentUser.id) : []),
    [characters, currentUser],
  )
  /** 当前账号可用（未归档）的角色：报名与创建角色下拉只使用这一部分 */
  const myActiveCharacters = useMemo(
    () => myCharacters.filter((character) => !character.is_archived),
    [myCharacters],
  )

  // 顶部四个实时统计数字（场次、席位只统计进行中的场次）
  const stats: ScheduleStats = useMemo(
    () => ({
      sessions: activeSessions.length,
      seats: activeSessions.reduce((total, session) => total + session.readyCount, 0),
      characters: characters.length,
      skills: skills.length,
    }),
    [activeSessions, characters.length, skills.length],
  )

  const isAdmin = isAdminRole(currentUser?.role)

  /** 是否有权管理某场约战：创建人本人或管理员 */
  const canManage = useCallback(
    (session: ResolvedSession) =>
      canManageSession(session, currentUser?.id ?? null, currentUser?.username ?? null, currentUser?.role ?? null),
    [currentUser],
  )

  /** 管理员编辑他人场次（非创建人）时为 true：保留原创建角色并预计会标注「管理员调整」 */
  const isAdminOverrideSession = useCallback(
    (session: ResolvedSession) =>
      isAdmin && !isSessionCreator(session, currentUser?.id ?? null, currentUser?.username ?? null),
    [currentUser, isAdmin],
  )

  /** 是否有权管理某个剑网三账号：本人或管理员 */
  const canManageAccount = useCallback(
    (account: Jx3Account) => Boolean(currentUser && (account.user_id === currentUser.id || isAdmin)),
    [currentUser, isAdmin],
  )

  /** 是否有权管理某个角色：本人或管理员 */
  const canManageCharacter = useCallback(
    (character: Character) => Boolean(currentUser && (character.user_id === currentUser.id || isAdmin)),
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

  /* ------------------------------ 剑网三账号：我的账号 / 管理后台 ------------------------------ */

  const openCreateAccount = useCallback(() => setAccountForm({ mode: 'create' }), [])

  const openEditAccount = useCallback(
    (account: Jx3Account) => {
      if (!canManageAccount(account)) {
        showToast('只能编辑自己名下的剑网三账号')
        return
      }
      setAccountForm({ mode: 'edit', account })
    },
    [canManageAccount, showToast],
  )

  const handleSubmitAccount = useCallback(
    async (input: AccountInput) => {
      if (!accountForm) return
      const name = input.name.trim()
      if (accountForm.mode === 'create') {
        await createAccount(input)
        showToast(`已创建剑网三账号「${name}」，现在可以在账号下添加角色`)
      } else {
        await updateAccount(accountForm.account.id, input)
        showToast(`已保存剑网三账号「${name}」的修改`)
      }
      setAccountForm(null)
      await reload()
    },
    [accountForm, reload, showToast],
  )

  /** 确认删除剑网三账号：账号下有角色被历史场次引用时后端会拒绝并提示归档 */
  const handleConfirmDeleteAccount = useCallback(async () => {
    if (!deletingAccount) return
    setAccountDeleteBusy(true)
    try {
      await deleteAccount(deletingAccount.id)
      showToast(`已删除剑网三账号「${deletingAccount.name}」`)
      setDeletingAccount(null)
      await reload()
    } catch (error) {
      showToast(error instanceof Error ? error.message : '删除剑网三账号失败，请稍后重试')
    } finally {
      setAccountDeleteBusy(false)
    }
  }, [deletingAccount, reload, showToast])

  /* ------------------------------ 角色：我的角色 / 管理后台 ------------------------------ */

  const openAddCharacter = useCallback(
    (accountId?: number | null) => {
      const targetAccountId = accountId ?? myAccounts[0]?.id ?? null
      if (targetAccountId == null) {
        showToast('请先新建一个剑网三账号，再把角色放进去')
        setAccountForm({ mode: 'create' })
        return
      }
      setCharacterForm({ mode: 'create', accountId: targetAccountId })
    },
    [myAccounts, showToast],
  )

  const openEditCharacter = useCallback(
    (character: Character) => {
      if (!canManageCharacter(character)) {
        showToast('只能编辑自己名下的角色')
        return
      }
      setProfileCharacterId(null)
      setCharacterForm({ mode: 'edit', character })
    },
    [canManageCharacter, showToast],
  )

  const handleSubmitCharacter = useCallback(
    async (input: CharacterInput) => {
      if (!characterForm) return
      const name = input.nickname.trim()
      if (characterForm.mode === 'create') {
        await createCharacter(input)
        showToast(`已新增角色「${name}」，现在可以在排班与报名时选用`)
      } else {
        await updateCharacter(characterForm.character.id, input)
        showToast(`已保存角色「${name}」的修改，历史场次保留当时的心法快照`)
      }
      setCharacterForm(null)
      await reload()
    },
    [characterForm, reload, showToast],
  )

  /** 确认删除角色：被历史场次引用时后端会拒绝并提示改用归档 */
  const handleConfirmDeleteCharacter = useCallback(async () => {
    if (!deletingCharacter) return
    setCharacterDeleteBusy(true)
    try {
      await deleteCharacter(deletingCharacter.id)
      showToast(`已删除角色「${deletingCharacter.nickname}」`)
      if (profileCharacterId === deletingCharacter.id) setProfileCharacterId(null)
      setDeletingCharacter(null)
      await reload()
    } catch (error) {
      showToast(error instanceof Error ? error.message : '删除角色失败，请稍后重试')
    } finally {
      setCharacterDeleteBusy(false)
    }
  }, [deletingCharacter, profileCharacterId, reload, showToast])

  /** 归档 / 取消归档角色：被历史场次引用时的安全替代方案 */
  const handleToggleArchiveCharacter = useCallback(
    async (character: Character) => {
      if (!canManageCharacter(character)) {
        showToast('只能归档自己名下的角色')
        return
      }
      const nextArchived = !character.is_archived
      try {
        await setCharacterArchived(character.id, nextArchived)
        showToast(
          nextArchived
            ? `已归档角色「${character.nickname}」：历史场次保留，但不能再被排班或报名`
            : `已取消归档角色「${character.nickname}」，可以重新上阵`,
        )
        await reload()
      } catch (error) {
        showToast(error instanceof Error ? error.message : '操作失败，请稍后重试')
      }
    },
    [canManageCharacter, reload, showToast],
  )

  /** 角色档案里点「编辑资料」：关闭档案，直接打开编辑表单 */
  const handleEditCharacterFromProfile = useCallback(() => {
    if (profileCharacterId == null) return
    const character = characters.find((item) => item.id === profileCharacterId)
    setProfileCharacterId(null)
    if (character) openEditCharacter(character)
  }, [profileCharacterId, characters, openEditCharacter])

  /* ------------------------------ 日程：新建 / 编辑 / 复制 / 删除 / 取消 / 锁定 ------------------------------ */

  /** 新建场次：需要当前账号至少有一个未归档的角色作为创建角色 */
  const handleNewSession = useCallback(() => {
    if (myActiveCharacters.length === 0) {
      showToast('请先在「我的账号/角色」创建剑网三账号与角色，再发起场次')
      setActiveTab('characters')
      return
    }
    setSessionForm({ mode: 'create' })
  }, [myActiveCharacters.length, showToast])

  /** 复制场次：所有登录用户都可以用现有场次当模板发起新约战（创建角色变成自己名下的角色） */
  const handleCopySession = useCallback(
    (session: ResolvedSession) => {
      if (myActiveCharacters.length === 0) {
        showToast('请先在「我的账号/角色」创建剑网三账号与角色，再复制场次')
        setActiveTab('characters')
        return
      }
      setSessionForm({ mode: 'copy', session })
    },
    [myActiveCharacters.length, showToast],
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
            ? '已锁定排班：报名者不能再自行取消，以创建人或管理员编辑为准'
            : '已解除锁定排班：报名者可以自行取消报名',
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
   *  - create / copy：创建账号与创建角色由服务端按当前登录账号校验；
   *  - edit：创建人或管理员可操作；管理员调整他人场次时保留原创建角色并标注「管理员调整」；
   *  - force：管理员二次确认后强制覆盖同账号互斥限制（服务端校验管理员身份并写审计日志）。
   */
  const handleSubmitSessionForm = useCallback(
    async (input: NewSessionInput, options?: { force?: boolean }) => {
      if (!sessionForm) return
      const force = Boolean(options?.force)
      if (sessionForm.mode === 'edit') {
        const { session } = sessionForm
        if (!canManage(session)) {
          throw new Error('只有这场约战的创建人或管理员才能编辑')
        }
        const adminOverride = isAdminOverrideSession(session)
        await updateSession(session.id, input, { force })
        setSessionForm(null)
        setFocusTarget({ dateKey: input.playDate, nonce: Date.now() })
        showToast(
          force
            ? '管理员已强制覆盖同账号互斥限制，场次已保存并写入审计日志'
            : adminOverride
              ? '管理员调整已保存，场次已标注「管理员调整」并同步给所有群友'
              : '场次修改已保存，已同步给所有群友',
        )
        await reload()
        return
      }

      await createSession(input, { force })
      setSessionForm(null)
      setFocusTarget({ dateKey: input.playDate, nonce: Date.now() })
      showToast(
        force
          ? '管理员已强制覆盖同账号互斥限制，场次已创建并写入审计日志'
          : sessionForm.mode === 'copy'
            ? '已复制并创建新场次，已同步给所有群友'
            : '场次已创建，已同步给所有群友',
      )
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

  /* ------------------------------ 席位：空位报名 / 取消报名 ------------------------------ */

  /** 点击空席位：当前账号没有可用角色时引导去「我的账号/角色」创建 */
  const handleSignupSeat = useCallback(
    (session: ResolvedSession, seat: ResolvedSeat) => {
      if (myActiveCharacters.length === 0) {
        showToast('你还没有可用的角色，请先到「我的账号/角色」创建账号并添加角色后再报名')
        setActiveTab('characters')
        return
      }
      setSignupTarget({ session, seat })
    },
    [myActiveCharacters.length, showToast],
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
        seat.character == null ||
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

  /** 提交报名弹窗：先做归属、同账号同队 / 同时段跨场次校验，再写后端（后端仍会强校验） */
  const handleSubmitSeatAction = useCallback(
    async (characterId: number) => {
      if (!signupTarget) return
      const { session, seat } = signupTarget
      const character = myActiveCharacters.find((item) => item.id === characterId)
      if (!character) throw new Error('只能使用自己名下的未归档角色报名')
      if (session.status !== 'active') throw new Error('这场约战已取消，不能报名')
      if (seat.isLocked) throw new Error('创建人已锁定排班，暂时不能报名')
      if (session.seats.some((item) => item.character?.jx3_account_id === character.jx3_account_id)) {
        throw new Error('该剑网三账号已在本队伍中，同一账号下的角色不能同时进同一队')
      }
      const conflict = findAccountConflict(
        resolvedSessions,
        character.jx3_account_id,
        session.play_date,
        session.start_time,
        session.end_time,
        session.id,
      )
      if (conflict) throw new Error(describeAccountConflict(conflict))

      const skillName = skillMap.get(character.skill_id)?.name ?? '未知心法'
      await signUpSeat(session.id, seat.seatIndex, character.id)
      showToast(`报名成功！${getSeatLabel(seat.seatIndex)}由「${character.nickname}」入座，心法：${skillName}`)
      setSignupTarget(null)
      await reload()
    },
    [signupTarget, myActiveCharacters, resolvedSessions, skillMap, reload, showToast],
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

  /** 管理后台删除心法：先弹出二次确认；被角色或历史场次引用时后端会 409 拒绝并提示 */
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

  const profileCharacter =
    profileCharacterId != null ? characters.find((item) => item.id === profileCharacterId) ?? null : null
  const profileCharacterSkill = profileCharacter ? skillMap.get(profileCharacter.skill_id) ?? null : null
  const profileCharacterAccount = profileCharacter
    ? accounts.find((account) => account.id === profileCharacter.jx3_account_id) ?? null
    : null

  const profileUserAccounts = profileUser ? accounts.filter((account) => account.user_id === profileUser.userId) : []
  const profileUserCharacters = profileUser ? characters.filter((character) => character.user_id === profileUser.userId) : []

  // 账号重名校验只校验「同一用户下」的其他账号
  const accountFormOwnerId =
    accountForm?.mode === 'edit' ? accountForm.account.user_id : currentUser?.id ?? -1
  const accountExistingNames = accounts
    .filter((account) => account.user_id === accountFormOwnerId && account.id !== (accountForm?.mode === 'edit' ? accountForm.account.id : -1))
    .map((account) => account.name)

  const editingCharacter = characterForm?.mode === 'edit' ? characterForm.character : null

  const editingSkillId = skillForm?.mode === 'edit' ? skillForm.skill.id : null
  const skillExistingNames = skills.filter((item) => item.id !== editingSkillId).map((item) => item.name)
  const skillExistingSects = Array.from(
    new Set(skills.map((item) => (item.sect || item.category || '').trim()).filter(Boolean)),
  )

  const deletingAccountCharacters = deletingAccount
    ? characters.filter((character) => character.jx3_account_id === deletingAccount.id)
    : []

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
              onCancelSignup={handleCancelSignup}
            />
          )}

          {activeTab === 'roster' && (
            <RosterPage
              accounts={accounts}
              characters={characters}
              skills={skills}
              sessions={activeSessions}
              syncStatus={status}
              syncError={errorMessage}
              onOpenProfile={(character) => setProfileCharacterId(character.id)}
              onOpenUser={(userId, username) => setProfileUser({ userId, username })}
              onGoManage={() => handleChangeTab('characters')}
              onRetrySync={retry}
            />
          )}

          {activeTab === 'characters' && (
            <MyCharactersPage
              accounts={myAccounts}
              characters={myCharacters}
              skills={skills}
              sessions={activeSessions}
              syncStatus={status}
              syncError={errorMessage}
              onCreateAccount={openCreateAccount}
              onEditAccount={openEditAccount}
              onDeleteAccount={setDeletingAccount}
              onAddCharacter={openAddCharacter}
              onEditCharacter={openEditCharacter}
              onDeleteCharacter={setDeletingCharacter}
              onToggleArchive={handleToggleArchiveCharacter}
              onOpenProfile={(character) => setProfileCharacterId(character.id)}
              onRetrySync={retry}
            />
          )}

          {activeTab === 'skills' && (
            <SkillCatalogPage
              skills={skills}
              characters={characters}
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
              accounts={accounts}
              characters={characters}
              skills={skills}
              sessions={resolvedSessions}
              onNotify={showToast}
              onEditCharacter={openEditCharacter}
              onDeleteCharacter={setDeletingCharacter}
              onToggleArchiveCharacter={handleToggleArchiveCharacter}
              onEditAccount={openEditAccount}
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
          accounts={accounts}
          characters={characters}
          skills={skills}
          myCharacters={myCharacters}
          allSessions={resolvedSessions}
          currentUsername={auth.user.username}
          isAdmin={isAdmin}
          creatorLocked={sessionForm.mode === 'edit' && isAdminOverrideSession(sessionForm.session)}
          onClose={() => setSessionForm(null)}
          onSubmit={handleSubmitSessionForm}
        />
      )}

      {/* 报名空席位弹窗 */}
      {signupTarget && (
        <SeatSignupModal
          session={signupTarget.session}
          seat={signupTarget.seat}
          myAccounts={myAccounts}
          myCharacters={myActiveCharacters}
          skills={skills}
          allSessions={resolvedSessions}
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
            <li>场次会标记为「已取消」，群友不能再报名；</li>
            <li>已有席位与报名记录会保留，取消后可以随时点「恢复场次」重新开放；</li>
            <li>创建人「{cancellingSession.creator_name}」或管理员可以取消这场约战；管理员操作他人场次会标注「管理员调整」。</li>
          </ul>
          <p className="confirm-dialog__hint">取消后所有群友都会看到「已取消」标记。</p>
        </ConfirmDialog>
      )}

      {/* 角色档案弹窗 */}
      {profileCharacter && (
        <CharacterProfileModal
          character={profileCharacter}
          skill={profileCharacterSkill}
          account={profileCharacterAccount}
          sessions={activeSessions}
          canEdit={canManageCharacter(profileCharacter)}
          onClose={() => setProfileCharacterId(null)}
          onEdit={handleEditCharacterFromProfile}
          onNotify={showToast}
        />
      )}

      {/* 用户档案弹窗 */}
      {profileUser && (
        <UserProfileModal
          userId={profileUser.userId}
          ownerUsername={profileUser.username}
          accounts={profileUserAccounts}
          characters={profileUserCharacters}
          skills={skills}
          sessions={activeSessions}
          onClose={() => setProfileUser(null)}
          onNotify={showToast}
        />
      )}

      {/* 新增 / 重命名剑网三账号弹窗 */}
      {accountForm && (
        <AccountFormModal
          mode={accountForm.mode}
          account={accountForm.mode === 'edit' ? accountForm.account : undefined}
          existingNames={accountExistingNames}
          ownerHint={
            accountForm.mode === 'edit' && accountForm.account.user_id !== auth.user.id
              ? accountForm.account.owner_username
              : undefined
          }
          onClose={() => setAccountForm(null)}
          onSubmit={handleSubmitAccount}
        />
      )}

      {/* 新增 / 编辑角色弹窗 */}
      {characterForm && (
        <CharacterFormModal
          mode={characterForm.mode}
          character={characterForm.mode === 'edit' ? characterForm.character : undefined}
          accounts={myAccounts}
          initialAccountId={characterForm.mode === 'create' ? characterForm.accountId : null}
          characters={characters}
          skills={skills}
          ownerHint={editingCharacter && editingCharacter.user_id !== auth.user.id ? editingCharacter.owner_username : undefined}
          onClose={() => setCharacterForm(null)}
          onSubmit={handleSubmitCharacter}
        />
      )}

      {/* 删除角色二次确认 */}
      {deletingCharacter && (
        <ConfirmDialog
          title="删除角色"
          confirmText="确认删除"
          danger
          busy={characterDeleteBusy}
          onCancel={() => {
            if (!characterDeleteBusy) setDeletingCharacter(null)
          }}
          onConfirm={handleConfirmDeleteCharacter}
        >
          <p className="confirm-dialog__lead">
            确定要删除角色「<strong>{deletingCharacter.nickname}</strong>」（用户：{deletingCharacter.owner_username} · 剑网三账号：{deletingCharacter.account_name}）吗？
          </p>
          <ul className="confirm-dialog__list">
            <li>若该角色曾被任何历史场次引用（上阵席位或作为创建角色），系统会拒绝删除并提示改用「归档」，以保护排班数据；</li>
            <li>未被引用的角色删除后无法恢复；</li>
            <li>归档后历史场次记录保留，但该角色不能再被安排或报名。</li>
          </ul>
          <p className="confirm-dialog__hint">建议已被引用过的角色使用「归档」而不是删除。</p>
        </ConfirmDialog>
      )}

      {/* 删除剑网三账号二次确认 */}
      {deletingAccount && (
        <ConfirmDialog
          title="删除剑网三账号"
          confirmText="确认删除"
          danger
          busy={accountDeleteBusy}
          onCancel={() => {
            if (!accountDeleteBusy) setDeletingAccount(null)
          }}
          onConfirm={handleConfirmDeleteAccount}
        >
          <p className="confirm-dialog__lead">
            确定要删除剑网三账号「<strong>{deletingAccount.name}</strong>」（用户：{deletingAccount.owner_username}）吗？
          </p>
          <ul className="confirm-dialog__list">
            <li>账号下现有 {deletingAccountCharacters.length} 个角色，未删除账号前这些角色会一起被移除；</li>
            <li>只要账号下有角色被历史场次引用，系统会拒绝删除并提示先归档相关角色；</li>
            <li>删除后无法恢复，账号名称不再可用于同账号互斥分组。</li>
          </ul>
          <p className="confirm-dialog__hint">账号名称仅用于内部逻辑分组与同账号互斥，不会显示在公开排班卡片上。</p>
        </ConfirmDialog>
      )}

      {/* 新增 / 编辑心法弹窗 */}
      {skillForm && (
        <SkillFormModal
          mode={skillForm.mode}
          skill={skillForm.mode === 'edit' ? skillForm.skill : undefined}
          existingNames={skillExistingNames}
          existingSects={skillExistingSects}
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
            <li>若该心法已被角色绑定或被历史场次席位引用，系统会拒绝删除，避免排班数据损坏；</li>
            <li>未被引用的心法删除后无法恢复，请确认没有角色再需要使用它；</li>
            <li>本次操作会记入审计日志。</li>
          </ul>
          <p className="confirm-dialog__hint">建议先确认该心法没有出现在任何角色与场次中。</p>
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
