'use client'
import { useEffect, useState } from 'react'
import type { PlatformApiClient } from '@/infrastructure/api-client/platform-api-client'
import type {
  PublicLinkDto,
  IssuedPublicLinkDto,
  OrganizationPublicLinkDto,
} from '@/application/platform/dtos/sharing'
import { PublicLinksPanel } from '@/presentation/components/platform/public-links-panel'
import { platformScreenError } from '@/presentation/platform/platform-error'
import { listAllPages } from './platform-pages'

export function RevisionPublicLinks({
  api,
  revisionId,
  canIssue,
  canRevoke,
}: {
  readonly api: PlatformApiClient
  readonly revisionId: string
  readonly canIssue: boolean
  readonly canRevoke: boolean
}) {
  const [links, setLinks] = useState<readonly PublicLinkDto[] | null>(null),
    [error, setError] = useState<string | null>(null),
    [version, setVersion] = useState(0)
  const path = `/api/scenario-revisions/${revisionId}/public-links`
  useEffect(() => {
    let active = true
    void api.request<{ items: PublicLinkDto[] }>(path).then(
      (data) => {
        if (active) {
          setLinks(data.items)
          setError(null)
        }
      },
      (cause: unknown) => {
        if (active) setError(platformScreenError(cause).message)
      },
    )
    return () => {
      active = false
    }
  }, [api, path, version])
  if (error) return <p role="alert">{error}</p>
  if (!links) return <p role="status">공개 링크를 불러오는 중이다.</p>
  return (
    <PublicLinksPanel
      links={links}
      canIssue={canIssue}
      canRevoke={canRevoke}
      onIssue={async (idempotencyKey) => {
        const result = await api.request<IssuedPublicLinkDto>(path, {
          method: 'POST',
          body: { acknowledged: true },
          idempotencyKey,
        })
        setVersion((value) => value + 1)
        return result
      }}
      onRevoke={async (id) => {
        await api.request(`/api/public-links/${id}/revoke`, { method: 'POST', body: {} })
        setVersion((value) => value + 1)
      }}
    />
  )
}
export function OrganizationPublicLinks({
  api,
  organizationId,
}: {
  readonly api: PlatformApiClient
  readonly organizationId: string
}) {
  const [links, setLinks] = useState<readonly OrganizationPublicLinkDto[] | null>(null),
    [error, setError] = useState<string | null>(null),
    [version, setVersion] = useState(0),
    [status, setStatus] = useState<'active' | 'revoked' | 'all'>('active')
  useEffect(() => {
    let active = true
    void listAllPages<OrganizationPublicLinkDto>(
      api,
      `/api/organizations/${organizationId}/public-links?status=${status}`,
    ).then(
      (items) => {
        if (active) {
          setLinks(items)
          setError(null)
        }
      },
      (cause: unknown) => {
        if (active) setError(platformScreenError(cause).message)
      },
    )
    return () => {
      active = false
    }
  }, [api, organizationId, status, version])
  return (
    <>
      <label>
        링크 상태
        <select value={status} onChange={(e) => setStatus(e.target.value as typeof status)}>
          <option value="active">유효</option>
          <option value="revoked">폐기</option>
          <option value="all">전체</option>
        </select>
      </label>
      {error ? (
        <p role="alert">{error}</p>
      ) : !links ? (
        <p role="status">공개 링크를 불러오는 중이다.</p>
      ) : (
        <PublicLinksPanel
          links={links}
          scope="organization"
          canIssue={false}
          canRevoke
          onRevoke={async (id) => {
            await api.request(`/api/public-links/${id}/revoke`, { method: 'POST', body: {} })
            setVersion((value) => value + 1)
          }}
        />
      )}
    </>
  )
}
