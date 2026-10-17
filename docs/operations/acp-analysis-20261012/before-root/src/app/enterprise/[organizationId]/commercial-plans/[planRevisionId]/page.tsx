import { notFound } from 'next/navigation'
import { EnterpriseCustomerPage } from '@/app/enterprise-customer-page'
import { DecisionCommercialPageClient } from '@/app/enterprise/decision-commercial-page-client'
import {
  getEnterpriseCapabilities,
  getServerContainer,
} from '@/infrastructure/config/server-container'
import { EnterpriseShell } from '@/presentation/enterprise/enterprise-shell'
import { ScreenLink, ScreenPanel } from '@/presentation/enterprise/screen-primitives'

const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i
export default async function Page({
  params,
  searchParams,
}: {
  readonly params: Promise<{ organizationId: string; planRevisionId: string }>
  readonly searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const route = await params,
    query = await searchParams
  if (
    !uuid.test(route.organizationId) ||
    !uuid.test(route.planRevisionId) ||
    (query.revenueRevisionId !== undefined &&
      (typeof query.revenueRevisionId !== 'string' || !uuid.test(query.revenueRevisionId))) ||
    (query.recognitionPolicy !== undefined &&
      query.recognitionPolicy !== 'service_period' &&
      query.recognitionPolicy !== 'cash_received') ||
    (query.dataMode !== undefined && query.dataMode !== 'demo' && query.dataMode !== 'customer')
  )
    notFound()
  if (query.dataMode === 'customer')
    return (
      <EnterpriseCustomerPage
        organizationId={route.organizationId}
        entityId={route.planRevisionId}
        screen="commercial"
      />
    )
  if (!getServerContainer().config.auth)
    return (
      <EnterpriseShell
        dto={{
          title: '상품 단위 경제성',
          periodLabel: '합성 시연 자료',
          dataMode: 'demo',
          actions: { freeze: { reason: '저장 공간에 로그인한 뒤 고정 상품안을 엽니다.' } },
        }}
        tabs={[]}
        activeArea="cost"
        statusLabel="연결 대기"
      >
        <ScreenPanel title="저장 공간 연결이 필요합니다">
          <p>로그인과 저장 공간이 연결된 환경에서 고정 상품과 매출 자료를 여세요.</p>
          <ScreenLink href="/enterprise/demo">합성 시연으로 돌아가기</ScreenLink>
        </ScreenPanel>
      </EnterpriseShell>
    )
  return (
    <DecisionCommercialPageClient
      organizationId={route.organizationId.toLowerCase()}
      planRevisionId={route.planRevisionId.toLowerCase()}
      initialRevenueRevisionId={
        typeof query.revenueRevisionId === 'string'
          ? query.revenueRevisionId.toLowerCase()
          : undefined
      }
      initialRecognitionPolicy={
        query.recognitionPolicy === 'cash_received' ? 'cash_received' : 'service_period'
      }
      writerEnabled={getEnterpriseCapabilities().revenue}
    />
  )
}
