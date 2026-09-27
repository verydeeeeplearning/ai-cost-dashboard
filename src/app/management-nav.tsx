'use client'

import { useAuth } from '@clerk/nextjs'
import { useCallback, useEffect, useState } from 'react'
import type { MeDto } from '@/application/platform/dtos/me'
import { NavRail } from '@/presentation/components/nav-rail'
import { usePlatformApiClient } from './platform-services'

const CURRENT_ORGANIZATION = 'ai-cost-dashboard:current-organization'
const ORGANIZATION_CHANGED = 'ai-cost-dashboard:organization-changed'
const ORGANIZATION_UPDATED = 'ai-cost-dashboard:organization-updated'

/** 로그인한 화면의 조직 선택과 권한별 관리 링크를 API 응답에 연결한다. */
export function ManagementNavRail({
  currentPath,
  hrefFor,
}: {
  readonly currentPath: string
  readonly hrefFor: (path: string) => string
}) {
  const { isLoaded, isSignedIn } = useAuth()
  const api = usePlatformApiClient()
  const [me, setMe] = useState<MeDto | null>(null)
  const [currentOrganizationId, setCurrentOrganizationId] = useState<string | null>(null)

  const load = useCallback(async () => {
    const current = await api.request<MeDto>('/api/me')
    const account = current.provisioned
      ? current
      : await api.request<MeDto>('/api/me', { method: 'POST', body: {} })
    const saved = localStorage.getItem(CURRENT_ORGANIZATION)
    const selected = account.organizations.some((organization) => organization.id === saved)
      ? saved
      : (account.organizations[0]?.id ?? null)
    if (selected !== null) localStorage.setItem(CURRENT_ORGANIZATION, selected)
    setMe(account)
    setCurrentOrganizationId(selected)
  }, [api])

  useEffect(() => {
    if (!isLoaded || !isSignedIn) return
    void Promise.resolve()
      .then(load)
      .catch(() => {
        setMe(null)
        setCurrentOrganizationId(null)
      })
    const refresh = () => void load().catch(() => setMe(null))
    const onStorage = (event: StorageEvent) => {
      if (event.key === CURRENT_ORGANIZATION) refresh()
    }
    window.addEventListener(ORGANIZATION_CHANGED, refresh)
    window.addEventListener(ORGANIZATION_UPDATED, refresh)
    window.addEventListener('storage', onStorage)
    return () => {
      window.removeEventListener(ORGANIZATION_CHANGED, refresh)
      window.removeEventListener(ORGANIZATION_UPDATED, refresh)
      window.removeEventListener('storage', onStorage)
    }
  }, [isLoaded, isSignedIn, load])

  return (
    <NavRail
      currentPath={currentPath}
      hrefFor={hrefFor}
      management={{
        isSignedIn: isSignedIn === true,
        organizations: me?.organizations ?? [],
        currentOrganizationId,
        onSelectOrganization: (organizationId) => {
          localStorage.setItem(CURRENT_ORGANIZATION, organizationId)
          setCurrentOrganizationId(organizationId)
          window.dispatchEvent(new Event(ORGANIZATION_CHANGED))
        },
      }}
    />
  )
}
