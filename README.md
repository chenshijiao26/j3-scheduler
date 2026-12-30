# 剑三竞技场·群友接打日程

> 三人成队 · 群友实时协作 —— 面向剑三（剑网 3）竞技场固定队 / 群友小队的约战排班 Web App。

- **线上地址**：<https://j3-arena-scheduler.app.workbuddy.host/>
- **GitHub 仓库**：<https://github.com/chenshijiao26/j3-scheduler>
- **第一阶段 PR**：[#1 第一阶段：搭建项目骨架、接入云数据库并实现群友接打日程页](https://github.com/chenshijiao26/j3-scheduler/pull/1)
- **技术栈**：React 19 + TypeScript + Vite + WorkBuddy 云服务（云数据库 PostgreSQL / 云认证）
- **当前进度**：第一阶段已完成（项目基础结构 + 数据模型 + 日程页最小可用版本）

---

## 一、项目简介

群友打开同一个网址，就能看到同一份约战安排：

- 顶部栏展示标题、当前群友身份、4 个实时统计数字（场次 / 席位 / 队友 / 心法）和同步状态；
- 周历条按「周日 ~ 周六」展示一周，有约战的日期下方显示小蓝点；
- 日程按日期分组，每场约战展示时间段、就位状态（如 `3/3 已就位`）、三个席位（心法图标 + 队友昵称 + 心法名称 + 就位小绿点）、创建人与备注；
- 所有群友都可以点击「新建场次」发起约战，场次会记录创建人。

---

## 二、本地启动方式

环境要求：Node.js 20+（开发时使用的是 Node 22）。

```bash
# 1. 进入项目目录
cd j3-scheduler

# 2. 安装依赖
npm install

# 3. 启动开发服务器（默认 http://localhost:5173）
npm run dev

# 4. 类型检查 / 生产构建 / 本地预览构建产物
npm run typecheck
npm run build
npm run preview
```

> 说明：云数据库会对请求来源（Origin）做校验，本地 `localhost` 页面可能无法读取线上数据；完整功能请直接访问线上地址。

生产启动方式（发布环境使用）：`npm start` 会先执行 `vite build`，再用 `server.mjs` 在 `$PORT` 端口上托管 `dist/` 静态文件。

---

## 三、当前已实现的功能清单

### 第一阶段（已完成）

| 模块 | 内容 |
|---|---|
| 项目骨架 | Vite + React + TypeScript，分层目录（config / lib / services / hooks / components / pages / types / styles） |
| 云数据库 | 已开启云数据库并完成建表、策略与种子数据（队友 12、心法 26、场次 7、席位 21） |
| 顶部栏 | 标题与副标题、当前身份入口、场次 / 席位 / 队友 / 心法 4 个实时统计、`已同步·群友可见` 状态（异常时可点击重试） |
| 导航标签页 | 群友接打日程（已实现）、队友名册（第二阶段占位）、心法图鉴（第二阶段占位） |
| 周历条 | 当前周范围（如 `12月27日 - 1月2日`）、上一周 / 下一周 / 回到本周、约战日期小蓝点、点击日期滚动到对应分组 |
| 日程页 | 按日期分组展示约战卡片、`X 场约战` 徽标、时间段、`X/3 已就位`、三个席位、`由 XX 创建`、备注 |
| 新建场次 | 弹窗选择日期、起止时间（含快捷时间段）、备注，依次选择三个席位的队友与心法；表单校验；写入云端后自动定位到新场次 |
| 群友身份 | 右上角选择名册内昵称，或填写自定义昵称；保存在 `localStorage`，刷新后保留 |
| 云服务登录 | 云端写入需要一次免密登录：WorkBuddy 账号一键登录或邮箱验证码登录；未登录可正常查看，登录后状态本机保留 |
| 多人同步 | 每 10 秒自动轮询 + 切回标签页 / 窗口聚焦立即刷新 + 写操作后主动刷新 |

### 后续阶段（待确认后继续）

- **第二阶段**：队友名册（新增 / 编辑 / 删除队友、擅长心法标签）、心法图鉴（新增 / 编辑心法）、队友档案弹窗（参与场次、已排席位、擅长心法数量、场次列表与复制）。
- **第三阶段**：创建人权限控制（只有创建人可见 / 可操作编辑、删除）、编辑场次、复制场次、取消场次、空席位报名与绑定心法、报名者取消 / 调整、创建人锁定排班、席位冲突校验。

---

## 四、关于「群友身份」与「云服务登录」

需求要求的是「轻量级身份切换、无需复杂密码」。本项目把身份拆成了两层：

| 层 | 作用 | 存储位置 |
|---|---|---|
| **群友身份（昵称）** | 业务身份：创建人、报名者。决定「由 XX 创建」、第三阶段的编辑 / 删除权限 | 浏览器 `localStorage`：`j3-scheduler:current-nickname` |
| **云服务登录态** | 技术凭证：云数据库策略只允许已登录的请求写入数据，未登录只能只读 | SDK 自动保存在 `localStorage`，刷新后自动恢复 |

- 首次写入前会弹出「登录后即可协作」弹窗，可任选：**WorkBuddy 账号一键登录**（同一标签页跳转授权，无需密码）或 **邮箱验证码登录**（新用户自动注册）。
- 登录只解决「能不能写云端」，不改变群友身份：登录后仍然在右上角选择 / 填写自己的群友昵称。
- 这是云数据库平台的安全约束（匿名请求禁止写操作），不是业务上想增加门槛。

---

## 五、目录结构

```text
j3-scheduler/
├─ index.html                     # 页面入口（标题、favicon、挂载点）
├─ package.json                   # 依赖与脚本（dev / typecheck / build / preview / start）
├─ vite.config.ts                 # Vite 配置（监听 0.0.0.0、放行反代域名）
├─ tsconfig.json                  # TypeScript 严格模式配置
├─ server.mjs                     # 生产静态服务：托管 dist/，监听 $PORT（发布环境用）
├─ .gitignore                     # 不提交 node_modules / dist / .env 等
├─ README.md
└─ src/
   ├─ main.tsx                    # React 挂载入口
   ├─ App.tsx                     # 根组件：组合身份 / 登录态 / 云端数据，按标签页渲染页面
   ├─ config/
   │  └─ cloudConfig.ts           # 云服务公开配置（endpoint / publishableKey / oauthRelayBaseUrl）
   ├─ lib/
   │  ├─ cloudClient.ts           # 创建唯一的云服务客户端（认证 + 数据库共用）
   │  ├─ dateUtils.ts             # 周计算、日期格式化、跨周偏移
   │  ├─ displayUtils.ts          # 头像首字、席位名称、心法图标文字、颜色处理、className 拼接
   │  ├─ errorUtils.ts            # 把云服务 / 数据库错误翻译成中文提示
   │  └─ scheduleUtils.ts         # 把场次 + 席位 + 队友 + 心法解析成卡片展示模型
   ├─ types/
   │  ├─ models.ts                # 业务模型：Skill / Teammate / SessionSeat / ArenaSession / 表单输入
   │  └─ database.ts              # 云数据库表结构类型（供 cloud.database 泛型推断）
   ├─ services/                   # 数据访问层：只负责和云数据库打交道
   │  ├─ sessionService.ts        # 读取场次（含席位）、新建场次（场次 + 三条席位）
   │  ├─ teammateService.ts       # 读取队友名册
   │  └─ skillService.ts          # 读取心法列表
   ├─ hooks/
   │  ├─ useAuthSession.ts        # 云服务登录态：OAuth 回调、会话恢复、一键登录、退出
   │  ├─ useCurrentIdentity.ts    # 群友昵称身份：读写 localStorage
   │  └─ useScheduleData.ts       # 日程数据加载 + 轮询 / 聚焦刷新 + 同步状态
   ├─ components/
   │  ├─ common/Modal.tsx         # 通用弹窗（遮罩、ESC 关闭、锁定背景滚动）
   │  ├─ layout/TopBar.tsx        # 顶部栏
   │  ├─ layout/TabNav.tsx        # 导航标签页
   │  ├─ identity/IdentityPicker.tsx  # 右上角身份入口与浮层
   │  ├─ auth/LoginModal.tsx      # 免密登录弹窗（WorkBuddy 一键登录 + 邮箱验证码）
   │  └─ schedule/
   │     ├─ WeekStrip.tsx         # 周历条
   │     ├─ SessionCard.tsx       # 单场约战卡片
   │     ├─ SeatCard.tsx          # 单个席位卡片
   │     └─ SessionFormModal.tsx  # 新建场次表单弹窗
   ├─ pages/
   │  ├─ SchedulePage.tsx         # 群友接打日程页
   │  └─ ComingSoonPage.tsx       # 第二阶段占位页
   └─ styles/
      └─ global.css               # 全局样式（设计变量、组件样式、响应式）
```

### 每个核心文件负责什么

| 文件 | 职责 |
|---|---|
| `src/config/cloudConfig.ts` | 保存云服务公开配置，**唯一**配置来源；换环境只改这里 |
| `src/lib/cloudClient.ts` | 初始化唯一云客户端，认证与数据库共用；数据库带 `AppDatabase` 泛型 |
| `src/services/sessionService.ts` | 场次的全部数据库读写：`listSessions()`、`createSession()`（含失败回滚） |
| `src/hooks/useScheduleData.ts` | 统一拉取「场次 + 队友 + 心法」，负责轮询同步与状态（loading / synced / error） |
| `src/hooks/useAuthSession.ts` | 处理 OAuth 回调、恢复会话、发起一键登录、退出登录 |
| `src/hooks/useCurrentIdentity.ts` | 当前群友昵称的读取与持久化 |
| `src/lib/scheduleUtils.ts` | 把数据库 id 换成队友 / 心法对象，计算每个席位是否就位、每场就位人数 |
| `src/App.tsx` | 业务编排：点击「新建场次」时的身份 / 登录检查、创建成功后的提示与跳转 |

---

## 六、数据表结构（云数据库）

云数据库由 WorkBuddy 云服务托管（PostgreSQL），共 5 张表，全部位于 `public` schema。

### 1. `teammates` 队友表

| 字段 | 类型 | 说明 |
|---|---|---|
| `id` | BIGINT 自增主键 | 队友编号 |
| `nickname` | TEXT 非空、唯一 | 群友昵称，同时作为轻量身份标识 |
| `role_name` | TEXT | 关联的游戏角色，如「蝶恋花·青衫客」 |
| `avatar_color` | TEXT | 头像底色（十六进制） |
| `created_at` / `updated_at` | TIMESTAMPTZ | 创建 / 更新时间 |

### 2. `skills` 心法表

| 字段 | 类型 | 说明 |
|---|---|---|
| `id` | BIGINT 自增主键 | 心法编号 |
| `name` | TEXT 非空、唯一 | 心法名称，如「离经易道」 |
| `icon_text` | TEXT 非空 | 圆形图标里的 1~2 个字，如「离经」 |
| `color` | TEXT 非空 | 图标主色（十六进制） |
| `category` | TEXT | 所属门派，如「万花」 |
| `description` | TEXT | 心法说明 |
| `created_at` / `updated_at` | TIMESTAMPTZ | 创建 / 更新时间 |

### 3. `sessions` 场次表

| 字段 | 类型 | 说明 |
|---|---|---|
| `id` | BIGINT 自增主键 | 场次编号 |
| `play_date` | DATE 非空 | 约战日期 |
| `start_time` / `end_time` | TEXT 非空 | 起止时间，格式 `HH:MM` |
| `note` | TEXT | 备注 |
| `creator_name` | TEXT 非空 | **创建人昵称快照**（第三阶段判断编辑 / 删除权限的依据） |
| `creator_teammate_id` | BIGINT，引用 `teammates.id` | 创建人对应的队友（不在名册中为 NULL；队友被删时置空） |
| `status` | TEXT，默认 `active` | `active` 进行中 / `cancelled` 已取消（第三阶段使用） |
| `created_at` / `updated_at` | TIMESTAMPTZ | 创建 / 更新时间 |

### 4. `session_seats` 席位表（场次与队友 / 心法的关联）

| 字段 | 类型 | 说明 |
|---|---|---|
| `id` | BIGINT 自增主键 | 席位编号 |
| `session_id` | BIGINT 非空，引用 `sessions.id`（级联删除） | 所属场次 |
| `seat_index` | SMALLINT 非空（1~3） | 1=队员一，2=队员二，3=队员三；同一场次唯一 |
| `teammate_id` | BIGINT，引用 `teammates.id`（删除时置空） | 该席位的队友；NULL 表示空席位 |
| `skill_id` | BIGINT，引用 `skills.id`（删除时置空） | 该席位使用的心法；NULL 表示未定心法 |
| `is_locked` | BOOLEAN，默认 false | 创建人锁定排班（第三阶段使用） |
| `signed_up_by` | TEXT | 通过空位报名入座的群友昵称（第三阶段使用） |
| `created_at` / `updated_at` | TIMESTAMPTZ | 创建 / 更新时间 |

### 5. `teammate_skills` 队友擅长心法表（多对多）

| 字段 | 类型 | 说明 |
|---|---|---|
| `teammate_id` | BIGINT，引用 `teammates.id`（级联删除） | 队友 |
| `skill_id` | BIGINT，引用 `skills.id`（级联删除） | 擅长的心法 |

主键为 `(teammate_id, skill_id)`。第二阶段「队友名册」的擅长心法标签、「队友档案」的擅长心法数量都读这张表。

### 表关系

```text
teammates 1 ──── N sessions（creator_teammate_id，创建人）
teammates 1 ──── N session_seats（teammate_id，席位上的队友）
skills    1 ──── N session_seats（skill_id，席位使用的心法）
sessions  1 ──── 3 session_seats（session_id，队员一 / 二 / 三）
teammates N ──── N skills（通过 teammate_skills，擅长心法）
```

### 行级安全（RLS）与权限

5 张表都开启了 RLS，采用「公开只读 + 登录可写」策略：

| 角色 | 权限 | 策略 |
|---|---|---|
| `anon`（未登录访客） | 仅 `SELECT` | `*_public_read`：`FOR SELECT TO anon USING (true)` |
| `authenticated`（已登录） | `SELECT / INSERT / UPDATE / DELETE` | `*_auth_all`：`FOR ALL TO authenticated USING (true) WITH CHECK (true)` |

> 这是「群友共享面板」：登录后的群友可以读写全部共享数据；「只有创建人能编辑 / 删除」属于业务层权限，由 `sessions.creator_name` 与当前昵称比对实现（第三阶段落地）。

### 数据库在哪里配置

- **连接配置**：`src/config/cloudConfig.ts`（`endpoint`、`publishableKey`、`oauthRelayBaseUrl`），来自云服务激活时下发的 `publicConfig`。
- **客户端初始化**：`src/lib/cloudClient.ts`。
- **表结构 / 策略 / 种子数据**：在 WorkBuddy 云服务面板的数据库中以 SQL 创建（建表语句见本 README 第六节字段说明；种子数据使用 `INSERT` 写入，可重复执行前请确认是否已有数据）。
- **管理入口**：WorkBuddy 右侧「云服务」面板 → 数据库，可以查看表、数据与策略。

### 新增数据写到哪里

| 操作 | 写入的表 | 代码位置 |
|---|---|---|
| 新增队友（第二阶段） | 先写 `teammates`，再把擅长心法写入 `teammate_skills` | `src/services/teammateService.ts` |
| 新增 / 编辑心法（第二阶段） | `skills` | `src/services/skillService.ts` |
| 新建场次（第一阶段已实现） | 先写 `sessions`（记录 `creator_name`），再写三条 `session_seats`；席位写入失败会删除刚创建的场次 | `src/services/sessionService.ts` → `createSession()` |
| 报名空席位（第三阶段） | 更新对应 `session_seats` 行的 `teammate_id` / `skill_id` / `signed_up_by` | `src/services/sessionService.ts`（待补） |

---

## 七、页面与数据如何流转

```text
浏览器打开页面
   │
   ├─ useCurrentIdentity 读取 localStorage → 当前群友昵称
   ├─ useAuthSession 处理 OAuth 回调 / 恢复会话 → 登录态
   └─ useScheduleData 并行读取 sessions(+seats) / teammates / skills
          │  services/sessionService.listSessions()
          │  services/teammateService.listTeammates()
          │  services/skillService.listSkills()
          ▼
      resolveSessions() 把 id 换成对象，计算就位人数
          │
          ├─ TopBar：统计数字 + 同步状态 + 身份入口
          └─ SchedulePage → WeekStrip（小蓝点）+ 日期分组 → SessionCard → SeatCard

点击「新建场次」
   │
   ├─ 没有群友昵称 → 打开右上角身份浮层
   ├─ 未登录云服务 → 打开 LoginModal（WorkBuddy 一键登录 / 邮箱验证码）
   └─ 条件满足 → SessionFormModal 填写表单
          │  校验：时间先后、队友与心法成对、同场次不能重复队友
          ▼
      sessionService.createSession()
          ├─ INSERT sessions（creator_name = 当前昵称）
          ├─ INSERT session_seats × 3
          └─ 重新查询该场次
          ▼
      关闭弹窗 → 提示「场次已创建」→ reload() 拉取最新数据 → 定位到新场次日期
```

---

## 八、Git 分支与 PR 对应关系

| 阶段 | 分支 | PR | 主要内容 |
|---|---|---|---|
| 第一阶段 | `feature/stage-1-schedule` | → `main` [#1](https://github.com/chenshijiao26/j3-scheduler/pull/1) | 项目骨架、数据模型与云数据库、日程页最小可用版本、新建场次、群友身份与同步 |
| 第二阶段 | `feature/stage-2-roster-skills`（计划） | → `main` | 队友名册、心法图鉴、队友档案弹窗 |
| 第三阶段 | `feature/stage-3-collaboration`（计划） | → `main` | 创建人权限、编辑 / 删除 / 复制 / 取消、空位报名、锁定排班 |

提交信息采用 Conventional Commits 规范，第一阶段实际提交如下：

```text
chore: 初始化仓库与 .gitignore 规则
chore: 配置 Vite/React 工程与 Node 静态服务
feat: 接入云数据库并建立数据模型与访问层
feat: 实现第一阶段日程页、群友身份与新建场次
```

---

## 九、已知限制与说明

- **群友身份不是安全认证**：「当前身份」是本地选择的昵称，同一浏览器切换昵称即切换身份；它只用于业务归属（创建人 / 报名人），真正的云端写入权限由云服务登录态控制。
- **实时性**：云 SDK 暂未提供数据库实时订阅，当前采用 10 秒轮询 + 页面聚焦刷新，多人协作时另一端的改动会在数秒内出现。
- **本地开发**：`localhost` 不在云服务允许的来源域名内，本地可能只能看到界面而读不到线上数据；请以线上地址为准。
- **第一阶段尚未实现**：队友名册 / 心法图鉴页面、队友档案、编辑 / 删除 / 复制 / 取消场次、空席位报名、锁定排班（分别在第二、三阶段完成）。
