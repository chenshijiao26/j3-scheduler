-- V2 阶段 2：游戏身份、身份心法绑定，以及场次 / 席位引用身份与所属用户（SQLite）

-- 9. 游戏身份表：一个用户可以有多个游戏身份（角色），身份只能由本人创建和管理，管理员可治理
CREATE TABLE IF NOT EXISTS game_identities (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  nickname TEXT NOT NULL,
  game_account TEXT,
  server_name TEXT,
  avatar_color TEXT,
  is_archived INTEGER NOT NULL DEFAULT 0,
  legacy_teammate_id INTEGER UNIQUE,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (user_id, nickname)
);
CREATE INDEX IF NOT EXISTS idx_game_identities_user ON game_identities(user_id);

-- 10. 身份拥有 / 可用的心法（多选）；席位只能绑定「身份 + 该身份拥有的一个心法」
CREATE TABLE IF NOT EXISTS identity_skills (
  identity_id INTEGER NOT NULL REFERENCES game_identities(id) ON DELETE CASCADE,
  skill_id INTEGER NOT NULL REFERENCES skills(id) ON DELETE CASCADE,
  PRIMARY KEY (identity_id, skill_id)
);

-- 场次记录创建人账号与创建身份
ALTER TABLE sessions ADD COLUMN creator_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE sessions ADD COLUMN creator_identity_id INTEGER REFERENCES game_identities(id) ON DELETE SET NULL;

-- 席位绑定身份（不再直接绑定昵称），并记录报名者账号
ALTER TABLE session_seats ADD COLUMN identity_id INTEGER REFERENCES game_identities(id) ON DELETE SET NULL;
ALTER TABLE session_seats ADD COLUMN signed_up_by_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL;
