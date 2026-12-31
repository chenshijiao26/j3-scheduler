/**
 * 后端 API 回归测试（V2.1 阶段 2）：
 *   npm run test:api
 *
 * 特点：零外部依赖 —— 自动挑选空闲端口、创建临时 SQLite 数据库并启动 server.mjs，
 * 跑完自动清理临时文件。覆盖范围：
 *  1. 登录墙：匿名访问业务 / 管理接口一律 401；
 *  2. 自建账号：默认超级管理员首次强制改密、注册、改密、重置密码、禁用、强制下线；
 *  3. 角色边界：普通用户不能访问管理接口，仅 super_admin 可设置管理员；
 *  4. V1 数据迁移：旧身份 → 默认剑网三账号 + 角色，旧排班席位 character_id 回填且可正常显示；
 *  5. V2.1 心法目录：32 个标准心法 / 20 门派流派 / 定位标签、旧名原地改名；
 *  6. 账号与角色：用户只能管理自己的剑网三账号与角色，管理员可治理任意账号与角色，区服规范校验，引用保护；
 *  7. 多组队模式与动态席位：22PVP 固定 2 人、55PVP 动态缩放席位、25 人场次 25 席；
 *  8. 同账号互斥：同一场次同一账号只能出现一次；同日期且时段重叠（首尾相接不算）的跨场次同账号互斥；不同账号可正常组队；
 *     报名只能用自己的角色，同队 / 同时段冲突返回 409 MUTEX_CONFLICT；
 *  9. 管理员强制调整与强制覆盖：保留原创建角色、标注 admin_adjusted；普通用户 force 403；管理员 force 需二次确认参数并写审计日志；
 * 10. 心法引用保护、安全边界与审计日志查询。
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
  return Array.from({ length: count }, () => ({ characterId: null }))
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
    creatorCharacterId: null,
    seats: emptySeats(3),
    ...overrides,
  }
}

/** 场次里某个角色占据的席位（用于断言） */
function seatWithCharacter(session, characterId) {
  return session?.seats?.find((seat) => seat.character_id === characterId)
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
    r = await anon('POST', '/api/jx3-accounts', { name: '匿名账号' })
    check('未登录创建剑网三账号返回 401', r.status === 401, `实际 ${r.status}`)
    r = await anon('POST', '/api/characters', { jx3AccountId: 1, nickname: '匿名', serverName: '梦江南', skillId: 1 })
    check('未登录创建角色返回 401', r.status === 401, `实际 ${r.status}`)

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

    /* ------------------------------ 4. V1 数据迁移 + V2.1 心法目录 ------------------------------ */
    let boot = (await admin('GET', '/api/bootstrap')).json
    const skillId = (name) => boot.skills.find((skill) => skill.name === name)?.id
    check(
      'V1 历史数据已迁移：32 个心法、2 场默认 33PVP / 3 人场次、6 个默认剑网三账号、11 个角色',
      boot?.skills?.length === 32 &&
        boot?.sessions?.length === 2 &&
        boot.sessions.every((s) => s.mode === '33PVP' && s.team_size === 3 && s.seats.length === 3) &&
        boot?.accounts?.length === 6 &&
        boot?.characters?.length === 11,
      JSON.stringify({
        skills: boot?.skills?.length,
        sessions: boot?.sessions?.length,
        accounts: boot?.accounts?.length,
        characters: boot?.characters?.length,
      }),
    )
    check(
      '旧排班数据迁移后可正常显示：历史有人的席位已回填 character_id 且角色 / 心法可解析',
      boot.sessions.every((session) =>
        session.seats.every((seat) => {
          if (seat.skill_id == null) return seat.character_id == null
          const character = boot.characters.find((item) => item.id === seat.character_id)
          const skill = boot.skills.find((item) => item.id === seat.skill_id)
          return Boolean(character && skill)
        }),
      ),
    )
    check(
      '历史场次均有角色上阵且公开数据不返回旧身份字段（identities / identitySkills）',
      boot.sessions.some((s) => s.seats.filter((seat) => seat.character_id != null).length > 0) &&
        !('identities' in boot) &&
        !('identitySkills' in boot),
      JSON.stringify(boot.sessions.map((s) => s.seats.filter((seat) => seat.character_id != null).length)),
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

    /* ------------------------------ 5. 剑网三账号与角色 ------------------------------ */
    r = await alice('POST', '/api/identities', { nickname: '旧身份接口已下线', skillIds: [1] })
    check('旧 /api/identities 接口已下线（404）', r.status === 404, `实际 ${r.status}`)

    r = await alice('POST', '/api/jx3-accounts', { name: '大号', note: '主玩奶' })
    check('alice 创建剑网三账号「大号」成功', r.status === 201, JSON.stringify(r.json))
    const aliceBig = r.json?.id
    r = await alice('POST', '/api/jx3-accounts', { name: '小号' })
    check('alice 创建第二个剑网三账号「小号」成功', r.status === 201)
    const aliceSmall = r.json?.id
    r = await alice('POST', '/api/jx3-accounts', { name: '大号' })
    check('同一用户下剑网三账号重名返回 409', r.status === 409, `实际 ${r.status}`)
    r = await alice('POST', '/api/jx3-accounts', { name: '   ' })
    check('剑网三账号名称为空返回 400', r.status === 400, `实际 ${r.status}`)
    r = await alice('PUT', `/api/jx3-accounts/${aliceSmall}`, { name: '小号-改', note: '备用' })
    check('alice 重命名自己的剑网三账号成功', r.status === 200, JSON.stringify(r.json))
    r = await bob('PUT', `/api/jx3-accounts/${aliceSmall}`, { name: '冒名' })
    check('普通用户不能重命名他人剑网三账号（403）', r.status === 403, `实际 ${r.status}`)

    // 角色：一角色一心法 + 区服规范
    r = await alice('POST', '/api/characters', {
      jx3AccountId: aliceBig,
      nickname: '青衫',
      serverName: '电信区',
      skillId: skillId('离经易道'),
    })
    check('角色区服填「电信区」这类大区返回 400', r.status === 400, `实际 ${r.status} ${JSON.stringify(r.json)}`)
    r = await alice('POST', '/api/characters', {
      jx3AccountId: aliceBig,
      nickname: '青衫',
      serverName: '',
      skillId: skillId('离经易道'),
    })
    check('角色区服为空返回 400', r.status === 400, `实际 ${r.status}`)
    r = await alice('POST', '/api/characters', {
      jx3AccountId: aliceBig,
      nickname: '青衫',
      serverName: '梦江南',
      skillId: 99999,
    })
    check('角色心法不存在返回 400', r.status === 400, `实际 ${r.status}`)
    r = await alice('POST', '/api/characters', {
      jx3AccountId: aliceBig,
      nickname: '青衫',
      serverName: '梦江南',
      skillId: skillId('离经易道'),
    })
    check('alice 在大号下创建角色「青衫」（梦江南 · 离经易道）成功', r.status === 201, JSON.stringify(r.json))
    const aliceA1 = r.json?.id
    r = await alice('POST', '/api/characters', {
      jx3AccountId: aliceBig,
      nickname: '青衫小号',
      serverName: '梦江南',
      skillId: skillId('冰心诀'),
    })
    check('alice 在大号下创建第二个角色「青衫小号」（同账号 · 冰心诀）成功', r.status === 201)
    const aliceA2 = r.json?.id
    r = await alice('POST', '/api/characters', {
      jx3AccountId: aliceSmall,
      nickname: '青衫三号',
      serverName: '唯我独尊',
      skillId: skillId('毒经'),
    })
    check('alice 在小号下创建角色「青衫三号」（不同账号）成功', r.status === 201)
    const aliceB1 = r.json?.id
    r = await alice('POST', '/api/characters', {
      jx3AccountId: aliceBig,
      nickname: '青衫',
      serverName: '梦江南',
      skillId: skillId('冰心诀'),
    })
    check('同一剑网三账号下角色昵称重复返回 409', r.status === 409, `实际 ${r.status}`)
    r = await bob('POST', '/api/characters', {
      jx3AccountId: aliceBig,
      nickname: '冒名角色',
      serverName: '梦江南',
      skillId: skillId('冰心诀'),
    })
    check('普通用户不能在他人剑网三账号下创建角色（403）', r.status === 403, `实际 ${r.status}`)

    r = await bob('POST', '/api/jx3-accounts', { name: 'bob 主号' })
    const bobAcc = r.json?.id
    r = await bob('POST', '/api/characters', {
      jx3AccountId: bobAcc,
      nickname: '白衣',
      serverName: '长安城',
      skillId: skillId('补天诀'),
    })
    check('bob 创建账号与角色「白衣」（长安城 · 补天诀）成功', r.status === 201)
    const bobC1 = r.json?.id
    r = await bob('POST', '/api/characters', {
      jx3AccountId: bobAcc,
      nickname: '白衣二号',
      serverName: '长安城',
      skillId: skillId('毒经'),
    })
    check('bob 创建同账号第二个角色「白衣二号」成功', r.status === 201)
    const bobC2 = r.json?.id

    r = await alice('PUT', `/api/characters/${aliceB1}`, {
      nickname: '青衫三号',
      serverName: '飞龙在天',
      skillId: skillId('毒经'),
    })
    check('alice 编辑自己的角色（改区服）成功', r.status === 200, JSON.stringify(r.json))
    r = await alice('PUT', `/api/characters/${bobC1}`, {
      nickname: '冒名',
      serverName: '长安城',
      skillId: skillId('补天诀'),
    })
    check('普通用户不能编辑他人角色（403）', r.status === 403, `实际 ${r.status}`)
    r = await admin('PUT', `/api/characters/${aliceA2}`, {
      nickname: '青衫小号',
      serverName: '梦江南',
      skillId: skillId('冰心诀'),
    })
    check('管理员可编辑任意用户角色', r.status === 200, JSON.stringify(r.json))
    r = await admin('PUT', `/api/jx3-accounts/${aliceSmall}`, { name: '小号-改', note: '管理员改备注' })
    check('管理员可重命名 / 修改任意用户剑网三账号', r.status === 200, JSON.stringify(r.json))
    r = await admin('PATCH', `/api/characters/${aliceA2}/archive`, { archived: true })
    check('管理员可归档任意角色', r.status === 200)
    boot = (await admin('GET', '/api/bootstrap')).json
    check('归档后角色带上已归档标记', boot.characters.find((c) => c.id === aliceA2)?.is_archived === true)
    r = await admin('PATCH', `/api/characters/${aliceA2}/archive`, { archived: false })
    check('管理员可取消归档角色', r.status === 200)
    r = await alice('PATCH', `/api/characters/${aliceB1}/archive`, { archived: true })
    check('本人可归档自己的角色', r.status === 200, JSON.stringify(r.json))
    r = await alice('PATCH', `/api/characters/${aliceB1}/archive`, { archived: false })
    check('本人可取消归档自己的角色', r.status === 200, JSON.stringify(r.json))

    r = await alice('POST', '/api/characters', {
      jx3AccountId: aliceSmall,
      nickname: '临时角色',
      serverName: '梦江南',
      skillId: skillId('冰心诀'),
    })
    const tempCharId = r.json?.id
    r = await alice('DELETE', `/api/characters/${tempCharId}`)
    check('删除未被引用的角色成功', r.status === 200, JSON.stringify(r.json))
    r = await alice('POST', '/api/jx3-accounts', { name: '临时账号' })
    const tempAccId = r.json?.id
    r = await alice('POST', '/api/characters', {
      jx3AccountId: tempAccId,
      nickname: '临时账号角色',
      serverName: '梦江南',
      skillId: skillId('冰心诀'),
    })
    const tempAccCharId = r.json?.id
    r = await alice('DELETE', `/api/jx3-accounts/${tempAccId}`)
    check('删除无历史引用账号（连同未引用角色）成功', r.status === 200, JSON.stringify(r.json))
    boot = (await alice('GET', '/api/bootstrap')).json
    check('账号删除后其角色一并移除', !boot.characters.some((c) => c.id === tempAccCharId))

    /* ------------------------------ 6. 组队模式与动态席位 ------------------------------ */
    r = await alice('POST', '/api/sessions', sessionBody({ mode: 'NOT_A_MODE', creatorCharacterId: aliceA1 }))
    check('非法组队模式返回 400', r.status === 400, `实际 ${r.status}`)
    r = await alice('POST', '/api/sessions', sessionBody({ mode: '33PVP', teamSize: 4, seats: emptySeats(4), creatorCharacterId: aliceA1 }))
    check('33PVP 人数超过上限返回 400', r.status === 400, `实际 ${r.status}`)
    r = await alice('POST', '/api/sessions', sessionBody({ mode: '55PVP', teamSize: 5, seats: emptySeats(4), creatorCharacterId: aliceA1 }))
    check('席位数量与队伍人数不一致返回 400', r.status === 400, `实际 ${r.status}`)
    r = await alice(
      'POST',
      '/api/sessions',
      sessionBody({ playDate: '2027-03-02', mode: '22PVP', teamSize: 3, seats: emptySeats(3), creatorCharacterId: aliceA1 }),
    )
    check('22PVP 固定 2 人：传 3 个席位返回 400', r.status === 400, `实际 ${r.status}`)
    r = await alice(
      'POST',
      '/api/sessions',
      sessionBody({ playDate: '2027-03-02', mode: '22PVP', teamSize: 2, seats: emptySeats(2), creatorCharacterId: aliceA1 }),
    )
    check('22PVP 2 人场次创建成功', r.status === 201, JSON.stringify(r.json))
    const s22 = r.json?.id

    r = await bob(
      'POST',
      '/api/sessions',
      sessionBody({ playDate: '2027-03-03', mode: '55PVP', teamSize: 4, seats: emptySeats(4), creatorCharacterId: bobC1 }),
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
      sessionBody({ playDate: '2027-03-03', mode: '55PVP', teamSize: 3, seats: emptySeats(3), creatorCharacterId: bobC1 }),
    )
    check('创建人把 55PVP 从 4 人缩小为 3 人成功', r.status === 200, JSON.stringify(r.json))
    boot = (await bob('GET', '/api/bootstrap')).json
    s55Data = boot.sessions.find((s) => s.id === s55)
    check('缩小人数后多余席位被移除', s55Data?.team_size === 3 && s55Data?.seats?.length === 3)
    r = await bob(
      'PUT',
      `/api/sessions/${s55}`,
      sessionBody({ playDate: '2027-03-03', mode: '55PVP', teamSize: 5, seats: emptySeats(5), creatorCharacterId: bobC1 }),
    )
    check('创建人把 55PVP 从 3 人扩大为 5 人成功', r.status === 200, JSON.stringify(r.json))
    boot = (await bob('GET', '/api/bootstrap')).json
    s55Data = boot.sessions.find((s) => s.id === s55)
    check(
      '扩大人数后补齐 5 个连续席位',
      s55Data?.team_size === 5 && s55Data?.seats?.map((s) => s.seat_index).join(',') === '1,2,3,4,5',
    )

    /* ------------------------------ 7. 同账号互斥（同队 / 同时段） ------------------------------ */
    // 同队互斥：同一账号的两个角色不能进同一队
    r = await alice(
      'POST',
      '/api/sessions',
      sessionBody({
        playDate: '2027-03-04',
        startTime: '20:00',
        endTime: '23:00',
        mode: 'RAID25_CHALLENGE',
        teamSize: 25,
        creatorCharacterId: aliceA1,
        seats: [{ characterId: aliceA1 }, { characterId: aliceA2 }, ...emptySeats(23)],
      }),
    )
    check(
      '同账号两个角色进同一队返回 409（MUTEX_CONFLICT）',
      r.status === 409 && r.json?.code === 'MUTEX_CONFLICT',
      `实际 ${r.status} ${JSON.stringify(r.json)}`,
    )

    // 不同账号可以正常组队：大号角色 + 小号角色同一队
    const seats25 = emptySeats(25)
    seats25[0] = { characterId: aliceA1 }
    seats25[1] = { characterId: aliceB1 }
    r = await alice(
      'POST',
      '/api/sessions',
      sessionBody({
        playDate: '2027-03-04',
        startTime: '20:00',
        endTime: '23:00',
        mode: 'RAID25_CHALLENGE',
        teamSize: 25,
        creatorCharacterId: aliceA1,
        seats: seats25,
      }),
    )
    check('不同账号的两个角色可以正常组队（25 人场次创建成功）', r.status === 201, `实际 ${r.status} ${JSON.stringify(r.json)}`)
    const s25 = r.json?.id
    boot = (await alice('GET', '/api/bootstrap')).json
    let s25Data = boot.sessions.find((s) => s.id === s25)
    check('25 人场次动态生成 25 个席位（含第 25 席）', s25Data?.team_size === 25 && s25Data?.seats?.length === 25 && s25Data.seats[24].seat_index === 25)
    check(
      '席位绑定角色并保存角色心法快照',
      seatWithCharacter(s25Data, aliceA1)?.skill_id === skillId('离经易道') &&
        seatWithCharacter(s25Data, aliceB1)?.skill_id === skillId('毒经'),
      JSON.stringify([seatWithCharacter(s25Data, aliceA1), seatWithCharacter(s25Data, aliceB1)]),
    )

    // 报名：只能用自己的角色；同账号同队 / 同时段互斥
    r = await bob('POST', `/api/sessions/${s25}/seats/25/signup`, { characterId: aliceA2 })
    check('使用他人角色报名返回 403', r.status === 403, `实际 ${r.status}`)
    r = await bob('POST', `/api/sessions/${s25}/seats/25/signup`, { characterId: bobC1 })
    check('bob 用自己的角色报名 25 人场次第 25 席成功', r.status === 200, JSON.stringify(r.json))
    boot = (await bob('GET', '/api/bootstrap')).json
    s25Data = boot.sessions.find((s) => s.id === s25)
    const seat25 = s25Data?.seats?.find((seat) => seat.seat_index === 25)
    check(
      '第 25 席已绑定 bob 的角色 / 心法快照与报名账号',
      seat25?.character_id === bobC1 && seat25?.skill_id === skillId('补天诀') && seat25?.signed_up_by === 'bob',
      JSON.stringify(seat25),
    )
    r = await bob('POST', `/api/sessions/${s25}/seats/24/signup`, { characterId: bobC2 })
    check(
      '同账号另一角色报名同一场次其他空位返回 409（该剑网三账号已在本队伍中）',
      r.status === 409 && r.json?.code === 'MUTEX_CONFLICT' && /已在本队伍中/.test(r.json?.error || ''),
      `实际 ${r.status} ${JSON.stringify(r.json)}`,
    )
    // alice 用同账号角色补报另一空位 → 该账号已在本队（aliceA1 在第 1 席）
    r = await alice('POST', `/api/sessions/${s25}/seats/23/signup`, { characterId: aliceA2 })
    check(
      '同账号角色报名已有本账号角色的场次返回 409（同队互斥）',
      r.status === 409 && r.json?.code === 'MUTEX_CONFLICT',
      `实际 ${r.status} ${JSON.stringify(r.json)}`,
    )
    // alice 在小号下再建一个角色：小号已有 aliceB1 在第 2 席 → 同账号仍 409
    r = await alice('POST', '/api/characters', {
      jx3AccountId: aliceSmall,
      nickname: '青衫四号',
      serverName: '飞龙在天',
      skillId: skillId('冰心诀'),
    })
    const aliceB2 = r.json?.id
    r = await alice('POST', `/api/sessions/${s25}/seats/22/signup`, { characterId: aliceB2 })
    check(
      '小号已有角色在场上时，同一小号的其他角色报名仍返回 409（同队互斥）',
      r.status === 409 && r.json?.code === 'MUTEX_CONFLICT',
      `实际 ${r.status} ${JSON.stringify(r.json)}`,
    )
    // alice 第三个账号的角色可以报名同一场次
    r = await alice('POST', '/api/jx3-accounts', { name: '三号' })
    const aliceThirdAcc = r.json?.id
    r = await alice('POST', '/api/characters', {
      jx3AccountId: aliceThirdAcc,
      nickname: '青衫五号',
      serverName: '乾坤一掷',
      skillId: skillId('冰心诀'),
    })
    const aliceC1 = r.json?.id
    r = await alice('POST', `/api/sessions/${s25}/seats/22/signup`, { characterId: aliceC1 })
    check('不同账号的角色可以报名同一场次空位成功', r.status === 200, `实际 ${r.status} ${JSON.stringify(r.json)}`)

    r = await alice('DELETE', `/api/seats/${seat25?.id}/signup`)
    check('非报名者取消他人报名返回 403', r.status === 403, `实际 ${r.status}`)
    r = await bob('DELETE', `/api/seats/${seat25?.id}/signup`)
    check('报名者本人取消报名成功', r.status === 200, JSON.stringify(r.json))

    // 同时间段跨场次互斥：同账号角色在相同日期且时段重叠的两个场次
    const conflictSeat = (characterId) => [{ characterId }, ...emptySeats(2)]
    r = await alice(
      'POST',
      '/api/sessions',
      sessionBody({
        playDate: '2027-03-06',
        startTime: '19:00',
        endTime: '21:00',
        mode: '33PVP',
        creatorCharacterId: aliceA1,
        seats: conflictSeat(aliceA1),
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
        creatorCharacterId: aliceA2,
        seats: conflictSeat(aliceA2),
      }),
    )
    check(
      '同账号另一角色在同一日期重叠时间段的另一场次返回 409（跨场次互斥）',
      r.status === 409 && r.json?.code === 'MUTEX_CONFLICT',
      `实际 ${r.status} ${JSON.stringify(r.json)}`,
    )
    r = await alice(
      'POST',
      '/api/sessions',
      sessionBody({
        playDate: '2027-03-06',
        startTime: '21:00',
        endTime: '23:00',
        mode: '33PVP',
        creatorCharacterId: aliceA2,
        seats: conflictSeat(aliceA2),
      }),
    )
    check('首尾相接的时间段（21:00-23:00 与 19:00-21:00）不冲突，创建成功', r.status === 201, JSON.stringify(r.json))
    const sAdjacent = r.json?.id
    r = await alice(
      'POST',
      '/api/sessions',
      sessionBody({
        playDate: '2027-03-07',
        startTime: '19:00',
        endTime: '21:00',
        mode: '33PVP',
        creatorCharacterId: aliceA2,
        seats: conflictSeat(aliceA2),
      }),
    )
    check('跨日期同一时间段不冲突（默认按日期判定）', r.status === 201, JSON.stringify(r.json))
    const sNextDay = r.json?.id
    // 非管理员不能传 force
    r = await alice(
      'POST',
      '/api/sessions',
      sessionBody({
        playDate: '2027-03-06',
        startTime: '20:00',
        endTime: '22:00',
        mode: '33PVP',
        creatorCharacterId: aliceA2,
        seats: conflictSeat(aliceA2),
        force: true,
      }),
    )
    check('普通用户传 force 强制覆盖返回 403', r.status === 403, `实际 ${r.status}`)

    /* ------------------------------ 8. 创建人权限、引用保护与管理员强制调整 ------------------------------ */
    const aliceSessionBody = sessionBody({
      playDate: '2027-03-10',
      mode: '33PVP',
      creatorCharacterId: aliceA1,
      seats: conflictSeat(aliceA1),
    })
    r = await alice('POST', '/api/sessions', aliceSessionBody)
    check('alice 创建 2027-03-10 场次成功', r.status === 201, JSON.stringify(r.json))
    const sAlice = r.json?.id

    // 角色 / 账号已被场次引用时不能直接删除（引用保护，需改用归档）
    r = await alice('DELETE', `/api/characters/${aliceA1}`)
    check('删除已被场次引用的角色返回 409（引用保护）', r.status === 409, `实际 ${r.status} ${JSON.stringify(r.json)}`)
    r = await alice('DELETE', `/api/jx3-accounts/${aliceBig}`)
    check('删除含被引用角色的剑网三账号返回 409（引用保护）', r.status === 409, `实际 ${r.status} ${JSON.stringify(r.json)}`)

    r = await bob('PUT', `/api/sessions/${sAlice}`, sessionBody({ ...aliceSessionBody, note: '越权', creatorCharacterId: bobC1 }))
    check('普通用户不能编辑他人场次（403）', r.status === 403, `实际 ${r.status}`)
    r = await bob('PATCH', `/api/sessions/${sAlice}/status`, { status: 'cancelled' })
    check('普通用户不能取消他人场次（403）', r.status === 403, `实际 ${r.status}`)
    r = await bob('PATCH', `/api/sessions/${sAlice}/lock`, { locked: true })
    check('普通用户不能锁定他人场次（403）', r.status === 403, `实际 ${r.status}`)
    r = await bob('DELETE', `/api/sessions/${sAlice}`)
    check('普通用户不能删除他人场次（403）', r.status === 403, `实际 ${r.status}`)

    const adminAdjustBody = sessionBody({
      playDate: '2027-03-10',
      mode: '55PVP',
      teamSize: 5,
      note: '管理员调整备注',
      creatorCharacterId: aliceA1,
      seats: [
        { characterId: aliceA1 },
        { characterId: null },
        { characterId: bobC1 },
        { characterId: null },
        { characterId: null },
      ],
    })
    r = await admin('PUT', `/api/sessions/${sAlice}`, { ...adminAdjustBody, creatorCharacterId: bobC1 })
    check('管理员调整他人场次时不能更换原创建角色（403）', r.status === 403, `实际 ${r.status}`)
    r = await admin('PUT', `/api/sessions/${sAlice}`, adminAdjustBody)
    check('管理员可强制调整他人场次', r.status === 200, JSON.stringify(r.json))
    boot = (await admin('GET', '/api/bootstrap')).json
    let sAliceData = boot.sessions.find((s) => s.id === sAlice)
    check(
      '管理员调整后标注 admin_adjusted / 调整人，且保留原创建人与创建角色',
      sAliceData?.admin_adjusted === true &&
        sAliceData?.admin_adjusted_by === 'admin' &&
        sAliceData?.creator_name === '青衫' &&
        sAliceData?.creator_character_id === aliceA1 &&
        sAliceData?.team_size === 5 &&
        sAliceData?.seats?.length === 5 &&
        sAliceData?.note === '管理员调整备注',
      JSON.stringify({
        adj: sAliceData?.admin_adjusted,
        by: sAliceData?.admin_adjusted_by,
        creator: sAliceData?.creator_name,
        creatorChar: sAliceData?.creator_character_id,
        size: sAliceData?.team_size,
      }),
    )

    // 管理员强制覆盖互斥限制：需要 force:true，并写入审计日志
    const forceConflictBody = sessionBody({
      playDate: '2027-03-06',
      startTime: '20:00',
      endTime: '22:00',
      mode: '33PVP',
      teamSize: 3,
      note: '管理员强制覆盖测试',
      creatorCharacterId: aliceA1,
      seats: [{ characterId: aliceA2 }, { characterId: null }, { characterId: null }],
    })
    r = await admin('PUT', `/api/sessions/${sAlice}`, forceConflictBody)
    check(
      '管理员调整同样受互斥限制：与同账号其他场次时段重叠时返回 409（MUTEX_CONFLICT）',
      r.status === 409 && r.json?.code === 'MUTEX_CONFLICT',
      `实际 ${r.status} ${JSON.stringify(r.json)}`,
    )
    r = await admin('PUT', `/api/sessions/${sAlice}`, { ...forceConflictBody, force: true })
    check('管理员二次确认 force:true 后可强制覆盖互斥限制并保存', r.status === 200, JSON.stringify(r.json))
    boot = (await admin('GET', '/api/bootstrap')).json
    sAliceData = boot.sessions.find((s) => s.id === sAlice)
    check(
      '强制覆盖后场次按新时间与席位保存',
      sAliceData?.play_date === '2027-03-06' &&
        sAliceData?.start_time === '20:00' &&
        seatWithCharacter(sAliceData, aliceA2) != null,
      JSON.stringify(sAliceData?.seats),
    )
    r = await admin('GET', '/api/admin/audit-logs?action=admin_force_override&limit=10')
    check(
      '管理员强制覆盖写入独立审计动作 admin_force_override',
      r.status === 200 && r.json.logs.length >= 1 && r.json.logs[0].detail.includes('强制覆盖互斥限制'),
      JSON.stringify(r.json?.logs?.[0]),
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
    check('管理员锁定后全部席位锁定', sAliceData?.seats?.length === 3 && sAliceData.seats.every((seat) => seat.is_locked === true))
    r = await admin('PATCH', `/api/sessions/${sAlice}/lock`, { locked: false })
    check('管理员可解除锁定', r.status === 200)

    // 创建人编辑自己被管理员调整过的场次：保留历史管理员调整标注
    r = await alice(
      'PUT',
      `/api/sessions/${sAlice}`,
      sessionBody({
        playDate: '2027-03-10',
        mode: '33PVP',
        teamSize: 3,
        note: '创建人自己改回',
        creatorCharacterId: aliceA1,
        seats: [{ characterId: aliceA1 }, { characterId: null }, { characterId: null }],
      }),
    )
    check('创建人仍可编辑被管理员调整过的场次（改回不冲突时间）', r.status === 200, JSON.stringify(r.json))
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
    r = await admin('DELETE', `/api/admin/skills/${skillId('离经易道')}`)
    check('删除被角色或历史场次引用的心法返回 409（引用保护）', r.status === 409, `实际 ${r.status} ${JSON.stringify(r.json)}`)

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
    r = await admin('GET', '/api/admin/audit-logs?limit=100')
    check(
      '管理员查询审计日志成功（limit=100 + total，按上限返回不超 total）',
      r.status === 200 &&
        Array.isArray(r.json?.logs) &&
        r.json.logs.length === Math.min(100, r.json.total) &&
        r.json.total > 30,
      `status=${r.status} logs=${r.json?.logs?.length} total=${r.json?.total}`,
    )
    const auditTotal = r.json?.total
    const logPage = await admin('GET', '/api/admin/audit-logs')
    check(
      '审计日志默认分页 20 条',
      logPage.status === 200 && logPage.json.logs.length === 20,
      `logs=${logPage.json?.logs?.length}`,
    )
    const sortedDesc = logPage.json.logs.every((log, index, list) => index === 0 || list[index - 1].created_at >= log.created_at)
    check('审计日志按时间倒序排列', sortedDesc)
    check(
      '审计日志字段完整（操作人 / 动作 / 对象 / 内容 / 时间）',
      logPage.json.logs.every((log) => log.actor_name && log.action && log.detail && log.created_at),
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

    r = await admin(
      'GET',
      '/api/admin/audit-logs?group=user&keyword=' + encodeURIComponent('重置') + '&limit=100',
    )
    check(
      '组合筛选：用户管理分类 + 关键词「重置」命中重置密码记录',
      r.status === 200 &&
        r.json.logs.length > 0 &&
        r.json.logs.every((log) => log.action === 'reset_password' || log.detail.includes('重置')),
      JSON.stringify(r.json?.logs?.slice(0, 2)),
    )

    r = await admin('GET', '/api/admin/audit-logs?group=character&limit=100')
    const characterActions = new Set([
      'create_account',
      'update_account',
      'delete_account',
      'admin_update_account',
      'admin_delete_account',
      'create_character',
      'update_character',
      'delete_character',
      'archive_character',
      'unarchive_character',
      'admin_update_character',
      'admin_delete_character',
      'admin_archive_character',
      'admin_unarchive_character',
    ])
    check(
      '按分类筛选 group=character 返回账号与角色动作（含管理员治理）',
      r.status === 200 &&
        r.json.logs.length > 0 &&
        r.json.logs.every((log) => characterActions.has(log.action)),
      JSON.stringify([...new Set(r.json?.logs?.map((log) => log.action))]),
    )

    r = await admin(
      'GET',
      '/api/admin/audit-logs?group=session&keyword=' + encodeURIComponent('管理员') + '&limit=100',
    )
    const adminSessionActions = new Set([
      'admin_adjust_session',
      'admin_delete_session',
      'admin_cancel_session',
      'admin_restore_session',
      'admin_lock_session',
      'admin_unlock_session',
      'admin_force_override',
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

    // 日期范围：今天内的日志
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

    // 关键动作覆盖检查：逐个按 action 精确查询，避免被 100 条上限截断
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
      'create_account',
      'update_account',
      'admin_update_account',
      'create_character',
      'update_character',
      'admin_update_character',
      'archive_character',
      'unarchive_character',
      'delete_character',
      'admin_archive_character',
      'create_session',
      'update_session',
      'admin_adjust_session',
      'admin_cancel_session',
      'admin_restore_session',
      'admin_lock_session',
      'admin_unlock_session',
      'admin_delete_session',
      'admin_force_override',
      'create_skill',
      'update_skill',
      'delete_skill',
    ]
    const missingActions = []
    for (const action of expectedActions) {
      const probeLog = await admin('GET', `/api/admin/audit-logs?action=${action}&limit=1`)
      if (!probeLog.json?.logs?.length) missingActions.push(action)
    }
    check(
      `关键操作均已写入审计日志（共检查 ${expectedActions.length} 种动作）`,
      missingActions.length === 0,
      `缺少：${missingActions.join(', ')}`,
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

    r = await alice('GET', '/api/admin/audit-logs')
    check('普通用户访问审计日志返回 403', r.status === 403, `实际 ${r.status}`)

    /* ------------------------------ 12. 迁移幂等性（心法 + 账号角色） ------------------------------ */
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
      '重复执行迁移脚本幂等：心法补全 新增=0 更新=0 改名=0，账号角色迁移全 0',
      migrateFirst.code === 0 &&
        migrateSecond.code === 0 &&
        migrateFirst.output.includes('心法补全(新增=0 更新=0 改名=0)') &&
        migrateSecond.output.includes('心法补全(新增=0 更新=0 改名=0)') &&
        migrateSecond.output.includes('账号角色迁移(账号=0 角色=0 席位=0 创建角色=0)'),
      `第一次：${migrateFirst.output.trim()}；第二次：${migrateSecond.output.trim()}`,
    )
    let finalSkills = []
    let finalSeatRefs = []
    let finalCharacters = 0
    let finalAccounts = 0
    try {
      const db = new DatabaseSync(dbPath)
      finalSkills = db.prepare('SELECT id, name, sect, role_tag FROM skills ORDER BY id').all()
      finalSeatRefs = db.prepare('SELECT COUNT(*) AS n FROM session_seats WHERE skill_id IS NOT NULL').all()
      finalCharacters = db.prepare('SELECT COUNT(*) AS n FROM characters').all()[0].n
      finalAccounts = db.prepare('SELECT COUNT(*) AS n FROM jx3_accounts').all()[0].n
      db.close()
    } catch (error) {
      check('迁移后读取数据库失败', false, String(error))
    }
    check(
      '重复迁移后仍为 32 个标准心法，无重复 / 无缺失，历史席位心法引用与账号角色仍在',
      finalSkills.length === 32 &&
        !finalSkills.some((skill) => skill.name === '山海源流') &&
        finalSkills.every((skill) => skill.sect && skill.role_tag) &&
        Number(finalSeatRefs[0]?.n || 0) > 0 &&
        finalCharacters > 0 &&
        finalAccounts > 0,
      JSON.stringify({ skills: finalSkills.length, refs: finalSeatRefs, characters: finalCharacters, accounts: finalAccounts }),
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
