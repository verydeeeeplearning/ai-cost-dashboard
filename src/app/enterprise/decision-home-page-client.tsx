'use client'

import { useAuth } from '@clerk/nextjs'
import { usePathname } from 'next/navigation'
import { usePlatformApiClient } from '@/app/platform-services'
import { usePlatformOrganization } from '@/app/use-platform-organization'
import { PlatformPageGate } from '@/app/platform-page-gate'
import { DecisionHomeClient } from './decision-home-client'

export function DecisionHomePageClient({
  organizationId,
  writerEnabled,
}: {
  readonly organizationId: string
  readonly writerEnabled: boolean
}) {
  const api = usePlatformApiClient(),
    session = useAuth(),
    identity = usePlatformOrganization(),
    pathname = usePathname()
  const organization = identity.me?.organizations.find((item) => item.id === organizationId)
  const identityKey = [
    session.sessionId,
    identity.me?.user?.id,
    organizationId,
    ...(organization?.permissions ?? []),
  ].join(':')
  return (
    <PlatformPageGate
      title="검토 홈"
      path={pathname}
      loaded={identity.isLoaded}
      signedIn={identity.isSignedIn}
      error={identity.error}
      loading={identity.me === null}
      onRetry={identity.reload}
    >
      {organization?.permissions.includes('enterprise.read') ? (
        <DecisionHomeClient
          organizationName={organization.name}
          api={api}
          scope={{ organizationId, dataMode: 'demo' }}
          identityKey={identityKey}
          canManage={writerEnabled && organization.permissions.includes('enterprise.write')}
        />
      ) : (
        <p role="alert">이 조직의 검토 조회 권한이 필요합니다.</p>
      )}
    </PlatformPageGate>
  )
}
