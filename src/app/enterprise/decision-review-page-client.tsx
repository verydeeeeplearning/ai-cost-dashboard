'use client'
import { useAuth } from '@clerk/nextjs'
import { usePathname } from 'next/navigation'
import { usePlatformApiClient } from '@/app/platform-services'
import { usePlatformOrganization } from '@/app/use-platform-organization'
import { PlatformPageGate } from '@/app/platform-page-gate'
import { DecisionReviewClient } from './decision-review-client'

export function DecisionReviewPageClient(props: {
  readonly organizationId: string
  readonly caseId: string
  readonly evaluationRunId: string
  readonly fingerprint: string
  readonly writerEnabled: boolean
}) {
  const api = usePlatformApiClient(),
    session = useAuth(),
    identity = usePlatformOrganization(),
    path = usePathname()
  const organization = identity.me?.organizations.find((item) => item.id === props.organizationId)
  const identityKey = [
    session.sessionId,
    identity.me?.user?.id,
    props.organizationId,
    ...(organization?.permissions ?? []),
  ].join(':')
  return (
    <PlatformPageGate
      title="결정 검토"
      path={path}
      loaded={identity.isLoaded}
      signedIn={identity.isSignedIn}
      error={identity.error}
      loading={identity.me === null}
      onRetry={identity.reload}
    >
      {organization?.permissions.includes('enterprise.read') ? (
        <DecisionReviewClient
          {...props}
          api={api}
          scope={{ organizationId: props.organizationId, dataMode: 'demo' }}
          identityKey={identityKey}
        />
      ) : (
        <p role="alert">이 조직의 검토 자료 조회 권한이 필요합니다.</p>
      )}
    </PlatformPageGate>
  )
}
