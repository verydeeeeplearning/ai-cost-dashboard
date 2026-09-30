'use client'

import { useAuth } from '@clerk/nextjs'
import Link from 'next/link'
import { useCallback, useEffect, useState } from 'react'
import type { MeDto, OrganizationSummary } from '@/application/platform/dtos/me'
import type { InvitationDto } from '@/application/platform/dtos/organizations'
import type { CalculationFailureDto } from '@/application/platform/dtos/calculations'
import type { MemberDto } from '@/application/platform/use-cases/organizations/list-members'
import type { OrganizationRole } from '@/domain/platform/access/roles'
import { listAllPages } from '@/app/platform-pages'
import { usePlatformApiClient } from '@/app/platform-services'
import { OrganizationSettings } from '@/presentation/components/platform/organization-settings'
import { OrganizationPublicLinks } from '@/app/public-links-clients'
import { OrganizationExchangeRatesClient } from '@/app/exchange-rates-client'
import { OrganizationBillingClient } from '@/app/billing-client'
import { platformScreenError } from '@/presentation/platform/platform-error'

const CURRENT_ORGANIZATION = 'ai-cost-dashboard:current-organization'
const ORGANIZATION_CHANGED = 'ai-cost-dashboard:organization-changed'

interface SettingsData {
  readonly organization: OrganizationSummary | null
  readonly members: readonly MemberDto[]
  readonly invitations: readonly InvitationDto[]
  readonly failures: readonly CalculationFailureDto[]
}

/** 조직 선택에 맞춰 B3·B6을 조회하고, 변경 후 목록을 다시 불러온다. */
export function OrganizationSettingsClient() {
  const { isLoaded, isSignedIn } = useAuth()
  const api = usePlatformApiClient()
  const [data, setData] = useState<SettingsData | null>(null)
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
      setData({ organization, members: [], invitations: [], failures: [] })
      setError(null)
      return
    }
    const [members, invitations, failures] = await Promise.all([
      listAllPages<MemberDto>(api, `/api/organizations/${organization.id}/members`),
      listAllPages<InvitationDto>(
        api,
        `/api/organizations/${organization.id}/invitations?status=pending`,
      ),
      listAllPages<CalculationFailureDto>(
        api,
        `/api/organizations/${organization.id}/calculation-failures`,
      ),
    ])
    setData({ organization, members, invitations, failures })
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
        <h1>조직 설정</h1>
        <p>조직 설정을 보려면, 로그인한다.</p>
        <Link href="/sign-in?redirect_url=/settings/organization">로그인</Link>
      </div>
    )
  }
  if (error !== null) return <p role="alert">{error}</p>
  if (data === null) return <p>조직 설정을 불러오는 중이다.</p>
  if (data.organization === null) return <p>소속 조직이 없다.</p>

  const organizationId = data.organization.id
  const afterChange = async () => {
    try {
      await load()
      window.dispatchEvent(new Event('ai-cost-dashboard:organization-updated'))
    } catch (cause) {
      setError(platformScreenError(cause).message)
    }
  }

  return (
    <OrganizationSettings
      key={organizationId}
      organization={data.organization}
      publicLinks={
        <OrganizationPublicLinks key={organizationId} api={api} organizationId={organizationId} />
      }
      {...(data.organization.permissions.includes('contract.manage')
        ? {
            exchangeRates: (
              <OrganizationExchangeRatesClient
                key={organizationId}
                api={api}
                organizationId={organizationId}
              />
            ),
          }
        : {})}
      {...(data.organization.permissions.includes('billing.manage')
        ? {
            billing: (
              <OrganizationBillingClient
                key={organizationId}
                api={api}
                organizationId={organizationId}
              />
            ),
          }
        : {})}
      members={data.members}
      invitations={data.invitations}
      calculationFailures={data.failures}
      onChangeRoles={async (userId: string, roles: readonly OrganizationRole[]) => {
        await api.request(`/api/organizations/${organizationId}/members/${userId}`, {
          method: 'PATCH',
          body: { roles },
        })
        await afterChange()
      }}
      onRemoveMember={async (userId) => {
        await api.request(`/api/organizations/${organizationId}/members/${userId}`, {
          method: 'DELETE',
        })
        await afterChange()
      }}
      onInvite={async (email, roles) => {
        await api.request(`/api/organizations/${organizationId}/invitations`, {
          method: 'POST',
          body: { email, roles },
        })
        await afterChange()
      }}
      onRevokeInvitation={async (invitationId) => {
        await api.request(`/api/invitations/${invitationId}/revoke`, { method: 'POST', body: {} })
        await afterChange()
      }}
      onRename={async (name) => {
        await api.request(`/api/organizations/${organizationId}`, {
          method: 'PATCH',
          body: { name },
        })
        await afterChange()
      }}
      onCopyServiceUrl={() => navigator.clipboard.writeText(window.location.origin)}
    />
  )
}
