-- V2 阶段 2：游戏身份、身份心法绑定与场次 / 席位引用身份（PostgreSQL）

CREATE TABLE IF NOT EXISTS game_identities (
  id BIGSERIAL PRIMARY KEY,
  user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  nickname TEXT NOT NULL,
  game_account TEXT,
  server_name TEXT,
  avatar_color TEXT,
  is_archived BOOLEAN NOT NULL DEFAULT FALSE,
  legacy_teammate_id BIGINT UNIQUE,
  created_at TIMESTAMPTZ NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL,
  UNIQUE (user_id, nickname)
);
CREATE INDEX IF NOT EXISTS idx_game_identities_user ON game_identities(user_id);

CREATE TABLE IF NOT EXISTS identity_skills (
  identity_id BIGINT NOT NULL REFERENCES game_identities(id) ON DELETE CASCADE,
  skill_id BIGINT NOT NULL REFERENCES skills(id) ON DELETE CASCADE,
  PRIMARY KEY (identity_id, skill_id)
);

ALTER TABLE sessions ADD COLUMN IF NOT EXISTS creator_user_id BIGINT REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE sessions ADD COLUMN IF NOT EXISTS creator_identity_id BIGINT REFERENCES game_identities(id) ON DELETE SET NULL;

ALTER TABLE session_seats ADD COLUMN IF NOT EXISTS identity_id BIGINT REFERENCES game_identities(id) ON DELETE SET NULL;
ALTER TABLE session_seats ADD COLUMN IF NOT EXISTS signed_up_by_user_id BIGINT REFERENCES users(id) ON DELETE SET NULL;
