# 剑三竞技场·群友接打日程

> 三人成队 · 群友实时协作 —— 面向剑三（剑网 3）竞技场固定队 / 群友小队的约战排班 Web App。

- **线上地址**：<https://j3-arena-scheduler.app.workbuddy.host/?sharecode=4QFTAQWX4K>（不带 `sharecode` 会提示链接不完整）
- **GitHub 仓库**：<https://github.com/chenshijiao26/j3-scheduler>
- **技术栈**：React 19 + TypeScript + Vite + WorkBuddy 云服务（云数据库 PostgreSQL / 云认证）
- **当前进度**：三个阶段均已完成（第一阶段：项目基础结构 + 云数据库 + 日程页；第二阶段：队友名册 + 心法图鉴 + 队友档案；第三阶段：创建人权限 + 编辑 / 复制 / 取消 / 删除场次 + 空席位报名 + 锁定排班）

---

## 一、项目简介

群友打开同一个网址，就能看到同一份约战安排：

- 顶部栏展示标题、当前群友身份、4 个实时统计数字（场次 / 席位 / 队友 / 心法）和同步状态；
- 周历条按「周日 ~ 周六」展示一周，有约战的日期下方显示小蓝点；
- 日程按日期分组，每场约战展示时间段、就位状态（如 `3/3 已就位`）、三个席位（心法图标 + 队友昵称 + 心法名称 + 就位小绿点）、创建人与备注；
- 所有群友都可以点击「新建场次」发起约战，场次会记录创建人；
- 创建人可以编辑、复制、取消 / 恢复、锁定排班或删除自己创建的场次；非创建人看不到编辑 / 删除入口，只能复制场次或报名空席位；
- 未满员的场次可以直接点击空席位报名并绑定心法；报名者本人在创建人锁定排班前可以调整心法或取消报名；
- 同一队友在同一时间段不能同时出现在两场进行中的约战里，新建、编辑、复制与报名都会做冲突校验；
- 「队友名册」以卡片网格展示群友（头像首字、昵称、关联角色、擅长心法标签），支持新增 / 编辑 / 删除队友，点击卡片打开「队友档案」（参与场次、已排席位、擅长心法数量与可复制的约战安排列表）；
- 「心法图鉴」展示全部心法的图标、颜色、门派与说明，支持新增 / 编辑心法，并统计擅长人数与约战出场次数。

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
| 导航标签页 | 群友接打日程、队友名册、心法图鉴（均已实现） |
| 周历条 | 当前周范围（如 `12月27日 - 1月2日`）、上一周 / 下一周 / 回到本周、约战日期小蓝点、点击日期滚动到对应分组 |
| 日程页 | 按日期分组展示约战卡片、`X 场约战` 徽标、时间段、`X/3 已就位`、三个席位、`由 XX 创建`、备注 |
| 新建场次 | 弹窗选择日期、起止时间（含快捷时间段）、备注，依次选择三个席位的队友与心法；表单校验；写入云端后自动定位到新场次 |
| 群友身份 | 右上角选择名册内昵称，或填写自定义昵称；保存在 `localStorage`，刷新后保留 |
| 云服务登录 | 云端写入需要一次免密登录：WorkBuddy 账号一键登录或邮箱验证码登录；未登录可正常查看，登录后状态本机保留 |
| 多人同步 | 每 10 秒自动轮询 + 切回标签页 / 窗口聚焦立即刷新 + 写操作后主动刷新 |

### 第二阶段（已完成）

| 模块 | 内容 |
|---|---|
| 队友名册 | 卡片网格：头像（首字 + 底色渐变）、昵称、关联角色、擅长心法标签、参与场次徽标；空状态与加载骨架屏；读 `teammates` + `teammate_skills` + `skills` |
| 新增 / 编辑队友 | 弹窗填写昵称（必填、前端 + 数据库双重判重）、关联角色、头像底色（预置色板 + 取色器）、擅长心法多选；保存后刷新全站数据 |
| 删除队友 | 二次确认弹窗说明影响；先清空该队友已排的约战席位（变为空席位），再删除队友（擅长心法标注级联删除、场次创建人快照保留） |
| 队友档案 | 点击卡片弹出：参与场次 / 已排席位 / 擅长心法 3 项统计、擅长心法标签、全部约战安排列表（日期、时间、席位与心法、备注、创建人），每条可「复制」为一句话文本发群，也可直接「编辑资料」 |
| 心法图鉴 | 卡片网格：圆形渐变图标（颜色 + 1~2 字）、名称、所属门派、一句话说明、`X 位队友擅长 / X 次约战出场`统计 |
| 新增 / 编辑心法 | 弹窗填写名称（必填、判重）、图标文字（1~2 字）、颜色标识（色板 + 取色器）、所属门派（带已有门派候选）、一句话说明，并有实时预览；保存后名册标签与日程页图标同步更新 |
| 写入保护 | 队友 / 心法的增删改与新建场次一样，需要先完成云服务免密登录；未登录点击时弹出登录弹窗并说明原因 |

### 第三阶段（已完成）

| 模块 | 内容 |
|---|---|
| 创建人权限 | 场次卡片只有创建人（`creator_name === 当前群友昵称`）能看到「编辑 / 锁定排班 / 取消场次 / 删除」；非创建人只有「复制」；点击处理函数再次校验身份，无法绕过界面触发 |
| 编辑场次 | 创建人在弹窗里修改日期、起止时间、备注与三个席位的队友和心法；保存前做同一队友时间冲突校验；带二次身份校验与写入结果判空 |
| 复制场次 | 所有群友都可以复制任意进行中的场次：默认预填原场次的次日与全部内容，创建人变成当前群友，可调整后再创建 |
| 取消 / 恢复场次 | 创建人二次确认后把 `sessions.status` 改为 `cancelled`；已取消场次以淡色虚线卡片 + 「已取消」徽标留在日程中，不能报名 / 调整，创建人可随时「恢复场次」 |
| 删除场次 | 创建人二次确认后删除 `sessions` 行，三个席位随外键级联删除（确认弹窗提示不可恢复、可改用取消场次） |
| 空席位报名 | 进行中且未锁定的空席位显示「空席位 · 点击报名」；报名弹窗把当前群友擅长的心法排在前面并标注「擅长」，确认后写入 `teammate_id / skill_id / signed_up_by` |
| 报名者调整 / 取消 | 本人报名的席位带「我的报名」标签，可「调整心法」或「取消报名」（席位恢复为空席位）；只有报名者本人可见，创建人分配的席位不出现这些按钮 |
| 锁定排班 | 创建人可一键锁定 / 解除锁定整场排班（三个席位 `is_locked`）；锁定后报名者不能再调整或取消、空席位也不能报名，需要改排班以创建人编辑为准；创建人自己仍可编辑（保留原报名者信息） |
| 席位冲突校验 | 同一队友在同一日期、时间有重叠的另一场进行中约战里已占席位时，新建 / 编辑 / 复制 / 报名都会被拦截并提示冲突场次的时间；同一场约战内也不能重复上座 |
| 并发保护 | 报名 / 调整 / 取消的更新条件带上「席位为空 / 未锁定 / 报名者是本人」等约束，被抢先或被锁定时更新 0 行并提示刷新重试，不会覆盖别人的操作 |

### 三个阶段均已完成

三个阶段的功能已全部实现；后续可选的改进方向见「九、已知限制与说明」。

---

## 四、关于「群友身份」与「云服务登录」

需求要求的是「轻量级身份切换、无需复杂密码」。本项目把身份拆成了两层：

| 层 | 作用 | 存储位置 |
|---|---|---|
| **群友身份（昵称）** | 业务身份：创建人、报名者。决定「由 XX 创建」、编辑 / 删除 / 取消 / 锁定权限与「我的报名」归属 | 浏览器 `localStorage`：`j3-scheduler:current-nickname` |
| **云服务登录态** | 技术凭证：云数据库策略只允许已登录的请求写入数据，未登录只能只读 | SDK 自动保存在 `localStorage`，刷新后自动恢复 |

- 首次写入前会弹出「登录后即可协作」弹窗，可任选：**WorkBuddy 账号一键登录**（同一标签页跳转授权，无需密码）或 **邮箱验证码登录**（新用户自动注册）。
- 登录只解决「能不能写云端」，不改变群友身份：登录后仍然在右上角选择 / 填写自己的群友昵称。
- 第二阶段的队友 / 心法增删改与第一阶段新建场次一样需要云服务登录，但不依赖群友昵称：名册与图鉴是全体群友共享的资料，任何已登录群友都可以维护。
- 第三阶段的编辑 / 删除 / 取消 / 恢复 / 锁定场次、复制场次、报名 / 调整 / 取消席位同样需要云服务登录；是否创建人、是否报名者本人则按当前群友昵称判断。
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
   │  ├─ clipboard.ts             # 复制文本到剪贴板（优先 Clipboard API，失败回退 textarea）
   │  ├─ colorPalette.ts          # 头像 / 心法图标的预置色板与十六进制颜色校验
   │  ├─ dateUtils.ts             # 周计算、日期格式化、跨周偏移
   │  ├─ displayUtils.ts          # 头像首字、席位名称、心法图标文字、颜色处理、className 拼接
   │  ├─ errorUtils.ts            # 把云服务 / 数据库错误翻译成中文提示
   │  ├─ rosterUtils.ts           # 队友档案与约战安排整理、心法分组、复制文本拼接
   │  ├─ scheduleUtils.ts         # 把场次 + 席位 + 队友 + 心法解析成卡片展示模型
   │  └─ sessionRules.ts          # 第三阶段协作规则：创建人判断、时间冲突校验、席位操作资格、锁定判断
   ├─ types/
   │  ├─ models.ts                # 业务模型：Skill / Teammate / SessionSeat / ArenaSession / 表单输入
   │  └─ database.ts              # 云数据库表结构类型（供 cloud.database 泛型推断）
   ├─ services/                   # 数据访问层：只负责和云数据库打交道
   │  ├─ sessionService.ts        # 场次读写：查询、新建、编辑、删除、取消 / 恢复、锁定排班、报名 / 调整 / 取消报名
   │  ├─ teammateService.ts       # 队友的读取、新增、编辑、删除（含擅长心法关联）
   │  └─ skillService.ts          # 心法的读取、新增、编辑
   ├─ hooks/
   │  ├─ useAuthSession.ts        # 云服务登录态：OAuth 回调、会话恢复、一键登录、退出
   │  ├─ useCurrentIdentity.ts    # 群友昵称身份：读写 localStorage
   │  └─ useScheduleData.ts       # 全站数据加载 + 轮询 / 聚焦刷新 + 同步状态
   ├─ components/
   │  ├─ common/
   │  │  ├─ Modal.tsx             # 通用弹窗（遮罩、ESC 关闭、锁定背景滚动）
   │  │  └─ ConfirmDialog.tsx     # 二次确认弹窗（删除队友等危险操作）
   │  ├─ layout/TopBar.tsx        # 顶部栏
   │  ├─ layout/TabNav.tsx        # 导航标签页
   │  ├─ identity/IdentityPicker.tsx  # 右上角身份入口与浮层
   │  ├─ auth/LoginModal.tsx      # 免密登录弹窗（WorkBuddy 一键登录 + 邮箱验证码）
   │  ├─ roster/
   │  │  ├─ TeammateCard.tsx      # 队友卡片（头像首字、昵称、角色、擅长心法标签、操作）
   │  │  ├─ TeammateFormModal.tsx # 新增 / 编辑队友表单弹窗
   │  │  └─ TeammateProfileModal.tsx  # 队友档案弹窗（统计、擅长心法、约战安排可复制）
   │  ├─ skills/
   │  │  ├─ SkillCard.tsx         # 心法卡片（图标、名称、门派、说明、统计）
   │  │  └─ SkillFormModal.tsx    # 新增 / 编辑心法表单弹窗（实时预览）
   │  └─ schedule/
   │     ├─ WeekStrip.tsx         # 周历条
   │     ├─ SessionCard.tsx       # 单场约战卡片（状态徽标 + 角色化操作按钮）
   │     ├─ SeatCard.tsx          # 单个席位卡片（空位报名入口 / 报名者调整取消 / 锁定提示）
   │     ├─ SessionFormModal.tsx  # 新建 / 编辑 / 复制场次表单弹窗（含冲突校验）
   │     └─ SeatSignupModal.tsx   # 报名空席位 / 调整心法弹窗（擅长心法排前）
   ├─ pages/
   │  ├─ SchedulePage.tsx         # 群友接打日程页
   │  ├─ RosterPage.tsx           # 队友名册页
   │  └─ SkillCatalogPage.tsx     # 心法图鉴页
   └─ styles/
      └─ global.css               # 全局样式（设计变量、组件样式、响应式）
```

### 每个核心文件负责什么

| 文件 | 职责 |
|---|---|
| `src/config/cloudConfig.ts` | 保存云服务公开配置，**唯一**配置来源；换环境只改这里 |
| `src/lib/cloudClient.ts` | 初始化唯一云客户端，认证与数据库共用；数据库带 `AppDatabase` 泛型 |
| `src/services/sessionService.ts` | 场次的全部数据库读写：`listSessions()`、`createSession()`（失败回滚）、`updateSession()`、`deleteSession()`、`setSessionStatus()`（取消 / 恢复）、`setSessionLock()`、`signUpSeat()`、`updateSignupSkill()`、`cancelSignup()`；更新带条件约束并在命中 0 行时给出提示 |
| `src/services/teammateService.ts` | 队友的增删改查：`listTeammates()`、`listTeammateSkills()`、`createTeammate()`（队友 + 擅长心法，失败回滚）、`updateTeammate()`（覆盖擅长心法）、`deleteTeammate()`（先清空其已排席位再删除） |
| `src/services/skillService.ts` | 心法的读取与维护：`listSkills()`、`createSkill()`、`updateSkill()`，含必填校验与判空提示 |
| `src/hooks/useScheduleData.ts` | 统一拉取「场次 + 队友 + 心法 + 擅长心法关联」，负责轮询同步与状态（loading / synced / error） |
| `src/hooks/useAuthSession.ts` | 处理 OAuth 回调、恢复会话、发起一键登录、退出登录 |
| `src/hooks/useCurrentIdentity.ts` | 当前群友昵称的读取与持久化 |
| `src/lib/scheduleUtils.ts` | 把数据库 id 换成队友 / 心法对象，计算每个席位是否就位、每场就位人数 |
| `src/lib/rosterUtils.ts` | 整理队友擅长心法、生成队友档案（参与场次 / 已排席位 / 擅长心法统计）与可复制到场次 / 档案的文本 |
| `src/lib/clipboard.ts` | 复制文本到剪贴板，Clipboard API 不可用时回退到 `textarea + execCommand` |
| `src/lib/colorPalette.ts` | 队友头像与心法图标共用的预置色板与颜色校验 |
| `src/lib/sessionRules.ts` | 第三阶段协作规则：创建人判断、队友时间冲突查找与提示、报名者席位操作资格、排班是否已锁定 |
| `src/components/schedule/SessionCard.tsx` / `SeatCard.tsx` | 按「当前身份 + 是否创建人 + 是否报名者 + 是否锁定 + 场次状态」渲染状态徽标与操作按钮 |
| `src/components/schedule/SeatSignupModal.tsx` | 报名空席位 / 调整心法弹窗，擅长心法排前并标注 |
| `src/App.tsx` | 业务编排：当前标签页、身份 / 登录检查、场次的创建 / 编辑 / 复制 / 删除 / 取消 / 恢复 / 锁定与席位报名 / 调整 / 取消、冲突校验、队友与心法的增删改弹窗流转、档案查看与复制提示、写后刷新 |
| `src/components/schedule/SessionFormModal.tsx` | 新建 / 编辑 / 复制场次共用表单：按模式预填内容并做基础校验与队友时间冲突校验 |
| `src/pages/RosterPage.tsx` | 队友名册页：卡片网格、空态、错误态、加载骨架屏 |
| `src/pages/SkillCatalogPage.tsx` | 心法图鉴页：心法卡片、擅长人数与约战出场统计 |
| `src/components/roster/TeammateProfileModal.tsx` | 队友档案：统计数字、擅长心法、全部约战安排（每条可复制） |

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
| `creator_name` | TEXT 非空 | **创建人昵称快照**（判断编辑 / 删除 / 取消 / 恢复 / 锁定权限的依据） |
| `creator_teammate_id` | BIGINT，引用 `teammates.id` | 创建人对应的队友（不在名册中为 NULL；队友被删时置空） |
| `status` | TEXT，默认 `active` | `active` 进行中 / `cancelled` 已取消（取消后保留记录，可恢复） |
| `created_at` / `updated_at` | TIMESTAMPTZ | 创建 / 更新时间 |

### 4. `session_seats` 席位表（场次与队友 / 心法的关联）

| 字段 | 类型 | 说明 |
|---|---|---|
| `id` | BIGINT 自增主键 | 席位编号 |
| `session_id` | BIGINT 非空，引用 `sessions.id`（级联删除） | 所属场次 |
| `seat_index` | SMALLINT 非空（1~3） | 1=队员一，2=队员二，3=队员三；同一场次唯一 |
| `teammate_id` | BIGINT，引用 `teammates.id`（删除时置空） | 该席位的队友；NULL 表示空席位 |
| `skill_id` | BIGINT，引用 `skills.id`（删除时置空） | 该席位使用的心法；NULL 表示未定心法 |
| `is_locked` | BOOLEAN，默认 false | 创建人锁定排班：为 true 时报名者不能调整 / 取消自己的席位，空席位也不能报名 |
| `signed_up_by` | TEXT | 通过空位报名入座的群友昵称；创建人手动调整席位或报名者取消报名时置空 |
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

> 这是「群友共享面板」：登录后的群友可以读写全部共享数据；「只有创建人能编辑 / 删除 / 取消 / 锁定」「只有报名者本人能调整 / 取消自己的席位」属于业务层权限，由 `src/lib/sessionRules.ts`、页面按钮可见性与 `src/App.tsx` 的处理函数二次校验共同实现（第三阶段已落地）。数据库通过外键（`session_seats.session_id` 级联删除、`teammates` / `skills` 删除时置空）与唯一约束兜底数据一致性。

### 数据库在哪里配置

- **连接配置**：`src/config/cloudConfig.ts`（`endpoint`、`publishableKey`、`oauthRelayBaseUrl`），来自云服务激活时下发的 `publicConfig`。
- **客户端初始化**：`src/lib/cloudClient.ts`。
- **表结构 / 策略 / 种子数据**：在 WorkBuddy 云服务面板的数据库中以 SQL 创建（建表语句见本 README 第六节字段说明；种子数据使用 `INSERT` 写入，可重复执行前请确认是否已有数据）。
- **管理入口**：WorkBuddy 右侧「云服务」面板 → 数据库，可以查看表、数据与策略。

### 新增数据写到哪里

| 操作 | 写入的表 | 代码位置 |
|---|---|---|
| 新增队友（第二阶段已实现） | 先写 `teammates`，再把擅长心法写入 `teammate_skills`；心法写入失败会回滚刚建的队友 | `src/services/teammateService.ts` → `createTeammate()` |
| 编辑队友（第二阶段已实现） | 更新 `teammates`，并删除后重写该队友在 `teammate_skills` 的关联 | `src/services/teammateService.ts` → `updateTeammate()` |
| 删除队友（第二阶段已实现） | 先把该队友在 `session_seats` 的 `teammate_id / skill_id / signed_up_by` 置空（席位变空席位），再删除 `teammates`（`teammate_skills` 级联删除、`sessions.creator_teammate_id` 置空、`creator_name` 快照保留） | `src/services/teammateService.ts` → `deleteTeammate()` |
| 新增 / 编辑心法（第二阶段已实现） | `skills`（新增 / 更新名称、图标文字、颜色、门派、说明） | `src/services/skillService.ts` |
| 新建场次（第一阶段已实现） | 先写 `sessions`（记录 `creator_name`），再写三条 `session_seats`；席位写入失败会删除刚创建的场次 | `src/services/sessionService.ts` → `createSession()` |
| 编辑场次（第三阶段已实现） | 更新 `sessions`（日期 / 起止时间 / 备注），再逐条更新 `session_seats` 的三个席位；某席位队友被创建人换掉时清空该席位的 `signed_up_by`，队友不变则保留原报名者 | `src/services/sessionService.ts` → `updateSession()` |
| 删除场次（第三阶段已实现） | 删除 `sessions` 行，三条 `session_seats` 随外键级联删除 | `src/services/sessionService.ts` → `deleteSession()` |
| 取消 / 恢复场次（第三阶段已实现） | 更新 `sessions.status` 为 `cancelled` / `active` | `src/services/sessionService.ts` → `setSessionStatus()` |
| 锁定 / 解除锁定排班（第三阶段已实现） | 把该场次三条 `session_seats.is_locked` 一起改写，并刷新 `sessions.updated_at` | `src/services/sessionService.ts` → `setSessionLock()` |
| 报名空席位（第三阶段已实现） | 更新对应 `session_seats` 行的 `teammate_id` / `skill_id` / `signed_up_by`；更新条件带「席位为空且未锁定」，被抢先或已锁定时命中 0 行并提示刷新 | `src/services/sessionService.ts` → `signUpSeat()` |
| 报名者调整心法（第三阶段已实现） | 更新 `session_seats.skill_id`；条件带 `signed_up_by = 当前昵称`、`is_locked = false` | `src/services/sessionService.ts` → `updateSignupSkill()` |
| 报名者取消报名（第三阶段已实现） | 把该 `session_seats` 行的 `teammate_id / skill_id / signed_up_by` 全部置空；条件同样带报名者与未锁定约束 | `src/services/sessionService.ts` → `cancelSignup()` |

---

## 七、页面与数据如何流转

```text
浏览器打开页面
   │
   ├─ useCurrentIdentity 读取 localStorage → 当前群友昵称
   ├─ useAuthSession 处理 OAuth 回调 / 恢复会话 → 登录态
   └─ useScheduleData 并行读取 sessions(+seats) / teammates / teammate_skills / skills
          │  services/sessionService.listSessions()
          │  services/teammateService.listTeammates()
          │  services/teammateService.listTeammateSkills()
          │  services/skillService.listSkills()
          ▼
      resolveSessions() 把 id 换成对象，计算就位人数（已取消的场次也解析，用于展示「已取消」记录）
          │
          ├─ TopBar：统计数字（仅统计进行中的场次）+ 同步状态 + 身份入口
          ├─ SchedulePage → WeekStrip（小蓝点）+ 日期分组 → SessionCard → SeatCard
          ├─ RosterPage → TeammateCard（名册卡片）→ TeammateProfileModal（档案 + 复制安排）
          └─ SkillCatalogPage → SkillCard（心法图鉴 + 擅长人数 / 出场次数统计）

点击「新建场次」
   │
   ├─ 没有群友昵称 → 打开右上角身份浮层
   ├─ 未登录云服务 → 打开 LoginModal（WorkBuddy 一键登录 / 邮箱验证码）
   └─ 条件满足 → SessionFormModal 填写表单
          │  校验：时间先后、队友与心法成对、同场次不能重复队友、同一队友时间不冲突
          ▼
      sessionService.createSession()
          ├─ INSERT sessions（creator_name = 当前昵称）
          ├─ INSERT session_seats × 3
          └─ 重新查询该场次
          ▼
      关闭弹窗 → 提示「场次已创建」→ reload() 拉取最新数据 → 定位到新场次日期

场次协作操作（第三阶段）
   │
   ├─ 编辑 / 删除 / 取消 / 恢复 / 锁定（仅创建人可见）
   │     ├─ 非创建人：页面不渲染这些按钮；即使绕过界面，App 处理函数也会再次比对 creator_name 并拒绝
   │     ├─ 未登录云服务 → 打开 LoginModal，不打开表单 / 确认框
   │     └─ 已登录 → 编辑走 SessionFormModal（含冲突校验）→ updateSession() / deleteSession()
   │                / setSessionStatus() / setSessionLock() → toast + reload()
   │
   ├─ 复制任意进行中的场次（所有群友）
   │     └─ SessionFormModal（mode=copy，预填次日与全部席位）→ createSession()（创建人 = 当前昵称）
   │
   └─ 席位操作
         ├─ 点空席位（未锁定的进行中场次）→ 身份 / 登录 / 名册校验 → SeatSignupModal（擅长心法排前）
         │     └─ 同场次重复上座 / 时间冲突校验 → signUpSeat()（带「空且未锁定」条件的条件更新）
         ├─ 我的报名 · 调整心法 → 本人 + 未锁定校验 → SeatSignupModal → updateSignupSkill()
         └─ 我的报名 · 取消报名 → 本人 + 未锁定校验 → cancelSignup()（席位清空）→ reload()

队友名册 / 心法图鉴的维护（第二阶段）
   │
   ├─ 点击「新增队友 / 新增心法 / 编辑 / 删除」
   │     ├─ 未登录云服务 → 打开 LoginModal 并说明原因，不打开表单
   │     └─ 已登录 → 打开对应表单弹窗（前端校验：必填、重名、颜色、图标字数）
   │            ▼
   │        teammateService.createTeammate() / updateTeammate() / deleteTeammate()
   │        skillService.createSkill() / updateSkill()
   │            ├─ 先写 / 改主表，再同步关联表（teammate_skills、session_seats）
   │            ├─ 写入被策略拦截返回空行 → 抛错并提示，不假装成功
   │            └─ 成功后 toast 提示 → reload() 拉取全部最新数据，三个页面同步刷新
   │
   └─ 点击队友卡片 → TeammateProfileModal
         ├─ rosterUtils.buildTeammateProfile() 汇总参与场次 / 已排席位 / 擅长心法
         └─ 「复制」→ clipboard.copyTextToClipboard(rosterUtils.formatSessionCopyText(session))
                → 成功按钮变「已复制」2 秒 + toast 提示，失败提示手动复制
```

---

## 八、Git 分支与 PR 对应关系

| 阶段 | 分支 | PR | 主要内容 |
|---|---|---|---|
| 第一阶段 | `feature/stage-1-schedule` | → `main` [#1](https://github.com/chenshijiao26/j3-scheduler/pull/1) | 项目骨架、数据模型与云数据库、日程页最小可用版本、新建场次、群友身份与同步 |
| 第二阶段 | `feature/stage-2-roster-skills` | → `main` [#2](https://github.com/chenshijiao26/j3-scheduler/pull/2) | 队友名册（增删改）、心法图鉴（新增 / 编辑）、队友档案弹窗与安排复制、数据访问层扩展 |
| 第三阶段 | `feature/stage-3-collaboration` | → `main` [#3](https://github.com/chenshijiao26/j3-scheduler/pull/3) | 创建人权限、编辑 / 复制 / 删除 / 取消 / 恢复场次、锁定排班、空席位报名、报名者调整 / 取消、席位冲突校验 |

提交信息采用 Conventional Commits 规范，各阶段实际提交如下：

```text
# 第一阶段
chore: 初始化仓库与 .gitignore 规则
chore: 配置 Vite/React 工程与 Node 静态服务
feat: 接入云数据库并建立数据模型与访问层
feat: 实现第一阶段日程页、群友身份与新建场次

# 第二阶段
feat: 补充队友与心法的数据访问层
feat: 实现队友名册、心法图鉴与队友档案
docs: 更新第二阶段 README 说明
docs: 在 README 中补充第二阶段 PR 链接

# 第三阶段
feat: 补充场次协作与席位报名的数据访问层和规则
feat: 实现创建人权限、场次协作与空席位报名
docs: 更新第三阶段 README 说明
docs: 在 README 中补充第三阶段 PR 链接
```

---

## 九、已知限制与说明

- **群友身份不是安全认证**：「当前身份」是本地选择的昵称，同一浏览器切换昵称即切换身份；它只用于业务归属（创建人 / 报名人），真正的云端写入权限由云服务登录态控制。
- **实时性**：云 SDK 暂未提供数据库实时订阅，当前采用 10 秒轮询 + 页面聚焦刷新，多人协作时另一端的改动会在数秒内出现。
- **本地开发**：`localhost` 不在云服务允许的来源域名内，本地可能只能看到界面而读不到线上数据；请以线上地址为准。
- **业务层权限而非数据库权限**：「只有创建人能编辑 / 删除 / 取消 / 锁定、只有报名者本人能调整 / 取消自己的席位」由页面按钮可见性 + App 处理函数二次校验实现；数据库 RLS 仍是「登录可写」，所以不排除有人绕过网页直接调用接口改数据。要彻底防住需要接入真实账号体系或把写操作放到服务端。
- **已取消场次仍会展示**：取消场次不删数据，而是保留淡色「已取消」卡片；统计数字、队友档案与心法出场统计只计算进行中的场次。不需要的场次可由创建人删除。
- **席位冲突只做同队友同时间校验**：同一队友同一日期、时间有重叠的另一场进行中约战会被拦截；不校验「个人时间偏好 / 跨天连打」等更复杂规则。
- **并发报名 / 编辑**：报名、调整、取消的更新条件带上了空席位 / 未锁定 / 报名者本人等约束，命中 0 行会提示刷新；编辑与锁定排班不是数据库事务，极端并发下以最后写入为准。
- **锁定排班的含义**：锁定作用于整场（三个席位一起），只限制报名者自行调整 / 取消与空位报名，不阻止创建人编辑（创建人编辑时保留未改动的报名者）。
- **心法暂无删除**：规格只要求「新增和编辑心法」，当前不提供删除心法入口，避免误删导致历史席位心法丢失。
- **删除队友的连带影响**：会先把该队友已排的席位清空为空席位，再删除其名册资料与擅长心法标注；其创建过的场次仍保留，「由 XX 创建」按昵称快照显示。
- **重名判断**：队友昵称、心法名称为前端判重 + 数据库唯一约束双重保证；极小概率并发重名时数据库会报错并提示。
- **可选的后续改进**：接入实时订阅替代 10 秒轮询；补 Vitest + Playwright 自动化测试；把权限校验下沉到服务端；已取消场次增加筛选 / 折叠；周历条显示已取消标记等。
