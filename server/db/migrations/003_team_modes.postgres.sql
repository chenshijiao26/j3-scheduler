-- V2 阶段 3：组队模式、动态队伍人数与管理员调整标记（PostgreSQL）

ALTER TABLE sessions ADD COLUMN IF NOT EXISTS mode TEXT NOT NULL DEFAULT '33PVP';
ALTER TABLE sessions ADD COLUMN IF NOT EXISTS team_size INTEGER NOT NULL DEFAULT 3;
ALTER TABLE sessions ADD COLUMN IF NOT EXISTS admin_adjusted BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE sessions ADD COLUMN IF NOT EXISTS admin_adjusted_by TEXT;

-- 动态席位：把 seat_index 的检查约束从 1~3 放宽到 1~25
ALTER TABLE session_seats DROP CONSTRAINT IF EXISTS session_seats_seat_index_check;
ALTER TABLE session_seats ADD CONSTRAINT session_seats_seat_index_check CHECK (seat_index BETWEEN 1 AND 25);

-- 兼容历史场次：按已有席位数回填实际队伍人数（席位行数在 2~25 之间时以席位数为准，否则保留 3 人）
UPDATE sessions
SET team_size = CASE
  WHEN (SELECT COUNT(*) FROM session_seats ss WHERE ss.session_id = sessions.id) BETWEEN 2 AND 25
    THEN (SELECT COUNT(*) FROM session_seats ss WHERE ss.session_id = sessions.id)
  ELSE 3
END;
