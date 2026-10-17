'use client'
import { useMemo } from 'react'
import { EnterpriseDerivedCsvApiClient } from '@/infrastructure/api-client/enterprise-derived-csv-api-client'
import { useAuth } from '@clerk/nextjs'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { usePlatformApiClient } from '@/app/platform-services'
import { usePlatformOrganization } from '@/app/use-platform-organization'
import { PlatformPageGate } from '@/app/platform-page-gate'
import { DecisionCommercialClient } from './decision-commercial-client'

export function DecisionCommercialPageClient(props: {
  readonly organizationId: string
  readonly planRevisionId: string
  readonly initialRevenueRevisionId?: string
  readonly initialRecognitionPolicy: 'service_period' | 'cash_received'
  readonly writerEnabled: boolean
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
  const replace = (key: string, value: string) => {
    const next = new URLSearchParams(search.toString())
    next.set(key, value)
    router.replace(`${path}?${next}`)
  }
  return (
    <PlatformPageGate
      title="상품 단위 경제성"
      path={path}
      loaded={identity.isLoaded}
      signedIn={identity.isSignedIn}
      error={identity.error}
      loading={identity.me === null}
      onRetry={identity.reload}
    >
      {organization?.permissions.includes('enterprise.read') ? (
        <DecisionCommercialClient
          {...props}
          api={api}
          csvApi={csvApi}
          scope={{ organizationId: props.organizationId, dataMode: 'demo' }}
          identityKey={identityKey}
          onRevenueRevision={(id) => replace('revenueRevisionId', id)}
          onRecognitionPolicy={(policy) => replace('recognitionPolicy', policy)}
        />
      ) : (
        <p role="alert">이 조직의 상품·매출 조회 권한이 필요합니다.</p>
      )}
    </PlatformPageGate>
  )
}
