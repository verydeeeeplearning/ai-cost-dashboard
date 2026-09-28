'use client'

import { Show, SignInButton, UserButton, useAuth } from '@clerk/nextjs'
import { useEffect, useState } from 'react'
import type { MeDto } from '@/application/platform/dtos/me'
import { platformScreenError } from '@/presentation/platform/platform-error'
import styles from './auth-area.module.css'
import { usePlatformApiClient } from './platform-services'

type ProvisionedMe = MeDto & { readonly created: boolean }
const inFlight = new Map<string, Promise<ProvisionedMe>>()
const CURRENT_ORGANIZATION = 'ai-cost-dashboard:current-organization'

/** Clerk 로드 전후에 문맥 막대가 같은 공간을 차지하도록 고정 폭 영역 안에 표시한다. */
export function AuthArea() {
  const { isLoaded, isSignedIn, sessionId } = useAuth()
  const api = usePlatformApiClient()
  const [bootstrapError, setBootstrapError] = useState<{
    readonly sessionId: string
    readonly message: string
  } | null>(null)

  useEffect(() => {
    if (!isLoaded || !isSignedIn || sessionId === null) return
    let mounted = true
    const flag = `ai-cost-dashboard:provisioned:${sessionId}`
    if (sessionStorage.getItem(flag) === 'done') return
    let pending = inFlight.get(sessionId)
    if (pending === undefined) {
      pending = api.request<ProvisionedMe>('/api/me', { method: 'POST', body: {} })
      inFlight.set(sessionId, pending)
      void pending.then(
        () => inFlight.delete(sessionId),
        () => inFlight.delete(sessionId),
      )
    }
    void pending
      .then((me) => {
        sessionStorage.setItem(flag, 'done')
        const current = localStorage.getItem(CURRENT_ORGANIZATION)
        if (!me.organizations.some((organization) => organization.id === current)) {
          const first = me.organizations[0]?.id
          if (first !== undefined) localStorage.setItem(CURRENT_ORGANIZATION, first)
        }
      })
      .catch((error: unknown) => {
        if (mounted) {
          setBootstrapError({ sessionId, message: platformScreenError(error).message })
        }
      })
    return () => {
      mounted = false
    }
  }, [api, isLoaded, isSignedIn, sessionId])

  return (
    <>
      <Show when="signed-out">
        <SignInButton mode="redirect">
          <button className={styles.signIn} type="button">
            로그인
          </button>
        </SignInButton>
      </Show>
      <Show when="signed-in">
        <UserButton />
      </Show>
      {bootstrapError !== null && bootstrapError.sessionId === sessionId ? (
        <p className={styles.bootstrapError} role="alert">
          {bootstrapError.message}
        </p>
      ) : null}
    </>
  )
}
