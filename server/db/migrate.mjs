/**
 * 数据库迁移与初始化脚本（CLI）：
 *   node server/db/migrate.mjs
 *
 * 幂等执行：
 *  1. 按当前驱动执行 001_initial.*.sql 建表；
 *  2. 若默认超级管理员不存在，则按环境变量创建（首次登录强制改密）；
 *  3. 若业务表为空，则导入 V1 导出的现有排班数据，保证升级不丢数据。
 */
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { config } from '../config.mjs'
import { hashPassword } from '../auth/password.mjs'
import { query, initDatabase, closeDatabase, transaction } from './database.mjs'

const dir = resolve(fileURLToPath(new URL('.', import.meta.url)))

async function applySchema(driver) {
  const file = driver === 'postgres' ? 'migrations/001_initial.postgres.sql' : 'migrations/001_initial.sqlite.sql'
  const sql = readFileSync(resolve(dir, file), 'utf8')
  for (const statement of sql.split(';').map((part) => part.trim()).filter(Boolean)) {
    await query(statement)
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

export async function runMigrations() {
  const driver = await initDatabase()
  await applySchema(driver)
  const createdAdmin = await ensureDefaultAdmin()
  const imported = await importV1Seed()
  return { driver, createdAdmin, imported }
}

// 直接以 CLI 方式运行时执行并打印结果
if (process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url))) {
  runMigrations()
    .then((result) => {
      console.log(`[migrate] driver=${result.driver} 默认管理员新建=${result.createdAdmin} V1数据导入=${result.imported}`)
    })
    .catch((error) => {
      console.error('[migrate] 失败：', error)
      process.exitCode = 1
    })
    .finally(() => closeDatabase())
}
