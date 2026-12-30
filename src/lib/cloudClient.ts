import { createWorkBuddyCloud } from '@tencent-ai/workbuddy-cloud-sdk'
import { cloudPublicConfig } from '../config/cloudConfig'
import type { AppDatabase } from '../types/database'

/**
 * 全站唯一的云服务客户端。
 *
 * 认证（cloud.auth）与数据库（cloud.database）共用这一个实例：
 * 登录后，数据库请求会自动带上当前会话身份，业务代码不需要手动传 token。
 * 泛型 AppDatabase 让 from('sessions') 等调用拥有字段级类型提示。
 */
export const cloud = createWorkBuddyCloud<AppDatabase>({
  endpoint: cloudPublicConfig.endpoint,
  oauthRelayBaseUrl: cloudPublicConfig.oauthRelayBaseUrl,
  publishableKey: cloudPublicConfig.publishableKey,
})
