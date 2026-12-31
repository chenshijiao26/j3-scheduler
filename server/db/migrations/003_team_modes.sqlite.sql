-- V2 阶段 3：组队模式、动态队伍人数与管理员调整标记（SQLite）

-- 组队模式 key（见 server/teamModes.mjs 与 src/lib/teamModes.ts）；历史 V1 / V2 场次统一按 33PVP 处理
ALTER TABLE sessions ADD COLUMN mode TEXT NOT NULL DEFAULT '33PVP';
-- 实际队伍人数：2 ~ 模式上限，2 人模式固定 2；历史场次默认 3 人
ALTER TABLE sessions ADD COLUMN team_size INTEGER NOT NULL DEFAULT 3;
-- 是否被管理员（非创建人）强制调整过：编辑 / 取消 / 恢复 / 锁定都会置位，前端据此展示「管理员调整」
ALTER TABLE sessions ADD COLUMN admin_adjusted INTEGER NOT NULL DEFAULT 0;
ALTER TABLE sessions ADD COLUMN admin_adjusted_by TEXT;

-- 动态席位：SQLite 不能直接修改 CHECK 约束，重建 session_seats 把 seat_index 放宽到 1~25
-- （保留 002 新增的 identity_id / signed_up_by_user_id 以及已有数据与自增主键）
CREATE TABLE session_seats_new (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  session_id INTEGER NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
  seat_index INTEGER NOT NULL CHECK (seat_index BETWEEN 1 AND 25),
  teammate_id INTEGER REFERENCES teammates(id) ON DELETE SET NULL,
  skill_id INTEGER REFERENCES skills(id) ON DELETE SET NULL,
  is_locked INTEGER NOT NULL DEFAULT 0,
  signed_up_by TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  identity_id INTEGER REFERENCES game_identities(id) ON DELETE SET NULL,
  signed_up_by_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  UNIQUE (session_id, seat_index)
);
INSERT INTO session_seats_new (id, session_id, seat_index, teammate_id, skill_id, is_locked, signed_up_by, created_at, updated_at, identity_id, signed_up_by_user_id)
SELECT id, session_id, seat_index, teammate_id, skill_id, is_locked, signed_up_by, created_at, updated_at, identity_id, signed_up_by_user_id
FROM session_seats;
DROP TABLE session_seats;
ALTER TABLE session_seats_new RENAME TO session_seats;
CREATE INDEX IF NOT EXISTS idx_session_seats_session ON session_seats(session_id);

-- 兼容历史场次：按已有席位数回填实际队伍人数（席位行数在 2~25 之间时以席位数为准，否则保留 3 人）
UPDATE sessions
SET team_size = CASE
  WHEN (SELECT COUNT(*) FROM session_seats ss WHERE ss.session_id = sessions.id) BETWEEN 2 AND 25
    THEN (SELECT COUNT(*) FROM session_seats ss WHERE ss.session_id = sessions.id)
  ELSE 3
END;
