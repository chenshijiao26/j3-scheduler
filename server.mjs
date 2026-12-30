/**
 * 生产静态服务：把 vite build 生成的 dist/ 目录跑在 $PORT 端口上。
 * 仅用于发布环境（sites 部署），本地开发请使用 npm run dev。
 */
import { createServer } from 'node:http'
import { readFile, stat } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { extname, join, normalize, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const projectRoot = resolve(fileURLToPath(new URL('.', import.meta.url)))
const distDir = join(projectRoot, 'dist')
const port = Number(process.env.PORT) || 4173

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

const indexFile = join(distDir, 'index.html')

async function sendFile(res, filePath) {
  const body = await readFile(filePath)
  const type = MIME_TYPES[extname(filePath).toLowerCase()] || 'application/octet-stream'
  const isHtml = extname(filePath).toLowerCase() === '.html'
  res.writeHead(200, {
    'Content-Type': type,
    // 带哈希的静态资源可以长缓存；index.html 每次校验，保证发布后立刻生效
    'Cache-Control': isHtml ? 'no-cache' : 'public, max-age=31536000, immutable',
  })
  res.end(body)
}

const server = createServer(async (req, res) => {
  try {
    if (!existsSync(indexFile)) {
      res.writeHead(503, { 'Content-Type': 'text/plain; charset=utf-8' })
      res.end('dist/index.html 不存在，请先执行 npm run build')
      return
    }

    const url = new URL(req.url || '/', 'http://localhost')
    const unsafePath = decodeURIComponent(url.pathname)
    // 规范化路径，禁止跳出 dist 目录
    const relativePath = normalize(unsafePath).replace(/^([/\\])+/, '')
    let filePath = join(distDir, relativePath)

    if (filePath !== distDir && !filePath.startsWith(distDir + sep)) {
      res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' })
      res.end('Forbidden')
      return
    }

    // 请求的是存在的静态文件就直接返回；带哈希的 /assets/* 找不到时返回 404；
    // 其余路径回退到 index.html（单页应用）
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
    res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' })
    res.end(`服务器内部错误：${error instanceof Error ? error.message : '未知错误'}`)
  }
})

server.listen(port, '0.0.0.0', () => {
  console.log(`[j3-scheduler] static server listening on http://0.0.0.0:${port}`)
})
