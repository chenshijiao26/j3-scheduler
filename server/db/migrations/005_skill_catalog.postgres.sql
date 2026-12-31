-- V2.1 阶段 1：心法图鉴补全门派与定位标签（PostgreSQL）
-- sect：所属门派 / 流派（如 七秀、万花、无相楼），由迁移脚本按标准目录幂等回填；
-- role_tag：定位标签，仅允许 输出 / 奶 / T（NULL 兼容历史数据，启动时自动补齐）。
ALTER TABLE skills ADD COLUMN IF NOT EXISTS sect TEXT;
ALTER TABLE skills ADD COLUMN IF NOT EXISTS role_tag TEXT CHECK (role_tag IS NULL OR role_tag IN ('输出', '奶', 'T'));
CREATE INDEX IF NOT EXISTS idx_skills_sect ON skills(sect);
