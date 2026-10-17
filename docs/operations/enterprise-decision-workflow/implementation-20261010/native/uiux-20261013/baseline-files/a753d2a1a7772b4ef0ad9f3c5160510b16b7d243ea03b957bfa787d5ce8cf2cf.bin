'use client'

import { useAuth } from '@clerk/nextjs'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { usePlatformApiClient } from '@/app/platform-services'
import { usePlatformOrganization } from '@/app/use-platform-organization'
import { PlatformPageGate } from '@/app/platform-page-gate'
import { DecisionWorkspaceClient } from './decision-workspace-client'
import type { DecisionMacroSelection } from './decision-macro-investment'

export function DecisionWorkspacePageClient({
  organizationId,
  caseId,
  evaluationRunId,
  contractVersion,
  expectedFingerprint,
  paymentClassificationId,
  macroSelection,
  writerEnabled,
}: {
  readonly organizationId: string
  readonly caseId: string
  readonly evaluationRunId: string | null
  readonly contractVersion?: 'token-supply-chain/1'
  readonly expectedFingerprint?: string
  readonly paymentClassificationId?: string
  readonly macroSelection?: DecisionMacroSelection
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
          organizationName={organization.name}
          api={api}
          scope={{ organizationId, dataMode: 'demo' }}
          identityKey={key}
          caseId={caseId}
          evaluationRunId={evaluationRunId}
          contractVersion={contractVersion}
          expectedFingerprint={expectedFingerprint}
          paymentClassificationId={paymentClassificationId}
          macroSelection={macroSelection}
          canEvaluate={writerEnabled && organization.permissions.includes('enterprise.write')}
          canRecord={writerEnabled && organization.permissions.includes('decision.record')}
          onEvaluation={(id, contract) => {
            const next = new URLSearchParams(search.toString())
            next.set('dataMode', 'demo')
            next.set('evaluationRunId', id)
            if (contract) next.set('contractVersion', contract)
            else next.delete('contractVersion')
            next.delete('fingerprint')
            next.delete('paymentClassificationId')
            next.delete('macroAlternativeId')
            next.delete('macroPolicyId')
            router.push(`${pathname}?${next}`)
          }}
        />
      ) : (
        <p role="alert">이 조직의 안건 조회 권한이 필요합니다.</p>
      )}
    </PlatformPageGate>
  )
}
