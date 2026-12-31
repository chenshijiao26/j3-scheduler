-- V2.1 阶段 2：数据层级改为「用户 → 剑网三账号(jx3_accounts) → 角色(characters)」，席位改为绑定角色（PostgreSQL）
-- 旧的 game_identities / identity_skills 保留作历史迁移来源，不再被新逻辑写入；
-- 迁移脚本 migrateIdentitiesToCharacters() 会把旧身份按规则映射为「默认账号 + 角色」。

CREATE TABLE IF NOT EXISTS jx3_accounts (
  id BIGSERIAL PRIMARY KEY,
  user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  note TEXT,
  created_at TIMESTAMPTZ NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL,
  UNIQUE (user_id, name)
);
CREATE INDEX IF NOT EXISTS idx_jx3_accounts_user ON jx3_accounts(user_id);

CREATE TABLE IF NOT EXISTS characters (
  id BIGSERIAL PRIMARY KEY,
  jx3_account_id BIGINT NOT NULL REFERENCES jx3_accounts(id) ON DELETE CASCADE,
  user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  nickname TEXT NOT NULL,
  server_name TEXT,
  skill_id BIGINT NOT NULL REFERENCES skills(id),
  avatar_color TEXT,
  is_archived BOOLEAN NOT NULL DEFAULT FALSE,
  legacy_identity_id BIGINT,
  legacy_skill_id BIGINT,
  created_at TIMESTAMPTZ NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL,
  UNIQUE (jx3_account_id, nickname)
);
CREATE INDEX IF NOT EXISTS idx_characters_user ON characters(user_id);
CREATE INDEX IF NOT EXISTS idx_characters_account ON characters(jx3_account_id);
CREATE INDEX IF NOT EXISTS idx_characters_skill ON characters(skill_id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_characters_legacy
  ON characters(legacy_identity_id, legacy_skill_id)
  WHERE legacy_identity_id IS NOT NULL;

ALTER TABLE session_seats ADD COLUMN IF NOT EXISTS character_id BIGINT REFERENCES characters(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS idx_session_seats_character ON session_seats(character_id);

ALTER TABLE sessions ADD COLUMN IF NOT EXISTS creator_character_id BIGINT REFERENCES characters(id) ON DELETE SET NULL;
