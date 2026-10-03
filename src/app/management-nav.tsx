'use client'

import { useAuth } from '@clerk/nextjs'
import { useEffect, useState } from 'react'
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
  workflow = false,
  projectId,
}: {
  readonly currentPath: string
  readonly hrefFor: (path: string) => string
  readonly workflow?: boolean
  readonly projectId?: string
}) {
  const { isLoaded, isSignedIn, userId } = useAuth()
  const api = usePlatformApiClient()
  const [session, setSession] = useState<{ subject: string; me: MeDto } | null>(null)
  const me = isLoaded && isSignedIn && session?.subject === userId ? session.me : null
  const [currentOrganizationId, setCurrentOrganizationId] = useState<string | null>(null)

  useEffect(() => {
    if (!isLoaded || !isSignedIn || !userId) return
    let active = true
    const load = async () => {
      const current = await api.request<MeDto>('/api/me')
      const account = current.provisioned
        ? current
        : await api.request<MeDto>('/api/me', { method: 'POST', body: {} })
      if (!active) return
      const saved = localStorage.getItem(CURRENT_ORGANIZATION)
      const selected = account.organizations.some((organization) => organization.id === saved)
        ? saved
        : (account.organizations[0]?.id ?? null)
      if (selected !== null) localStorage.setItem(CURRENT_ORGANIZATION, selected)
      setSession({ subject: userId, me: account })
      setCurrentOrganizationId(selected)
    }
    const refresh = () =>
      void Promise.resolve()
        .then(load)
        .catch(() => {
          if (active) {
            setSession(null)
            setCurrentOrganizationId(null)
          }
        })
    refresh()
    const onStorage = (event: StorageEvent) => {
      if (event.key === CURRENT_ORGANIZATION) refresh()
    }
    window.addEventListener(ORGANIZATION_CHANGED, refresh)
    window.addEventListener(ORGANIZATION_UPDATED, refresh)
    window.addEventListener('storage', onStorage)
    return () => {
      active = false
      window.removeEventListener(ORGANIZATION_CHANGED, refresh)
      window.removeEventListener(ORGANIZATION_UPDATED, refresh)
      window.removeEventListener('storage', onStorage)
    }
  }, [isLoaded, isSignedIn, userId, api])

  return (
    <NavRail
      currentPath={currentPath}
      hrefFor={hrefFor}
      workflow={workflow}
      {...(projectId === undefined ? {} : { projectId })}
      management={{
        isSignedIn: isSignedIn === true,
        platformRoles: me?.platformRoles ?? [],
        organizations: me?.organizations ?? [],
        currentOrganizationId: me === null ? null : currentOrganizationId,
        onSelectOrganization: (organizationId) => {
          localStorage.setItem(CURRENT_ORGANIZATION, organizationId)
          setCurrentOrganizationId(organizationId)
          window.dispatchEvent(new Event(ORGANIZATION_CHANGED))
        },
      }}
    />
  )
}
