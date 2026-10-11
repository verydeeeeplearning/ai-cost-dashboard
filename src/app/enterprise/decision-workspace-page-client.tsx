'use client'

import { useAuth } from '@clerk/nextjs'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { usePlatformApiClient } from '@/app/platform-services'
import { usePlatformOrganization } from '@/app/use-platform-organization'
import { PlatformPageGate } from '@/app/platform-page-gate'
import { DecisionWorkspaceClient } from './decision-workspace-client'

export function DecisionWorkspacePageClient({
  organizationId,
  caseId,
  evaluationRunId,
  expectedFingerprint,
  writerEnabled,
}: {
  readonly organizationId: string
  readonly caseId: string
  readonly evaluationRunId: string | null
  readonly expectedFingerprint?: string
  readonly writerEnabled: boolean
}) {
  const api = usePlatformApiClient(),
    session = useAuth(),
    identity = usePlatformOrganization()
  const router = useRouter(),
    pathname = usePathname(),
    search = useSearchParams()
  const organization = identity.me?.organizations.find((v) => v.id === organizationId)
  const key = [
    session.sessionId,
    identity.me?.user?.id,
    organizationId,
    ...(organization?.permissions ?? []),
  ].join(':')
  return (
    <PlatformPageGate
      title="안건 검토"
      path={pathname}
      loaded={identity.isLoaded}
      signedIn={identity.isSignedIn}
      error={identity.error}
      loading={identity.me === null}
      onRetry={identity.reload}
    >
      {organization?.permissions.includes('enterprise.read') ? (
        <DecisionWorkspaceClient
          api={api}
          scope={{ organizationId, dataMode: 'demo' }}
          identityKey={key}
          caseId={caseId}
          evaluationRunId={evaluationRunId}
          expectedFingerprint={expectedFingerprint}
          canEvaluate={writerEnabled && organization.permissions.includes('enterprise.write')}
          canRecord={writerEnabled && organization.permissions.includes('decision.record')}
          onEvaluation={(id) => {
            const next = new URLSearchParams(search.toString())
            next.set('dataMode', 'demo')
            next.set('evaluationRunId', id)
            next.delete('fingerprint')
            router.push(`${pathname}?${next}`)
          }}
        />
      ) : (
        <p role="alert">이 조직의 안건 조회 권한이 필요합니다.</p>
      )}
    </PlatformPageGate>
  )
}
