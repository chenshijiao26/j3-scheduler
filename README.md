# 剑三竞技场·群友接打日程（V2）

> 三人成队 · 群友实时协作 —— 面向剑三（剑网 3）竞技场固定队 / 群友小队的约战排班 Web App。

- **GitHub 仓库**：<https://github.com/chenshijiao26/j3-scheduler>
- **技术栈**：React 19 + TypeScript + Vite + Node.js 22（原生 HTTP）+ SQLite（默认）/ PostgreSQL（可选）；密码哈希 bcryptjs
- **当前进度**：**V2 阶段 1 已完成**（自建账号注册登录、登录墙、角色与管理员后台、默认管理员初始化、V1 数据迁移兼容、30 秒轮询）
- **V2 后续阶段**：阶段 2 多身份与同身份不可同队校验 → 阶段 3 多组队模式与动态人数 → 阶段 4 审计日志后台、回归测试与自托管文档完善
- **V1 历史**：V1 的三个阶段（WorkBuddy 云服务版本）已合并进 `main`，提交与 PR 记录见第十节；V2 已彻底移除 WorkBuddy 登录与云 SDK 依赖

---

## 一、项目简介与 V2 升级说明

群友打开同一个网址，登录后即可看到同一份约战安排：

- **登录墙**：未登录只显示登录 / 注册引导页，不请求、不渲染任何日程、名册、心法数据；后端所有业务 API 强制校验登录态，未登录返回 `401`；
- **顶部栏**：标题与副标题、账号与角色入口、4 个实时统计（场次 / 席位 / 队友 / 心法）、同步状态（30 秒轮询 + 聚焦刷新）；
- **周历条**：按「周日 ~ 周六」展示一周，有约战的日期下方显示小蓝点；
- **日程页**：按日期分组展示约战卡片、时间段、就位状态、三个席位（心法图标 + 队友昵称 + 心法名 + 就位绿点）、创建人与备注；创建人可编辑 / 复制 / 取消 / 恢复 / 锁定 / 删除自己创建的场次，其他登录用户可复制场次或报名空席位；
- **队友名册 / 心法图鉴**：卡片网格展示，支持增删改与档案查看、约战安排一键复制发群；
- **管理后台**（仅 `admin` / `super_admin` 可见）：用户列表与搜索、启用 / 禁用、删除、重置密码、角色设置（仅超管）、强制下线；身份 / 排班 / 心法 / 审计分区按阶段逐步开放。

**V2 相对 V1 的关键变化**

| 维度 | V1 | V2 阶段 1 |
|---|---|---|
| 账号体系 | WorkBuddy 一键登录 / 邮箱验证码（仅用于获得写入权限） | 自建用户名 + bcrypt 密码哈希 + 服务端会话 Cookie |
| 访问控制 | 匿名只读全部业务数据 | 严格登录墙，未登录看不到数据、API 返回 401 |
| 身份 | 浏览器本地自选昵称（可冒用） | 业务昵称暂时与登录用户名一致；阶段 2 扩展为「一个用户多个游戏身份」 |
| 数据存储 | WorkBuddy 云数据库（专有 SDK + RLS） | 标准关系表，SQLite 文件默认 / PostgreSQL 可选，环境变量配置 |
| 权限校验 | 前端 + 云 RLS（匿名只读、登录可写） | 服务端路由强校验登录态、创建人 / 报名者 / 锁定规则与管理员角色 |
| 同步频率 | 10 秒轮询（4 个并发请求） | 30 秒轮询（1 个 `/api/bootstrap` 请求）+ 聚焦刷新 |

---

## 二、本地启动与自托管部署

### 环境要求

- Node.js **>= 22.5**（默认 SQLite 驱动使用 Node 内置 `node:sqlite`；PostgreSQL 驱动依赖 `pg`）
- 无需额外安装数据库服务即可本地运行

### 本地开发

```bash
cd j3-scheduler
npm install

# 初始化数据库（建表、创建默认管理员、导入 V1 数据；幂等）
npm run migrate

# 终端 A：启动后端 API（默认 http://localhost:3000）
npm run dev:server

# 终端 B：启动 Vite 前端（默认 http://localhost:5173，/api 自动代理到 3000）
npm run dev

# 类型检查与构建
npm run typecheck
npm run build
```

### 生产 / 自托管启动

```bash
npm install
npm start            # 先 vite build，再 node server.mjs，监听 $PORT（默认 3000）
```

`server.mjs` 启动时自动执行幂等迁移：建表 → 创建默认超级管理员 → 若业务表为空则导入 V1 导出数据。单端口同时提供 API 与前端静态资源，可直接放在 Nginx / Caddy 反向代理后。

**自托管示例（systemd）**

```ini
[Service]
WorkingDirectory=/opt/j3-scheduler
Environment=NODE_ENV=production
Environment=PORT=3000
Environment=DATABASE_PATH=/var/lib/j3-scheduler/data.sqlite
Environment=ADMIN_USERNAME=admin
Environment=ADMIN_PASSWORD=请替换为强密码
Environment=COOKIE_SECURE=true
ExecStart=/usr/bin/node server.mjs
Restart=always
```

> 部署在 HTTPS 反向代理后请设置 `COOKIE_SECURE=true`；务必为 `DATABASE_PATH` 挂载持久化磁盘（或使用外部 PostgreSQL），否则 redeploy 会丢失数据。

### 环境变量

复制 `.env.example` 参考；本项目直接读取 `process.env`，可用 systemd / Docker / pm2 注入：

| 变量 | 默认值 | 说明 |
|---|---|---|
| `PORT` | `3000` | 服务监听端口（发布平台自动注入） |
| `DATABASE_DRIVER` | `sqlite` | `sqlite`（默认）或 `postgres` |
| `DATABASE_PATH` | `data/j3-scheduler.sqlite` | SQLite 文件路径 |
| `DATABASE_URL` | 空 | PostgreSQL 连接串，驱动为 `postgres` 时必填（选用时先 `npm install pg`，默认 SQLite 无需安装） |
| `ADMIN_USERNAME` | `admin` | 默认超级管理员用户名（不存在时才创建） |
| `ADMIN_PASSWORD` | `74480336` | 默认超级管理员初始密码，首次登录强制修改 |
| `DEFAULT_RESET_PASSWORD` | `74480336` | 管理员重置用户密码后的初始密码，用户下次登录强制修改 |
| `SESSION_TTL_DAYS` | `14` | 登录会话有效期（天） |
| `ALLOW_REGISTRATION` | `true` | 是否允许自助注册；设为 `false` 则仅管理员可建号 |
| `POLL_INTERVAL_MS` | `30000` | 前端轮询间隔（毫秒），默认 30 秒降低资源消耗 |
| `VITE_POLL_INTERVAL_MS` | `30000` | 构建时前端读取的轮询间隔 |
| `COOKIE_SECURE` | `false` | HTTPS 环境设为 `true`，Cookie 增加 `Secure` |

---

## 三、已实现功能清单

### V2 阶段 1（已完成）

| 模块 | 内容 |
|---|---|
| 登录墙 | 未登录只显示登录 / 注册引导页（功能介绍、使用说明、忘记密码说明），不请求任何业务数据；`?sharecode=` 等分享参数不能绕过登录，登录成功后留在原目标地址 |
| 注册与登录 | 用户名唯一（2~24 位中文 / 字母 / 数字 / `_` / `-`），密码 bcryptjs 哈希（cost 10）存储；默认角色 `user`；服务端会话表存 token 的 SHA-256 摘要，Cookie 为 HttpOnly + SameSite=Lax |
| 修改密码 / 退出 | 用户可修改自己的密码（校验原密码）；退出登录撤销当前会话；强制改密弹窗不可关闭 |
| 默认管理员 | 启动时创建 `super_admin`（用户名 / 密码可由环境变量配置），`must_change_password=1`，首次登录强制修改密码；已存在时不覆盖 |
| 管理员 · 用户管理 | 用户列表与搜索、启用 / 禁用、删除、重置密码为初始密码（并强制下线 + 要求改密）、设置 / 取消管理员（仅 `super_admin`）、强制下线 / 失效会话 |
| 安全边界 | 不能删除自己；不能删除或降级最后一个管理员；所有 `/api/admin/*` 后端强校验角色；禁用 / 重置密码 / 强制下线立刻撤销会话 |
| 服务端业务校验 | 所有 `/api/*` 业务接口强制登录（401）；创建人、报名者、锁定排班、时间冲突与重复上座规则在服务端二次校验，不能只靠前端隐藏 |
| 数据与轮询 | 一次 `/api/bootstrap` 返回全量业务数据；30 秒轮询（页面隐藏时暂停）+ 聚焦刷新 + 写后立即刷新 |
| V1 数据兼容 | `server/db/seed-data.json` 保存 V1 云数据库导出的现有队友、心法、擅长关联、场次与席位；空库初始化时自动导入，不丢历史排班 |

### V1 历史三阶段（功能保留，已迁移到自建后端）

- **第一阶段**：Vite/React 工程、数据模型、周历条、按日期分组的日程页、新建场次、多人同步。
- **第二阶段**：队友名册卡片与增删改、擅长心法多选、队友档案弹窗（统计与约战安排一键复制）、心法图鉴与新增 / 编辑。
- **第三阶段**：创建人权限（编辑 / 删除 / 取消 / 恢复 / 锁定）、复制场次、空席位报名与绑定心法、报名者调整 / 取消、同队友时间冲突校验、已取消场次保留展示。

### V2 后续阶段规划

- **阶段 2**：一个用户多个「游戏身份」、身份 ↔ 心法绑定、剑三同账号不同心法不能同队强校验、身份名册与管理后台身份治理。
- **阶段 3**：2 / 3 / 5 / 10 / 25 人组队模式与自定义实际人数、动态席位、紧凑网格、管理员排班 / 心法维护、V1 名册到默认身份映射脚本。
- **阶段 4**：审计日志管理后台、回归测试、自托管 / 迁移文档完善。

---

## 四、权限模型与账号体系

### 角色矩阵

| 能力 | 未登录 | `user` | `admin` | `super_admin` |
|---|---|---|---|---|
| 查看登录墙 | ✅ | — | — | — |
| 查看日程 / 名册 / 心法 / 发起约战 / 空位报名 | ❌ 401 | ✅ | ✅ | ✅ |
| 编辑 / 取消 / 删除 / 锁定自己创建的场次 | ❌ | ✅ | 仅自己创建（阶段 3 开放管理员强制调整） | 同左 |
| 进入管理后台 | ❌ | 不可见 / 403 | ✅ | ✅ |
| 用户列表 / 搜索 / 启停 / 删除 / 重置密码 / 强制下线 | ❌ | ❌ | ✅（不能删自己与最后一个管理员） | ✅ |
| 设置 / 取消管理员 | ❌ | ❌ | ❌ 403 | ✅ |

### 安全边界实现位置

- 认证守卫：`server/auth/session.mjs` → `requireAuth()`；未登录返回 `401`，并在前端触发 `onUnauthorized` 事件回到登录墙。
- 角色守卫：`server/auth/session.mjs` → `requireRole()`；管理接口在 `server/routes/adminRoutes.mjs` 逐条校验。
- 最后管理员保护：`countAdmins()` 统计所有 `admin` / `super_admin` 行，删除 / 禁用 / 降级会使数量归零时拒绝操作。
- 密码哈希：`server/auth/password.mjs`（bcryptjs，禁止明文）；重置密码同时置 `must_change_password = 1` 并 `revokeAllUserSessions()`。
- 业务规则：`server/routes/appRoutes.mjs` 与前端 `src/lib/sessionRules.ts` / `src/App.tsx` 双重校验。

> 说明：V2 阶段 1 为了让 V1 的历史排班与权限平滑过渡，业务昵称暂时等于登录用户名；阶段 2 会引入「一个用户多个游戏身份」并让席位绑定身份而非昵称，避免冒用他人身份。

---

## 五、目录结构

```text
j3-scheduler/
├─ index.html                     # 页面入口
├─ package.json                   # 依赖与脚本（dev / dev:server / migrate / typecheck / build / start）
├─ vite.config.ts                 # Vite 配置（0.0.0.0、放行反代域名、/api 代理）
├─ .env.example                   # 环境变量示例
├─ tsconfig.json                  # TypeScript 严格模式配置
├─ server.mjs                     # HTTP 服务入口：幂等迁移 + /api/* 路由 + 托管 dist/
├─ server/
│  ├─ config.mjs                  # 环境变量解析与默认值
│  ├─ http.mjs                    # HttpError / JSON 响应 / Cookie 构造
│  ├─ db/
│  │  ├─ database.mjs             # SQLite(node:sqlite) / PostgreSQL(pg) 统一适配与事务
│  │  ├─ migrate.mjs              # 迁移与初始化 CLI（建表 + 默认管理员 + V1 数据导入）
│  │  ├─ seed-data.json           # V1 云数据库导出数据
│  │  └─ migrations/
│  │     ├─ 001_initial.sqlite.sql
│  │     └─ 001_initial.postgres.sql
│  ├─ auth/
│  │  ├─ password.mjs             # bcryptjs 哈希与校验
│  │  └─ session.mjs              # 会话创建 / 校验 / 撤销 / requireAuth / requireRole
│  ├─ audit/auditLog.mjs          # 审计日志写入
│  └─ routes/
│     ├─ authRoutes.mjs           # 注册 / 登录 / 退出 / me / 改密
│     ├─ appRoutes.mjs            # 业务数据 API（bootstrap + 场次 / 席位 / 队友 / 心法）
│     └─ adminRoutes.mjs          # 管理员用户管理 API
└─ src/
   ├─ main.tsx                    # React 挂载入口
   ├─ App.tsx                     # 根组件：登录墙守卫 + 标签页编排 + 业务校验与刷新
   ├─ lib/
   │  ├─ apiClient.ts             # 统一 fetch 封装、ApiError、401 广播、轮询间隔
   │  ├─ clipboard.ts / colorPalette.ts / dateUtils.ts / displayUtils.ts
   │  ├─ rosterUtils.ts           # 队友档案与约战安排整理、复制文本拼接
   │  ├─ scheduleUtils.ts         # 场次 + 席位 + 队友 + 心法解析为展示模型
   │  └─ sessionRules.ts          # 创建人判断、时间冲突、报名者资格、锁定判断
   ├─ types/
   │  ├─ models.ts                # 前端业务模型 + AuthUser / AdminUser / UserRole
   │  └─ database.ts              # V1 云数据库表类型（仅作历史参考，V2 后端不再依赖）
   ├─ services/
   │  ├─ sessionService.ts        # 场次 / 席位 API 调用
   │  ├─ teammateService.ts       # 队友 API 调用
   │  ├─ skillService.ts          # 心法 API 调用
   │  └─ adminService.ts          # 管理后台 API 调用
   ├─ hooks/
   │  ├─ useAuthSession.ts        # 自建登录态：me / login / register / logout / changePassword
   │  └─ useScheduleData.ts       # 登录后 /api/bootstrap 加载 + 30 秒轮询 / 聚焦刷新
   ├─ components/
   │  ├─ common/Modal.tsx / ConfirmDialog.tsx
   │  ├─ layout/TopBar.tsx / TabNav.tsx / AccountMenu.tsx
   │  ├─ auth/ChangePasswordModal.tsx
   │  ├─ roster/TeammateCard.tsx / TeammateFormModal.tsx / TeammateProfileModal.tsx
   │  ├─ skills/SkillCard.tsx / SkillFormModal.tsx
   │  └─ schedule/WeekStrip.tsx / SessionCard.tsx / SeatCard.tsx / SessionFormModal.tsx / SeatSignupModal.tsx
   ├─ pages/
   │  ├─ LoginPage.tsx            # 登录墙（功能介绍、登录、注册、忘记密码说明）
   │  ├─ SchedulePage.tsx
   │  ├─ RosterPage.tsx
   │  ├─ SkillCatalogPage.tsx
   │  └─ AdminPage.tsx            # 管理后台（用户管理 + 后续分区占位）
   └─ styles/global.css           # 全局样式与响应式
```

### 核心文件职责

| 文件 | 职责 |
|---|---|
| `server.mjs` | 单端口 HTTP 服务：先跑幂等迁移，再把 `/api/*` 分发到各路由，其余路径托管 `dist/`，统一把 `HttpError` 转成 JSON 状态码 |
| `server/db/database.mjs` | 统一 `query(sql, params)` 与 `transaction(fn)`；业务 SQL 使用标准 `?` 占位符，Postgres 自动转 `$1..$n` |
| `server/db/migrate.mjs` | 幂等建表、按环境变量创建默认超级管理员、空库时导入 `seed-data.json` 保留 V1 数据；Postgres 下同步自增序列 |
| `server/auth/session.mjs` | 随机 token 明文放 HttpOnly Cookie，库里只存 SHA-256 摘要；`getAuthUser` / `requireAuth` / `requireRole` / `revokeAllUserSessions` |
| `server/routes/appRoutes.mjs` | 业务 API 与服务端业务规则：创建人 / 报名者 / 锁定校验、时间冲突、事务写入席位、1 次返回全量数据的 `/api/bootstrap` |
| `server/routes/adminRoutes.mjs` | 管理员用户管理，含角色边界、最后管理员保护、密码重置与会话失效、审计记录 |
| `src/lib/apiClient.ts` | 前端统一 API 客户端，收到 401 广播事件让 App 立即回到登录墙 |
| `src/hooks/useAuthSession.ts` | 登录态恢复（`/api/auth/me`）、登录 / 注册 / 退出 / 改密 |
| `src/hooks/useScheduleData.ts` | 登录后单次 `/api/bootstrap` 加载 + 30 秒轮询 / 聚焦刷新，未登录完全不请求业务数据 |
| `src/pages/LoginPage.tsx` | 登录墙：功能介绍与使用说明、登录表单、注册入口、忘记密码说明（联系管理员重置，默认密码 `74480336`，首次登录建议改密） |
| `src/pages/AdminPage.tsx` | 管理后台：用户搜索、启停、重置密码、角色设置、强制下线、删除及二次确认 |
| `src/App.tsx` | 未登录只渲染 `LoginPage`；登录后做标签页编排、强制改密、场次 / 席位协作校验、名册 / 心法弹窗流转与写后刷新 |

---

## 六、数据表结构与关系

共 8 张标准关系表；建表脚本见 `server/db/migrations/001_initial.sqlite.sql` 与 `001_initial.postgres.sql`。

### 账号与权限表（V2 新增）

| 表 | 字段 | 说明 |
|---|---|---|
| `users` | `id`, `username`(UNIQUE), `password_hash`, `role`(`user`/`admin`/`super_admin`), `is_active`, `must_change_password`, `created_at`, `updated_at`, `last_login_at` | 自建账号；密码为 bcrypt 哈希；`must_change_password` 控制首次登录 / 重置后强制改密 |
| `auth_sessions` | `id`, `token_hash`(UNIQUE), `user_id`→`users.id`(CASCADE), `created_at`, `expires_at`, `revoked_at`, `user_agent`, `ip` | 服务端会话；只存 SHA-256 摘要，支持强制下线 |
| `audit_logs` | `id`, `actor_id`, `actor_name`, `action`, `target_type`, `target_id`, `detail`, `created_at` | 关键操作审计（登录 / 注册 / 改密 / 重置密码 / 禁用 / 删除用户 / 角色变更 / 强制下线）；阶段 4 接入后台展示 |

### 业务表（承接 V1，字段兼容）

| 表 | 字段 | 说明 |
|---|---|---|
| `skills` | `id`, `name`(UNIQUE), `icon_text`, `color`, `category`, `description`, `created_at`, `updated_at` | 心法图鉴 |
| `teammates` | `id`, `nickname`(UNIQUE), `role_name`, `avatar_color`, `created_at`, `updated_at` | 队友名册（阶段 2 将改造为「游戏身份」） |
| `teammate_skills` | `teammate_id`→`teammates.id`(CASCADE), `skill_id`→`skills.id`(CASCADE) | 擅长心法，主键 `(teammate_id, skill_id)` |
| `sessions` | `id`, `play_date`, `start_time`, `end_time`, `note`, `creator_name`, `creator_teammate_id`→`teammates.id`(SET NULL), `status`(`active`/`cancelled`), `created_at`, `updated_at` | 场次；`creator_name` 为创建人昵称快照 |
| `session_seats` | `id`, `session_id`→`sessions.id`(CASCADE), `seat_index`(1~3), `teammate_id`→`teammates.id`(SET NULL), `skill_id`→`skills.id`(SET NULL), `is_locked`, `signed_up_by`, `created_at`, `updated_at` | 席位；`UNIQUE(session_id, seat_index)` |

### 表关系

```text
users 1 ──── N auth_sessions（会话，删除用户时级联）
users 1 ──── N audit_logs（操作人，账号删除后日志保留 actor_name 快照）
teammates 1 ──── N sessions（creator_teammate_id，创建人）
teammates 1 ──── N session_seats（teammate_id，席位队友）
skills    1 ──── N session_seats（skill_id，席位心法）
sessions  1 ──── 3 session_seats（session_id，队员一 / 二 / 三）
teammates N ──── N skills（通过 teammate_skills，擅长心法）
```

### 访问权限变化（V1 → V2）

V1 的云数据库 RLS 为「anon 只读 + authenticated 可写」，匿名可读取全部业务数据。V2 已完全移除该依赖：数据库仅由服务端进程访问，前端不再持有数据库连接；**所有业务 API 由 `requireAuth` 守卫，未登录一律 `401`**，角色与业务权限由服务端代码强校验。

---

## 七、V1 云数据库迁移与自托管说明

### 从 V1 云数据库迁移到 V2

1. V1 的 5 张表（队友、心法、擅长关联、场次、席位）已导出到 `server/db/seed-data.json`（`play_date` 归一为 `YYYY-MM-DD`）。
2. 首次启动 `npm run migrate` 或 `npm start` 时，若 `skills` / `teammates` 均为空，自动按原主键导入，保持外键引用一致；PostgreSQL 下自动把自增序列推到最大值。
3. 若目标库已有数据，导入会跳过，不覆盖现有内容。
4. 迁移到外部 PostgreSQL（可选）：先 `npm install pg`，再设置 `DATABASE_DRIVER=postgres` 与 `DATABASE_URL`，执行 `npm run migrate` 即按 `001_initial.postgres.sql` 建表并导入。

### 从 V1 仓库代码切换到 V2

- 依赖：`npm install` 会自动移除 `@tencent-ai/workbuddy-cloud-sdk`，安装 `bcryptjs` 与 `pg`。
- 环境变量：不再需要任何 WorkBuddy `publishableKey` / `oauthRelayBaseUrl`；仅需按第二节配置数据库与管理员变量。
- 前端：所有请求都指向同源 `/api/*`，开发时由 Vite 代理到 `server.mjs`；生产由 `server.mjs` 单端口提供。

### 自托管安全建议

- 设置 `COOKIE_SECURE=true` 并启用 HTTPS 反向代理；
- 通过 `ADMIN_USERNAME` / `ADMIN_PASSWORD` 在生产首次启动前设置强密码；
- 关闭不必要的自助注册（`ALLOW_REGISTRATION=false`）可按管理员建号流程发放账号（阶段 4 后台补建号入口）；
- 定期备份 `DATABASE_PATH`（SQLite 支持 WAL，建议 `sqlite3 .backup` 或停止进程后复制）或使用 PostgreSQL 定时备份。

---

## 八、页面与数据如何流转

```text
浏览器打开任意地址（含 ?sharecode=）
   │
   ├─ GET /api/auth/me
   │     ├─ 未登录 → 只渲染 LoginPage（登录 / 注册 / 忘记密码说明），不请求业务数据
   │     └─ 已登录 → 恢复用户与角色
   ▼
useScheduleData(enabled=true) → GET /api/bootstrap（一次取回 sessions+seats / teammates / teammateSkills / skills）
   │  30 秒轮询（页面隐藏时暂停）+ 聚焦刷新 + 写后 reload()
   ▼
resolveSessions() 把 id 换成对象，计算就位人数（已取消场次也解析，用于展示「已取消」卡片）
   │
   ├─ TopBar：统计数字（仅进行中）+ 同步状态 + 账号菜单（改密 / 管理后台 / 退出）
   ├─ TabNav：日程 / 名册 / 心法 + （管理员可见）管理后台
   ├─ SchedulePage → WeekStrip → 日期分组 → SessionCard → SeatCard
   ├─ RosterPage / SkillCatalogPage
   └─ AdminPage → GET /api/admin/users（后端校验角色）

写操作统一流程
   │
   ├─ 前端：SessionFormModal / SeatSignupModal / TeammateFormModal / SkillFormModal 校验
   ├─ services/*.ts → apiClient → /api/...（自动携带 HttpOnly Cookie）
   ├─ 服务端：requireAuth（401）→ 业务规则 / 角色校验（403 / 409）→ 事务写库
   ├─ 401 事件 → 回到登录墙；其他错误 → toast 中文提示
   └─ 成功 → toast → reload() 重新拉取 /api/bootstrap，全站同步
```

---

## 九、新增数据写到哪里

| 操作 | 写入的表 | 代码位置 |
|---|---|---|
| 注册 / 登录 / 退出 / 改密 | `users`、`auth_sessions`、`audit_logs` | `server/routes/authRoutes.mjs` |
| 管理员禁用 / 启停 / 角色 / 重置密码 / 强制下线 / 删除用户 | `users`、`auth_sessions`、`audit_logs` | `server/routes/adminRoutes.mjs` |
| 新建场次 | `sessions` + `session_seats` × 3（事务） | `server/routes/appRoutes.mjs` → `handleCreateSession()` |
| 编辑 / 删除 / 取消恢复 / 锁定场次 | `sessions`、`session_seats` | `handleUpdateSession()` / `handleDeleteSession()` / `handleSetSessionStatus()` / `handleSetSessionLock()` |
| 空位报名 / 调整心法 / 取消报名 | `session_seats` | `handleSignUpSeat()` / `handleUpdateSignupSkill()` / `handleCancelSignup()` |
| 新增 / 编辑 / 删除队友 | `teammates`、`teammate_skills`、`session_seats`（删队友先清席位） | `handleCreateTeammate()` / `handleUpdateTeammate()` / `handleDeleteTeammate()` |
| 新增 / 编辑心法 | `skills` | `handleCreateSkill()` / `handleUpdateSkill()` |
| 关键操作审计 | `audit_logs` | `server/audit/auditLog.mjs` |

---

## 十、Git 分支与 PR 对应关系

| 版本 / 阶段 | 分支 | PR | 主要内容 |
|---|---|---|---|
| V1 第一阶段 | `feature/stage-1-schedule` | → `main` [#1](https://github.com/chenshijiao26/j3-scheduler/pull/1) | 项目骨架、云数据库、日程页、新建场次、群友身份与同步 |
| V1 第二阶段 | `feature/stage-2-roster-skills` | → `main` [#2](https://github.com/chenshijiao26/j3-scheduler/pull/2) | 队友名册、心法图鉴、队友档案与安排复制 |
| V1 第三阶段 | `feature/stage-3-collaboration` | → `main` [#3](https://github.com/chenshijiao26/j3-scheduler/pull/3) | 创建人权限、场次协作、空席位报名、锁定排班 |
| **V2 阶段 1** | `feature/v2-stage1-auth-admin` | → `main` [#4](https://github.com/chenshijiao26/j3-scheduler/pull/4) | 自建账号登录墙、角色与管理员后台、标准数据库与迁移脚本、V1 数据兼容、30 秒轮询 |
| V2 阶段 1 部署适配 | `fix/v2-stage1-optional-pg` | → `main` [#5](https://github.com/chenshijiao26/j3-scheduler/pull/5) | PostgreSQL 驱动改为按需安装，适配单端口发布环境，已部署上线 |

提交信息采用 Conventional Commits 规范：

```text
# V1 历史提交
chore: 初始化仓库与 .gitignore 规则
chore: 配置 Vite/React 工程与 Node 静态服务
feat: 接入云数据库并建立数据模型与访问层
feat: 实现第一阶段日程页、群友身份与新建场次
feat: 补充队友与心法的数据访问层
feat: 实现队友名册、心法图鉴与队友档案
docs: 更新第二阶段 README 说明
docs: 在 README 中补充第二阶段 PR 链接
feat: 补充场次协作与席位报名的数据访问层和规则
feat: 实现创建人权限、场次协作与空席位报名
docs: 更新第三阶段 README 说明
docs: 在 README 中补充第三阶段 PR 链接

# V2 阶段 1（本分支）
feat: 建立自建后端、标准数据库迁移与认证服务
feat: 实现登录墙、注册登录改密与管理员后台
feat: 迁移前端服务层到自建 API 并降低轮询频率
docs: 更新 V2 阶段 1 README 与环境变量示例
docs: 在 README 中补充 V2 阶段 1 PR 链接
```

---

## 十一、已知限制与后续阶段

- **V2 阶段 1 的业务昵称**：暂时等于登录用户名，尚未支持「一个用户多个游戏身份」与剑三同账号不同心法不能同队校验（阶段 2 实现）。
- **仍为三人固定席位**：2 / 3 / 5 / 10 / 25 人组队模式与动态人数将在阶段 3 实现。
- **管理后台分区**：阶段 1 仅开放用户管理；身份管理、排班管理、心法图鉴维护、审计日志展示分别在阶段 2 / 3 / 4 开放（审计日志已落库）。
- **自助注册**：默认开启；自托管生产环境建议设 `ALLOW_REGISTRATION=false` 并按需发放账号（后台建号入口在阶段 4 补充）。
- **实时性**：采用 30 秒轮询 + 页面聚焦刷新 + 写后主动刷新，暂未接入 SSE / WebSocket；相比 V1 的 10 秒轮询大幅降低资源消耗。
- **已取消场次**：取消不删数据，淡色「已取消」卡片保留；统计数字、队友档案与心法出场统计只算进行中的场次。
- **心法暂无删除**：V2 阶段 3 将开放管理员维护心法并加入引用保护，避免误删导致历史席位心法丢失。
