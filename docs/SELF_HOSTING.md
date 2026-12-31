# 自托管与数据迁移指南

本文档说明如何把「剑三竞技场·群友接打日程（V2）」部署到自己的服务器 / 容器环境，以及如何从 V1（WorkBuddy 云服务版）或 V2 早期阶段升级迁移。

- 架构：单个 Node.js 进程（`server.mjs`，监听 `$PORT`）同时提供 `/api/*` 接口与 `dist/` 前端静态资源；
- 数据库：默认使用 Node 22 内置 SQLite（零外部依赖，单文件），可选切换 PostgreSQL；
- 认证：完全自建（bcrypt 密码哈希 + 服务端会话 Cookie），**不依赖任何 WorkBuddy 专有登录或云服务**。

---

## 1. 环境要求

| 项目 | 要求 |
|---|---|
| Node.js | **>= 22.5**（使用内置 `node:sqlite`；推荐 Node 22 LTS 最新版） |
| npm | 随 Node 安装即可 |
| 数据库 | 默认无需安装；如用 PostgreSQL 需自备 13+ 并 `npm install pg` |
| 反向代理 | 生产建议 Nginx / Caddy + HTTPS（可选） |
| 容器 | 可选，仓库已提供 `Dockerfile` 与 `docker-compose.yml` |

---

## 2. 环境变量

服务直接读取 `process.env`，可复制仓库根目录 `.env.example` 按需修改，再通过 systemd、Docker Compose、pm2 或 shell 注入。

| 变量 | 默认值 | 说明 |
|---|---|---|
| `PORT` | `3000` | 服务监听端口 |
| `DATABASE_DRIVER` | `sqlite` | `sqlite`（默认）或 `postgres`（设置 `DATABASE_URL` 时也会自动识别为 `postgres`） |
| `DATABASE_PATH` | `data/j3-scheduler.sqlite` | SQLite 数据文件路径（相对项目根目录或绝对路径） |
| `DATABASE_URL` | 空 | PostgreSQL 连接串，例如 `postgres://user:pass@127.0.0.1:5432/j3`（需先 `npm install pg`） |
| `ADMIN_USERNAME` | `admin` | 默认超级管理员用户名（仅在不存在时创建，不覆盖已改密码） |
| `ADMIN_PASSWORD` | `74480336` | 默认超级管理员初始密码；首次登录会强制修改 |
| `DEFAULT_RESET_PASSWORD` | `74480336` | 管理员在后台重置用户密码后的统一初始密码；下次登录强制修改 |
| `SESSION_TTL_DAYS` | `14` | 登录会话有效期（天） |
| `ALLOW_REGISTRATION` | `true` | 是否开放自助注册；设为 `false` 后只能由已有账号登录（管理员建号可先在开放时注册再关闭） |
| `POLL_INTERVAL_MS` | `30000` | 前端轮询间隔（毫秒），默认 30 秒，降低服务器资源消耗 |
| `VITE_POLL_INTERVAL_MS` | `30000` | 构建时注入前端的轮询间隔，需要与上面一致（改后重新 `npm run build`） |
| `COOKIE_SECURE` | `false` | 通过 HTTPS 访问时设为 `true`，会话 Cookie 增加 `Secure` 属性 |

> 安全提示：生产环境请在首次启动前通过环境变量覆盖 `ADMIN_PASSWORD` 与 `DEFAULT_RESET_PASSWORD`；若未覆盖，默认密码为 `74480336`，管理员首次登录必须改密。

---

## 3. 方式一：直接部署（SQLite，推荐小型群组）

### 3.1 安装与初始化

```bash
git clone https://github.com/chenshijiao26/j3-scheduler.git
cd j3-scheduler
npm ci
cp .env.example .env        # 按需修改端口、管理员密码等
npm run migrate             # 建表 + 创建默认管理员 + 空库导入 V1 数据 + 身份 / 账号角色映射（幂等）
npm run build               # 生成 dist/ 前端产物
node server.mjs             # 或 npm start（会再执行一次 build）
```

访问 `http://服务器IP:3000`，使用 `admin` 与初始密码登录，按提示修改密码。

> `server.mjs` 每次启动都会自动执行一遍幂等迁移（与 `npm run migrate` 等价），单独执行 `npm run migrate` 便于在升级前确认输出。

### 3.2 systemd 常驻

仓库提供示例单元文件 [`deploy/j3-scheduler.service`](../deploy/j3-scheduler.service)：

```bash
sudo useradd --system --home /opt/j3-scheduler --shell /usr/sbin/nologin j3scheduler
sudo mkdir -p /opt/j3-scheduler && sudo chown -R j3scheduler:j3scheduler /opt/j3-scheduler
# 把项目文件放到 /opt/j3-scheduler（或修改单元里的 WorkingDirectory）
sudo cp deploy/j3-scheduler.service /etc/systemd/system/
sudo tee /etc/j3-scheduler.env >/dev/null <<'EOF'
PORT=3000
DATABASE_PATH=/opt/j3-scheduler/data/j3-scheduler.sqlite
ADMIN_USERNAME=admin
ADMIN_PASSWORD=请替换为强密码
DEFAULT_RESET_PASSWORD=请替换为重置后的初始密码
COOKIE_SECURE=true
EOF
sudo chmod 600 /etc/j3-scheduler.env
sudo systemctl daemon-reload
sudo systemctl enable --now j3-scheduler
sudo systemctl status j3-scheduler
```

日志通过 `journalctl -u j3-scheduler -f` 查看。

### 3.3 备份与恢复（SQLite）

- 数据全部在 `DATABASE_PATH` 指向的单个文件中（WAL 模式会伴随 `-wal` / `-shm` 文件）。
- 在线备份推荐：`sqlite3 data/j3-scheduler.sqlite ".backup '/backup/j3-$(date +%F).sqlite'"`；
- 或先停服务再复制整个 `data/` 目录；
- 恢复：停止服务 → 用备份文件替换 `DATABASE_PATH`（并删除残留的 `-wal` / `-shm`）→ 启动服务，启动时会自动补齐缺失迁移。

---

## 4. 方式二：Docker / Docker Compose

仓库提供 `Dockerfile`（基于 `node:22-bookworm-slim`，安装依赖 → 构建前端 → 启动 `server.mjs`）与 `docker-compose.yml`：

```bash
cp .env.example .env        # 至少修改 ADMIN_PASSWORD / DEFAULT_RESET_PASSWORD
docker compose up -d --build
docker compose logs -f
```

- 数据持久化：命名卷 `j3-data` 挂载到容器 `/app/data`，对应 `DATABASE_PATH=/app/data/j3-scheduler.sqlite`；
- 备份：`docker compose exec j3-scheduler sh -c "cp /app/data/j3-scheduler.sqlite /app/data/backup-$(date +%F).sqlite"` 后从卷中取出，或直接备份卷；
- 对外暴露 HTTPS 时，把 `.env` 中 `COOKIE_SECURE=true` 并让反向代理转发到宿主机 `127.0.0.1:3000`（compose 内已映射 `3000:3000`，生产可改为 `127.0.0.1:3000:3000` 避免直接暴露公网）。

---

## 5. 方式三：Nginx 反向代理 + HTTPS（推荐生产）

参考 [`deploy/nginx.conf.example`](../deploy/nginx.conf.example)：

1. 申请证书（例如 certbot），把域名解析到服务器；
2. 复制并修改 `server_name`、证书路径；
3. `nginx -t && systemctl reload nginx`；
4. 在 `.env` 中设置 `COOKIE_SECURE=true` 并重启服务；
5. 登录后确认 Cookie 带 `Secure; HttpOnly; SameSite=Lax`。

说明：

- 站点使用同源 Cookie + `fetch(credentials: 'same-origin')`，反向代理不需要额外 CORS 配置；
- 如果后端监听在 3000 端口，代理 `proxy_pass http://127.0.0.1:3000;` 即可，无需重写路径；
- 建议对 `/api/auth/login` 等接口在网关层增加基础限速（例如 `limit_req`），防止暴力尝试密码；登录失败同样会写入审计日志。

---

## 6. 使用 PostgreSQL（可选）

默认 SQLite 已满足小型群组使用；需要 PostgreSQL 时：

```bash
npm install pg
export DATABASE_DRIVER=postgres
export DATABASE_URL=postgres://j3:strongpass@127.0.0.1:5432/j3
npm run migrate     # 按 001_initial.postgres.sql ~ 006_accounts_characters.postgres.sql 建表并初始化
npm run build
node server.mjs
```

说明：

- 迁移脚本提供 SQLite 与 PostgreSQL 两套等价 SQL（`server/db/migrations/*.sqlite.sql` / `*.postgres.sql`），按 `DATABASE_DRIVER` 选择；
- 业务 SQL 统一使用 `?` 占位符，`server/db/database.mjs` 在 PostgreSQL 下自动转换为 `$1..$n` 并把 `RETURNING` 结果映射为数组；
- `schema_migrations` 记录已执行的迁移版本，重复执行安全；
- SQLite → PostgreSQL 的数据迁移：由于两边表结构一致，可在 SQLite 端导出 CSV / JSON 后导入 PostgreSQL，或保持 SQLite 文件直接使用；V1 初始数据可直接放到 `server/db/seed-data.json`，在空的 PostgreSQL 库首次 `npm run migrate` 时自动导入；
- 备份：`pg_dump "$DATABASE_URL" > backup.sql`，恢复时建空库后 `psql "$DATABASE_URL" < backup.sql`。

---

## 7. 数据库迁移脚本说明

迁移入口：`server/db/migrate.mjs`（`npm run migrate`，`server.mjs` 启动时也会自动调用 `runMigrations()`）。

| 版本 | 文件 | 内容 |
|---|---|---|
| `001_initial` | `001_initial.{sqlite,postgres}.sql` | V1 业务表（`skills`、`teammates`、`teammate_skills`、`sessions`、`session_seats`）+ V2 账号表（`users`、`auth_sessions`、`audit_logs`） |
| `002_identities` | `002_identities.{sqlite,postgres}.sql` | `game_identities`、`identity_skills`；`sessions` 增加 `creator_user_id`、`creator_identity_id`；`session_seats` 增加 `identity_id`、`signed_up_by_user_id` |
| `003_team_modes` | `003_team_modes.{sqlite,postgres}.sql` | `sessions` 增加 `mode`、`team_size`、`admin_adjusted`、`admin_adjusted_by` 并回填历史场次；SQLite 重建 `session_seats` 把 `seat_index` 约束从 1~3 放宽到 1~25 |
| `004_audit_indexes` | `004_audit_indexes.{sqlite,postgres}.sql` | 审计日志按 `action`、`actor_id`、`(target_type, target_id)` 的查询索引 |
| `005_skill_catalog` | `005_skill_catalog.{sqlite,postgres}.sql` | `skills` 增加 `sect`（门派 / 流派）与 `role_tag`（定位：输出 / 奶 / T）及门派索引 |
| `006_accounts_characters` | `006_accounts_characters.{sqlite,postgres}.sql` | 新增 `jx3_accounts`（剑网三账号）与 `characters`（角色：昵称 · 区服 · 单个心法，含 `legacy_identity_id` / `legacy_skill_id` 映射列与唯一索引）；`session_seats` 增加 `character_id`、`sessions` 增加 `creator_character_id`；旧 `identity_id` / `creator_identity_id` 列保留只读 |

迁移后还会执行四个幂等的数据整理步骤：

1. `mapLegacyRosterToIdentities()`：把 V1 名册 `teammates` 映射为 `game_identities`（有同名账号归属该账号，否则由超级管理员代管），复制擅长心法到 `identity_skills`，回填历史场次与席位的身份引用；
2. `ensureSessionSeats()`：按 `sessions.team_size` 为每场补齐缺失的空席位行；
3. `syncSkillCatalog()`：按 `server/skillCatalog.mjs` 标准目录补全 19 门派 + 无相楼流派共 32 个心法——缺失的插入、历史门派别名规范化（凌雪阁 → 凌雪、北天药宗 → 药宗、万灵山庄 → 万灵）、旧名「山海源流」原地改名为「山海心诀」（保留 `id` 与全部历史引用）；只修复缺失或历史遗留字段，重复执行结果不变（输出 `新增=0 更新=0 改名=0`），不覆盖管理员编辑过的内容。
4. `migrateIdentitiesToCharacters()`：把旧 `game_identities + identity_skills` 映射为「默认剑网三账号 + 角色」——每个旧身份生成 1 个账号（`默认账号·<原身份名>`），每绑定 / 历史上阵 1 个心法生成 1 个角色（第 1 个沿用原身份名，其余 `<原身份名>·<心法名>`）；历史席位按「旧身份 + 旧心法」精确回填 `character_id`，场次 `creator_character_id` 优先取本场同身份角色；重复执行输出 `账号角色迁移(账号=0 角色=0 席位=0 创建角色=0)`，不覆盖已有排班。

### 升级现有 V2 数据库

```bash
# 1. 备份
cp data/j3-scheduler.sqlite data/j3-scheduler.sqlite.bak-$(date +%F)   # 或先停服务再复制 / pg_dump

# 2. 更新代码并安装依赖
git pull
npm ci

# 3. 执行迁移（自动只跑尚未执行的版本；幂等，可重复执行）
npm run migrate

# 4. 重新构建并重启服务
npm run build
sudo systemctl restart j3-scheduler     # 或 docker compose up -d --build
```

---

## 8. 从 V1（WorkBuddy 云服务版）迁移

1. **导出数据**：V1 的 5 张业务表导出文件已保存在 `server/db/seed-data.json`（`skills`、`teammates`、`teammate_skills`、`sessions`、`session_seats`；日期统一为 `YYYY-MM-DD`）。如果你是自行从云端导出，请保持同样的字段命名与主键，然后覆盖该文件。
2. **空库首次初始化**：在目标环境准备空数据库并执行 `npm run migrate` 或直接启动服务；检测到 `skills` / `teammates` 为空时会按原主键导入，保留席位与场次引用关系（PostgreSQL 下自动同步自增序列）。
3. **名册自动映射**：随后 `mapLegacyRosterToIdentities()` 会把 V1 队友映射为游戏身份并回填历史场次 / 席位；历史席位使用过但未标注的心法会自动补入该身份的心法；接着 `migrateIdentitiesToCharacters()` 再把这些身份映射为「默认剑网三账号 + 角色」并回填 `character_id` / `creator_character_id`，旧排班完整保留、页面可正常显示。重复启动不会重复创建。旧身份名成为角色昵称，原区服若为空 / 不规范，用户需在「我的账号/角色」补全为具体区服名（例如 梦江南、唯我独尊、飞龙在天）。
4. **若目标库已有数据**：`seed-data.json` 导入会被跳过，不会覆盖现有数据；如需合并 V1 数据请手工导入对应表。
5. **不再需要的环境变量**：V1 的 WorkBuddy 云配置（`publishableKey`、`oauthRelayBaseUrl` 等）全部作废，V2 仅使用本文档第 2 节列出的变量。

---

## 9. 运维与排障

| 场景 | 处理方式 |
|---|---|
| 忘记管理员密码 | 在服务器上执行旧库重置：用 Node 脚本把 `users` 中目标用户 `password_hash` 改为 `ADMIN_PASSWORD` 的 bcrypt 哈希并把 `must_change_password` 置 1；或删除该用户记录后保留 `ADMIN_USERNAME` 重启（仅在无其他管理员时操作，先备份数据库） |
| 重置普通用户密码 | 管理员后台 → 用户管理 → 重置密码（重置为 `DEFAULT_RESET_PASSWORD`，立即失效其全部会话，下次登录强制改密） |
| 用户无法登录 | 检查后台是否被禁用；检查系统时间与 `COOKIE_SECURE` 是否与访问协议一致（HTTP 下设为 true 会导致 Cookie 无法保存）；查看审计日志「登录失败」记录 |
| 登录后接口 401 | 确认反向代理没有丢弃 `Set-Cookie`、Cookie 名 `j3_session` 未被改写、前后端同源访问 |
| 健康检查 | `GET /api/auth/me` 返回 `200 {"user":null}` 或已登录用户信息即服务正常（无需认证） |
| 查看服务日志 | systemd：`journalctl -u j3-scheduler -f`；Docker：`docker compose logs -f`；服务端错误统一输出到 stderr（5xx 会打印堆栈） |
| 时区 | `audit_logs.created_at` 等时间字段存 UTC ISO 字符串，前端按浏览器本地时区展示；按日期筛选审计日志时前端会把本地日期换算为 UTC 边界再请求 |
| 关闭自助注册 | 设置 `ALLOW_REGISTRATION=false` 后重启服务；现有账号不受影响 |

### 安全检查清单

- [ ] 已通过 HTTPS 访问并设置 `COOKIE_SECURE=true`；
- [ ] 已修改默认管理员密码与 `DEFAULT_RESET_PASSWORD`；
- [ ] 已按需设置 `ALLOW_REGISTRATION=false` 或限制注册范围；
- [ ] 数据库文件 / 数据库服务仅本机可访问，已配置定期备份；
- [ ] 已在反向代理层限制请求频率（尤其 `/api/auth/login`）；
- [ ] 已定期查看管理后台「审计日志」中的登录失败、角色变更与管理员调整记录。
