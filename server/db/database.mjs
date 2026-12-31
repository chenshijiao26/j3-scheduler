/**
 * 统一数据库适配层。
 *
 * 业务 SQL 统一使用标准 SQL + `?` 占位符：
 *  - 默认驱动：Node 内置 SQLite（node:sqlite），零外部服务，适合本地与轻量自托管；
 *  - 可选驱动：PostgreSQL（pg），通过 DATABASE_URL 切换，适合正式多实例部署。
 * Postgres 执行前把 `?` 替换为 $1、$2……，其余 SQL 保持标准写法。
 */
import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { config } from '../config.mjs'

let sqlite = null
let pool = null

/** 把标准 `?` 占位符转成 PostgreSQL 的 $1、$2……（SQL 文本中不含字面量问号） */
function toPostgresSql(sql) {
  let index = 0
  return sql.replace(/\?/g, () => `$${++index}`)
}

/** 初始化连接：建好 SQLite 数据目录，或按需加载 pg 创建 Postgres 连接池 */
export async function initDatabase() {
  if (config.dbDriver === 'postgres') {
    if (!config.databaseUrl) throw new Error('已选择 postgres 驱动，但未提供 DATABASE_URL')
    // PostgreSQL 驱动是可选依赖：仅自托管选择 postgres 时执行 npm install pg，默认部署零外部依赖
    let pg
    try {
      pg = (await import('pg')).default
    } catch {
      throw new Error('已选择 postgres 驱动，请先安装依赖：npm install pg')
    }
    pool = new pg.Pool({ connectionString: config.databaseUrl })
    return 'postgres'
  }
  if (config.dbDriver !== 'sqlite') throw new Error(`不支持的数据库驱动：${config.dbDriver}`)
  mkdirSync(dirname(config.databasePath), { recursive: true })
  sqlite = new DatabaseSync(config.databasePath)
  sqlite.exec('PRAGMA foreign_keys = ON')
  sqlite.exec('PRAGMA journal_mode = WAL')
  return 'sqlite'
}

/** 执行查询并返回行数组；INSERT / UPDATE / DELETE 若带 RETURNING 也能拿到返回行 */
export async function query(sql, params = []) {
  if (pool) {
    const result = await pool.query(toPostgresSql(sql), params)
    return result.rows
  }
  if (!sqlite) throw new Error('数据库尚未初始化')
  const statement = sqlite.prepare(sql)
  // SELECT / WITH / RETURNING 等有结果集的语句返回行数组；其余写入语句返回空数组
  const returnsRows = /^\s*(SELECT|WITH|PRAGMA|EXPLAIN)\b/i.test(sql) || /\bRETURNING\b/i.test(sql)
  if (returnsRows) {
    return statement.all(...params).map((row) => ({ ...row }))
  }
  statement.run(...params)
  return []
}

/** 在单个事务内执行 fn，异常时自动回滚（SQLite 为单连接串行事务） */
export async function transaction(fn) {
  if (pool) {
    const client = await pool.connect()
    try {
      await client.query('BEGIN')
      const scopedQuery = async (sql, params = []) => {
        const result = await client.query(toPostgresSql(sql), params)
        return result.rows
      }
      const output = await fn(scopedQuery)
      await client.query('COMMIT')
      return output
    } catch (error) {
      await client.query('ROLLBACK')
      throw error
    } finally {
      client.release()
    }
  }
  if (!sqlite) throw new Error('数据库尚未初始化')
  sqlite.exec('BEGIN')
  try {
    const output = await fn(query)
    sqlite.exec('COMMIT')
    return output
  } catch (error) {
    sqlite.exec('ROLLBACK')
    throw error
  }
}

/** 关闭连接（进程退出或测试收尾时调用） */
export async function closeDatabase() {
  if (pool) {
    await pool.end()
    pool = null
  }
  if (sqlite) {
    sqlite.close()
    sqlite = null
  }
}
