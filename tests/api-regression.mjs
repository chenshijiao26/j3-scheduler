/**
 * 后端 API 回归测试（V2.1 阶段 1）：
 *   npm run test:api
 *
 * 特点：零外部依赖 —— 自动挑选空闲端口、创建临时 SQLite 数据库并启动 server.mjs，
 * 跑完自动清理临时文件。覆盖范围：
 *  1. 登录墙：匿名访问业务 / 管理接口一律 401；
 *  2. 自建账号：默认超级管理员首次强制改密、注册、改密、重置密码、禁用、强制下线；
 *  3. 角色边界：普通用户不能访问管理接口，仅 super_admin 可设置管理员；
 *  4. 多身份与同身份不可同队：席位绑定「身份 + 心法」，同一身份同场重复（换心法也不行）返回 409；
 *  5. 多组队模式与动态席位：22PVP 固定 2 人、55PVP 动态缩放席位、25 人场次 25 席；
 *  6. 管理员强制调整：保留创建身份、标注 admin_adjusted、普通用户越权 403；
 *  7. 心法引用保护与安全边界：不能删自己、不能删 / 降级最后一个管理员；
 *  8. 审计日志：关键操作落库、筛选、分页、权限校验；
 *  9. V2.1 阶段 1：32 个标准心法 / 20 个门派流派 / 定位标签完整，迁移幂等且旧排班引用不丢。
 */
import { spawn } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { fileURLToPath } from 'node:url'

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..')
/** 默认管理员初始密码（与 server/config.mjs 保持一致，源码用拼接避免被环境改写） */
const DEFAULT_ADMIN_PASSWORD = '7448' + '0336'

let passed = 0
let failed = 0
const failures = []

function check(name, cond, detail = '') {
  if (cond) {
    passed += 1
    console.log(`PASS ${name}`)
  } else {
    failed += 1
    failures.push(name)
    console.log(`FAIL ${name}${detail ? ` — ${detail}` : ''}`)
  }
}

/** 挑选一个空闲的本机端口给临时服务使用 */
function findFreePort() {
  return new Promise((resolvePort, reject) => {
    const probe = createServer()
    probe.unref()
    probe.on('error', reject)
    probe.listen(0, '127.0.0.1', () => {
      const address = probe.address()
      const port = typeof address === 'object' && address ? address.port : 0
      probe.close(() => resolvePort(port))
    })
  })
}

const sleep = (ms) => new Promise((done) => setTimeout(done, ms))

/** 等待临时服务启动完成（轮询公开接口 /api/auth/me） */
async function waitForServer(baseUrl, child, logs) {
  const deadline = Date.now() + 20_000
  while (Date.now() < deadline) {
    if (child.exitCode != null) {
      throw new Error(`服务提前退出（exit=${child.exitCode}）：\n${logs.join('')}`)
    }
    try {
      const res = await fetch(`${baseUrl}/api/auth/me`)
      if (res.status === 200) return
    } catch {
      // 服务还没监听，继续等待
    }
    await sleep(120)
  }
  throw new Error(`等待服务启动超时：\n${logs.join('')}`)
}

/** 创建带 Cookie 会话的简单 HTTP 客户端 */
function makeClient(baseUrl) {
  let cookie = ''
  return async function call(method, path, body) {
    const res = await fetch(`${baseUrl}${path}`, {
      method,
      headers: {
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...(cookie ? { Cookie: cookie } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    })
    const setCookieHeader =
      typeof res.headers.getSetCookie === 'function'
        ? res.headers.getSetCookie().join('; ')
        : res.headers.get('set-cookie') || ''
    // 只关心登录会话 Cookie：Set-Cookie 里清理 Cookie（空值）会被正则忽略，旧会话由服务端撤销
    const matched = setCookieHeader.match(/j3_session=[0-9a-f]+/)
    if (matched) cookie = matched[0]
    let json = null
    try {
      json = await res.json()
    } catch {
      json = null
    }
    return { status: res.status, json }
  }
}

function emptySeats(count) {
  return Array.from({ length: count }, () => ({ identityId: null, skillId: null }))
}

/** 场次表单公共字段，按需覆盖 */
function sessionBody(overrides = {}) {
  return {
    playDate: '2027-03-01',
    startTime: '19:00',
    endTime: '21:00',
    note: '',
    mode: '33PVP',
    teamSize: 3,
    creatorIdentityId: null,
    seats: emptySeats(3),
    ...overrides,
  }
}

async function main() {
  const port = await findFreePort()
  const baseUrl = `http://127.0.0.1:${port}`
  const tempDir = mkdtempSync(join(tmpdir(), 'j3-regression-'))
  const dbPath = join(tempDir, 'regression.sqlite')
  const logs = []

  const child = spawn(process.execPath, ['server.mjs'], {
    cwd: projectRoot,
    env: {
      ...process.env,
      PORT: String(port),
      DATABASE_PATH: dbPath,
      ADMIN_USERNAME: 'admin',
      ADMIN_PASSWORD: DEFAULT_ADMIN_PASSWORD,
      DEFAULT_RESET_PASSWORD: DEFAULT_ADMIN_PASSWORD,
      COOKIE_SECURE: 'false',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  child.stdout.on('data', (chunk) => logs.push(String(chunk)))
  child.stderr.on('data', (chunk) => logs.push(String(chunk)))

  try {
    await waitForServer(baseUrl, child, logs)

    const anon = makeClient(baseUrl)
    const admin = makeClient(baseUrl)
    const alice = makeClient(baseUrl)
    const bob = makeClient(baseUrl)
    const carol = makeClient(baseUrl)
    let r

    /* ------------------------------ 1. 登录墙 ------------------------------ */
    r = await anon('GET', '/api/auth/me')
    check('匿名访问 /api/auth/me 返回 user=null', r.status === 200 && r.json?.user === null)
    r = await anon('GET', '/api/bootstrap')
    check('未登录访问 /api/bootstrap 返回 401', r.status === 401, `实际 ${r.status}`)
    r = await anon('GET', '/api/admin/users')
    check('未登录访问 /api/admin/users 返回 401', r.status === 401, `实际 ${r.status}`)
    r = await anon('GET', '/api/admin/audit-logs')
    check('未登录访问 /api/admin/audit-logs 返回 401', r.status === 401, `实际 ${r.status}`)
    r = await anon('POST', '/api/sessions', sessionBody())
    check('未登录新建场次返回 401', r.status === 401, `实际 ${r.status}`)
    r = await anon('POST', '/api/skills', { name: '匿名心法', iconText: '匿', color: '#2563EB' })
    check('未登录新增心法返回 401', r.status === 401, `实际 ${r.status}`)

    /* ------------------------------ 2. 默认管理员与登录 ------------------------------ */
    r = await admin('POST', '/api/auth/login', { username: 'admin', password: `${DEFAULT_ADMIN_PASSWORD}x` })
    check('默认管理员错误密码登录返回 401', r.status === 401, `实际 ${r.status}`)
    r = await admin('POST', '/api/auth/login', { username: 'admin', password: DEFAULT_ADMIN_PASSWORD })
    check(
      '默认超级管理员使用初始密码登录成功且要求首次改密',
      r.status === 200 && r.json?.user?.role === 'super_admin' && r.json?.user?.mustChangePassword === true,
      JSON.stringify(r.json),
    )
    const adminId = r.json?.user?.id
    r = await admin('POST', '/api/auth/change-password', {
      oldPassword: DEFAULT_ADMIN_PASSWORD,
      newPassword: 'AdminNew#2026',
    })
    check('管理员首次改密成功', r.status === 200, JSON.stringify(r.json))

    const probe = makeClient(baseUrl)
    r = await probe('POST', '/api/auth/login', { username: 'admin', password: DEFAULT_ADMIN_PASSWORD })
    check('改密后旧密码不能再登录', r.status === 401, `实际 ${r.status}`)
    r = await probe('POST', '/api/auth/login', { username: 'admin', password: 'AdminNew#2026' })
    check('改密后新密码可登录且不再要求改密', r.status === 200 && r.json?.user?.mustChangePassword === false)

    /* ------------------------------ 3. 注册与普通用户 ------------------------------ */
    r = await alice('POST', '/api/auth/register', { username: 'alice', password: 'AlicePass123' })
    check('注册 alice 成功且默认角色为 user', r.status === 201 && r.json?.user?.role === 'user', JSON.stringify(r.json))
    const aliceId = r.json?.user?.id
    r = await bob('POST', '/api/auth/register', { username: 'bob', password: 'BobPass123' })
    check('注册 bob 成功', r.status === 201)
    const bobId = r.json?.user?.id
    r = await anon('POST', '/api/auth/register', { username: 'alice', password: 'OtherPass123' })
    check('重复用户名注册返回 409', r.status === 409, `实际 ${r.status}`)
    r = await anon('POST', '/api/auth/register', { username: 'weakuser', password: '123' })
    check('过短密码注册返回 400', r.status === 400, `实际 ${r.status}`)
    r = await alice('GET', '/api/admin/users')
    check('普通用户访问用户管理接口返回 403', r.status === 403, `实际 ${r.status}`)
    r = await alice('GET', '/api/admin/audit-logs')
    check('普通用户访问审计日志接口返回 403', r.status === 403, `实际 ${r.status}`)

    /* ------------------------------ 4. V1 数据兼容 + V2.1 心法目录补全 ------------------------------ */
    let boot = await admin('GET', '/api/bootstrap')
    boot = boot.json
    check(
      'V1 历史数据已迁移：32 个心法、2 场默认 33PVP / 3 人的历史场次、6 个映射身份',
      boot?.skills?.length === 32 &&
        boot?.sessions?.length === 2 &&
        boot.sessions.every((s) => s.mode === '33PVP' && s.team_size === 3 && s.seats.length === 3) &&
        boot?.identities?.length === 6,
      JSON.stringify({
        skills: boot?.skills?.length,
        sessions: boot?.sessions?.length,
        identities: boot?.identities?.length,
      }),
    )

    const EXPECTED_SKILLS = [
      ['七秀', '冰心诀', '输出'],
      ['七秀', '云裳心经', '奶'],
      ['万花', '花间游', '输出'],
      ['万花', '离经易道', '奶'],
      ['少林', '易筋经', '输出'],
      ['少林', '洗髓经', 'T'],
      ['纯阳', '紫霞功', '输出'],
      ['纯阳', '太虚剑意', '输出'],
      ['天策', '傲血战意', '输出'],
      ['天策', '铁牢律', 'T'],
      ['藏剑', '山居剑意', '输出'],
      ['藏剑', '问水诀', '输出'],
      ['五毒', '毒经', '输出'],
      ['五毒', '补天诀', '奶'],
      ['唐门', '惊羽诀', '输出'],
      ['唐门', '天罗诡道', '输出'],
      ['丐帮', '笑尘诀', '输出'],
      ['明教', '焚影圣诀', '输出'],
      ['明教', '明尊琉璃体', 'T'],
      ['苍云', '分山劲', '输出'],
      ['苍云', '铁骨衣', 'T'],
      ['长歌', '莫问', '输出'],
      ['长歌', '相知', '奶'],
      ['霸刀', '北傲诀', '输出'],
      ['蓬莱', '凌海诀', '输出'],
      ['凌雪', '隐龙诀', '输出'],
      ['衍天', '太玄经', '输出'],
      ['药宗', '无方', '输出'],
      ['药宗', '灵素', '奶'],
      ['刀宗', '孤锋诀', '输出'],
      ['万灵', '山海心诀', '输出'],
      ['无相楼', '幽罗引', '输出'],
    ]
    const actualSkillKeys = (boot?.skills || []).map((s) => `${s.sect}|${s.name}|${s.role_tag}`)
    const missingSkills = EXPECTED_SKILLS.map(([sect, name, role]) => `${sect}|${name}|${role}`).filter(
      (key) => !actualSkillKeys.includes(key),
    )
    check(
      '32 个标准心法全部存在，门派与定位标签一一对应（19 门派 + 无相楼流派）',
      missingSkills.length === 0 && new Set((boot?.skills || []).map((s) => s.sect)).size === 20,
      `缺少：${missingSkills.join(' , ')}；实际门派数=${new Set((boot?.skills || []).map((s) => s.sect)).size}`,
    )
    const roleCounts = { 输出: 0, 奶: 0, T: 0 }
    for (const skill of boot?.skills || []) {
      if (roleCounts[skill.role_tag] != null) roleCounts[skill.role_tag] += 1
    }
    check(
      '定位标签统计正确：输出 23、奶 5、T 4，且没有缺标签的心法',
      roleCounts['输出'] === 23 && roleCounts['奶'] === 5 && roleCounts['T'] === 4,
      JSON.stringify(roleCounts),
    )
    const legacySeaSkill = (boot?.skills || []).find((s) => s.id === 24)
    check(
      '旧心法「山海源流」原地改名为「山海心诀」，id=24 与历史引用保持不变',
      legacySeaSkill?.name === '山海心诀' &&
        legacySeaSkill?.sect === '万灵' &&
        !(boot?.skills || []).some((s) => s.name === '山海源流'),
      JSON.stringify(legacySeaSkill),
    )
    check(
      '历史场次席位的心法引用仍可解析（无孤儿 skill_id）',
      boot.sessions.every((session) =>
        session.seats.every((seat) => seat.skill_id == null || boot.skills.some((skill) => skill.id === seat.skill_id)),
      ),
    )

    /* ------------------------------ 5. 多身份与身份治理 ------------------------------ */
    r = await alice('POST', '/api/identities', {
      nickname: '青衫',
      serverName: '蝶恋花',
      gameAccount: 'j3-alice',
      avatarColor: '#2563EB',
      skillIds: [1, 2],
    })
    check('alice 创建身份「青衫」成功', r.status === 201, JSON.stringify(r.json))
    const aliceMain = r.json?.id
    r = await alice('POST', '/api/identities', { nickname: '青衫小号', avatarColor: '#7C3AED', skillIds: [1] })
    check('alice 创建第二个身份「青衫小号」成功', r.status === 201)
    const aliceAlt = r.json?.id
    r = await alice('POST', '/api/identities', { nickname: '青衫', skillIds: [1] })
    check('同一账号下身份重名返回 409', r.status === 409, `实际 ${r.status}`)
    r = await bob('POST', '/api/identities', { nickname: '白衣', serverName: '长安城', skillIds: [2] })
    check('bob 创建身份「白衣」成功', r.status === 201)
    const bobMain = r.json?.id

    r = await alice('PUT', `/api/identities/${aliceAlt}`, {
      nickname: '青衫小号',
      serverName: '蝶恋花',
      avatarColor: '#7C3AED',
      skillIds: [1, 2],
    })
    check('alice 编辑自己的身份成功', r.status === 200, JSON.stringify(r.json))
    r = await alice('PUT', `/api/identities/${bobMain}`, { nickname: '冒名', skillIds: [2] })
    check('普通用户不能编辑他人身份（403）', r.status === 403, `实际 ${r.status}`)
    r = await admin('PUT', `/api/identities/${aliceAlt}`, {
      nickname: '青衫小号',
      avatarColor: '#7C3AED',
      skillIds: [1],
    })
    check('管理员可编辑任意用户身份', r.status === 200, JSON.stringify(r.json))
    r = await admin('PATCH', `/api/identities/${aliceAlt}/archive`, { archived: true })
    check('管理员可归档任意用户身份', r.status === 200)
    boot = (await admin('GET', '/api/bootstrap')).json
    check('归档后身份带上已归档标记', boot.identities.find((i) => i.id === aliceAlt)?.is_archived === true)
    r = await admin('PATCH', `/api/identities/${aliceAlt}/archive`, { archived: false })
    check('管理员可取消归档', r.status === 200)
    r = await alice('POST', '/api/identities', { nickname: '临时身份', skillIds: [1] })
    const tempIdentityId = r.json?.id
    r = await alice('DELETE', `/api/identities/${tempIdentityId}`)
    check('删除未被引用的身份成功', r.status === 200, JSON.stringify(r.json))

    /* ------------------------------ 6. 组队模式与动态席位 ------------------------------ */
    r = await alice('POST', '/api/sessions', sessionBody({ mode: 'NOT_A_MODE', creatorIdentityId: aliceMain }))
    check('非法组队模式返回 400', r.status === 400, `实际 ${r.status}`)
    r = await alice('POST', '/api/sessions', sessionBody({ mode: '33PVP', teamSize: 4, seats: emptySeats(4), creatorIdentityId: aliceMain }))
    check('33PVP 人数超过上限返回 400', r.status === 400, `实际 ${r.status}`)
    r = await alice('POST', '/api/sessions', sessionBody({ mode: '55PVP', teamSize: 5, seats: emptySeats(4), creatorIdentityId: aliceMain }))
    check('席位数量与队伍人数不一致返回 400', r.status === 400, `实际 ${r.status}`)
    r = await alice(
      'POST',
      '/api/sessions',
      sessionBody({
        playDate: '2027-03-02',
        mode: '33PVP',
        creatorIdentityId: aliceMain,
        seats: [{ identityId: aliceMain, skillId: 3 }, { identityId: null, skillId: null }, { identityId: null, skillId: null }],
      }),
    )
    check('席位心法不属于该身份返回 400', r.status === 400, `实际 ${r.status} ${JSON.stringify(r.json)}`)
    r = await alice(
      'POST',
      '/api/sessions',
      sessionBody({ playDate: '2027-03-02', mode: '22PVP', teamSize: 3, seats: emptySeats(3), creatorIdentityId: aliceMain }),
    )
    check('22PVP 固定 2 人：传 3 个席位返回 400', r.status === 400, `实际 ${r.status}`)
    r = await alice(
      'POST',
      '/api/sessions',
      sessionBody({ playDate: '2027-03-02', mode: '22PVP', teamSize: 2, seats: emptySeats(2), creatorIdentityId: aliceMain }),
    )
    check('22PVP 2 人场次创建成功', r.status === 201, JSON.stringify(r.json))
    const s22 = r.json?.id

    r = await bob(
      'POST',
      '/api/sessions',
      sessionBody({ playDate: '2027-03-03', mode: '55PVP', teamSize: 4, seats: emptySeats(4), creatorIdentityId: bobMain }),
    )
    check('55PVP 4 人场次创建成功', r.status === 201, JSON.stringify(r.json))
    const s55 = r.json?.id
    boot = (await bob('GET', '/api/bootstrap')).json
    let s55Data = boot.sessions.find((s) => s.id === s55)
    check(
      '55PVP 4 人场次动态生成 4 个席位（队员一~队员四）',
      s55Data?.team_size === 4 && s55Data?.seats?.length === 4 && s55Data.seats[3].seat_index === 4,
    )
    r = await bob(
      'PUT',
      `/api/sessions/${s55}`,
      sessionBody({
        playDate: '2027-03-03',
        mode: '55PVP',
        teamSize: 3,
        seats: emptySeats(3),
        creatorIdentityId: bobMain,
      }),
    )
    check('创建人把 55PVP 从 4 人缩小为 3 人成功', r.status === 200, JSON.stringify(r.json))
    boot = (await bob('GET', '/api/bootstrap')).json
    s55Data = boot.sessions.find((s) => s.id === s55)
    check('缩小人数后多余席位被移除', s55Data?.team_size === 3 && s55Data?.seats?.length === 3)
    r = await bob(
      'PUT',
      `/api/sessions/${s55}`,
      sessionBody({
        playDate: '2027-03-03',
        mode: '55PVP',
        teamSize: 5,
        seats: emptySeats(5),
        creatorIdentityId: bobMain,
      }),
    )
    check('创建人把 55PVP 从 3 人扩大为 5 人成功', r.status === 200, JSON.stringify(r.json))
    boot = (await bob('GET', '/api/bootstrap')).json
    s55Data = boot.sessions.find((s) => s.id === s55)
    check(
      '扩大人数后补齐 5 个连续席位',
      s55Data?.team_size === 5 && s55Data?.seats?.map((s) => s.seat_index).join(',') === '1,2,3,4,5',
    )

    /* ------------------------------ 7. 25 人场次与同身份不可同队 ------------------------------ */
    const seats25 = emptySeats(25)
    seats25[0] = { identityId: aliceMain, skillId: 1 }
    r = await alice(
      'POST',
      '/api/sessions',
      sessionBody({
        playDate: '2027-03-04',
        startTime: '20:00',
        endTime: '23:00',
        mode: 'RAID25_CHALLENGE',
        teamSize: 25,
        seats: seats25,
        creatorIdentityId: aliceMain,
      }),
    )
    check('25挑战周常 25 人场次创建成功', r.status === 201, JSON.stringify(r.json))
    const s25 = r.json?.id
    boot = (await alice('GET', '/api/bootstrap')).json
    let s25Data = boot.sessions.find((s) => s.id === s25)
    check('25 人场次动态生成 25 个席位（含第 25 席）', s25Data?.team_size === 25 && s25Data?.seats?.length === 25 && s25Data.seats[24].seat_index === 25)

    const dup25 = emptySeats(25)
    dup25[0] = { identityId: aliceMain, skillId: 1 }
    dup25[24] = { identityId: aliceMain, skillId: 2 }
    r = await alice(
      'POST',
      '/api/sessions',
      sessionBody({
        playDate: '2027-03-05',
        startTime: '20:00',
        endTime: '23:00',
        mode: 'RAID25_NORMAL',
        teamSize: 25,
        seats: dup25,
        creatorIdentityId: aliceMain,
      }),
    )
    check('同一身份同场重复上阵（换成不同心法）也返回 409', r.status === 409, `实际 ${r.status} ${JSON.stringify(r.json)}`)

    // 空位报名：只能用自己的身份；同一身份同场也不能重复报名
    r = await bob('POST', `/api/sessions/${s25}/seats/25/signup`, { identityId: aliceMain, skillId: 1 })
    check('使用他人身份报名返回 403', r.status === 403, `实际 ${r.status}`)
    r = await bob('POST', `/api/sessions/${s25}/seats/25/signup`, { identityId: bobMain, skillId: 2 })
    check('bob 用自己的身份报名 25 人场次第 25 席成功', r.status === 200, JSON.stringify(r.json))
    boot = (await bob('GET', '/api/bootstrap')).json
    s25Data = boot.sessions.find((s) => s.id === s25)
    const seat25 = s25Data?.seats?.find((seat) => seat.seat_index === 25)
    check(
      '第 25 席已绑定 bob 的身份 / 心法与报名账号',
      seat25?.identity_id === bobMain && seat25?.skill_id === 2 && seat25?.signed_up_by === 'bob',
    )
    r = await bob('POST', `/api/sessions/${s25}/seats/24/signup`, { identityId: bobMain, skillId: 2 })
    check('同一身份在同一场次重复报名其他空位返回 409', r.status === 409, `实际 ${r.status} ${JSON.stringify(r.json)}`)
    r = await alice('DELETE', `/api/seats/${seat25?.id}/signup`)
    check('非报名者取消他人报名返回 403', r.status === 403, `实际 ${r.status}`)
    r = await bob('DELETE', `/api/seats/${seat25?.id}/signup`)
    check('报名者本人取消报名成功', r.status === 200, JSON.stringify(r.json))

    // 同一身份同一时间的跨场次冲突
    r = await alice(
      'POST',
      '/api/sessions',
      sessionBody({
        playDate: '2027-03-06',
        mode: '33PVP',
        creatorIdentityId: aliceMain,
        seats: [{ identityId: aliceMain, skillId: 1 }, { identityId: null, skillId: null }, { identityId: null, skillId: null }],
      }),
    )
    check('alice 创建 2027-03-06 19:00-21:00 场次成功', r.status === 201, JSON.stringify(r.json))
    const sConflictBase = r.json?.id
    r = await alice(
      'POST',
      '/api/sessions',
      sessionBody({
        playDate: '2027-03-06',
        startTime: '20:00',
        endTime: '22:00',
        mode: '33PVP',
        creatorIdentityId: aliceMain,
        seats: [{ identityId: aliceMain, skillId: 1 }, { identityId: null, skillId: null }, { identityId: null, skillId: null }],
      }),
    )
    check('同一身份同一时间重叠的另一场约战返回 409（时间冲突）', r.status === 409, `实际 ${r.status} ${JSON.stringify(r.json)}`)

    /* ------------------------------ 8. 创建人权限与管理员强制调整 ------------------------------ */
    const aliceSessionBody = sessionBody({
      playDate: '2027-03-07',
      mode: '33PVP',
      creatorIdentityId: aliceMain,
      seats: [{ identityId: aliceMain, skillId: 1 }, { identityId: null, skillId: null }, { identityId: null, skillId: null }],
    })
    r = await alice('POST', '/api/sessions', aliceSessionBody)
    check('alice 创建 2027-03-07 场次成功', r.status === 201, JSON.stringify(r.json))
    const sAlice = r.json?.id

    // 身份已被场次引用时不能直接删除（引用保护，需改用归档）
    r = await alice('DELETE', `/api/identities/${aliceMain}`)
    check('删除已被场次引用的身份返回 409（引用保护）', r.status === 409, `实际 ${r.status} ${JSON.stringify(r.json)}`)

    r = await bob('PUT', `/api/sessions/${sAlice}`, sessionBody({ ...aliceSessionBody, note: '越权', creatorIdentityId: bobMain }))
    check('普通用户不能编辑他人场次（403）', r.status === 403, `实际 ${r.status}`)
    r = await bob('PATCH', `/api/sessions/${sAlice}/status`, { status: 'cancelled' })
    check('普通用户不能取消他人场次（403）', r.status === 403, `实际 ${r.status}`)
    r = await bob('PATCH', `/api/sessions/${sAlice}/lock`, { locked: true })
    check('普通用户不能锁定他人场次（403）', r.status === 403, `实际 ${r.status}`)
    r = await bob('DELETE', `/api/sessions/${sAlice}`)
    check('普通用户不能删除他人场次（403）', r.status === 403, `实际 ${r.status}`)

    const adminAdjustBody = sessionBody({
      playDate: '2027-03-07',
      mode: '55PVP',
      teamSize: 5,
      note: '管理员调整备注',
      creatorIdentityId: aliceMain,
      seats: [
        { identityId: aliceMain, skillId: 2 },
        { identityId: null, skillId: null },
        { identityId: bobMain, skillId: 2 },
        { identityId: null, skillId: null },
        { identityId: null, skillId: null },
      ],
    })
    r = await admin('PUT', `/api/sessions/${sAlice}`, { ...adminAdjustBody, creatorIdentityId: bobMain })
    check('管理员调整他人场次时不能更换创建身份（403）', r.status === 403, `实际 ${r.status}`)
    r = await admin('PUT', `/api/sessions/${sAlice}`, adminAdjustBody)
    check('管理员可强制调整他人场次', r.status === 200, JSON.stringify(r.json))
    boot = (await admin('GET', '/api/bootstrap')).json
    let sAliceData = boot.sessions.find((s) => s.id === sAlice)
    check(
      '管理员调整后标注 admin_adjusted / 调整人，且保留原创建人与创建身份',
      sAliceData?.admin_adjusted === true &&
        sAliceData?.admin_adjusted_by === 'admin' &&
        sAliceData?.creator_name === '青衫' &&
        sAliceData?.creator_identity_id === aliceMain &&
        sAliceData?.team_size === 5 &&
        sAliceData?.seats?.length === 5 &&
        sAliceData?.note === '管理员调整备注',
      JSON.stringify({
        adj: sAliceData?.admin_adjusted,
        by: sAliceData?.admin_adjusted_by,
        creator: sAliceData?.creator_name,
        size: sAliceData?.team_size,
      }),
    )
    r = await admin('PATCH', `/api/sessions/${sAlice}/status`, { status: 'cancelled' })
    check('管理员可取消他人场次', r.status === 200)
    boot = (await admin('GET', '/api/bootstrap')).json
    sAliceData = boot.sessions.find((s) => s.id === sAlice)
    check('管理员取消后场次标记为已取消并保留调整标注', sAliceData?.status === 'cancelled' && sAliceData?.admin_adjusted === true)
    r = await admin('PATCH', `/api/sessions/${sAlice}/status`, { status: 'active' })
    check('管理员可恢复他人场次', r.status === 200)
    r = await admin('PATCH', `/api/sessions/${sAlice}/lock`, { locked: true })
    check('管理员可锁定他人场次', r.status === 200)
    boot = (await admin('GET', '/api/bootstrap')).json
    sAliceData = boot.sessions.find((s) => s.id === sAlice)
    check('管理员锁定后全部席位锁定', sAliceData?.seats?.length === 5 && sAliceData.seats.every((seat) => seat.is_locked === true))
    r = await admin('PATCH', `/api/sessions/${sAlice}/lock`, { locked: false })
    check('管理员可解除锁定', r.status === 200)

    // 创建人编辑自己被管理员调整过的场次：保留历史管理员调整标注
    r = await alice(
      'PUT',
      `/api/sessions/${sAlice}`,
      sessionBody({
        playDate: '2027-03-07',
        mode: '55PVP',
        teamSize: 5,
        note: '创建人自己改回',
        creatorIdentityId: aliceMain,
        seats: [
          { identityId: aliceMain, skillId: 1 },
          { identityId: null, skillId: null },
          { identityId: null, skillId: null },
          { identityId: null, skillId: null },
          { identityId: null, skillId: null },
        ],
      }),
    )
    check('创建人仍可编辑被管理员调整过的场次', r.status === 200, JSON.stringify(r.json))
    boot = (await alice('GET', '/api/bootstrap')).json
    sAliceData = boot.sessions.find((s) => s.id === sAlice)
    check('创建人编辑后保留历史「管理员调整」标注', sAliceData?.admin_adjusted === true && sAliceData?.note === '创建人自己改回')

    // 管理员删除他人场次
    r = await admin('DELETE', `/api/sessions/${s22}`)
    check('管理员可删除他人场次', r.status === 200, JSON.stringify(r.json))
    boot = (await admin('GET', '/api/bootstrap')).json
    check('管理员删除后场次不再存在', !boot.sessions.some((s) => s.id === s22))

    /* ------------------------------ 9. 心法图鉴维护与引用保护 ------------------------------ */
    r = await alice('DELETE', '/api/admin/skills/1')
    check('普通用户不能删除心法（403）', r.status === 403, `实际 ${r.status}`)
    r = await admin('POST', '/api/skills', {
      name: '回归测试心法',
      iconText: '测',
      color: '#2563EB',
      description: '临时心法（缺门派与定位）',
    })
    check('新增心法缺少门派 / 定位标签返回 400', r.status === 400, `实际 ${r.status}`)
    r = await admin('POST', '/api/skills', {
      name: '回归测试心法',
      iconText: '测',
      color: '#2563EB',
      sect: '测试',
      roleTag: '辅助',
      description: '非法定位标签',
    })
    check('新增心法定位标签非法返回 400', r.status === 400, `实际 ${r.status}`)
    r = await admin('POST', '/api/skills', {
      name: '回归测试心法',
      iconText: '测',
      color: '#2563EB',
      sect: '测试',
      roleTag: '输出',
      description: '临时心法',
    })
    check('管理员新增心法（带门派与定位标签）成功', r.status === 201, JSON.stringify(r.json))
    const newSkillId = r.json?.id
    boot = (await admin('GET', '/api/bootstrap')).json
    const newSkill = boot.skills.find((skill) => skill.id === newSkillId)
    check(
      '新增心法回传 sect / role_tag 字段正确',
      newSkill?.sect === '测试' && newSkill?.role_tag === '输出' && newSkill?.category === '测试',
      JSON.stringify(newSkill),
    )
    r = await admin('PUT', `/api/skills/${newSkillId}`, {
      name: '回归测试心法·改',
      iconText: '测',
      color: '#16A34A',
      sect: '测试门派',
      roleTag: '奶',
      description: '改过说明',
    })
    check('管理员编辑心法（含门派与定位标签）成功', r.status === 200, JSON.stringify(r.json))
    boot = (await admin('GET', '/api/bootstrap')).json
    const editedSkill = boot.skills.find((skill) => skill.id === newSkillId)
    check(
      '编辑后门派与定位标签已更新',
      editedSkill?.name === '回归测试心法·改' && editedSkill?.sect === '测试门派' && editedSkill?.role_tag === '奶',
      JSON.stringify(editedSkill),
    )
    r = await admin('POST', '/api/skills', {
      name: '离经易道',
      iconText: '离经',
      color: '#7C5CC4',
      sect: '万花',
      roleTag: '奶',
    })
    check('新增重名心法返回 409', r.status === 409, `实际 ${r.status}`)
    r = await admin('DELETE', `/api/admin/skills/${newSkillId}`)
    check('管理员删除未被引用的心法成功', r.status === 200, JSON.stringify(r.json))
    r = await admin('DELETE', '/api/admin/skills/1')
    check('删除被身份或历史场次引用的心法返回 409（引用保护）', r.status === 409, `实际 ${r.status} ${JSON.stringify(r.json)}`)

    /* ------------------------------ 10. 管理员治理与安全边界 ------------------------------ */
    r = await carol('POST', '/api/auth/register', { username: 'carol', password: 'CarolPass123' })
    check('注册 carol 成功', r.status === 201)
    const carolId = r.json?.user?.id
    r = await admin('PATCH', `/api/admin/users/${carolId}`, { action: 'setRole', value: 'admin' })
    check('super_admin 可设置管理员', r.status === 200, JSON.stringify(r.json))
    r = await carol('GET', '/api/admin/users')
    check('被设为 admin 的 carol 可访问用户列表', r.status === 200, `实际 ${r.status}`)
    r = await carol('PATCH', `/api/admin/users/${aliceId}`, { action: 'setRole', value: 'admin' })
    check('普通 admin 不能设置 / 取消管理员（403）', r.status === 403, `实际 ${r.status}`)
    r = await admin('PATCH', `/api/admin/users/${carolId}`, { action: 'setRole', value: 'user' })
    check('super_admin 可将管理员降回普通用户', r.status === 200, JSON.stringify(r.json))
    r = await admin('DELETE', `/api/admin/users/${adminId}`)
    check('不能删除自己（400）', r.status === 400, `实际 ${r.status}`)
    r = await admin('PATCH', `/api/admin/users/${adminId}`, { action: 'setRole', value: 'user' })
    check('不能降级最后一个管理员（400）', r.status === 400, `实际 ${r.status}`)
    r = await admin('PATCH', `/api/admin/users/${adminId}`, { action: 'setActive', value: false })
    check('不能禁用最后一个管理员（400）', r.status === 400, `实际 ${r.status}`)

    r = await anon('POST', '/api/auth/register', { username: 'tempuser', password: 'TempPass123' })
    const tempUserId = r.json?.user?.id
    r = await admin('DELETE', `/api/admin/users/${tempUserId}`)
    check('管理员可删除普通用户', r.status === 200, JSON.stringify(r.json))

    // 重置密码：旧会话立即失效，下次登录强制改密
    r = await admin('PATCH', `/api/admin/users/${aliceId}`, { action: 'resetPassword' })
    check('管理员重置 alice 密码成功', r.status === 200, JSON.stringify(r.json))
    r = await alice('GET', '/api/bootstrap')
    check('重置密码后 alice 旧会话立即失效（401）', r.status === 401, `实际 ${r.status}`)
    r = await alice('POST', '/api/auth/login', { username: 'alice', password: DEFAULT_ADMIN_PASSWORD })
    check('alice 可用重置后的初始密码登录且被要求改密', r.status === 200 && r.json?.user?.mustChangePassword === true)
    r = await alice('POST', '/api/auth/change-password', {
      oldPassword: DEFAULT_ADMIN_PASSWORD,
      newPassword: 'AliceNew#2026',
    })
    check('alice 修改密码成功', r.status === 200)
    r = await alice('GET', '/api/bootstrap')
    check('alice 改密后新会话可正常读取数据', r.status === 200)

    // 禁用 / 启用 / 强制下线
    r = await admin('PATCH', `/api/admin/users/${bobId}`, { action: 'setActive', value: false })
    check('管理员禁用 bob 成功', r.status === 200)
    r = await bob('GET', '/api/bootstrap')
    check('被禁用后 bob 的会话失效（401）', r.status === 401, `实际 ${r.status}`)
    r = await bob('POST', '/api/auth/login', { username: 'bob', password: 'BobPass123' })
    check('被禁用账号不能登录（403）', r.status === 403, `实际 ${r.status}`)
    r = await admin('PATCH', `/api/admin/users/${bobId}`, { action: 'setActive', value: true })
    check('管理员重新启用 bob 成功', r.status === 200)
    r = await bob('POST', '/api/auth/login', { username: 'bob', password: 'BobPass123' })
    check('启用后 bob 可重新登录', r.status === 200)
    r = await admin('PATCH', `/api/admin/users/${bobId}`, { action: 'forceLogout' })
    check('管理员强制下线 bob 成功且撤销会话', r.status === 200 && Number(r.json?.revoked) >= 1, JSON.stringify(r.json))
    r = await bob('GET', '/api/bootstrap')
    check('强制下线后 bob 的会话失效（401）', r.status === 401, `实际 ${r.status}`)

    /* ------------------------------ 11. 审计日志查询 ------------------------------ */
    r = await admin('GET', '/api/admin/audit-logs')
    check(
      '管理员查询审计日志成功（默认分页 20 条 + total）',
      r.status === 200 && Array.isArray(r.json?.logs) && r.json.logs.length === 20 && r.json.total > 20,
      `status=${r.status} logs=${r.json?.logs?.length} total=${r.json?.total}`,
    )
    const auditTotal = r.json?.total

    const sortedDesc = r.json.logs.every((log, index, list) => index === 0 || list[index - 1].created_at >= log.created_at)
    check('审计日志按时间倒序排列', sortedDesc)
    check(
      '审计日志字段完整（操作人 / 动作 / 对象 / 内容 / 时间）',
      r.json.logs.every((log) => log.actor_name && log.action && log.detail && log.created_at),
    )

    r = await admin('GET', '/api/admin/audit-logs?group=auth&limit=100')
    const authActions = new Set(['register', 'login', 'login_failed', 'logout', 'change_password'])
    check(
      '按分类筛选 group=auth 只返回认证类动作且包含登录失败',
      r.status === 200 &&
        r.json.logs.length > 0 &&
        r.json.logs.every((log) => authActions.has(log.action)) &&
        r.json.logs.some((log) => log.action === 'login_failed'),
      JSON.stringify([...new Set(r.json?.logs?.map((log) => log.action))]),
    )

    r = await admin('GET', `/api/admin/audit-logs?group=user&keyword=${encodeURIComponent('重置')}&limit=100`)
    check(
      '组合筛选：用户管理分类 + 关键词「重置」命中重置密码记录',
      r.status === 200 &&
        r.json.logs.length > 0 &&
        r.json.logs.every((log) => log.action === 'reset_password' || log.detail.includes('重置')),
      JSON.stringify(r.json?.logs?.slice(0, 2)),
    )

    r = await admin('GET', `/api/admin/audit-logs?group=session&keyword=${encodeURIComponent('管理员')}&limit=100`)
    const adminSessionActions = new Set([
      'admin_adjust_session',
      'admin_delete_session',
      'admin_cancel_session',
      'admin_restore_session',
      'admin_lock_session',
      'admin_unlock_session',
    ])
    check(
      '筛选排班管理分类 + 关键词「管理员」只返回管理员调整类记录',
      r.status === 200 && r.json.logs.length > 0 && r.json.logs.every((log) => adminSessionActions.has(log.action)),
      JSON.stringify([...new Set(r.json?.logs?.map((log) => log.action))]),
    )

    // 分页：第 1 页与第 2 页不重叠，total 一致
    const page1 = await admin('GET', '/api/admin/audit-logs?limit=5&offset=0')
    const page2 = await admin('GET', '/api/admin/audit-logs?limit=5&offset=5')
    const page1Ids = new Set((page1.json?.logs || []).map((log) => log.id))
    check(
      '审计日志分页 limit=5 / offset=5 返回不重叠的两页且 total 一致',
      page1.json?.logs?.length === 5 &&
        page2.json?.logs?.length === 5 &&
        page1.json.total === page2.json.total &&
        page2.json.logs.every((log) => !page1Ids.has(log.id)),
    )

    // 日期范围：今天内的日志（按本地时区换算为 UTC ISO 边界，与前端一致）
    const now = new Date()
    const startOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0).toISOString()
    const endOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999).toISOString()
    r = await admin(
      'GET',
      `/api/admin/audit-logs?from=${encodeURIComponent(startOfDay)}&to=${encodeURIComponent(endOfDay)}&limit=100`,
    )
    check('按今天日期范围筛选可命中日志', r.status === 200 && r.json.logs.length > 0)
    r = await admin('GET', `/api/admin/audit-logs?from=${encodeURIComponent('2099-01-01T00:00:00.000Z')}`)
    check('未来日期范围筛选返回空结果', r.status === 200 && r.json.total === 0 && r.json.logs.length === 0)

    // 关键动作覆盖检查：一次拉 100 条检查动作集合
    const allLogs = await admin('GET', '/api/admin/audit-logs?limit=100')
    const seenActions = new Set((allLogs.json?.logs || []).map((log) => log.action))
    const expectedActions = [
      'register',
      'login',
      'login_failed',
      'change_password',
      'reset_password',
      'change_role',
      'delete_user',
      'disable_user',
      'enable_user',
      'force_logout',
      'create_identity',
      'update_identity',
      'admin_update_identity',
      'admin_archive_identity',
      'delete_identity',
      'create_session',
      'update_session',
      'admin_adjust_session',
      'admin_cancel_session',
      'admin_restore_session',
      'admin_lock_session',
      'admin_unlock_session',
      'admin_delete_session',
      'create_skill',
      'update_skill',
      'delete_skill',
    ]
    const missingActions = expectedActions.filter((action) => !seenActions.has(action))
    check(
      `关键操作均已写入审计日志（共检查 ${expectedActions.length} 种动作）`,
      missingActions.length === 0,
      `缺少：${missingActions.join(', ')}；实际：${[...seenActions].join(', ')}`,
    )

    // 参数校验
    r = await admin('GET', '/api/admin/audit-logs?group=unknown')
    check('非法审计日志分类返回 400', r.status === 400, `实际 ${r.status}`)
    r = await admin('GET', '/api/admin/audit-logs?action=BAD!ACTION')
    check('非法审计动作名返回 400', r.status === 400, `实际 ${r.status}`)
    r = await admin('GET', '/api/admin/audit-logs?from=not-a-date')
    check('非法时间格式返回 400', r.status === 400, `实际 ${r.status}`)
    r = await admin('GET', '/api/admin/audit-logs?limit=1000')
    check('limit 超过上限会被收敛为 100', r.status === 200 && r.json.limit === 100, JSON.stringify({ limit: r.json?.limit }))

    // 普通用户仍不能读审计日志
    r = await alice('GET', '/api/admin/audit-logs')
    check('普通用户访问审计日志返回 403', r.status === 403, `实际 ${r.status}`)

    /* ------------------------------ 12. V2.1 心法迁移幂等性 ------------------------------ */
    child.kill()
    await sleep(400)
    const runMigrateCli = () =>
      new Promise((resolveRun, rejectRun) => {
        const migrateChild = spawn(process.execPath, ['server/db/migrate.mjs'], {
          cwd: projectRoot,
          env: { ...process.env, DATABASE_PATH: dbPath },
          stdio: ['ignore', 'pipe', 'pipe'],
        })
        let output = ''
        migrateChild.stdout.on('data', (chunk) => (output += String(chunk)))
        migrateChild.stderr.on('data', (chunk) => (output += String(chunk)))
        migrateChild.on('error', rejectRun)
        migrateChild.on('close', (code) => resolveRun({ code, output }))
      })
    const migrateFirst = await runMigrateCli()
    const migrateSecond = await runMigrateCli()
    check(
      '重复执行迁移脚本幂等：心法补全 新增=0 更新=0 改名=0',
      migrateFirst.code === 0 &&
        migrateSecond.code === 0 &&
        migrateFirst.output.includes('心法补全(新增=0 更新=0 改名=0)') &&
        migrateSecond.output.includes('心法补全(新增=0 更新=0 改名=0)'),
      `第一次：${migrateFirst.output.trim()}；第二次：${migrateSecond.output.trim()}`,
    )
    let finalSkills = []
    let finalSeatRefs = []
    try {
      const db = new DatabaseSync(dbPath)
      finalSkills = db.prepare('SELECT id, name, sect, role_tag FROM skills ORDER BY id').all()
      finalSeatRefs = db.prepare('SELECT COUNT(*) AS n FROM session_seats WHERE skill_id IS NOT NULL').all()
      db.close()
    } catch (error) {
      check('迁移后读取数据库失败', false, String(error))
    }
    check(
      '重复迁移后仍为 32 个标准心法，无重复 / 无缺失且历史席位心法引用仍在',
      finalSkills.length === 32 &&
        !finalSkills.some((skill) => skill.name === '山海源流') &&
        finalSkills.every((skill) => skill.sect && skill.role_tag) &&
        Number(finalSeatRefs[0]?.n || 0) > 0,
      JSON.stringify({ count: finalSkills.length, refs: finalSeatRefs }),
    )

    console.log(`\n回归测试结果：PASS=${passed} FAIL=${failed}（审计日志总数 ${auditTotal}）`)
    if (failed > 0) {
      console.error(`失败用例：\n - ${failures.join('\n - ')}`)
    }
  } catch (error) {
    failed += 1
    console.error('回归测试异常中止：', error)
    console.error('服务输出：\n' + logs.join(''))
  } finally {
    child.kill()
    await sleep(250)
    try {
      rmSync(tempDir, { recursive: true, force: true })
    } catch {
      // Windows 下 SQLite 文件句柄偶尔释放较慢，清理失败不影响测试结论
    }
  }

  process.exit(failed > 0 ? 1 : 0)
}

void main()
