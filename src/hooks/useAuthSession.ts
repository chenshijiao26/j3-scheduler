import { useCallback, useEffect, useState } from 'react'
import type { CloudSession } from '@tencent-ai/workbuddy-cloud-sdk'
import { cloud } from '../lib/cloudClient'

export type AuthStatus = 'initializing' | 'authenticated' | 'anonymous'

interface AuthSessionState {
  status: AuthStatus
  session: CloudSession | null
  callbackError: string | null
}

/**
 * 云服务登录态（不是「群友身份」，群友身份见 useCurrentIdentity）。
 *
 * 为什么需要它：云数据库的安全策略只允许「已登录」的请求写入数据，
 * 所以新建 / 编辑场次这类写操作前需要一次免密登录（WorkBuddy 账号一键登录
 * 或邮箱验证码）。登录态由 SDK 保存在本机，刷新后自动恢复。
 */
export function useAuthSession() {
  const [state, setState] = useState<AuthSessionState>({
    status: 'initializing',
    session: null,
    callbackError: null,
  })

  useEffect(() => {
    let cancelled = false

    async function bootstrap() {
      const url = new URL(window.location.href)
      const provider = url.searchParams.get('provider')
      const hasAuthParams = url.searchParams.has('code') || url.searchParams.has('error')

      // 1. 第三方登录回调：必须在任何页面守卫之前处理，一次性 code 只能兑换一次
      if (hasAuthParams) {
        if (provider === 'workbuddy') {
          const { data, error } = await cloud.auth.handleWorkBuddyCallback()
          if (cancelled) return
          if (error) {
            setState((prev) => ({ ...prev, callbackError: `登录失败：${error.message}` }))
          } else if (data) {
            setState({ status: 'authenticated', session: data, callbackError: null })
          }
        } else {
          setState((prev) => ({ ...prev, callbackError: '登录回调不完整或登录方式不受支持，请重新登录。' }))
        }

        // 无论兑换成功与否，都清掉 URL 上的回调参数，避免刷新页面时重复兑换已用过的 code
        for (const key of ['code', 'state', 'provider', 'error', 'error_description']) {
          url.searchParams.delete(key)
        }
        window.history.replaceState(null, '', `${url.pathname}${url.search}${url.hash}`)
      }

      // 2. 恢复本机已有会话：刷新页面后登录态不丢失
      const { data, error } = await cloud.auth.getSession()
      if (cancelled) return
      if (error) {
        setState((prev) => ({
          status: prev.session ? 'authenticated' : 'anonymous',
          session: prev.session,
          callbackError: prev.callbackError ?? `读取登录状态失败：${error.message}`,
        }))
        return
      }
      setState((prev) => ({
        status: data ? 'authenticated' : 'anonymous',
        session: data ?? null,
        callbackError: prev.callbackError,
      }))
    }

    void bootstrap()

    // 3. 订阅登录态变化：登录、退出、续期都会同步到页面
    const unsubscribe = cloud.auth.onAuthStateChange((_event, nextSession) => {
      if (cancelled) return
      setState((prev) => ({
        ...prev,
        status: nextSession ? 'authenticated' : 'anonymous',
        session: nextSession ?? null,
      }))
    })

    return () => {
      cancelled = true
      unsubscribe()
    }
  }, [])

  /**
   * WorkBuddy 账号一键登录：跳转授权页 → 回到站点根地址 → 回调里换取会话。
   * 对应需求：无需复杂密码；群友只需一次点击（或邮箱验证码）即可获得写入权限。
   */
  const signInWithWorkBuddy = useCallback(async () => {
    const back = new URL(window.location.href)
    back.pathname = '/'
    back.search = ''
    back.hash = ''
    const { data, error } = await cloud.auth.signInWithOAuth({
      provider: 'workbuddy',
      redirectTo: back.toString(),
    })
    if (error) throw new Error(error.message)
    if (!data?.url) throw new Error('未能获取授权地址，请稍后重试')
    // 必须同标签页跳转：授权证明保存在当前标签页的 sessionStorage 里
    window.location.assign(data.url)
  }, [])

  /** 退出云服务登录（之后仍可只读查看，但不能再写入） */
  const signOut = useCallback(async () => {
    await cloud.auth.signOut()
    setState({ status: 'anonymous', session: null, callbackError: null })
  }, [])

  const clearCallbackError = useCallback(() => {
    setState((prev) => ({ ...prev, callbackError: null }))
  }, [])

  return {
    status: state.status,
    session: state.session,
    callbackError: state.callbackError,
    signInWithWorkBuddy,
    signOut,
    clearCallbackError,
  }
}
