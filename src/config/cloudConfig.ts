/**
 * 云服务公开配置（由 WorkBuddy 云服务激活时下发）。
 *
 * 这三项都是「可公开」的值：
 *  - endpoint：当前应用的云服务数据面地址（数据库请求发到这里）
 *  - publishableKey：标识哪个应用，本身不带权限
 *  - oauthRelayBaseUrl：WorkBuddy 账号一键登录的中转地址
 *
 * 真正的密钥只保存在服务端，不会也不应该出现在前端代码里。
 */
export const cloudPublicConfig = {
  endpoint: 'https://j3-arena-scheduler.app.workbuddy.host',
  publishableKey: 'wbpk_xDq2DADzjX12BsXepruSSH_31Ua50c6SiWyFV6Yt4T2DeANJ2GcG6rQ',
  oauthRelayBaseUrl: 'https://www.workbuddy.cn/v2/as/genie-baas/oauth',
} as const
