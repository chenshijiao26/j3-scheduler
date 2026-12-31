-- V2.1 阶段 2：数据层级改为「用户 → 剑网三账号(jx3_accounts) → 角色(characters)」，席位改为绑定角色（SQLite）
-- 旧的 game_identities / identity_skills 保留作历史迁移来源，不再被新逻辑写入；
-- 迁移脚本 migrateIdentitiesToCharacters() 会把旧身份按下文规则映射为「默认账号 + 角色」。

-- 11. 剑网三账号：属于某个登录用户，账号名称 / 备注完全自定义，仅作内部逻辑分组与同账号互斥依据
CREATE TABLE IF NOT EXISTS jx3_accounts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  note TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (user_id, name)
);
CREATE INDEX IF NOT EXISTS idx_jx3_accounts_user ON jx3_accounts(user_id);

-- 12. 角色：属于某个剑网三账号，默认一角色一心法（skill_id 必填）；区服统一为「区服名」，历史数据可暂时留空待补充
CREATE TABLE IF NOT EXISTS characters (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  jx3_account_id INTEGER NOT NULL REFERENCES jx3_accounts(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  nickname TEXT NOT NULL,
  server_name TEXT,
  skill_id INTEGER NOT NULL REFERENCES skills(id),
  avatar_color TEXT,
  is_archived INTEGER NOT NULL DEFAULT 0,
  legacy_identity_id INTEGER,
  legacy_skill_id INTEGER,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (jx3_account_id, nickname)
);
CREATE INDEX IF NOT EXISTS idx_characters_user ON characters(user_id);
CREATE INDEX IF NOT EXISTS idx_characters_account ON characters(jx3_account_id);
CREATE INDEX IF NOT EXISTS idx_characters_skill ON characters(skill_id);
-- 旧身份 × 旧心法 唯一映射一角色，保证迁移可重复执行且不会重复建角色
CREATE UNIQUE INDEX IF NOT EXISTS idx_characters_legacy
  ON characters(legacy_identity_id, legacy_skill_id)
  WHERE legacy_identity_id IS NOT NULL;

-- 席位改为绑定角色（历史 identity_id 列保留只读，新写入不再使用）
ALTER TABLE session_seats ADD COLUMN character_id INTEGER REFERENCES characters(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS idx_session_seats_character ON session_seats(character_id);

-- 场次记录创建角色（创建身份改为创建角色）
ALTER TABLE sessions ADD COLUMN creator_character_id INTEGER REFERENCES characters(id) ON DELETE SET NULL;
