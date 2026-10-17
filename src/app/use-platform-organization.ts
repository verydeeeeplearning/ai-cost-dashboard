'use client'
import { useAuth } from '@clerk/nextjs'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { MeDto } from '@/application/platform/dtos/me'
import { platformScreenError } from '@/presentation/platform/platform-error'
import { usePlatformApiClient } from './platform-services'

const CURRENT_ORGANIZATION = 'ai-cost-dashboard:current-organization'
export function selectPlatformOrganization(id: string): void {
  if (localStorage.getItem(CURRENT_ORGANIZATION) === id) return
  localStorage.setItem(CURRENT_ORGANIZATION, id)
  window.dispatchEvent(new Event('ai-cost-dashboard:organization-changed'))
}

/** 현재 세션의 조직과 권한을 읽고, 조직 선택·탭 간 변경 뒤 다시 조회한다. */
export function usePlatformOrganization() {
  const { isLoaded, isSignedIn, userId, sessionId } = useAuth()
  const api = usePlatformApiClient()
  const [version, setVersion] = useState(0)
  const identity = useMemo(
    () => ({ api, isLoaded, isSignedIn, userId, sessionId, version }),
    [api, isLoaded, isSignedIn, userId, sessionId, version],
  )
  type PendingRead = {
    identity: typeof identity
    active: boolean
    promise: Promise<MeDto>
  }
  const pending = useRef<PendingRead | null>(null)
  const [result, setResult] = useState<{
    identity: typeof identity
    me: MeDto | null
    error: string | null
  } | null>(null)
  const reload = useCallback(() => setVersion((value) => value + 1), [])
  useEffect(() => {
    if (!identity.isLoaded || !identity.isSignedIn || !identity.userId) {
      pending.current = null
      return
    }
    let read = pending.current
    if (read?.identity !== identity) {
      const created: PendingRead = {
        identity,
        active: true,
        promise: identity.api
          .request<MeDto>('/api/me')
          .then((current) =>
            current.provisioned || !created.active || pending.current !== created
              ? current
              : identity.api.request<MeDto>('/api/me', { method: 'POST', body: {} }),
          ),
      }
      pending.current = created
      read = created
      const release = () => {
        if (pending.current === created) pending.current = null
      }
      void created.promise.then(release, release)
    }
    // StrictMode의 effect 재연결에서만 진행 중 요청을 이어 받고, 완료한 응답은 보관하지 않습니다.
    read.active = true
    let active = true
    void read.promise.then(
      (me) => {
        if (active) setResult({ identity, me, error: null })
      },
      (cause: unknown) => {
        if (active) setResult({ identity, me: null, error: platformScreenError(cause).message })
      },
    )
    const storage = (event: StorageEvent) => {
      if (event.key === CURRENT_ORGANIZATION) reload()
    }
    window.addEventListener('ai-cost-dashboard:organization-changed', reload)
    window.addEventListener('storage', storage)
    return () => {
      active = false
      read.active = false
      window.removeEventListener('ai-cost-dashboard:organization-changed', reload)
      window.removeEventListener('storage', storage)
    }
  }, [identity, reload])
  const current = isLoaded && isSignedIn && result?.identity === identity ? result.me : null
  const error = result?.identity === identity ? result.error : null
  const selected = typeof window === 'undefined' ? null : localStorage.getItem(CURRENT_ORGANIZATION)
  const organization =
    current?.organizations.find((item) => item.id === selected) ?? current?.organizations[0] ?? null
  return { api, isLoaded, isSignedIn, me: current, organization, error, reload }
}
