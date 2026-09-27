'use client'

import { useAuth, useClerk } from '@clerk/nextjs'
import Link from 'next/link'
import { useCallback, useEffect, useState } from 'react'
import type { MeDto, OrganizationSummary } from '@/application/platform/dtos/me'
import type { InvitationDto } from '@/application/platform/dtos/organizations'
import type { MemberDto } from '@/application/platform/use-cases/organizations/list-members'
import { AccountScreen } from '@/presentation/components/platform/account-screen'
import { platformScreenError } from '@/presentation/platform/platform-error'
import { usePlatformApiClient } from '@/app/platform-services'

const CURRENT_ORGANIZATION = 'ai-cost-dashboard:current-organization'

interface AccountData {
  readonly me: MeDto
  readonly invitations: readonly InvitationDto[]
  readonly lastAdminOrganizationIds: readonly string[]
}

interface Page<T> {
  readonly items: readonly T[]
  readonly nextCursor: string | null
}

/** Clerk 세션이 준비되면, 계정과 초대 목록을 조회해 순수 화면 구성 요소에 전달한다. */
export function AccountClient() {
  const { isLoaded, isSignedIn } = useAuth()
  const clerk = useClerk()
  const api = usePlatformApiClient()
  const [data, setData] = useState<AccountData | null>(null)
  const [currentOrganizationId, setCurrentOrganizationId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    const current = await api.request<MeDto>('/api/me')
    const me = current.provisioned
      ? current
      : await api.request<MeDto>('/api/me', { method: 'POST', body: {} })
    const invitations = await api.request<{ readonly items: readonly InvitationDto[] }>(
      '/api/me/invitations',
    )
    const lastAdminOrganizationIds = await Promise.all(
      me.organizations
        .filter((organization) => organization.roles.includes('admin'))
        .map(async (organization) => {
          if (organization.memberCount === 1) return organization.id
          try {
            const members = await listAllMembers(api, organization.id)
            return members.filter((member) => member.roles.includes('admin')).length < 2
              ? organization.id
              : null
          } catch {
            // 관리자 수를 확인하지 못했으면, 탈퇴를 허용하지 않는다.
            return organization.id
          }
        }),
    )
    const saved = localStorage.getItem(CURRENT_ORGANIZATION)
    const selected = me.organizations.some((organization) => organization.id === saved)
      ? saved
      : (me.organizations[0]?.id ?? null)
    if (selected !== null) localStorage.setItem(CURRENT_ORGANIZATION, selected)
    setCurrentOrganizationId(selected)
    setData({
      me,
      invitations: invitations.items,
      lastAdminOrganizationIds: lastAdminOrganizationIds.filter((id): id is string => id !== null),
    })
    setError(null)
  }, [api])

  useEffect(() => {
    if (!isLoaded || !isSignedIn) return
    void Promise.resolve()
      .then(load)
      .catch((cause: unknown) => setError(platformScreenError(cause).message))
  }, [isLoaded, isSignedIn, load])

  if (!isLoaded) return <p>로그인 상태를 확인하는 중이다.</p>
  if (!isSignedIn) {
    return (
      <div>
        <h1>내 계정</h1>
        <p>계정 정보를 보려면, 로그인한다.</p>
        <Link href="/sign-in?redirect_url=/account">로그인</Link>
      </div>
    )
  }
  if (error !== null) return <p role="alert">{error}</p>
  if (data === null) return <p>계정 정보를 불러오는 중이다.</p>

  function selectOrganization(organizationId: string) {
    localStorage.setItem(CURRENT_ORGANIZATION, organizationId)
    setCurrentOrganizationId(organizationId)
    window.dispatchEvent(new Event('ai-cost-dashboard:organization-changed'))
  }

  return (
    <AccountScreen
      me={data.me}
      invitations={data.invitations}
      currentOrganizationId={currentOrganizationId}
      lastAdminOrganizationIds={data.lastAdminOrganizationIds}
      onSelectOrganization={selectOrganization}
      onAcceptInvitation={async (invitationId): Promise<OrganizationSummary> => {
        const result = await api.request<{ readonly organization: OrganizationSummary }>(
          `/api/invitations/${invitationId}/accept`,
          { method: 'POST', body: {} },
        )
        void load()
          .then(() => window.dispatchEvent(new Event('ai-cost-dashboard:organization-changed')))
          .catch((cause: unknown) => setError(platformScreenError(cause).message))
        return result.organization
      }}
      onDeclineInvitation={async (invitationId) => {
        await api.request(`/api/invitations/${invitationId}/decline`, { method: 'POST', body: {} })
        await load()
      }}
      onLeaveOrganization={async (organizationId) => {
        const userId = data.me.user?.id
        if (userId === undefined) throw new Error('사용자 정보를 찾을 수 없다.')
        await api.request(`/api/organizations/${organizationId}/members/${userId}`, {
          method: 'DELETE',
        })
        await load()
      }}
      onOpenClerkProfile={() => void clerk.openUserProfile()}
      onSignOut={() => void clerk.signOut({ redirectUrl: '/' })}
    />
  )
}

async function listAllMembers(
  api: ReturnType<typeof usePlatformApiClient>,
  organizationId: string,
): Promise<readonly MemberDto[]> {
  const members: MemberDto[] = []
  const seen = new Set<string>()
  let cursor: string | null = null
  do {
    const path = `/api/organizations/${organizationId}/members?limit=100${cursor === null ? '' : `&cursor=${encodeURIComponent(cursor)}`}`
    const page: Page<MemberDto> = await api.request<Page<MemberDto>>(path)
    members.push(...page.items)
    cursor = page.nextCursor
    if (cursor !== null) {
      if (seen.has(cursor)) throw new Error('구성원 목록의 커서를 다시 받았다.')
      seen.add(cursor)
    }
  } while (cursor !== null)
  return members
}
