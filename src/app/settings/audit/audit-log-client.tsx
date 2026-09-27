'use client'

import { useAuth } from '@clerk/nextjs'
import Link from 'next/link'
import { useCallback, useEffect, useState } from 'react'
import type { MeDto, OrganizationSummary } from '@/application/platform/dtos/me'
import type { AuditEventView } from '@/application/platform/use-cases/organizations/list-audit-events'
import type { MemberDto } from '@/application/platform/use-cases/organizations/list-members'
import { listAllPages } from '@/app/platform-pages'
import { usePlatformApiClient } from '@/app/platform-services'
import { AuditLog, type AuditFilters } from '@/presentation/components/platform/audit-log'
import { platformScreenError } from '@/presentation/platform/platform-error'

const CURRENT_ORGANIZATION = 'ai-cost-dashboard:current-organization'
const ORGANIZATION_CHANGED = 'ai-cost-dashboard:organization-changed'
const EMPTY_FILTERS: AuditFilters = { from: '', to: '', actionGroup: '', actorUserId: '' }

interface Page<T> {
  readonly items: readonly T[]
  readonly nextCursor: string | null
}

interface AuditData {
  readonly organization: OrganizationSummary | null
  readonly members: readonly MemberDto[]
  readonly items: readonly AuditEventView[]
  readonly nextCursor: string | null
}

/** 현재 조직의 기록을 50개씩 읽고, 조건 변경 때 커서를 버린다. */
export function AuditLogClient() {
  const { isLoaded, isSignedIn } = useAuth()
  const api = usePlatformApiClient()
  const [data, setData] = useState<AuditData | null>(null)
  const [filters, setFilters] = useState<AuditFilters>(EMPTY_FILTERS)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    const current = await api.request<MeDto>('/api/me')
    const me = current.provisioned
      ? current
      : await api.request<MeDto>('/api/me', { method: 'POST', body: {} })
    const saved = localStorage.getItem(CURRENT_ORGANIZATION)
    const organization =
      me.organizations.find((item) => item.id === saved) ?? me.organizations[0] ?? null
    if (organization !== null) localStorage.setItem(CURRENT_ORGANIZATION, organization.id)
    if (organization === null || !organization.permissions.includes('membership.manage')) {
      setData({ organization, members: [], items: [], nextCursor: null })
      setError(null)
      return
    }
    const [members, page] = await Promise.all([
      listAllPages<MemberDto>(api, `/api/organizations/${organization.id}/members`),
      api.request<Page<AuditEventView>>(auditUrl(organization.id, EMPTY_FILTERS, null)),
    ])
    setFilters(EMPTY_FILTERS)
    setData({ organization, members, items: page.items, nextCursor: page.nextCursor })
    setError(null)
  }, [api])

  useEffect(() => {
    if (!isLoaded || !isSignedIn) return
    const refresh = () =>
      void load().catch((cause: unknown) => setError(platformScreenError(cause).message))
    const onStorage = (event: StorageEvent) => {
      if (event.key === CURRENT_ORGANIZATION) refresh()
    }
    void Promise.resolve().then(refresh)
    window.addEventListener(ORGANIZATION_CHANGED, refresh)
    window.addEventListener('storage', onStorage)
    return () => {
      window.removeEventListener(ORGANIZATION_CHANGED, refresh)
      window.removeEventListener('storage', onStorage)
    }
  }, [isLoaded, isSignedIn, load])

  if (!isLoaded) return <p>로그인 상태를 확인하는 중이다.</p>
  if (!isSignedIn) {
    return (
      <div>
        <h1>감사 기록</h1>
        <p>감사 기록을 보려면, 로그인한다.</p>
        <Link href="/sign-in?redirect_url=/settings/audit">로그인</Link>
      </div>
    )
  }
  if (error !== null && data === null) return <p role="alert">{error}</p>
  if (data === null) return <p>감사 기록을 불러오는 중이다.</p>
  if (data.organization === null) return <p>소속 조직이 없다.</p>
  if (!data.organization.permissions.includes('membership.manage')) {
    return <p>감사 기록은 관리자 역할이 있는 구성원만 볼 수 있다.</p>
  }
  const organizationId = data.organization.id

  return (
    <AuditLog
      key={organizationId}
      organizationName={data.organization.name}
      items={data.items}
      members={data.members}
      nextCursor={data.nextCursor}
      loading={loading}
      error={error}
      onApplyFilters={(nextFilters) => {
        setLoading(true)
        setError(null)
        void api
          .request<Page<AuditEventView>>(auditUrl(organizationId, nextFilters, null))
          .then((page) => {
            setFilters(nextFilters)
            setData((current) =>
              current === null
                ? null
                : { ...current, items: page.items, nextCursor: page.nextCursor },
            )
          })
          .catch((cause: unknown) => setError(platformScreenError(cause).message))
          .finally(() => setLoading(false))
      }}
      onLoadMore={() => {
        if (data.nextCursor === null) return
        setLoading(true)
        setError(null)
        void api
          .request<Page<AuditEventView>>(auditUrl(organizationId, filters, data.nextCursor))
          .then((page) => {
            setData((current) =>
              current === null
                ? null
                : {
                    ...current,
                    items: [...current.items, ...page.items],
                    nextCursor: page.nextCursor,
                  },
            )
          })
          .catch((cause: unknown) => setError(platformScreenError(cause).message))
          .finally(() => setLoading(false))
      }}
    />
  )
}

function auditUrl(organizationId: string, filters: AuditFilters, cursor: string | null): string {
  const search = new URLSearchParams({ limit: '50' })
  if (filters.from) search.set('from', new Date(`${filters.from}T00:00:00`).toISOString())
  if (filters.to) search.set('to', new Date(`${filters.to}T23:59:59.999`).toISOString())
  if (filters.actionGroup) search.set('action', filters.actionGroup)
  if (filters.actorUserId) search.set('actorUserId', filters.actorUserId)
  if (cursor !== null) search.set('cursor', cursor)
  return `/api/organizations/${organizationId}/audit-events?${search.toString()}`
}
