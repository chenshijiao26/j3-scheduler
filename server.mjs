/**
 * 生产服务入口：单端口同时提供自建后端 API 与 Vite 构建产物。
 * 启动顺序：数据库迁移（幂等）→ 创建默认超级管理员 → 导入 V1 数据（仅空库）→ 监听 $PORT。
 *
 * 本地开发：npm run dev（Vite） + npm run dev:server（API，端口 3001）
 * 生产/自托管：npm start（build + node server.mjs，监听 PORT，默认 3000）
 */
import { createServer } from 'node:http'
import { readFile, stat } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { extname, join, normalize, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { config } from './server/config.mjs'
import { HttpError, readJson, sendJson } from './server/http.mjs'
import { requireAuth } from './server/auth/session.mjs'
import { runMigrations } from './server/db/migrate.mjs'
import {
  handleChangePassword,
  handleLogin,
  handleLogout,
  handleMe,
  handleRegister,
} from './server/routes/authRoutes.mjs'
import {
  handleArchiveCharacter,
  handleBootstrap,
  handleCancelSignup,
  handleCreateAccount,
  handleCreateCharacter,
  handleCreateSession,
  handleCreateSkill,
  handleDeleteAccount,
  handleDeleteCharacter,
  handleDeleteSession,
  handleDeleteSkill,
  handleSetSessionLock,
  handleSetSessionStatus,
  handleSignUpSeat,
  handleUpdateAccount,
  handleUpdateCharacter,
  handleUpdateSession,
  handleUpdateSkill,
} from './server/routes/appRoutes.mjs'
import { handleDeleteUser, handleListUsers, handleUpdateUser } from './server/routes/adminRoutes.mjs'
import { handleListAuditLogs } from './server/routes/auditRoutes.mjs'

const projectRoot = resolve(fileURLToPath(new URL('.', import.meta.url)))
const distDir = join(projectRoot, 'dist')
const indexFile = join(distDir, 'index.html')

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
}

async function sendFile(res, filePath) {
  const body = await readFile(filePath)
  const type = MIME_TYPES[extname(filePath).toLowerCase()] || 'application/octet-stream'
  const isHtml = extname(filePath).toLowerCase() === '.html'
  res.writeHead(200, {
    'Content-Type': type,
    'Cache-Control': isHtml ? 'no-cache' : 'public, max-age=31536000, immutable',
  })
  res.end(body)
}

/** 业务 API 路由表：除登录 / 注册 / me 外，全部先过 requireAuth */
async function handleApi(req, res, url) {
  const method = req.method || 'GET'
  const path = url.pathname.replace(/\/+$/, '') || '/'
  let body = {}

  // 公开认证接口：只处理登录态本身，不读取任何业务数据
  if (path === '/api/auth/me' && method === 'GET') return handleMe(req, res)
  if (path === '/api/auth/login' && method === 'POST') {
    body = await readJson(req)
    return handleLogin(req, res, body)
  }
  if (path === '/api/auth/register' && method === 'POST') {
    body = await readJson(req)
    return handleRegister(req, res, body)
  }
  if (path === '/api/auth/logout' && method === 'POST') return handleLogout(req, res)

  // 其余所有 API（含业务数据 + 管理后台）统一强制登录校验，未登录返回 401
  req.authUser = await requireAuth(req)
  if (path === '/api/auth/change-password' && method === 'POST') {
    body = await readJson(req)
    return handleChangePassword(req, res, body)
  }
  if (path === '/api/bootstrap' && method === 'GET') return handleBootstrap(req, res)

  // 管理员接口
  if (path === '/api/admin/users' && method === 'GET') return handleListUsers(req, res)
  if (path === '/api/admin/audit-logs' && method === 'GET') return handleListAuditLogs(req, res)
  let match = /^\/api\/admin\/users\/(\d+)$/.exec(path)
  if (match) {
    if (method === 'PATCH') {
      body = await readJson(req)
      return handleUpdateUser(req, res, body, Number(match[1]))
    }
    if (method === 'DELETE') return handleDeleteUser(req, res, {}, Number(match[1]))
  }
  match = /^\/api\/admin\/skills\/(\d+)$/.exec(path)
  if (match && method === 'DELETE') return handleDeleteSkill(req, res, {}, Number(match[1]))

  // 场次与席位
  if (path === '/api/sessions' && method === 'POST') {
    body = await readJson(req)
    return handleCreateSession(req, res, body)
  }
  match = /^\/api\/sessions\/(\d+)$/.exec(path)
  if (match) {
    if (method === 'PUT') {
      body = await readJson(req)
      return handleUpdateSession(req, res, body, Number(match[1]))
    }
    if (method === 'DELETE') return handleDeleteSession(req, res, {}, Number(match[1]))
  }
  match = /^\/api\/sessions\/(\d+)\/status$/.exec(path)
  if (match && method === 'PATCH') {
    body = await readJson(req)
    return handleSetSessionStatus(req, res, body, Number(match[1]))
  }
  match = /^\/api\/sessions\/(\d+)\/lock$/.exec(path)
  if (match && method === 'PATCH') {
    body = await readJson(req)
    return handleSetSessionLock(req, res, body, Number(match[1]))
  }
  match = /^\/api\/sessions\/(\d+)\/seats\/(\d+)\/signup$/.exec(path)
  if (match && method === 'POST') {
    body = await readJson(req)
    return handleSignUpSeat(req, res, body, Number(match[1]), Number(match[2]))
  }
  match = /^\/api\/seats\/(\d+)\/signup$/.exec(path)
  if (match && method === 'DELETE') return handleCancelSignup(req, res, {}, Number(match[1]))

  // 剑网三账号（本人创建 / 管理；管理员可治理任意账号）
  if (path === '/api/jx3-accounts' && method === 'POST') {
    body = await readJson(req)
    return handleCreateAccount(req, res, body)
  }
  match = /^\/api\/jx3-accounts\/(\d+)$/.exec(path)
  if (match) {
    if (method === 'PUT') {
      body = await readJson(req)
      return handleUpdateAccount(req, res, body, Number(match[1]))
    }
    if (method === 'DELETE') return handleDeleteAccount(req, res, {}, Number(match[1]))
  }

  // 角色（属于某个剑网三账号；本人创建 / 管理；管理员可治理任意角色）
  if (path === '/api/characters' && method === 'POST') {
    body = await readJson(req)
    return handleCreateCharacter(req, res, body)
  }
  match = /^\/api\/characters\/(\d+)$/.exec(path)
  if (match) {
    if (method === 'PUT') {
      body = await readJson(req)
      return handleUpdateCharacter(req, res, body, Number(match[1]))
    }
    if (method === 'DELETE') return handleDeleteCharacter(req, res, {}, Number(match[1]))
  }
  match = /^\/api\/characters\/(\d+)\/archive$/.exec(path)
  if (match && method === 'PATCH') {
    body = await readJson(req)
    return handleArchiveCharacter(req, res, body, Number(match[1]))
  }

  // 心法图鉴
  if (path === '/api/skills' && method === 'POST') {
    body = await readJson(req)
    return handleCreateSkill(req, res, body)
  }
  match = /^\/api\/skills\/(\d+)$/.exec(path)
  if (match && method === 'PUT') {
    body = await readJson(req)
    return handleUpdateSkill(req, res, body, Number(match[1]))
  }

  throw new HttpError(404, '接口不存在')
}

const migrationResult = await runMigrations()
console.log(
  `[j3-scheduler] db=${migrationResult.driver} 默认管理员新建=${migrationResult.createdAdmin} V1数据导入=${migrationResult.imported} 身份映射=${migrationResult.mappedIdentities} 补齐席位=${migrationResult.normalizedSeats} 心法补全(新增=${migrationResult.skillCatalog.inserted} 更新=${migrationResult.skillCatalog.updated} 改名=${migrationResult.skillCatalog.renamed}) 账号角色迁移(账号=${migrationResult.accountCharacters.accountsCreated} 角色=${migrationResult.accountCharacters.charactersCreated} 席位=${migrationResult.accountCharacters.seatsLinked} 创建角色=${migrationResult.accountCharacters.creatorsLinked})`,
)

const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url || '/', 'http://localhost')
    if (url.pathname.startsWith('/api/')) {
      await handleApi(req, res, url)
      return
    }

    if (!existsSync(indexFile)) {
      res.writeHead(503, { 'Content-Type': 'text/plain; charset=utf-8' })
      res.end('dist/index.html 不存在，请先执行 npm run build')
      return
    }

    const unsafePath = decodeURIComponent(url.pathname)
    const relativePath = normalize(unsafePath).replace(/^([/\\])+/, '')
    const filePath = join(distDir, relativePath)
    if (filePath !== distDir && !filePath.startsWith(distDir + sep)) {
      res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' })
      res.end('Forbidden')
      return
    }

    let target = indexFile
    if (relativePath) {
      const candidateStats = await stat(filePath).catch(() => null)
      if (candidateStats?.isFile()) {
        target = filePath
      } else if (url.pathname.startsWith('/assets/')) {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' })
        res.end('Not Found')
        return
      }
    }
    await sendFile(res, target)
  } catch (error) {
    const status = error instanceof HttpError ? error.status : 500
    const message =
      error instanceof HttpError
        ? error.message
        : error?.code === '23505'
          ? '数据重复，请检查用户名或名称是否已存在'
          : `服务器内部错误：${error instanceof Error ? error.message : '未知错误'}`
    if (status >= 500) console.error('[api]', error)
    const payload = { error: message }
    if (error instanceof HttpError && error.code) payload.code = error.code
    sendJson(res, status, payload)
  }
})

server.listen(config.port, '0.0.0.0', () => {
  console.log(`[j3-scheduler] server listening on http://0.0.0.0:${config.port}`)
})
