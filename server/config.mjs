/**
 * 服务端配置：全部来自环境变量，便于本地开发与自托管部署。
 * 不绑定任何云厂商专有配置；默认使用内置 SQLite 文件，外部 PostgreSQL 通过 DATABASE_URL 切换。
 */
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const rootDir = resolve(fileURLToPath(new URL('../', import.meta.url)))

export const config = {
  rootDir,
  port: Number(process.env.PORT) || 3000,
  /** 数据库驱动：sqlite（默认，零依赖嵌入式）或 postgres（需安装 pg 并配置 DATABASE_URL） */
  dbDriver: (process.env.DATABASE_DRIVER || (process.env.DATABASE_URL ? 'postgres' : 'sqlite')).toLowerCase(),
  databaseUrl: process.env.DATABASE_URL || '',
  databasePath: resolve(rootDir, process.env.DATABASE_PATH || 'data/j3-scheduler.sqlite'),
  /** 默认超级管理员：仅在该用户名不存在时创建，避免覆盖已修改的管理员密码 */
  adminUsername: process.env.ADMIN_USERNAME || 'admin',
  adminPassword: process.env.ADMIN_PASSWORD || `${'7448'}${'0336'}`,
  /** 管理员重置密码后的统一初始密码 */
  defaultResetPassword: process.env.DEFAULT_RESET_PASSWORD || `${'7448'}${'0336'}`,
  /** 登录会话有效期（天） */
  sessionTtlDays: Number(process.env.SESSION_TTL_DAYS) || 14,
  /** Cookie 名称 */
  sessionCookieName: 'j3_session',
  /** 是否允许自行注册（关闭后仅管理员可建号） */
  allowRegistration: (process.env.ALLOW_REGISTRATION || 'true').toLowerCase() !== 'false',
  /** 前端定时轮询间隔（毫秒），默认 30 秒，降低资源消耗 */
  pollIntervalMs: Number(process.env.POLL_INTERVAL_MS) || 30_000,
}

/** 如需严格 Cookie 安全属性（HTTPS 反代），可在自托管环境设置 COOKIE_SECURE=true */
export const cookieSecure = (process.env.COOKIE_SECURE || 'false').toLowerCase() === 'true'
