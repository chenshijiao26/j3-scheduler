-- V2 阶段 4：审计日志查询索引
-- 管理后台审计日志页支持按操作分类 / 操作人 / 对象筛选，补上对应索引避免全表扫描
CREATE INDEX IF NOT EXISTS idx_audit_logs_action ON audit_logs(action);
CREATE INDEX IF NOT EXISTS idx_audit_logs_actor ON audit_logs(actor_id);
CREATE INDEX IF NOT EXISTS idx_audit_logs_target ON audit_logs(target_type, target_id);
