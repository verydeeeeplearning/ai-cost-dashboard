'use client'

import { useAuth } from '@clerk/nextjs'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { usePlatformApiClient } from '@/app/platform-services'
import { usePlatformOrganization } from '@/app/use-platform-organization'
import { PlatformPageGate } from '@/app/platform-page-gate'
import type { PortfolioEvaluationSelection } from '@/infrastructure/api-client/decision-portfolio-api-client'
import { DecisionPortfolioClient } from './decision-portfolio-client'

export function DecisionPortfolioPageClient({
  organizationId,
  portfolioId,
  initialEvaluation,
  initialComparison,
}: {
  readonly organizationId: string
  readonly portfolioId: string
  readonly initialEvaluation?: PortfolioEvaluationSelection
  readonly initialComparison?: PortfolioEvaluationSelection
}) {
  const api = usePlatformApiClient(),
    session = useAuth(),
    identity = usePlatformOrganization(),
    pathname = usePathname(),
    router = useRouter(),
    search = useSearchParams()
  const organization = identity.me?.organizations.find((item) => item.id === organizationId)
  const identityKey = [
    session.sessionId,
    identity.me?.user?.id,
    organizationId,
    ...(organization?.permissions ?? []),
  ].join(':')
  return (
    <PlatformPageGate
      title="저장된 투자 조합"
      path={pathname}
      loaded={identity.isLoaded}
      signedIn={identity.isSignedIn}
      error={identity.error}
      loading={identity.me === null}
      onRetry={identity.reload}
    >
      {organization?.permissions.includes('enterprise.read') ? (
        <DecisionPortfolioClient
          organizationName={organization.name}
          api={api}
          scope={{ organizationId, dataMode: 'demo' }}
          identityKey={identityKey}
          portfolioId={portfolioId}
          initialEvaluation={initialEvaluation}
          initialComparison={initialComparison}
          onSelection={(evaluation, comparison) => {
            const next = new URLSearchParams(search.toString())
            next.set('dataMode', 'demo')
            for (const key of [
              'evaluationId',
              'fingerprint',
              'comparisonEvaluationId',
              'comparisonFingerprint',
            ])
              next.delete(key)
            if (evaluation) {
              next.set('evaluationId', evaluation.id)
              next.set('fingerprint', evaluation.fingerprint)
            }
            if (comparison) {
              next.set('comparisonEvaluationId', comparison.id)
              next.set('comparisonFingerprint', comparison.fingerprint)
            }
            router.replace(`${pathname}?${next}`)
          }}
        />
      ) : (
        <p role="alert">이 조직의 투자 조합 조회 권한이 필요합니다.</p>
      )}
    </PlatformPageGate>
  )
}
