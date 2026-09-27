'use client'

import { SignedIn, SignedOut, SignInButton, UserButton, useAuth } from '@clerk/nextjs'
import { useEffect } from 'react'
import type { MeDto } from '@/application/platform/dtos/me'
import styles from './auth-area.module.css'
import { usePlatformApiClient } from './platform-services'

type ProvisionedMe = MeDto & { readonly created: boolean }
const inFlight = new Map<string, Promise<ProvisionedMe>>()
const CURRENT_ORGANIZATION = 'ai-cost-dashboard:current-organization'

/** Clerk 로드 전후에 문맥 막대가 같은 공간을 차지하도록 고정 폭 영역 안에 표시한다. */
export function AuthArea() {
  const { isLoaded, isSignedIn, sessionId } = useAuth()
  const api = usePlatformApiClient()

  useEffect(() => {
    if (!isLoaded || !isSignedIn || sessionId === null) return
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
      .catch(() => {
        // 다음 요청은 API 클라이언트의 ACCOUNT_NOT_READY 처리로 등록을 다시 시도한다.
      })
  }, [api, isLoaded, isSignedIn, sessionId])

  return (
    <>
      <SignedOut>
        <SignInButton mode="redirect">
          <button className={styles.signIn} type="button">
            로그인
          </button>
        </SignInButton>
      </SignedOut>
      <SignedIn>
        <UserButton />
      </SignedIn>
    </>
  )
}
