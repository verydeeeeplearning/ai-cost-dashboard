'use client'
import { useMemo } from 'react'
import { EnterpriseDerivedCsvApiClient } from '@/infrastructure/api-client/enterprise-derived-csv-api-client'
import { useAuth } from '@clerk/nextjs'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { usePlatformApiClient } from '@/app/platform-services'
import { usePlatformOrganization } from '@/app/use-platform-organization'
import { PlatformPageGate } from '@/app/platform-page-gate'
import { DecisionFollowupClient } from './decision-followup-client'
import type { ReadSupplyChainFollowupInput } from '@/application/enterprise/dtos/decision-followup'

export function DecisionFollowupPageClient(props: {
  readonly organizationId: string
  readonly caseId: string
  readonly decisionRecordId: string
  readonly initialComparisonId?: string
  readonly supplyChain?: Omit<
    ReadSupplyChainFollowupInput,
    'scope' | 'caseId' | 'decisionRecordId' | 'comparisonId'
  >
}) {
  const api = usePlatformApiClient(),
    session = useAuth(),
    identity = usePlatformOrganization(),
    path = usePathname(),
    router = useRouter(),
    search = useSearchParams()
  const organization = identity.me?.organizations.find((item) => item.id === props.organizationId)
  const csvApi = useMemo(
    () => new EnterpriseDerivedCsvApiClient({ getToken: session.getToken }),
    [session.getToken],
  )
  const identityKey = [
    session.sessionId,
    identity.me?.user?.id,
    props.organizationId,
    ...(organization?.permissions ?? []),
  ].join(':')
  return (
    <PlatformPageGate
      title="실행·성과 확인"
      path={path}
      loaded={identity.isLoaded}
      signedIn={identity.isSignedIn}
      error={identity.error}
      loading={identity.me === null}
      onRetry={identity.reload}
    >
      {organization?.permissions.includes('enterprise.read') ? (
        <DecisionFollowupClient
          {...props}
          organizationName={organization.name}
          api={api}
          csvApi={csvApi}
          scope={{ organizationId: props.organizationId, dataMode: 'demo' }}
          identityKey={identityKey}
          onComparison={(id) => {
            const next = new URLSearchParams(search.toString())
            if (id) next.set('comparisonId', id)
            else next.delete('comparisonId')
            router.replace(`${path}?${next}`)
          }}
        />
      ) : (
        <p role="alert">이 조직의 실행·성과 자료 조회 권한이 필요합니다.</p>
      )}
    </PlatformPageGate>
  )
}
