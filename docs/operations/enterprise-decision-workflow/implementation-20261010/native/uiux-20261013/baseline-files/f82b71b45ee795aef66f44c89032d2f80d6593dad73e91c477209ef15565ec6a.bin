'use client'
import { useAuth } from '@clerk/nextjs'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { usePlatformApiClient } from '@/app/platform-services'
import { usePlatformOrganization } from '@/app/use-platform-organization'
import { PlatformPageGate } from '@/app/platform-page-gate'
import { DecisionReviewClient } from './decision-review-client'
import type { DecisionMacroSelection } from './decision-macro-investment'

export function DecisionReviewPageClient(props: {
  readonly organizationId: string
  readonly caseId: string
  readonly evaluationRunId: string
  readonly fingerprint: string
  readonly contractVersion?: 'token-supply-chain/1'
  readonly writerEnabled: boolean
  readonly initialPaymentClassificationId?: string
  readonly initialMacroSelection?: DecisionMacroSelection
}) {
  const api = usePlatformApiClient(),
    session = useAuth(),
    identity = usePlatformOrganization(),
    path = usePathname(),
    router = useRouter(),
    search = useSearchParams()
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
          organizationName={organization.name}
          api={api}
          scope={{ organizationId: props.organizationId, dataMode: 'demo' }}
          identityKey={identityKey}
          canPrepareCompanyPolicy={
            props.writerEnabled &&
            organization.permissions.includes('enterprise.write') &&
            organization.permissions.includes('membership.manage') &&
            organization.permissions.includes('value.read')
          }
          onMacroSelection={(selection) => {
            const next = new URLSearchParams(search.toString())
            next.set('macroAlternativeId', selection.alternativeRevisionId)
            if (selection.policyId) next.set('macroPolicyId', selection.policyId)
            else next.delete('macroPolicyId')
            router.push(`${path}?${next}`, { scroll: false })
          }}
          onPaymentClassification={(id) => {
            const next = new URLSearchParams(search.toString())
            if (id) next.set('paymentClassificationId', id)
            else next.delete('paymentClassificationId')
            router.replace(`${path}?${next}`)
          }}
        />
      ) : (
        <p role="alert">이 조직의 검토 자료 조회 권한이 필요합니다.</p>
      )}
    </PlatformPageGate>
  )
}
