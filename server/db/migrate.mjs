/**
 * 数据库迁移与初始化脚本（CLI）：node server/db/migrate.mjs
 *
 * 幂等执行流程：
 *  1. 建 schema_migrations 记录已执行迁移；老库（已有 users 表但无记录）自动视为 001 已执行；
 *  2. 按顺序执行未执行的 SQL 迁移（001_initial / 002_identities / 003_team_modes / 004_audit_indexes）；
 *  3. 若默认超级管理员不存在，则按环境变量创建（首次登录强制改密）；
 *  4. 若业务表为空，则导入 V1 导出的现有排班数据，保证升级不丢数据；
 *  5. V1 名册兼容：把 teammates 逐条映射为对应账号（或超级管理员代管）的默认游戏身份，
 *     并回填场次创建身份、席位身份与报名者账号（已在阶段 2 完成，重复执行为幂等）；
 *  6. V2.1 心法目录补全：按标准目录幂等补齐 32 个心法及其门派 / 定位标签，历史旧名原地改名保留引用。
 *  7. V2.1 阶段 2 账号-角色迁移：把旧的「游戏身份 + 身份心法」幂等映射为「默认剑网三账号 + 角色」，
 *     旧席位 / 创建身份 / 报名记录回填 character_id，历史排班完整保留。
 */
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { config } from '../config.mjs'
import { hashPassword } from '../auth/password.mjs'
import { query, initDatabase, closeDatabase, transaction } from './database.mjs'
import { CANONICAL_SKILLS, LEGACY_SECT_ALIASES } from '../skillCatalog.mjs'

const dir = resolve(fileURLToPath(new URL('.', import.meta.url)))

async function ensureMigrationTable() {
  await query(
    `CREATE TABLE IF NOT EXISTS schema_migrations (
       version TEXT PRIMARY KEY,
       applied_at TEXT NOT NULL
     )`,
  )
}

async function hasTable(tableName) {
  if (config.dbDriver === 'postgres') {
    const rows = await query('SELECT to_regclass(?) AS name', [`public.${tableName}`])
    return Boolean(rows[0]?.name)
  }
  const rows = await query("SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?", [tableName])
  return rows.length > 0
}

async function runSqlFile(relativeFile) {
  const sql = readFileSync(resolve(dir, relativeFile), 'utf8')
  for (const statement of sql.split(';').map((part) => part.trim()).filter(Boolean)) {
    await query(statement)
  }
}

/** 按顺序执行尚未应用的迁移文件 */
async function applyMigrations(driver) {
  await ensureMigrationTable()
  const applied = new Set((await query('SELECT version FROM schema_migrations')).map((row) => row.version))

  // 兼容升级前已手动建表的数据库：已有 users 表但没有迁移记录时，视为 001 已应用
  if (applied.size === 0 && (await hasTable('users'))) {
    await query('INSERT INTO schema_migrations (version, applied_at) VALUES (?, ?)', ['001_initial', new Date().toISOString()])
    applied.add('001_initial')
  }

  const suffix = driver === 'postgres' ? 'postgres' : 'sqlite'
  const migrations = [
    { version: '001_initial', file: `migrations/001_initial.${suffix}.sql` },
    { version: '002_identities', file: `migrations/002_identities.${suffix}.sql` },
    { version: '003_team_modes', file: `migrations/003_team_modes.${suffix}.sql` },
    { version: '004_audit_indexes', file: `migrations/004_audit_indexes.${suffix}.sql` },
    { version: '005_skill_catalog', file: `migrations/005_skill_catalog.${suffix}.sql` },
    { version: '006_accounts_characters', file: `migrations/006_accounts_characters.${suffix}.sql` },
  ]
  for (const migration of migrations) {
    if (applied.has(migration.version)) continue
    await runSqlFile(migration.file)
    await query('INSERT INTO schema_migrations (version, applied_at) VALUES (?, ?)', [migration.version, new Date().toISOString()])
  }
}

/** 确保至少存在一个默认的超级管理员；已存在时不覆盖用户输入 */
export async function ensureDefaultAdmin() {
  const existing = await query('SELECT id FROM users WHERE username = ?', [config.adminUsername])
  if (existing.length > 0) return false
  const now = new Date().toISOString()
  const passwordHash = await hashPassword(config.adminPassword)
  await query(
    `INSERT INTO users (username, password_hash, role, is_active, must_change_password, created_at, updated_at)
     VALUES (?, ?, 'super_admin', 1, 1, ?, ?)`,
    [config.adminUsername, passwordHash, now, now],
  )
  return true
}

/** 导入 V1 云数据；仅在业务表为空时执行，避免覆盖已有数据 */
export async function importV1Seed() {
  const skillCount = await query('SELECT COUNT(*) AS n FROM skills')
  const teammateCount = await query('SELECT COUNT(*) AS n FROM teammates')
  if (Number(skillCount[0]?.n) > 0 || Number(teammateCount[0]?.n) > 0) return false

  const seed = JSON.parse(readFileSync(resolve(dir, 'seed-data.json'), 'utf8'))
  const now = new Date().toISOString()
  await transaction(async (run) => {
    for (const s of seed.skills) {
      await run(
        `INSERT INTO skills (id, name, icon_text, color, category, description, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [s.id, s.name, s.icon_text, s.color, s.category, s.description, now, now],
      )
    }
    for (const t of seed.teammates) {
      await run(
        `INSERT INTO teammates (id, nickname, role_name, avatar_color, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [t.id, t.nickname, t.role_name, t.avatar_color, now, now],
      )
    }
    for (const link of seed.teammate_skills) {
      await run('INSERT INTO teammate_skills (teammate_id, skill_id) VALUES (?, ?)', [link.teammate_id, link.skill_id])
    }
    for (const session of seed.sessions) {
      await run(
        `INSERT INTO sessions (id, play_date, start_time, end_time, note, creator_name, creator_teammate_id, status, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [session.id, session.play_date, session.start_time, session.end_time, session.note, session.creator_name, session.creator_teammate_id, session.status, now, now],
      )
    }
    for (const seat of seed.session_seats) {
      await run(
        `INSERT INTO session_seats (id, session_id, seat_index, teammate_id, skill_id, is_locked, signed_up_by, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [seat.id, seat.session_id, seat.seat_index, seat.teammate_id, seat.skill_id, seat.is_locked ? 1 : 0, seat.signed_up_by, now, now],
      )
    }
    // PostgreSQL 显式插入主键后，需要把自增序列推到最大值，否则后续新增会主键冲突
    if (config.dbDriver === 'postgres') {
      for (const table of ['skills', 'teammates', 'sessions', 'session_seats']) {
        await run(
          `SELECT setval(pg_get_serial_sequence(?, 'id'), COALESCE((SELECT MAX(id) FROM ${table}), 1), TRUE)`,
          [table],
        )
      }
    }
  })
  return true
}

/**
 * V1 名册 → V2 游戏身份兼容映射（幂等）：
 *  - 每位队友生成一个默认身份：若存在同名账号则归属该账号，否则由超级管理员代管；
 *  - 擅长心法复制到 identity_skills；若历史席位使用了身份未标注的心法，自动补齐绑定避免旧排班失效；
 *  - 席位回填 identity_id，场次回填 creator_identity_id / creator_user_id；
 *  - 报名者昵称回填 signed_up_by_user_id。
 */
export async function mapLegacyRosterToIdentities() {
  const teammates = await query('SELECT * FROM teammates ORDER BY id')
  if (teammates.length === 0) return 0

  const adminRows = await query("SELECT id FROM users WHERE role = 'super_admin' ORDER BY id LIMIT 1")
  const fallbackRows = adminRows.length ? adminRows : await query('SELECT id FROM users ORDER BY id LIMIT 1')
  const fallbackOwnerId = fallbackRows[0]?.id
  if (fallbackOwnerId == null) return 0

  const now = new Date().toISOString()
  let mapped = 0

  for (const teammate of teammates) {
    const userRows = await query('SELECT id FROM users WHERE username = ?', [teammate.nickname])
    const ownerId = Number(userRows[0]?.id ?? fallbackOwnerId)

    let identityRows = await query('SELECT id FROM game_identities WHERE legacy_teammate_id = ?', [teammate.id])
    let identityId
    if (identityRows.length > 0) {
      identityId = Number(identityRows[0].id)
    } else {
      // 同一账号下重名身份受 UNIQUE(user_id, nickname) 约束，已存在则直接关联
      const sameNickname = await query('SELECT id FROM game_identities WHERE user_id = ? AND nickname = ?', [ownerId, teammate.nickname])
      if (sameNickname.length > 0) {
        identityId = Number(sameNickname[0].id)
        await query('UPDATE game_identities SET legacy_teammate_id = ? WHERE id = ?', [teammate.id, identityId])
      } else {
        const inserted = await query(
          `INSERT INTO game_identities (user_id, nickname, game_account, server_name, avatar_color, is_archived, legacy_teammate_id, created_at, updated_at)
           VALUES (?, ?, NULL, ?, ?, 0, ?, ?, ?) RETURNING id`,
          [ownerId, teammate.nickname, teammate.role_name, teammate.avatar_color, teammate.id, now, now],
        )
        identityId = Number(inserted[0].id)
        mapped += 1
      }
    }

    // 复制擅长心法
    const teammateSkills = await query('SELECT skill_id FROM teammate_skills WHERE teammate_id = ? ORDER BY skill_id', [teammate.id])
    for (const row of teammateSkills) {
      await query('INSERT INTO identity_skills (identity_id, skill_id) VALUES (?, ?) ON CONFLICT DO NOTHING', [identityId, row.skill_id])
    }

    // 历史席位回填 identity_id；若历史席位的心法不在身份绑定里（V1 数据允许任意心法），补上绑定保证旧排班仍可用
    await query('UPDATE session_seats SET identity_id = ? WHERE teammate_id = ? AND identity_id IS NULL', [identityId, teammate.id])
    const legacySeatSkills = await query(
      'SELECT DISTINCT skill_id FROM session_seats WHERE identity_id = ? AND skill_id IS NOT NULL',
      [identityId],
    )
    for (const row of legacySeatSkills) {
      await query('INSERT INTO identity_skills (identity_id, skill_id) VALUES (?, ?) ON CONFLICT DO NOTHING', [identityId, row.skill_id])
    }
  }

  // 场次创建身份与创建人账号
  const sessions = await query('SELECT id, creator_name, creator_teammate_id, creator_user_id, creator_identity_id FROM sessions')
  for (const session of sessions) {
    let identityId = session.creator_identity_id
    let userId = session.creator_user_id
    if (identityId == null && session.creator_teammate_id != null) {
      const rows = await query('SELECT id, user_id FROM game_identities WHERE legacy_teammate_id = ?', [session.creator_teammate_id])
      if (rows[0]) {
        identityId = rows[0].id
        userId = rows[0].user_id
      }
    }
    if (userId == null) {
      const rows = await query('SELECT id FROM users WHERE username = ?', [session.creator_name])
      if (rows[0]) userId = rows[0].id
    }
    if (identityId != null || userId != null) {
      await query('UPDATE sessions SET creator_identity_id = ?, creator_user_id = ? WHERE id = ?', [identityId, userId, session.id])
    }
  }

  // 报名者昵称回填账号 id
  const signerNames = await query(
    'SELECT DISTINCT signed_up_by FROM session_seats WHERE signed_up_by IS NOT NULL AND signed_up_by_user_id IS NULL',
  )
  for (const row of signerNames) {
    const users = await query('SELECT id FROM users WHERE username = ?', [row.signed_up_by])
    if (users[0]) {
      await query('UPDATE session_seats SET signed_up_by_user_id = ? WHERE signed_up_by = ? AND signed_up_by_user_id IS NULL', [
        users[0].id,
        row.signed_up_by,
      ])
    }
  }

  return mapped
}

/**
 * V2 阶段 3 兼容：确保每场约战都有与 team_size 匹配的 1..N 席位行（幂等）。
 * 历史场次可能因为手动改库或旧数据缺少席位行，这里补齐为空席位，保证报名 / 编辑按动态人数正常工作。
 */
export async function ensureSessionSeats() {
  const sessions = await query('SELECT id, team_size FROM sessions ORDER BY id')
  let inserted = 0
  for (const session of sessions) {
    const teamSize = Math.min(25, Math.max(2, Number(session.team_size) || 3))
    const existingRows = await query('SELECT seat_index FROM session_seats WHERE session_id = ?', [session.id])
    const existing = new Set(existingRows.map((row) => Number(row.seat_index)))
    const now = new Date().toISOString()
    for (let seatIndex = 1; seatIndex <= teamSize; seatIndex += 1) {
      if (existing.has(seatIndex)) continue
      await query(
        `INSERT INTO session_seats (session_id, seat_index, teammate_id, identity_id, skill_id, is_locked, signed_up_by, signed_up_by_user_id, created_at, updated_at)
         VALUES (?, ?, NULL, NULL, NULL, 0, NULL, NULL, ?, ?)`,
        [session.id, seatIndex, now, now],
      )
      inserted += 1
    }
  }
  return inserted
}

/**
 * V2.1 阶段 1：补全并规范心法目录（幂等）。
 *
 * 规则：
 *  - 已有心法优先按名称匹配；旧名（如「山海源流」）原地改名为标准名，保留原 id 与所有引用；
 *  - 缺失的心法按标准目录插入（唐门 / 明教 / 衍天 / 无相楼等）；
 *  - 只修复缺失 / 历史遗留字段（sect 为空、role_tag 为空、category 仍是「凌雪阁 / 北天药宗 / 万灵山庄」旧称、
 *    说明为空或仍含旧门派名），不覆盖管理员后来主动编辑过的门派 / 定位 / 说明；
 *  - 重复执行不会产生重复心法，也不会改动已被引用的 id。
 */
export async function syncSkillCatalog() {
  const now = new Date().toISOString()
  let inserted = 0
  let updated = 0
  let renamed = 0

  for (const canonical of CANONICAL_SKILLS) {
    // 1. 先按标准名查找
    let rows = await query('SELECT * FROM skills WHERE name = ?', [canonical.name])
    let row = rows[0] ?? null
    let renamedNow = false

    // 2. 标准名不存在时，尝试按历史旧名查找并原地改名（保留 id / 席位引用 / 角色绑定）
    if (!row && Array.isArray(canonical.legacyNames)) {
      for (const legacyName of canonical.legacyNames) {
        const legacyRows = await query('SELECT * FROM skills WHERE name = ?', [legacyName])
        if (legacyRows[0]) {
          row = legacyRows[0]
          await query('UPDATE skills SET name = ?, updated_at = ? WHERE id = ?', [canonical.name, now, row.id])
          row = { ...row, name: canonical.name }
          renamed += 1
          renamedNow = true
          break
        }
      }
    }

    if (!row) {
      // 3. 目录缺失：插入标准心法；category 同步写入门派名，兼容旧字段
      await query(
        `INSERT INTO skills (name, icon_text, color, category, sect, role_tag, description, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          canonical.name,
          canonical.iconText,
          canonical.color,
          canonical.sect,
          canonical.sect,
          canonical.roleTag,
          canonical.description,
          now,
          now,
        ],
      )
      inserted += 1
      continue
    }

    // 4. 已有记录：只修复历史 / 缺失字段
    const legacyAliasSect = LEGACY_SECT_ALIASES[row.category] || null
    const staleDescription =
      !row.description ||
      /北天药宗|万灵山庄|凌雪阁|山海源流/.test(String(row.description))
    const next = {
      icon_text: row.icon_text || canonical.iconText,
      color: row.color || canonical.color,
      description: staleDescription ? canonical.description : row.description,
      // 旧分类（含别名）或缺失时，统一规范为门派名；管理员自行改过的门派保持不动
      sect: !row.sect || legacyAliasSect ? canonical.sect : row.sect,
      role_tag: row.role_tag || canonical.roleTag,
      category: !row.category || legacyAliasSect ? canonical.sect : row.category,
    }
    const changed =
      renamedNow ||
      next.icon_text !== row.icon_text ||
      next.color !== row.color ||
      next.description !== row.description ||
      next.sect !== row.sect ||
      next.role_tag !== row.role_tag ||
      next.category !== row.category
    if (changed) {
      await query(
        `UPDATE skills
         SET icon_text = ?, color = ?, category = ?, sect = ?, role_tag = ?, description = ?, updated_at = ?
         WHERE id = ?`,
        [next.icon_text, next.color, next.category, next.sect, next.role_tag, next.description, now, row.id],
      )
      updated += 1
    }
  }

  return { inserted, updated, renamed }
}

/**
 * V2.1 阶段 2：旧「游戏身份 + 身份心法」→「默认剑网三账号 + 角色」兼容迁移（幂等）。
 *
 * 映射规则：
 *  - 每个旧身份生成一个默认剑网三账号（名称「默认账号·<原身份名>」），避免把不同旧身份错误合并成同一账号而互相排斥；
 *  - 旧身份每绑定 1 个心法就生成 1 个角色：第 1 个角色沿用原身份名，其余命名「原身份名·心法名」；
 *  - 角色保留原区服 / 头像底色 / 归档状态；旧身份 id 与旧心法 id 记录在 legacy_identity_id / legacy_skill_id 上；
 *  - 历史席位按「旧身份 + 旧心法」精确回填 character_id；场次创建角色优先取本场席位里同身份的角色；
 *  - 重复执行只会补齐缺失映射（新增=0），不会重复建账号 / 角色，也不会改动已有排班引用。
 */
export async function migrateIdentitiesToCharacters() {
  const identities = await query('SELECT * FROM game_identities ORDER BY id')
  const now = new Date().toISOString()
  let accountsCreated = 0
  let charactersCreated = 0
  let seatsLinked = 0
  let creatorsLinked = 0

  for (const identity of identities) {
    // 该旧身份可用的心法：绑定表 + 历史席位实际用过的（V1 数据允许任意心法，历史席位优先保证能映射）
    const identitySkillRows = await query('SELECT skill_id FROM identity_skills WHERE identity_id = ? ORDER BY skill_id', [identity.id])
    const seatSkillRows = await query(
      'SELECT DISTINCT skill_id FROM session_seats WHERE identity_id = ? AND skill_id IS NOT NULL ORDER BY skill_id',
      [identity.id],
    )
    const skillIds = Array.from(
      new Set([...seatSkillRows.map((row) => Number(row.skill_id)), ...identitySkillRows.map((row) => Number(row.skill_id))]),
    ).filter((id) => Number.isInteger(id) && id > 0)
    if (skillIds.length === 0) continue

    // 已有全部映射时直接跳过，避免重复创建默认账号
    const existingChars = await query(
      'SELECT legacy_skill_id FROM characters WHERE legacy_identity_id = ?',
      [identity.id],
    )
    const mappedSkillIds = new Set(existingChars.map((row) => Number(row.legacy_skill_id)))
    const pendingSkillIds = skillIds.filter((id) => !mappedSkillIds.has(id))
    if (pendingSkillIds.length === 0 && existingChars.length > 0) continue

    // 每次都以完整心法列表计算角色名后缀，保证重跑时命名一致
    const skillNameById = new Map()
    for (const skillId of skillIds) {
      const rows = await query('SELECT name FROM skills WHERE id = ?', [skillId])
      if (rows[0]) skillNameById.set(skillId, rows[0].name)
    }

    // 找到或创建该旧身份对应的默认账号
    const baseAccountName = `默认账号·${identity.nickname}`.slice(0, 40)
    let accountRow = (await query('SELECT id FROM jx3_accounts WHERE user_id = ? AND name = ?', [identity.user_id, baseAccountName]))[0]
    let accountId
    if (accountRow) {
      accountId = Number(accountRow.id)
    } else {
      let accountName = baseAccountName
      let suffix = 1
      while ((await query('SELECT id FROM jx3_accounts WHERE user_id = ? AND name = ?', [identity.user_id, accountName])).length) {
        suffix += 1
        accountName = `${baseAccountName}${suffix}`.slice(0, 44)
      }
      const inserted = await query(
        `INSERT INTO jx3_accounts (user_id, name, note, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?) RETURNING id`,
        [identity.user_id, accountName, `由旧身份「${identity.nickname}」自动迁移，可自行重命名`, now, now],
      )
      accountId = Number(inserted[0].id)
      accountsCreated += 1
    }

    for (let index = 0; index < skillIds.length; index += 1) {
      const skillId = skillIds[index]
      if (mappedSkillIds.has(skillId)) continue
      const baseNickname = index === 0 ? identity.nickname : `${identity.nickname}·${skillNameById.get(skillId) || `心法${skillId}`}`
      let nickname = Array.from(baseNickname).slice(0, 24).join('')
      let dupSuffix = 1
      while (
        (await query('SELECT id FROM characters WHERE jx3_account_id = ? AND nickname = ?', [accountId, nickname])).length
      ) {
        dupSuffix += 1
        nickname = `${Array.from(baseNickname).slice(0, 22).join('')}${dupSuffix}`
      }
      await query(
        `INSERT INTO characters
           (jx3_account_id, user_id, nickname, server_name, skill_id, avatar_color, is_archived,
            legacy_identity_id, legacy_skill_id, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          accountId,
          identity.user_id,
          nickname,
          identity.server_name || null,
          skillId,
          identity.avatar_color || '#2563EB',
          identity.is_archived ? 1 : 0,
          identity.id,
          skillId,
          now,
          now,
        ],
      )
      charactersCreated += 1
    }
  }

  // 历史席位回填 character_id（按旧身份 + 旧心法精确匹配，缺失时回退到该旧身份最早的角色）
  const seats = await query(
    'SELECT id, identity_id, skill_id, character_id FROM session_seats WHERE character_id IS NULL AND identity_id IS NOT NULL',
  )
  for (const seat of seats) {
    let charRows = []
    if (seat.skill_id != null) {
      charRows = await query('SELECT id, skill_id FROM characters WHERE legacy_identity_id = ? AND legacy_skill_id = ?', [
        seat.identity_id,
        seat.skill_id,
      ])
    }
    if (!charRows.length) {
      charRows = await query('SELECT id, skill_id FROM characters WHERE legacy_identity_id = ? ORDER BY id LIMIT 1', [
        seat.identity_id,
      ])
    }
    if (charRows.length) {
      await query('UPDATE session_seats SET character_id = ?, skill_id = COALESCE(skill_id, ?) WHERE id = ?', [
        charRows[0].id,
        charRows[0].skill_id,
        seat.id,
      ])
      seatsLinked += 1
    }
  }

  // 场次创建身份回填 creator_character_id
  const sessions = await query(
    'SELECT id, creator_identity_id FROM sessions WHERE creator_character_id IS NULL AND creator_identity_id IS NOT NULL',
  )
  for (const session of sessions) {
    let rows = await query(
      `SELECT c.id FROM session_seats ss
       JOIN characters c ON c.id = ss.character_id
       WHERE ss.session_id = ? AND c.legacy_identity_id = ?
       ORDER BY ss.seat_index LIMIT 1`,
      [session.id, session.creator_identity_id],
    )
    if (!rows.length) {
      rows = await query('SELECT id FROM characters WHERE legacy_identity_id = ? ORDER BY id LIMIT 1', [
        session.creator_identity_id,
      ])
    }
    if (rows.length) {
      await query('UPDATE sessions SET creator_character_id = ? WHERE id = ?', [rows[0].id, session.id])
      creatorsLinked += 1
    }
  }

  return { accountsCreated, charactersCreated, seatsLinked, creatorsLinked }
}

export async function runMigrations() {
  const driver = await initDatabase()
  await applyMigrations(driver)
  const createdAdmin = await ensureDefaultAdmin()
  const imported = await importV1Seed()
  const mappedIdentities = await mapLegacyRosterToIdentities()
  const normalizedSeats = await ensureSessionSeats()
  const skillCatalog = await syncSkillCatalog()
  const accountCharacters = await migrateIdentitiesToCharacters()
  return { driver, createdAdmin, imported, mappedIdentities, normalizedSeats, skillCatalog, accountCharacters }
}

// 直接以 CLI 方式运行时执行并打印结果
if (process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url))) {
  runMigrations()
    .then((result) => {
      console.log(
        `[migrate] driver=${result.driver} 默认管理员新建=${result.createdAdmin} V1数据导入=${result.imported} 身份映射=${result.mappedIdentities} 补齐席位=${result.normalizedSeats} 心法补全(新增=${result.skillCatalog.inserted} 更新=${result.skillCatalog.updated} 改名=${result.skillCatalog.renamed}) 账号角色迁移(账号=${result.accountCharacters.accountsCreated} 角色=${result.accountCharacters.charactersCreated} 席位=${result.accountCharacters.seatsLinked} 创建角色=${result.accountCharacters.creatorsLinked})`,
      )
    })
    .catch((error) => {
      console.error('[migrate] 失败：', error)
      process.exitCode = 1
    })
    .finally(() => closeDatabase())
}
