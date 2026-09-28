'use client'
import { useAuth } from '@clerk/nextjs'
import { useCallback, useEffect, useState } from 'react'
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
  const { isLoaded, isSignedIn, userId } = useAuth()
  const api = usePlatformApiClient()
  const [me, setMe] = useState<{ userId: string; value: MeDto } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [version, setVersion] = useState(0)
  const reload = useCallback(() => setVersion((value) => value + 1), [])
  useEffect(() => {
    if (!isLoaded || !isSignedIn || !userId) return
    let active = true
    void api
      .request<MeDto>('/api/me')
      .then(async (current) =>
        current.provisioned ? current : api.request<MeDto>('/api/me', { method: 'POST', body: {} }),
      )
      .then(
        (current) => {
          if (active) {
            setMe({ userId, value: current })
            setError(null)
          }
        },
        (cause: unknown) => {
          if (active) setError(platformScreenError(cause).message)
        },
      )
    const storage = (event: StorageEvent) => {
      if (event.key === CURRENT_ORGANIZATION) reload()
    }
    window.addEventListener('ai-cost-dashboard:organization-changed', reload)
    window.addEventListener('storage', storage)
    return () => {
      active = false
      window.removeEventListener('ai-cost-dashboard:organization-changed', reload)
      window.removeEventListener('storage', storage)
    }
  }, [api, isLoaded, isSignedIn, userId, reload, version])
  const current = me !== null && me.userId === userId ? me.value : null
  const selected = typeof window === 'undefined' ? null : localStorage.getItem(CURRENT_ORGANIZATION)
  const organization =
    current?.organizations.find((item) => item.id === selected) ?? current?.organizations[0] ?? null
  return { api, isLoaded, isSignedIn, me: current, organization, error, reload }
}
