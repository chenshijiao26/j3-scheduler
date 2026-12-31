/**
 * 剑网三区服名工具（V2.1 阶段 2）：
 *  - 区服统一填写「区服名」（如 梦江南、唯我独尊、飞龙在天），避免出现「电信区 / 双线区」这类大区导致展示混乱；
 *  - 表单提供常见区服下拉（datalist）+ 自定义输入；校验规则与服务端 server/routes/appRoutes.mjs 保持一致。
 */
export const JX3_SERVER_PRESETS: string[] = [
  '梦江南',
  '唯我独尊',
  '蝶恋花',
  '长安城',
  '飞龙在天',
  '乾坤一掷',
  '天鹅坪',
  '龙争虎斗',
  '绝代天骄',
  '华山论剑',
  '剑胆琴心',
  '破阵子',
  '战无不胜',
  '风起稻香',
  '枫泾古镇',
  '龙虎山',
  '幽月轮',
  '斗转星移',
  '平步青云',
  '金榜题名',
  '青梅煮酒',
  '双剑合璧',
  '纵月',
  '山海相逢',
  '万象长安',
]

export const SERVER_NAME_PATTERN = /^[\u4e00-\u9fa5A-Za-z0-9·]{2,12}$/
const SERVER_REGION_PATTERN = /^(电信|双线|网通|移动|点卡|月卡|大区)/

/** 校验区服名：空值 / 含大区词 / 带空格或超长都返回中文错误，合法返回 null */
export function validateServerName(raw: string): string | null {
  const value = raw.trim()
  if (!value) return '请填写区服名（例如：梦江南、唯我独尊、飞龙在天）'
  if (SERVER_REGION_PATTERN.test(value) || !SERVER_NAME_PATTERN.test(value)) {
    return '区服请填写具体区服名（例如 梦江南、唯我独尊、飞龙在天），不要填「电信区 / 双线区」等大区或带空格的名字'
  }
  return null
}

/** 展示用区服名：历史迁移角色可能暂时没有区服 */
export function formatServerName(serverName: string | null | undefined): string {
  const value = (serverName || '').trim()
  return value || '区服待补充'
}

/** 历史迁移角色区服是否需要补全（空值或不符合当前区服名规范） */
export function needsServerFix(serverName: string | null | undefined): boolean {
  return validateServerName(serverName || '') !== null
}
