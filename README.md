# 剑三竞技场·群友接打日程（V2.1）

> 多玩法开团 · 群友实时协作 —— 面向剑三（剑网 3）竞技场 / 副本 / 战场固定队与群友小队的约战排班 Web App。

- **GitHub 仓库**：<https://github.com/chenshijiao26/j3-scheduler>
- **技术栈**：React 19 + TypeScript + Vite + Node.js 22（原生 HTTP）+ SQLite（默认）/ PostgreSQL（可选）；密码哈希 bcryptjs
- **当前进度**：**V2.1 分两阶段交付中 —— 阶段 1（心法图鉴补全与规范化）已完成，阶段 2（用户 → 剑网三账号 → 角色 与互斥校验）待确认后实施**。V2 四个阶段已全部交付并上线（阶段 1：自建账号登录墙、角色与管理员后台、标准数据库迁移；阶段 2：多游戏身份、身份心法绑定、同一身份不可同队强校验、身份名册 / 我的身份、管理后台身份治理；阶段 3：2/3/5/10/25 人组队模式与动态席位、10/25 人紧凑网格、管理员排班强制调整与「管理员调整」标注、心法图鉴维护、V1 数据兼容；阶段 4：审计日志管理后台、API 回归测试、自托管与迁移文档）
- **自托管 / 迁移文档**：[`docs/SELF_HOSTING.md`](docs/SELF_HOSTING.md)（环境变量、SQLite / PostgreSQL、systemd / Docker / Nginx、备份恢复、升级迁移与排障）
- **V1 历史**：V1 的三个阶段（WorkBuddy 云服务版本）已合并进 `main`，提交与 PR 记录见第十节；V2 已彻底移除 WorkBuddy 登录与云 SDK 依赖

---

## 一、项目简介与 V2 升级说明

群友打开同一个网址，登录后即可看到同一份约战安排：

- **登录墙**：未登录只显示登录 / 注册引导页，不请求、不渲染任何日程、名册、心法数据；后端所有业务 API 强制校验登录态，未登录返回 `401`；
- **顶部栏**：标题与副标题、账号与角色入口、4 个实时统计（场次 / 席位 / 身份 / 心法）、同步状态（30 秒轮询 + 聚焦刷新）；
- **周历条**：按「周日 ~ 周六」展示一周，有约战的日期下方显示小蓝点；
- **日程页**：按日期分组展示约战卡片、组队模式与队伍人数、时间段、就位状态（如 `3/5 已就位`）、按实际人数动态生成的席位（队员一 … 队员N，心法图标 + 游戏身份昵称 + 心法名 + 就位绿点）、创建身份与备注；10 / 25 人场次使用紧凑网格避免卡片过长；创建人可编辑 / 复制 / 取消 / 恢复 / 锁定 / 删除自己创建的场次，管理员可强制调整任意场次并标注「管理员调整」；
- **组队模式**：22PVP模式（固定 2 人）、33PVP模式 / 扬刀大会（上限 3）、55PVP模式 / 绝境战场（上限 5）、10人周常副本（上限 10）、25人普通周常 / 25挑战周常（上限 25）；除 2 人模式外创建时可自定义实际队伍人数（2 ~ 上限），席位按实际人数动态生成；
- **身份名册 / 我的身份**：一个账号可拥有多个「游戏身份」（角色名、可选绑定剑三账号 / 区服角色、拥有的多个心法）；席位绑定「身份 + 该身份下的一个心法」；同一身份在同一场约战里只能出现一次（即使选不同心法也不行，对应剑三「同一账号不同心法不能同时组队」）；身份名册展示全站身份与所属账号，身份档案可查看排班并一键复制发群；
- **心法图鉴（V2.1 阶段 1）**：完整收录 19 个门派 + 1 个流派（无相楼）共 32 个心法（含唐门 2、明教 2、衍天 1、无相楼 1 等补齐项）；每个心法带「门派 / 流派」与「定位标签（输出 / 奶 / T）」；图鉴页按门派分组展示，支持按名称 / 门派 / 定位搜索与定位筛选；心法选择器（身份绑定、报名调整）同样按门派分组并支持搜索；新补全心法沿用圆形文字图标占位（1~2 字 + 配色），可在「编辑心法」中替换图标文字与颜色；管理员可在管理后台删除未被引用的心法（引用保护）；
- **管理后台**（仅 `admin` / `super_admin` 可见）：用户管理（列表 / 搜索 / 启停 / 删除 / 重置密码 / 角色设置 / 强制下线）、身份管理（查看 / 编辑 / 归档 / 删除任意用户的身份与心法绑定）、排班管理（查看全站场次，强制编辑 / 调整 / 取消 / 恢复 / 锁定 / 删除任意场次并标注「管理员调整」）、心法图鉴维护（新增 / 编辑 / 删除）、审计日志（按业务分类 / 关键词 / 日期范围筛选并分页查看操作人、动作、对象、时间与内容）。

**V2 相对 V1 的关键变化**

| 维度 | V1 | V2 阶段 1 |
|---|---|---|
| 账号体系 | WorkBuddy 一键登录 / 邮箱验证码（仅用于获得写入权限） | 自建用户名 + bcrypt 密码哈希 + 服务端会话 Cookie |
| 访问控制 | 匿名只读全部业务数据 | 严格登录墙，未登录看不到数据、API 返回 401 |
| 身份 | 浏览器本地自选昵称（可冒用） | 账号下可建多个「游戏身份」，身份只能本人管理；席位绑定身份 + 身份拥有的心法 |
| 数据存储 | WorkBuddy 云数据库（专有 SDK + RLS） | 标准关系表，SQLite 文件默认 / PostgreSQL 可选，环境变量配置 |
| 权限校验 | 前端 + 云 RLS（匿名只读、登录可写） | 服务端路由强校验登录态、创建人 / 报名者 / 锁定规则与管理员角色 |
| 同步频率 | 10 秒轮询（4 个并发请求） | 30 秒轮询（1 个 `/api/bootstrap` 请求）+ 聚焦刷新 |
| 组队规则 | 同一队友同一时间不能参加两场进行中的约战 | 同一身份同一时间不能参加两场；同一身份在同一场约战里也不能出现两次（换心法也不行） |
| 组队模式与席位 | 固定 3 人 3 席（队员一 / 二 / 三） | 8 种组队模式（2 / 3 / 5 / 10 / 25 人档），可自定义 2~上限人数，动态生成 2~25 个席位；10 / 25 人紧凑网格 |
| 管理员治理 | 无 | 用户管理 + 任意用户身份治理 + 全站排班强制调整（标注「管理员调整」）+ 心法图鉴维护（引用保护） |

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

# 类型检查、构建与后端回归测试
npm run typecheck
npm run build
npm run test:api     # 零外部依赖：自启临时 SQLite 与服务进程，跑完自动清理
```

### 生产 / 自托管启动

```bash
npm install
npm start            # 先 vite build，再 node server.mjs，监听 $PORT（默认 3000）
```

`server.mjs` 启动时自动执行幂等迁移：建表（001 ~ 005）→ 创建默认超级管理员 → 若业务表为空则导入 V1 导出数据 → 映射 V1 名册为游戏身份 → 按队伍人数补齐席位 → 按标准目录补全并规范 32 个心法（门派 / 定位标签，旧名原地改名保留引用）。单端口同时提供 API 与前端静态资源，可直接放在 Nginx / Caddy 反向代理后。

仓库同时提供 [`Dockerfile`](Dockerfile)、[`docker-compose.yml`](docker-compose.yml)、systemd 单元 [`deploy/j3-scheduler.service`](deploy/j3-scheduler.service)、Nginx HTTPS 示例 [`deploy/nginx.conf.example`](deploy/nginx.conf.example)；完整的自托管、PostgreSQL、备份恢复与升级迁移步骤见 [`docs/SELF_HOSTING.md`](docs/SELF_HOSTING.md)。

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

### V2 阶段 2（已完成）

| 模块 | 内容 |
|---|---|
| 多游戏身份 | 一个账号可创建多个身份：身份昵称 / 角色名（同账号不重名）、可选绑定剑三账号与区服角色（允许不绑定）、头像底色、拥有的心法（多选，至少 1 个） |
| 我的身份 | 新增「我的身份」标签页：只展示当前账号名下的身份，可新增 / 编辑 / 归档 / 取消归档 / 删除；没有身份时发起场次或报名会被引导先创建身份 |
| 身份名册 | 原「队友名册」改造为「身份名册」：卡片展示头像、身份昵称、所属账号、绑定角色 / 账号、心法标签、参与场次；点击打开「身份档案」（所属账号、绑定角色、心法、参与场次 / 已排席位统计、全部排班安排可复制）；本人身份可管理，他人身份只读 |
| 身份档案 | 统计与安排按身份维度计算（只统计进行中的场次）；可一键复制任意一条安排发群 |
| 席位绑定身份 + 心法 | 场次席位改为绑定 `identity_id + skill_id`（不再绑定用户账号）；心法只能从该身份拥有的心法里选；报名者本人可调整到该身份拥有的其他心法 |
| 同身份不可同队强校验 | 同一身份在同一场约战内只能出现一次，即使选不同心法也不行；新建 / 编辑 / 复制 / 报名 / 管理员调整都会在前后端双重校验；前端选择器把已被本队占用的身份置灰并提示「已在本队其他席位，同一身份不能重复上阵」 |
| 报名身份归属 | 普通用户报名只能选自己名下未归档的身份（后端校验 403）；创建人排班可选用其他用户身份，但同样遵守同身份不可同队与本人创建身份规则 |
| 创建身份记录 | 场次记录创建人账号（`creator_user_id`）与创建身份（`creator_identity_id`）；「由 XX 创建」显示创建身份昵称；只有创建账号可编辑 / 取消 / 删除 / 锁定 |
| 引用保护 | 身份被历史场次（席位或创建身份）引用时禁止直接删除，返回 409 并提示改用「归档」；归档后历史记录保留但不能被排班 / 报名；删除心法前同样检查身份心法与席位引用（管理员接口） |
| 管理后台 · 身份管理 | 查看全站身份（所属账号、绑定信息、心法、场次引用次数、状态），可编辑任意用户身份、归档 / 取消归档、删除未被引用身份（被引用时提示归档） |
| V1 名册映射 | 迁移脚本自动把 V1 `teammates` 逐条映射为游戏身份：有同名账号则归属该账号，否则由超级管理员代管；复制擅长心法；回填场次创建身份、席位 `identity_id` 与报名者账号 id；历史席位使用过但未标注的心法自动补入身份心法，旧排班保持可用 |
| 顶部统计 | 「队友」统计改为「身份」：全站游戏身份数量（含已归档，按身份名册统计）；场次 / 席位仍只统计进行中的场次 |

### V2 阶段 3（已完成）

| 模块 | 内容 |
|---|---|
| 组队模式 | 8 种玩法：`22PVP模式`（固定 2 人）、`33PVP模式`、`扬刀大会`（上限 3）、`55PVP模式`、`绝境战场`（上限 5）、`10人周常副本`（上限 10）、`25人普通周常`、`25挑战周常`（上限 25）；模式定义服务端 `server/teamModes.mjs` 与前端 `src/lib/teamModes.ts` 保持一致 |
| 自定义实际队伍人数 | 2 人模式固定 2 人；其余模式创建 / 编辑 / 复制时可自定义 2 ~ 上限人数；场次记录 `mode` 与 `team_size`，切换模式时默认按该玩法标准人数重置席位 |
| 动态席位 | 席位数量 = 实际队伍人数，动态生成 2~25 个席位（队员一 … 队员二十五）；就位状态按 `已就位人数/队伍人数` 显示（如 `3/5 已就位`、`1/25 已就位`）；编辑缩小人数会删除多余席位，扩大人数自动补齐空席位；复制 / 删除 / 报名 / 调整 / 取消 / 锁定全部按动态席位处理 |
| 10 / 25 人紧凑布局 | `session-card--compact` 紧凑网格：席位卡片缩小间距与图标，桌面端自动多列、移动端双列；场次表单席位超过 8 个时列表可滚动，避免卡片与弹窗过长 |
| 顶部统计适配 | 场次 = 进行中的场次数；席位 = 进行中场次已就位席位数（按动态人数累计）；身份 = 全站游戏身份数；心法 = 图鉴数量 |
| 管理员强制调整排班 | 管理员可编辑 / 调整、取消 / 恢复、锁定 / 解锁、删除任意用户创建的场次；管理员调整他人场次时保留原创建身份且不能更换创建人；普通用户仍不能修改他人场次（403） |
| 「管理员调整」标注 | 管理员（非创建人）对场次执行编辑 / 取消 / 恢复 / 锁定 / 解锁后，场次写入 `admin_adjusted = true` 与 `admin_adjusted_by`；卡片与后台排班表显示「管理员调整」徽标，创建人后续编辑不会清除该历史标记 |
| 管理后台 · 排班管理 | 新增排班管理分区：列出全站场次（含已取消），支持按创建人 / 日期 / 模式 / 备注搜索，展示模式、人数、就位情况、锁定与「管理员调整」标注，可直接调整 / 锁定 / 取消 / 恢复 / 删除 |
| 管理后台 · 心法图鉴维护 | 新增心法图鉴维护分区：列出全部心法及拥有身份数 / 约战出场次数，支持新增、编辑、删除；被身份绑定或历史席位引用的心法禁止删除（409 引用保护） |
| 管理员操作审计 | 管理员调整 / 取消 / 恢复 / 锁定 / 删除他人场次、新增 / 编辑 / 删除心法均写入 `audit_logs`（操作人、对象、时间、内容）；阶段 4 已在管理后台提供筛选与展示 |
| V1 / V2 数据兼容 | 迁移 `003_team_modes` 为历史场次默认补齐 `mode = '33PVP'`、`team_size = 3`（按已有席位数回填 2~25，否则回退 3）、`admin_adjusted = false`；SQLite 重建 `session_seats` 把 `seat_index` 检查约束从 1~3 放宽到 1~25 并保留原数据；`ensureSessionSeats()` 幂等补齐缺失席位行 |

### V2 阶段 4（已完成）

| 模块 | 内容 |
|---|---|
| 审计日志后台 | 管理后台「审计日志」分区：按业务分类（登录与账号 / 用户管理 / 身份管理 / 排班管理 / 心法维护）、关键词（操作人 / 对象 / 内容）、开始 / 结束日期筛选，分页展示时间、操作人、操作类型徽标、对象与内容；仅 `admin` / `super_admin` 可访问（普通用户 403 与未登录 401） |
| 审计范围补全 | 在原有登录 / 注册 / 改密 / 用户管理 / 管理员调整场次 / 心法维护基础上，新增：登录失败（记录尝试用户名与原因）、游戏身份增删改归档（含管理员治理）、创建人新建 / 编辑 / 删除 / 取消恢复 / 锁定场次；审计日志只追加，后台不提供修改或删除入口 |
| 查询索引迁移 | `004_audit_indexes` 为 `audit_logs` 增加 `action`、`actor_id`、`(target_type, target_id)` 索引，支持服务端筛选与分页 |
| 后端 API 回归测试 | 新增 `tests/api-regression.mjs`（`npm run test:api`）：自动挑选空闲端口、创建临时 SQLite 并启动 `server.mjs`，零外部依赖，覆盖 112 项断言（登录墙 401、账号与角色边界、多身份与同身份不可同队、多组队模式与动态席位、管理员强制调整、心法引用保护、审计日志筛选 / 分页 / 权限） |
| 自托管与迁移文档 | 新增 `docs/SELF_HOSTING.md`、`Dockerfile`、`docker-compose.yml`、`deploy/j3-scheduler.service`、`deploy/nginx.conf.example`：覆盖环境变量、SQLite / PostgreSQL、systemd / Docker / Nginx HTTPS、备份恢复、版本升级迁移、V1 云数据迁移与安全检查清单 |

### V1 历史三阶段（功能保留，已迁移到自建后端）

- **第一阶段**：Vite/React 工程、数据模型、周历条、按日期分组的日程页、新建场次、多人同步。
- **第二阶段**：队友名册卡片与增删改、擅长心法多选、队友档案弹窗（统计与约战安排一键复制）、心法图鉴与新增 / 编辑。
- **第三阶段**：创建人权限（编辑 / 删除 / 取消 / 恢复 / 锁定）、复制场次、空席位报名与绑定心法、报名者调整 / 取消、同队友时间冲突校验、已取消场次保留展示。

### V2.1 阶段 1（已完成）：心法图鉴补全与规范化

| 模块 | 内容 |
|---|---|
| 32 个标准心法目录 | 新增 `server/skillCatalog.mjs` / `src/lib/skillCatalog.ts`：19 个门派（七秀、万花、少林、纯阳、天策、藏剑、五毒、唐门、丐帮、明教、苍云、长歌、霸刀、蓬莱、凌雪、衍天、药宗、刀宗、万灵）+ 1 个流派（无相楼），共 32 个心法；每个心法包含名称、门派、定位标签（输出 / 奶 / T）、图标文字占位、主色与说明；补齐唐门「惊羽诀 / 天罗诡道」、明教「焚影圣诀 / 明尊琉璃体」、衍天「太玄经」、无相楼「幽罗引」6 个缺失心法，其余 26 个沿用原 id 与图标配色 |
| 门派与定位字段 | 迁移 `005_skill_catalog` 为 `skills` 表新增 `sect`（门派 / 流派）与 `role_tag`（`输出` / `奶` / `T`）并建索引；旧 `category` 列保留并同步写入门派名，兼容历史查询；统计：输出 23、奶 5、T 4 |
| 幂等补全迁移 | `syncSkillCatalog()` 随启动 / `npm run migrate` 自动执行：缺失心法按标准目录插入；旧门派名（凌雪阁→凌雪、北天药宗→药宗、万灵山庄→万灵）规范化；旧心法「山海源流」原地改名为「山海心诀」并保留 `id = 24` 与全部席位 / 身份引用；只修复缺失或历史遗留字段，不覆盖管理员之后主动编辑的内容；重复执行输出 `新增=0 更新=0 改名=0` |
| 心法图鉴页 | 按 20 个门派 / 流派分组展示（无相楼带「流派」标记），每个分组头部显示门派、心法数与定位统计；心法卡片展示图标、名称、门派、定位标签（输出 / 奶 / T）、说明与拥有 / 出场统计；顶部支持关键词搜索（名称 / 门派 / 定位 / 说明）与「全部 / 输出 / 奶 / T」筛选，空结果提供清空筛选 |
| 心法选择器 | 新增 `SkillPicker` 组件：按门派分组、支持搜索、显示定位标签；用于身份表单（多选）与座位报名 / 调整心法弹窗（单选）；场次席位心法下拉也按门派 `<optgroup>` 分组 |
| 心法表单与管理后台 | 新增 / 编辑心法必选「所属门派 / 流派」（标准 20 个 + 已有自定义门派）与「定位标签（输出 / 奶 / T）」；服务端校验必填、定位合法与重名（409）；管理后台心法表新增「定位」列 |
| 测试与文档 | `tests/api-regression.mjs` 更新为 123 项断言：32 心法 / 20 门派 / 定位统计 / 山海心诀改名与引用保护 / 新字段校验 / 重复迁移幂等；同步更新 README 与 `docs/SELF_HOSTING.md` 迁移说明（001~005） |

### V2 后续规划（可选增强）

- V2.1 阶段 2：数据层级改为「用户 → 剑网三账号 → 角色」，同账号同队互斥与同时间段跨场次互斥、角色选择器按用户 → 账号 → 角色分组搜索、名册 / 档案与删除保护随角色模型调整（待阶段 1 确认后实施）；
- 其他可选增强方向：SSE / WebSocket 实时推送替代轮询、管理员后台建号入口、审计日志导出与保留策略。

---

## 四、权限模型与账号体系

### 角色矩阵

| 能力 | 未登录 | `user` | `admin` | `super_admin` |
|---|---|---|---|---|
| 查看登录墙 | ✅ | — | — | — |
| 查看日程 / 身份名册 / 心法 / 发起约战 / 空位报名 | ❌ 401 | ✅ | ✅ | ✅ |
| 创建 / 编辑 / 归档 / 删除自己的游戏身份 | ❌ | ✅ | ✅ | ✅ |
| 使用他人身份报名 / 编辑他人身份 | ❌ | ❌ 403 | 编辑 / 归档 / 删除任意身份（管理员治理）；报名仍只能用自己身份 | 同左 |
| 编辑 / 取消 / 删除 / 锁定自己创建的场次 | ❌ | ✅ | ✅ 任意场次；调整他人场次保留原创建身份并标注「管理员调整」 | 同左 |
| 进入管理后台 | ❌ | 不可见 / 403 | ✅ | ✅ |
| 用户列表 / 搜索 / 启停 / 删除 / 重置密码 / 强制下线 | ❌ | ❌ | ✅（不能删自己与最后一个管理员） | ✅ |
| 身份管理（全站身份查看 / 编辑 / 归档 / 删除） | ❌ | ❌ | ✅ | ✅ |
| 排班管理（查看全站场次并编辑 / 调整 / 取消 / 恢复 / 锁定 / 删除任意场次） | ❌ | ❌ 403 | ✅（非自己创建的场次标注「管理员调整」并写审计） | ✅ |
| 心法图鉴维护（新增 / 编辑 / 删除心法） | ❌ | 新增 / 编辑（沿用 V1 能力）；❌ 删除 403 | ✅（删除受引用保护） | ✅ |
| 审计日志查询（筛选 / 分页查看全站关键操作记录） | ❌ 401 | ❌ 403 | ✅ | ✅ |
| 设置 / 取消管理员 | ❌ | ❌ | ❌ 403 | ✅ |

### 安全边界实现位置

- 认证守卫：`server/auth/session.mjs` → `requireAuth()`；未登录返回 `401`，并在前端触发 `onUnauthorized` 事件回到登录墙。
- 角色守卫：`server/auth/session.mjs` → `requireRole()`；管理接口在 `server/routes/adminRoutes.mjs`、`server/routes/appRoutes.mjs`（管理员删心法）与 `server/routes/auditRoutes.mjs`（审计日志查询）逐条校验。
- 最后管理员保护：`countAdmins()` 统计所有 `admin` / `super_admin` 行，删除 / 禁用 / 降级会使数量归零时拒绝操作。
- 密码哈希：`server/auth/password.mjs`（bcryptjs，禁止明文）；重置密码同时置 `must_change_password = 1` 并 `revokeAllUserSessions()`。
- 业务规则：`server/routes/appRoutes.mjs` 与前端 `src/lib/sessionRules.ts` / `src/App.tsx` 双重校验。
- 回归测试：`tests/api-regression.mjs` 覆盖上述全部角色边界与安全边界断言，修改权限逻辑后可执行 `npm run test:api` 一次性回归。

### 游戏身份与同身份规则（阶段 2）

- **归属**：`game_identities.user_id` 指向所属账号；只能由本人新增 / 编辑 / 归档 / 删除，管理员可通过同一组接口治理任意身份（后端 `assertIdentityOwnerOrAdmin`）。
- **身份 → 心法**：`identity_skills` 保存身份拥有的心法；席位保存 `identity_id + skill_id`，服务端 `assertIdentityOwnsSkill` 校验心法必须属于该身份。
- **同身份不可同队（核心）**：服务端在新建 / 编辑场次与空位报名时检查同一场次内 `identity_id` 是否重复，重复直接 `409`，提示「同一身份不能在同一场约战中出现多次（同一账号下不同心法也不能同时组队）」；前端 `SessionFormModal` 与 `SeatSignupModal` 把已占用的身份置灰并显示原因。
- **报名身份归属**：报名接口校验 `identity.user_id === 当前账号`，普通用户不能使用、编辑或冒用他人身份报名；创建人排班可以选用其他用户身份（同样受同身份规则约束）。
- **创建身份记录**：`sessions.creator_user_id` 决定编辑 / 取消 / 删除 / 锁定权限；`creator_identity_id` 记录创建身份并显示在「由 XX 创建」。
- **引用保护**：身份被 `session_seats.identity_id` 或 `sessions.creator_identity_id` 引用时禁止删除并提示归档；归档身份不可用于新建 / 编辑 / 报名，历史记录照常展示。

### 组队模式、动态人数与管理员调整（阶段 3）

- **模式目录**：`22PVP`（固定 2 人）、`33PVP` / `YANGDAO`（上限 3）、`55PVP` / `JUEJING`（上限 5）、`DUNGEON10`（上限 10）、`RAID25_NORMAL` / `RAID25_CHALLENGE`（上限 25）；服务端 `findTeamMode()` / `clampTeamSize()` 校验模式存在性与人数区间，2 人模式强制为 2 人。
- **动态席位**：`sessions.team_size` 决定席位数量，新建 / 编辑事务按 1..N 写入或更新 `session_seats`；编辑缩小人数时删除 `seat_index > team_size` 的多余席位；席位中文名统一由 `getSeatLabel()` 生成（队员一 … 队员二十五）。
- **管理员强制调整**：`handleUpdateSession` / `handleDeleteSession` / `handleSetSessionStatus` / `handleSetSessionLock` 通过 `assertCreatorOrAdmin()` 允许 `admin` / `super_admin` 操作任意场次；非创建人的管理员操作写入 `admin_adjusted = 1`、`admin_adjusted_by = 管理员用户名` 并记录审计日志。管理员调整他人场次时必须保留原创建身份（`creator_identity_id` 不能更换），创建身份归属校验为「本人的身份，或管理员保留原创建身份」。
- **普通用户边界**：普通用户修改 / 取消 / 锁定 / 删除他人场次一律 `403`；前端按钮按「创建人或管理员」显示，`App.tsx` 与 `sessionRules.canManageSession()` 在点击时再次校验。
- **心法维护**：新增 / 编辑心法沿用 `POST /api/skills` 与 `PUT /api/skills/:id`（记录审计）；删除心法走 `DELETE /api/admin/skills/:id`，仅管理员可调用，被 `identity_skills` 或 `session_seats` 引用时返回 `409`。
- **同身份不可同队**：阶段 3 新建 / 编辑 / 复制 / 报名 / 管理员调整全部沿用同一套同场身份唯一校验；25 人场次中同一身份重复上阵（即使换心法）同样返回 `409`。

### 审计日志（阶段 4）

- **记录时机**：登录成功 / 失败、退出、注册、改密；用户管理（启用、禁用、删除、重置密码、强制下线、角色变更）；身份管理（创建、编辑、删除、归档 / 取消归档，含管理员治理他人身份）；场次（创建、编辑、删除、取消 / 恢复、锁定 / 解锁，含管理员强制调整他人场次）；心法（新增、编辑、删除）。
- **字段**：`actor_id`（未登录的登录失败为 `NULL`）、`actor_name`（操作人用户名或尝试登录的用户名）、`action`（动作代码）、`target_type` / `target_id`（对象类型与主键）、`detail`（中文说明）、`created_at`（UTC ISO 时间）。
- **查询接口**：`GET /api/admin/audit-logs`，仅 `admin` / `super_admin`；支持 `group`（auth / user / identity / session / skill）、`action`、`keyword`、`from` / `to`（ISO 时间，前端把本地日期换算为 UTC 边界）、`limit`（默认 20，最大 100）、`offset`，返回 `{ logs, total, limit, offset }`。
- **只读边界**：管理后台只提供筛选、分页与查看，不提供修改或删除审计日志的接口；修改某条业务数据不会改写历史日志。

---

## 五、目录结构

```text
j3-scheduler/
├─ index.html                     # 页面入口
├─ package.json                   # 依赖与脚本（dev / dev:server / migrate / typecheck / build / start / test:api）
├─ vite.config.ts                 # Vite 配置（0.0.0.0、放行反代域名、/api 代理）
├─ .env.example                   # 环境变量示例
├─ tsconfig.json                  # TypeScript 严格模式配置
├─ Dockerfile / docker-compose.yml / .dockerignore  # 自托管容器镜像（Node 22 + SQLite 数据卷）
├─ deploy/
│  ├─ j3-scheduler.service        # systemd 常驻单元示例
│  └─ nginx.conf.example          # Nginx HTTPS 反向代理示例
├─ docs/
│  └─ SELF_HOSTING.md             # 自托管、PostgreSQL、备份恢复、升级 / V1 迁移与排障指南
├─ tests/
│  └─ api-regression.mjs          # 后端 API 回归测试（自启临时 SQLite 与临时端口，零外部依赖，123 项断言）
├─ server.mjs                     # HTTP 服务入口：幂等迁移 + /api/* 路由 + 托管 dist/
├─ server/
│  ├─ config.mjs                  # 环境变量解析与默认值
│  ├─ http.mjs                    # HttpError / JSON 响应 / Cookie 构造
│  ├─ teamModes.mjs               # 组队模式目录（8 种玩法 / 人数上限 / 固定人数）与席位中文名
│  ├─ skillCatalog.mjs            # 心法标准目录（19 门派 + 无相楼流派、32 心法、定位标签、旧名别名）
│  ├─ db/
│  │  ├─ database.mjs             # SQLite(node:sqlite) / PostgreSQL(pg) 统一适配与事务
│  │  ├─ migrate.mjs              # 迁移与初始化 CLI（schema_migrations 跟踪 001~005 + 默认管理员 + V1 数据导入 + 名册映射身份 + 补齐席位 + 心法目录幂等补全）
│  │  ├─ seed-data.json           # V1 云数据库导出数据
│  │  └─ migrations/
│  │     ├─ 001_initial.sqlite.sql / 001_initial.postgres.sql
│  │     ├─ 002_identities.sqlite.sql / 002_identities.postgres.sql
│  │     ├─ 003_team_modes.sqlite.sql / 003_team_modes.postgres.sql
│  │     ├─ 004_audit_indexes.sqlite.sql / 004_audit_indexes.postgres.sql
│  │     └─ 005_skill_catalog.sqlite.sql / 005_skill_catalog.postgres.sql
│  ├─ auth/
│  │  ├─ password.mjs             # bcryptjs 哈希与校验
│  │  └─ session.mjs              # 会话创建 / 校验 / 撤销 / requireAuth / requireRole
│  ├─ audit/auditLog.mjs          # 审计日志写入（操作人 / 动作 / 对象 / 内容 / 时间）
│  └─ routes/
│     ├─ authRoutes.mjs           # 注册 / 登录 / 退出 / me / 改密（含登录失败审计）
│     ├─ appRoutes.mjs            # 业务数据 API（bootstrap + 身份 / 场次 / 席位 / 心法 + 服务端业务规则）
│     ├─ adminRoutes.mjs          # 管理员用户管理 API
│     └─ auditRoutes.mjs          # 审计日志查询 API（分类 / 关键词 / 时间范围筛选 + 分页 + 动作分组）
└─ src/
   ├─ main.tsx                    # React 挂载入口
   ├─ App.tsx                     # 根组件：登录墙守卫 + 标签页编排 + 业务校验与刷新
   ├─ lib/
   │  ├─ apiClient.ts             # 统一 fetch 封装、ApiError、401 广播、轮询间隔
   │  ├─ clipboard.ts / colorPalette.ts / dateUtils.ts / displayUtils.ts
   │  ├─ rosterUtils.ts           # 身份档案与约战安排整理、复制文本拼接（含组队模式与人数）
   │  ├─ scheduleUtils.ts         # 场次 + 动态席位（2~25）+ 身份 + 心法解析为展示模型；10/25 人紧凑判断
   │  ├─ sessionRules.ts          # 创建人 / 管理员判断、同身份冲突查找、报名者资格、锁定判断
   │  ├─ teamModes.ts             # 组队模式目录（与服务端一致）、人数收敛、模式分组
   │  └─ skillCatalog.ts          # 心法门派顺序、定位标签、分组 / 搜索 / 筛选 / 统计工具
   ├─ types/
   │  ├─ models.ts                # 前端业务模型 + AuthUser / AdminUser / UserRole
   │  └─ database.ts              # V1 云数据库表类型（仅作历史参考，V2 后端不再依赖）
   ├─ services/
   │  ├─ sessionService.ts        # 场次 / 席位 API 调用
   │  ├─ identityService.ts       # 游戏身份 API 调用（新增 / 编辑 / 归档 / 删除）
   │  ├─ skillService.ts          # 心法 API 调用
   │  └─ adminService.ts          # 管理后台 API 调用
   ├─ hooks/
   │  ├─ useAuthSession.ts        # 自建登录态：me / login / register / logout / changePassword
   │  └─ useScheduleData.ts       # 登录后 /api/bootstrap 加载 + 30 秒轮询 / 聚焦刷新
   ├─ components/
   │  ├─ common/Modal.tsx / ConfirmDialog.tsx
   │  ├─ layout/TopBar.tsx / TabNav.tsx / AccountMenu.tsx
   │  ├─ auth/ChangePasswordModal.tsx
   │  ├─ admin/AuditLogPanel.tsx   # 审计日志面板（分类 / 关键词 / 日期筛选、分页、操作类型徽标）
   │  ├─ roster/IdentityCard.tsx / IdentityFormModal.tsx / IdentityProfileModal.tsx
   │  ├─ skills/SkillCard.tsx / SkillFormModal.tsx / SkillPicker.tsx
   │  └─ schedule/WeekStrip.tsx / SessionCard.tsx / SeatCard.tsx / SessionFormModal.tsx / SeatSignupModal.tsx
   ├─ pages/
   │  ├─ LoginPage.tsx            # 登录墙（功能介绍、登录、注册、忘记密码说明）
   │  ├─ SchedulePage.tsx
   │  ├─ RosterPage.tsx           # 身份名册（全站身份 + 所属账号 + 档案入口）
   │  ├─ MyIdentitiesPage.tsx     # 我的身份（仅当前账号名下身份，可新增 / 编辑 / 归档 / 删除）
   │  ├─ SkillCatalogPage.tsx      # 心法图鉴（按门派分组 + 搜索 + 定位筛选 + 定位标签）
   │  └─ AdminPage.tsx            # 管理后台（用户管理 / 身份管理 / 排班管理 / 心法图鉴维护 / 审计日志）
   └─ styles/global.css           # 全局样式与响应式
```

### 核心文件职责

| 文件 | 职责 |
|---|---|
| `server.mjs` | 单端口 HTTP 服务：先跑幂等迁移，再把 `/api/*` 分发到各路由，其余路径托管 `dist/`，统一把 `HttpError` 转成 JSON 状态码 |
| `server/db/database.mjs` | 统一 `query(sql, params)` 与 `transaction(fn)`；业务 SQL 使用标准 `?` 占位符，Postgres 自动转 `$1..$n` |
| `server/db/migrate.mjs` | 用 `schema_migrations` 跟踪并执行 001 ~ 005 迁移；创建默认超级管理员；空库导入 `seed-data.json`；把 V1 名册映射为默认游戏身份并回填场次 / 席位引用；`ensureSessionSeats()` 幂等补齐与 `team_size` 匹配的席位行；`syncSkillCatalog()` 幂等补全 32 个标准心法、门派与定位标签（Postgres 同步自增序列） |
| `server/teamModes.mjs` | 组队模式权威目录（8 种玩法、人数上限、是否固定人数）、`findTeamMode` / `clampTeamSize` / `getSeatLabel` |
| `server/skillCatalog.mjs` | 心法权威目录：20 个门派 / 流派顺序、定位标签合法值、32 个标准心法（名称 / 门派 / 定位 / 图标占位 / 配色 / 说明 / 旧名别名），供迁移补全与接口校验复用；前端对应 `src/lib/skillCatalog.ts` |
| `server/auth/session.mjs` | 随机 token 明文放 HttpOnly Cookie，库里只存 SHA-256 摘要；`getAuthUser` / `requireAuth` / `requireRole` / `revokeAllUserSessions` |
| `server/routes/appRoutes.mjs` | 业务 API 与服务端业务规则：身份 CRUD / 归档 / 引用保护、组队模式与动态席位校验、创建人或管理员强制调整与「管理员调整」标注、创建人 / 报名者 / 锁定校验、同身份不可同队、身份心法归属、时间冲突、事务写入 / 缩减席位、`/api/bootstrap`、管理员删除心法（引用保护）与关键操作审计 |
| `server/routes/adminRoutes.mjs` | 管理员用户管理，含角色边界、最后管理员保护、密码重置与会话失效、审计记录 |
| `server/routes/auditRoutes.mjs` | 审计日志查询：`requireRole(admin, super_admin)`、业务分类（`AUDIT_ACTION_GROUPS`）/ 动作 / 关键词 / ISO 时间范围筛选、排序与分页、参数校验 |
| `tests/api-regression.mjs` | 后端 API 回归测试：自启临时 SQLite 与服务进程，覆盖登录墙、账号与角色边界、多身份 / 同身份规则、组队模式与动态席位、管理员强制调整、心法引用保护与审计日志查询（`npm run test:api`） |
| `docs/SELF_HOSTING.md`、`Dockerfile`、`docker-compose.yml`、`deploy/*` | 自托管部署、PostgreSQL 切换、备份恢复、版本升级 / V1 迁移、排障与安全检查清单 |
| `src/lib/teamModes.ts` | 前端组队模式目录与人数收敛（与服务端保持一致），供表单、卡片、复制文本复用 |
| `src/lib/apiClient.ts` | 前端统一 API 客户端，收到 401 广播事件让 App 立即回到登录墙 |
| `src/hooks/useAuthSession.ts` | 登录态恢复（`/api/auth/me`）、登录 / 注册 / 退出 / 改密 |
| `src/hooks/useScheduleData.ts` | 登录后单次 `/api/bootstrap` 加载 + 30 秒轮询 / 聚焦刷新，未登录完全不请求业务数据 |
| `src/pages/LoginPage.tsx` | 登录墙：功能介绍与使用说明、登录表单、注册入口、忘记密码说明（联系管理员重置，默认密码 `74480336`，首次登录建议改密） |
| `src/pages/AdminPage.tsx` | 管理后台：用户管理（搜索 / 启停 / 重置密码 / 角色 / 强制下线 / 删除）+ 身份管理 + 排班管理（全站场次搜索、调整 / 锁定 / 取消 / 恢复 / 删除、管理员调整标注）+ 心法图鉴维护（新增 / 编辑 / 删除）+ 审计日志（渲染 `AuditLogPanel`） |
| `src/components/admin/AuditLogPanel.tsx` | 审计日志面板：分类下拉、关键词查询、本地日期 → UTC ISO 边界换算、分页、动作中文标签与分类徽标、空态 / 错误 / 加载状态 |
| `src/lib/skillCatalog.ts` / `src/components/skills/SkillPicker.tsx` | 心法门派顺序 / 定位标签 / 分组搜索筛选工具；按门派分组、支持搜索的心法选择器（身份多选、报名单选共用） |
| `src/services/adminService.ts` | 管理后台 API 封装：用户管理、删除心法、`listAuditLogs()` 审计日志分页查询 |
| `src/pages/MyIdentitiesPage.tsx` / `RosterPage.tsx` | 我的身份（仅本人身份可管理）与身份名册（全站身份 + 所属账号，点击打开身份档案） |
| `src/components/schedule/SessionFormModal.tsx` / `SeatSignupModal.tsx` | 组队模式与自定义人数联动动态生成 2~25 个席位；创建身份与席位身份选择；已被本队占用身份置灰；心法只列出所选身份拥有的；同身份不可同队前置校验；管理员调整他人场次时锁定原创建身份 |
| `src/App.tsx` | 未登录只渲染 `LoginPage`；登录后做标签页编排、强制改密、身份 CRUD 与归档、场次 / 席位协作与管理员强制调整校验、心法维护与删除确认、弹窗流转与写后刷新 |

---

## 六、数据表结构与关系

共 10 张标准关系表；建表脚本见 `server/db/migrations/001_initial.*.sql` ~ `005_skill_catalog.*.sql`，由 `schema_migrations` 表记录已执行的迁移版本。

### 账号与权限表（V2 新增）

| 表 | 字段 | 说明 |
|---|---|---|
| `users` | `id`, `username`(UNIQUE), `password_hash`, `role`(`user`/`admin`/`super_admin`), `is_active`, `must_change_password`, `created_at`, `updated_at`, `last_login_at` | 自建账号；密码为 bcrypt 哈希；`must_change_password` 控制首次登录 / 重置后强制改密 |
| `auth_sessions` | `id`, `token_hash`(UNIQUE), `user_id`→`users.id`(CASCADE), `created_at`, `expires_at`, `revoked_at`, `user_agent`, `ip` | 服务端会话；只存 SHA-256 摘要，支持强制下线 |
| `audit_logs` | `id`, `actor_id`, `actor_name`, `action`, `target_type`, `target_id`, `detail`, `created_at` | 关键操作审计（登录 / 登录失败 / 注册 / 改密 / 重置密码 / 禁用启用 / 删除用户 / 角色变更 / 强制下线 / 身份增删改归档 / 场次新建修改删除取消恢复锁定与管理员调整 / 心法增删改）；阶段 4 起在管理后台提供筛选与分页展示；迁移 `004_audit_indexes` 增加 `action`、`actor_id`、`(target_type, target_id)` 索引 |

### 游戏身份表（V2 阶段 2 新增）

| 表 | 字段 | 说明 |
|---|---|---|
| `game_identities` | `id`, `user_id`→`users.id`(CASCADE), `nickname`, `game_account`, `server_name`, `avatar_color`, `is_archived`, `legacy_teammate_id`(UNIQUE), `created_at`, `updated_at` | 游戏身份；`UNIQUE(user_id, nickname)` 保证同一账号下身份不重名；`game_account` / `server_name` 选填（可不绑定）；`legacy_teammate_id` 记录 V1 名册映射来源；`is_archived` 归档标记（历史场次保留、不可再排班 / 报名） |
| `identity_skills` | `identity_id`→`game_identities.id`(CASCADE), `skill_id`→`skills.id`(CASCADE) | 身份拥有的心法（多选），主键 `(identity_id, skill_id)` |

### 业务表（承接 V1，字段兼容）

| 表 | 字段 | 说明 |
|---|---|---|
| `skills` | `id`, `name`(UNIQUE), `icon_text`, `color`, `category`（旧版门派字段，兼容保留）, `sect`（阶段 1 新：门派 / 流派）, `role_tag`（阶段 1 新：`输出` / `奶` / `T`）, `description`, `created_at`, `updated_at` | 心法图鉴；`005_skill_catalog` 新增 `sect` / `role_tag` 与 `idx_skills_sect` 索引；标准 32 个心法由 `syncSkillCatalog()` 幂等补全，历史 `category` 别名在迁移时规范为 `sect` |
| `teammates` / `teammate_skills` | V1 名册与擅长心法（字段保持不变） | 仅作历史归档与迁移来源；V2 阶段 2 起读写都走 `game_identities` / `identity_skills` |
| `sessions` | `id`, `play_date`, `start_time`, `end_time`, `note`, `creator_name`, `creator_teammate_id`(历史), `creator_user_id`→`users.id`(SET NULL), `creator_identity_id`→`game_identities.id`(SET NULL), `status`(`active`/`cancelled`), `mode`（阶段 3，组队模式 key，默认 `33PVP`）, `team_size`（阶段 3，实际队伍人数 2~25，默认 3）, `admin_adjusted`（阶段 3，管理员是否强制调整过）, `admin_adjusted_by`（阶段 3，调整的管理员用户名）, `created_at`, `updated_at` | 场次；`creator_name` 为创建身份昵称快照，`creator_user_id` 决定创建人权限，`creator_identity_id` 记录创建身份（管理员调整不能更换）；`admin_adjusted` 用于卡片与后台「管理员调整」标注 |
| `session_seats` | `id`, `session_id`→`sessions.id`(CASCADE), `seat_index`(1~25), `identity_id`→`game_identities.id`(SET NULL), `skill_id`→`skills.id`(SET NULL), `is_locked`, `signed_up_by`, `signed_up_by_user_id`→`users.id`(SET NULL), `teammate_id`(历史), `created_at`, `updated_at` | 席位；阶段 3 起 `seat_index` 检查约束由 `1~3` 放宽到 `1~25`（SQLite 迁移重建表保留数据），数量随 `sessions.team_size` 动态为 2~25 个；绑定「身份 + 身份拥有的心法」，`UNIQUE(session_id, seat_index)`；同场次 `identity_id` 不得重复（服务端校验） |

### 表关系

```text
users 1 ──── N auth_sessions（会话，删除用户时级联）
users 1 ──── N audit_logs（操作人，账号删除后日志保留 actor_name 快照）
users 1 ──── N game_identities（所属账号，一个账号多个游戏身份）
game_identities N ──── N skills（通过 identity_skills，身份拥有的心法）
users 1 ──── N sessions（creator_user_id，创建人账号）
game_identities 1 ──── N sessions（creator_identity_id，创建身份）
game_identities 1 ──── N session_seats（identity_id，席位上的身份）
skills 1 ──── N session_seats（skill_id，席位心法）
sessions 1 ──── 2~25 session_seats（session_id；数量由 sessions.mode / team_size 动态决定，队员一 … 队员N）
V1 历史：teammates / teammate_skills → 迁移映射到 game_identities / identity_skills
```

### 访问权限变化（V1 → V2）

V1 的云数据库 RLS 为「anon 只读 + authenticated 可写」，匿名可读取全部业务数据。V2 已完全移除该依赖：数据库仅由服务端进程访问，前端不再持有数据库连接；**所有业务 API 由 `requireAuth` 守卫，未登录一律 `401`**，角色与业务权限由服务端代码强校验。

---

## 七、V1 云数据库迁移与自托管说明

### 从 V1 云数据库迁移到 V2

1. V1 的 5 张表（队友、心法、擅长关联、场次、席位）已导出到 `server/db/seed-data.json`（`play_date` 归一为 `YYYY-MM-DD`）。
2. 首次启动 `npm run migrate` 或 `npm start` 时，若 `skills` / `teammates` 均为空，自动按原主键导入，保持外键引用一致；PostgreSQL 下自动把自增序列推到最大值。
3. 若目标库已有数据，导入会跳过，不覆盖现有内容。
4. 迁移到外部 PostgreSQL（可选）：先 `npm install pg`，再设置 `DATABASE_DRIVER=postgres` 与 `DATABASE_URL`，执行 `npm run migrate` 即按 `001_initial.postgres.sql` ~ `005_skill_catalog.postgres.sql` 建表并导入。
5. **V1 名册 → V2 游戏身份映射（阶段 2 自动执行，幂等）**：`mapLegacyRosterToIdentities()` 把每条 `teammates` 映射为一个游戏身份——若存在同名账号则归属该账号，否则由超级管理员代管；复制 `teammate_skills` 到 `identity_skills`；回填历史席位的 `identity_id`、场次的 `creator_identity_id` / `creator_user_id` 与 `signed_up_by_user_id`；历史席位用过但未标注的心法自动补入该身份心法，保证旧排班仍满足「身份拥有该心法」的新规则。重复启动不会重复创建身份。
6. **阶段 3 数据兼容（自动执行，幂等）**：
   - `003_team_modes` 为 `sessions` 增加 `mode` / `team_size` / `admin_adjusted` / `admin_adjusted_by`，历史场次默认 `33PVP`、`3` 人、未标注管理员调整；并按每场已有席位数（2~25）回填 `team_size`（异常时回退 3）。
   - SQLite 无法直接修改列检查约束，`003_team_modes.sqlite.sql` 会重建 `session_seats` 表把 `seat_index` 放宽到 `1~25`，同时保留 `002` 的 `identity_id` / `signed_up_by_user_id`、主键与全部已有数据；PostgreSQL 则直接替换检查约束。
   - `ensureSessionSeats()` 在每次启动迁移后检查所有场次，按 `team_size` 幂等补齐缺失的空席位行，保证历史数据也能按动态人数编辑与报名。
   - 旧版本场次（固定 3 人）无需额外操作，页面与接口都会按 `team_size = 3` 正常展示与编辑。
7. **阶段 4 数据兼容（自动执行，幂等）**：
   - `004_audit_indexes` 仅补充 `audit_logs` 的查询索引，不修改表结构、不迁移业务数据；已有审计记录照常保留并可在管理后台查询；
   - `001 ~ 003` 阶段写入的审计日志（登录、注册、用户管理、管理员调整场次、心法维护等）会直接出现在新的审计日志列表中。
8. **V2.1 阶段 1 心法目录补全（自动执行，幂等）**：
   - `005_skill_catalog` 为 `skills` 增加 `sect` / `role_tag` 列与门派索引（SQLite / PostgreSQL 等价）；
   - `syncSkillCatalog()` 按 `server/skillCatalog.mjs` 标准目录补全 32 个心法：已存在 26 个保留原 `id`、图标与配色，仅修正门派 / 定位 / 旧门派说明；缺失的唐门 2、明教 2、衍天 1、无相楼 1 自动新增；
   - 旧名「山海源流」原地改名为「山海心诀」（`id = 24` 不变），历史席位 / 身份心法绑定引用全部保留，不产生孤儿数据；
   - 旧门派别名（凌雪阁 → 凌雪、北天药宗 → 药宗、万灵山庄 → 万灵）同步规范到 `sect` 与 `category`；重复执行不会重复插入，也不会覆盖管理员后来编辑过的字段。

> 更完整的自托管步骤（systemd / Docker Compose / Nginx HTTPS / PostgreSQL / 备份恢复 / 升级流程 / 排障）见 [`docs/SELF_HOSTING.md`](docs/SELF_HOSTING.md)。

### 从 V1 仓库代码切换到 V2

- 依赖：`npm install` 会自动移除 `@tencent-ai/workbuddy-cloud-sdk`，安装 `bcryptjs`（PostgreSQL 驱动 `pg` 为可选，按需 `npm install pg`）。
- 环境变量：不再需要任何 WorkBuddy `publishableKey` / `oauthRelayBaseUrl`；仅需按第二节配置数据库与管理员变量。
- 前端：所有请求都指向同源 `/api/*`，开发时由 Vite 代理到 `server.mjs`；生产由 `server.mjs` 单端口提供。

### 自托管安全建议

- 设置 `COOKIE_SECURE=true` 并启用 HTTPS 反向代理（示例见 `deploy/nginx.conf.example`）；
- 通过 `ADMIN_USERNAME` / `ADMIN_PASSWORD` 在生产首次启动前设置强密码，并修改 `DEFAULT_RESET_PASSWORD`；
- 按需关闭自助注册（`ALLOW_REGISTRATION=false`）；需要发账号时可临时开启注册、建号后再关闭（后台建号入口列为可选增强）；
- 定期备份 `DATABASE_PATH`（SQLite 支持 WAL，建议 `sqlite3 .backup` 或停止进程后复制）或使用 PostgreSQL 定时备份（`pg_dump`）；
- 定期在管理后台查看「审计日志」，关注登录失败、角色变更与管理员调整记录；
- 详细检查清单见 [`docs/SELF_HOSTING.md`](docs/SELF_HOSTING.md) 第 9 节。

---

## 八、页面与数据如何流转

```text
浏览器打开任意地址（含 ?sharecode=）
   │
   ├─ GET /api/auth/me
   │     ├─ 未登录 → 只渲染 LoginPage（登录 / 注册 / 忘记密码说明），不请求业务数据
   │     └─ 已登录 → 恢复用户与角色
   ▼
useScheduleData(enabled=true) → GET /api/bootstrap（一次取回 sessions+seats / identities / identitySkills / skills）
   │  30 秒轮询（页面隐藏时暂停）+ 聚焦刷新 + 写后 reload()
   ▼
resolveSessions() 把 id 换成对象，按 mode / team_size 动态生成 2~25 个席位并计算就位人数
   │（10 / 25 人场次带 session-card--compact，使用紧凑网格；已取消场次也解析，用于展示「已取消」卡片）
   │
   ├─ TopBar：统计数字（场次 / 席位 / 身份 / 心法，席位按动态人数累计已就位）+ 同步状态 + 账号菜单（改密 / 管理后台 / 退出）
   ├─ TabNav：日程 / 身份名册 / 我的身份 / 心法图鉴 + （管理员可见）管理后台
   ├─ SchedulePage → WeekStrip → 日期分组 → SessionCard（模式 / 人数 / 已就位 / 管理员调整标注）→ SeatCard（身份 + 心法）
   ├─ RosterPage（全站身份）/ MyIdentitiesPage（自己的身份）/ SkillCatalogPage
   ├─ 身份档案 IdentityProfileModal（所属账号、绑定角色、心法、排班安排可复制）
   └─ AdminPage
         ├─ 用户管理（GET/PATCH/DELETE /api/admin/users）
         ├─ 身份管理（PUT /archive / DELETE /api/identities）
         ├─ 排班管理（调整 → SessionFormModal，锁定 / 取消 / 恢复 / 删除复用 App 回调）
         ├─ 心法图鉴维护（新增 / 编辑 → SkillFormModal，删除 → DELETE /api/admin/skills/:id）
         └─ 审计日志 → AuditLogPanel

管理后台 · 审计日志（阶段 4）
   │
   ├─ AdminPage 选中「审计日志」→ 渲染 AuditLogPanel（挂载即拉取最新一页，按时间倒序）
   ├─ 筛选：业务分类 group（auth / user / identity / session / skill）、关键词 keyword（操作人 / 内容 / 对象 id / 动作名）
   │    + 开始 / 结束日期：前端把本地日期换算为当天 00:00:00 / 23:59:59.999 的 UTC ISO 字符串，避免时区歧义
   ├─ GET /api/admin/audit-logs?group=&keyword=&from=&to=&limit=20&offset=…
   │    服务端 requireRole(admin, super_admin) → 动态拼接 WHERE → COUNT(*) 取 total → ORDER BY created_at DESC, id DESC 分页
   └─ 返回 { logs, total, limit, offset } → 表格展示 时间 / 操作人 / 操作类型徽标 / 对象 / 内容，底部上一页 / 下一页

场次与报名关键校验
   │
   ├─ SessionFormModal：选择组队模式（8 种）与自定义实际队伍人数（2 人模式固定 2 人），
   │    席位随人数动态生成（队员一 … 队员N）；创建身份只能选自己的身份
   │    （管理员调整他人场次时锁定为原创建身份，选项标注「原创建身份」）；席位身份可跨账号选择；
   │    已被本队占用的身份在下拉里置灰并提示；心法只列出所选身份拥有的；
   │    保存前校验同身份重复（换心法也不行）与同一身份时间冲突
   ├─ services/sessionService.ts → /api/sessions（POST/PUT）
   │    服务端再次校验：组队模式存在 / 人数 2~上限 / 席位数量 = 队伍人数 / 身份归属 / 未归档 /
   │    心法属于身份 / 同场次身份唯一 / 时间冲突；管理员调整他人场次保留原创建身份
   │    并写入 admin_adjusted + admin_adjusted_by + audit_logs
   ├─ SeatSignupModal：只列出当前账号未归档身份（已在本队其他席位则置灰），心法只列该身份拥有的
   │    报名写入 identity_id + skill_id + signed_up_by + signed_up_by_user_id
   └─ 报名者调整心法 / 取消报名：只能操作自己报名的席位（按账号 id，兼容历史昵称），且只能选该身份拥有的心法

管理员强制调整 / 心法维护（阶段 3）
   │
   ├─ 管理员在日程卡片或 管理后台 → 排班管理 点击 调整 / 取消 / 恢复 / 锁定 / 删除
   │    → App 回调先校验 canManageSession（创建人或管理员）→ sessionService /api/sessions/...
   │    → 服务端 assertCreatorOrAdmin；非创建人的管理员操作置 admin_adjusted = 1、记录执行管理员用户名并写审计日志
   ├─ 管理员调整他人场次不能更换 creator_identity_id（服务端 403 拦截，前端创建身份下拉锁定）
   └─ 管理后台 → 心法图鉴维护：新增 / 编辑走 /api/skills（写审计）；删除走 DELETE /api/admin/skills/:id（仅管理员）
        被 identity_skills 或 session_seats 引用时返回 409，提示先解除引用

身份管理写操作
   │
   ├─ 我的身份 / 身份名册（本人）或管理后台身份管理（管理员）→ identityService
   ├─ 服务端：requireAuth → 归属或管理员角色校验 → 校验昵称同账号唯一 / 心法存在 → 事务更新
   ├─ 删除前检查场次引用（席位 + 创建身份）：被引用返回 409 并提示归档
   └─ 归档后：历史场次照常显示身份，但不能再被新建 / 编辑 / 报名选用

写操作统一流程
   │
   ├─ 前端：SessionFormModal / SeatSignupModal / IdentityFormModal / SkillFormModal 校验
   ├─ services/*.ts → apiClient → /api/...（自动携带 HttpOnly Cookie）
   ├─ 服务端：requireAuth（401）→ 业务规则 / 角色校验（403 / 409）→ 事务写库 → writeAuditLog() 追加审计记录
   ├─ 401 事件 → 回到登录墙；其他错误 → toast 中文提示
   └─ 成功 → toast → reload() 重新拉取 /api/bootstrap，全站同步
```

---

## 九、新增数据写到哪里

| 操作 | 写入的表 | 代码位置 |
|---|---|---|
| 注册 / 登录 / 退出 / 改密 / 登录失败 | `users`、`auth_sessions`、`audit_logs` | `server/routes/authRoutes.mjs` |
| 管理员禁用 / 启停 / 角色 / 重置密码 / 强制下线 / 删除用户 | `users`、`auth_sessions`、`audit_logs` | `server/routes/adminRoutes.mjs` |
| 新建场次 | `sessions`（含 `mode`, `team_size`）+ `session_seats` × team_size（2~25，按实际队伍人数动态，事务）+ `audit_logs` | `server/routes/appRoutes.mjs` → `handleCreateSession()` |
| 编辑 / 删除 / 取消恢复 / 锁定场次 | `sessions`（含 `mode`, `team_size`, `admin_adjusted`, `admin_adjusted_by`）、`session_seats`（人数缩小会删除多余席位、扩大补齐）+ `audit_logs` | `handleUpdateSession()` / `handleDeleteSession()` / `handleSetSessionStatus()` / `handleSetSessionLock()` |
| 管理员强制调整 / 取消 / 恢复 / 锁定 / 删除他人场次 | 同上 + `sessions.admin_adjusted = 1`, `admin_adjusted_by` + `audit_logs`（动作名带 `admin_` 前缀） | 同上（`assertCreatorOrAdmin()` / `isAdminOverride()`） |
| 空位报名 / 调整心法 / 取消报名 | `session_seats` | `handleSignUpSeat()` / `handleUpdateSignupSkill()` / `handleCancelSignup()` |
| 新增 / 编辑自己的游戏身份 | `game_identities`、`identity_skills`（事务覆盖心法绑定）+ `audit_logs` | `handleCreateIdentity()` / `handleUpdateIdentity()` |
| 管理员编辑任意身份 | `game_identities`、`identity_skills` + `audit_logs`（`admin_update_identity`） | `handleUpdateIdentity()`（归属或管理员校验） |
| 归档 / 取消归档身份 | `game_identities.is_archived` + `audit_logs`（管理员操作为 `admin_archive_identity`） | `handleArchiveIdentity()` |
| 删除身份 | 仅未被引用的 `game_identities`（`identity_skills` 级联）；被场次引用时返回 409 提示归档；成功时写 `audit_logs` | `handleDeleteIdentity()` |
| 新增 / 编辑心法 | `skills`（含 `sect`, `role_tag`）+ `audit_logs` | `handleCreateSkill()` / `handleUpdateSkill()` |
| 启动 / 迁移补全心法目录 | `skills`（缺失插入、历史门派 / 定位回填、旧名原地改名）+ `schema_migrations` | `server/db/migrate.mjs` → `syncSkillCatalog()` |
| 管理员删除心法 | `skills` + `audit_logs`（被 `identity_skills` 或 `session_seats` 引用时禁止删除） | `handleDeleteSkill()`（`DELETE /api/admin/skills/:id`） |
| 关键操作审计 | `audit_logs`（统一入口，只追加） | `server/audit/auditLog.mjs` → `writeAuditLog()` |
| 查询审计日志 | 只读 `audit_logs`（不写库） | `server/routes/auditRoutes.mjs` → `handleListAuditLogs()` |

---

## 十、Git 分支与 PR 对应关系

| 版本 / 阶段 | 分支 | PR | 主要内容 |
|---|---|---|---|
| V1 第一阶段 | `feature/stage-1-schedule` | → `main` [#1](https://github.com/chenshijiao26/j3-scheduler/pull/1) | 项目骨架、云数据库、日程页、新建场次、群友身份与同步 |
| V1 第二阶段 | `feature/stage-2-roster-skills` | → `main` [#2](https://github.com/chenshijiao26/j3-scheduler/pull/2) | 队友名册、心法图鉴、队友档案与安排复制 |
| V1 第三阶段 | `feature/stage-3-collaboration` | → `main` [#3](https://github.com/chenshijiao26/j3-scheduler/pull/3) | 创建人权限、场次协作、空席位报名、锁定排班 |
| **V2 阶段 1** | `feature/v2-stage1-auth-admin` | → `main` [#4](https://github.com/chenshijiao26/j3-scheduler/pull/4) | 自建账号登录墙、角色与管理员后台、标准数据库与迁移脚本、V1 数据兼容、30 秒轮询 |
| V2 阶段 1 部署适配 | `fix/v2-stage1-optional-pg` | → `main` [#5](https://github.com/chenshijiao26/j3-scheduler/pull/5) | PostgreSQL 驱动改为按需安装，适配单端口发布环境，已部署上线 |
| **V2 阶段 2** | `feature/v2-stage2-identities` | → `main` [#6](https://github.com/chenshijiao26/j3-scheduler/pull/6) | 多游戏身份与身份心法绑定、同一身份不可同队强校验、身份名册 / 我的身份 / 身份档案、管理后台身份治理、引用保护与 V1 名册映射 |
| **V2 阶段 3** | `feature/v2-stage3-modes-admin` | → `main` [#7](https://github.com/chenshijiao26/j3-scheduler/pull/7) | 8 种组队模式与自定义实际人数、2~25 动态席位、10/25 紧凑网格、管理员排班强制调整与「管理员调整」标注、心法图鉴维护、管理操作审计、V1/V2 数据兼容 |
| **V2 阶段 4** | `feature/v2-stage4-audit-docs` | → `main` [#8](https://github.com/chenshijiao26/j3-scheduler/pull/8) | 审计日志管理后台（分类 / 关键词 / 日期筛选与分页）、审计范围补全与查询索引、后端 API 回归测试、自托管 / 迁移文档与 Docker / systemd / Nginx 示例 |
| **V2.1 阶段 1** | `feature/v2.1-stage1-skill-catalog` | → `main` [#9](https://github.com/chenshijiao26/j3-scheduler/pull/9) | 32 个标准心法 / 19 门派 + 无相楼流派 / 定位标签补全，005 幂等迁移与旧名原地改名，心法图鉴分组搜索筛选，分组可搜索心法选择器，表单与后台定位字段 |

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
fix: 将 PostgreSQL 驱动改为按需安装以适配单服务部署
docs: 在 README 中补充部署适配 PR 链接

# V2 阶段 2
feat: 增加游戏身份数据模型、迁移映射与服务端同身份规则
feat: 实现我的身份、身份名册、身份档案与同身份不可同队交互
docs: 更新 V2 阶段 2 README 说明
docs: 在 README 中补充 V2 阶段 2 PR 链接

# V2 阶段 3
feat: 增加组队模式、动态席位与管理员调整的数据层与规则
feat: 实现多组队模式动态席位与管理员排班/心法维护界面
docs: 更新 V2 阶段 3 README 说明
docs: 在 README 中补充 V2 阶段 3 PR 链接

# V2 阶段 4
feat: 增加审计日志查询接口、关键操作记录与索引迁移
feat: 实现管理后台审计日志筛选与展示
test: 增加后端 API 回归测试脚本
docs: 补充自托管部署与迁移文档
docs: 更新 V2 阶段 4 README 说明
docs: 在 README 中补充 V2 阶段 4 PR 链接

# V2.1 阶段 1（本分支）
feat: 补全心法标准目录与 005 幂等迁移（门派 / 定位标签 / 旧名改名）
feat: 心法图鉴按门派分组搜索并新增分组可搜索心法选择器
feat: 心法表单与后台心法表支持门派与定位标签
test: 扩展回归测试覆盖 32 心法目录与迁移幂等
docs: 更新 V2.1 阶段 1 README 与自托管迁移说明
docs: 在 README 中补充 V2.1 阶段 1 PR 链接
```

---

## 十一、已知限制与后续阶段

- **管理后台分区**：五个分区（用户管理、身份管理、排班管理、心法图鉴维护、审计日志）已全部开放；权限校验统一在后端进行。
- **审计日志范围**：日志覆盖登录 / 登录失败 / 注册 / 改密、用户管理、身份增删改归档、场次新建修改删除取消恢复锁定与管理员调整、心法增删改；报名 / 调整心法 / 取消报名属于群友自助协作操作，暂不记入审计日志，也不改变席位历史（如需全量流水可后续扩展）。
- **审计日志只读**：管理后台只提供筛选、分页与查看，不提供修改 / 删除 / 导出入口；频繁的失败登录会增加日志量，自托管时建议在反向代理层对登录接口限速并定期归档数据库。
- **回归测试范围**：`npm run test:api` 覆盖后端 HTTP 接口、权限边界与临时 SQLite 落库结果；不覆盖浏览器界面交互（前端交互可通过手动操作或临时无头浏览器脚本验证）。
- **管理员调整标注为历史标记**：一旦某场次被管理员（非创建人）调整过，「管理员调整」标记会保留；创建人后续自行编辑不会清除该标记。管理员调整他人场次必须保留原创建身份，不能把场次改到自己名下。
- **心法图标为文字占位（V2.1 阶段 1）**：32 个心法均沿用现有「圆形渐变 + 1~2 字」图标占位（图标文字与主色可在「编辑心法 / 管理后台 → 心法图鉴维护」中修改，保存后全站生效）；暂未提供图片上传或外部 URL 图标，如需图片图标可在后续阶段扩展 `icon_url` 字段。
- **心法目录边界（V2.1 阶段 1）**：标准目录固定为 19 门派 + 无相楼流派共 32 心法；管理员仍可新增 / 编辑 / 删除心法（删除受引用保护），自定义心法的门派可从标准 20 个中选择，也可写入旧数据里已有的自定义门派（`category` 别名会保留）。「山海源流」已统一更名为「山海心诀」，历史引用按 `id` 保持不变。
- **同类心法不额外校验**（V2 现状，V2.1 阶段 2 将调整）：「同身份不可同队」按身份维度限制（一个身份一场只能上阵一次）；当前同一账号的不同游戏身份仍可在同一队里同时上阵，阶段 2 改为「用户 → 剑网三账号 → 角色」后，将按剑网三账号做同队互斥与同时间段跨场次互斥。
- **V1 名册映射归属**：V1 队友若没有同名账号，默认由超级管理员代管；管理员可在「管理后台 → 身份管理」编辑其资料或归档，暂未提供「转移身份归属到其他账号」的界面入口。
- **大规模场次的席位表单**：10 / 25 人场次的座位卡片使用紧凑网格；新建 / 编辑弹窗中超过 8 个席位时列表在固定高度内滚动，仍可逐个选择身份与心法。
- **组队模式人数**：22PVP 固定 2 人不可自定义；其余模式可在 2 ~ 上限之间自定义（例如 33PVP 可选 2 人、55PVP 可选 2~5 人）；切换模式时人数会按新玩法标准人数重置，仍可再手动调整。
- **自助注册**：默认开启；自托管生产环境建议设 `ALLOW_REGISTRATION=false` 并按需发放账号（暂未提供后台建号界面，可临时开放注册建号后再关闭）。
- **实时性**：采用 30 秒轮询 + 页面聚焦刷新 + 写后主动刷新，暂未接入 SSE / WebSocket；相比 V1 的 10 秒轮询大幅降低资源消耗。
- **已取消场次**：取消不删数据，淡色「已取消」卡片保留；统计数字、身份档案与心法出场统计只算进行中的场次。
- **身份删除与归档**：被历史场次引用过的身份不能删除，只能归档；归档身份不再出现在排班 / 报名的可选列表里，但历史场次与身份档案仍可正常展示。
