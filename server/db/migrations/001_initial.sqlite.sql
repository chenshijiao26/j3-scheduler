-- V2 阶段 1 初始表结构（SQLite）
-- 标准关系模型：不依赖任何云厂商专有能力，可平滑迁移到 PostgreSQL。

-- 1. 网站账号表：自建用户名 + bcrypt 密码哈希 + 角色
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  username TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'user' CHECK (role IN ('user', 'admin', 'super_admin')),
  is_active INTEGER NOT NULL DEFAULT 1,
  must_change_password INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  last_login_at TEXT
);

-- 2. 登录会话表：服务端保存 token 的 SHA-256 摘要，支持强制下线 / 失效会话
CREATE TABLE IF NOT EXISTS auth_sessions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  token_hash TEXT NOT NULL UNIQUE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  revoked_at TEXT,
  user_agent TEXT,
  ip TEXT
);
CREATE INDEX IF NOT EXISTS idx_auth_sessions_user ON auth_sessions(user_id);

-- 3. 审计日志表（阶段 4 接入后台展示，阶段 1 先落库）
CREATE TABLE IF NOT EXISTS audit_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  actor_id INTEGER,
  actor_name TEXT NOT NULL,
  action TEXT NOT NULL,
  target_type TEXT,
  target_id TEXT,
  detail TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_audit_logs_created ON audit_logs(created_at DESC);

-- 4. 心法图鉴（承接 V1 skills 表）
CREATE TABLE IF NOT EXISTS skills (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL UNIQUE,
  icon_text TEXT NOT NULL,
  color TEXT NOT NULL DEFAULT '#3B82F6',
  category TEXT,
  description TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

-- 5. 队友名册（承接 V1 teammates 表，阶段 2 将改造为「游戏身份」）
CREATE TABLE IF NOT EXISTS teammates (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  nickname TEXT NOT NULL UNIQUE,
  role_name TEXT,
  avatar_color TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

-- 6. 队友擅长心法（承接 V1 teammate_skills 表）
CREATE TABLE IF NOT EXISTS teammate_skills (
  teammate_id INTEGER NOT NULL REFERENCES teammates(id) ON DELETE CASCADE,
  skill_id INTEGER NOT NULL REFERENCES skills(id) ON DELETE CASCADE,
  PRIMARY KEY (teammate_id, skill_id)
);

-- 7. 约战场次（承接 V1 sessions 表）
CREATE TABLE IF NOT EXISTS sessions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  play_date TEXT NOT NULL,
  start_time TEXT NOT NULL,
  end_time TEXT NOT NULL,
  note TEXT,
  creator_name TEXT NOT NULL,
  creator_teammate_id INTEGER REFERENCES teammates(id) ON DELETE SET NULL,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'cancelled')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_sessions_date ON sessions(play_date, start_time);

-- 8. 场次席位（承接 V1 session_seats 表，阶段 2/3 将扩展身份绑定与动态人数）
CREATE TABLE IF NOT EXISTS session_seats (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  session_id INTEGER NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
  seat_index INTEGER NOT NULL CHECK (seat_index BETWEEN 1 AND 3),
  teammate_id INTEGER REFERENCES teammates(id) ON DELETE SET NULL,
  skill_id INTEGER REFERENCES skills(id) ON DELETE SET NULL,
  is_locked INTEGER NOT NULL DEFAULT 0,
  signed_up_by TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (session_id, seat_index)
);
CREATE INDEX IF NOT EXISTS idx_session_seats_session ON session_seats(session_id);
