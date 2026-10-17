import { notFound } from 'next/navigation'
import { EnterpriseCustomerPage } from '@/app/enterprise-customer-page'
import { DecisionFollowupPageClient } from '@/app/enterprise/decision-followup-page-client'
import { getServerContainer } from '@/infrastructure/config/server-container'
import { EnterpriseShell } from '@/presentation/enterprise/enterprise-shell'
import { ScreenLink, ScreenPanel } from '@/presentation/enterprise/screen-primitives'

const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i
export default async function Page({
  params,
  searchParams,
}: {
  readonly params: Promise<{ organizationId: string; caseId: string }>
  readonly searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const route = await params,
    query = await searchParams
  if (
    !uuid.test(route.organizationId) ||
    !uuid.test(route.caseId) ||
    typeof query.decisionRecordId !== 'string' ||
    !uuid.test(query.decisionRecordId) ||
    (query.comparisonId !== undefined &&
      (typeof query.comparisonId !== 'string' || !uuid.test(query.comparisonId))) ||
    (query.dataMode !== undefined && query.dataMode !== 'demo' && query.dataMode !== 'customer')
  )
    notFound()
  if (query.dataMode === 'customer')
    return (
      <EnterpriseCustomerPage
        organizationId={route.organizationId}
        entityId={route.caseId}
        screen="actuals"
      />
    )
  if (!getServerContainer().config.auth)
    return (
      <EnterpriseShell
        dto={{
          title: '실행·성과 확인',
          periodLabel: '합성 시연 자료',
          dataMode: 'demo',
          actions: { freeze: { reason: '저장 공간에 로그인한 뒤 고정 선택을 엽니다.' } },
        }}
        tabs={[]}
        activeArea="case"
        statusLabel="연결 대기"
      >
        <ScreenPanel title="저장 공간 연결이 필요합니다">
          <p>로그인과 저장 공간이 연결된 환경에서 고정 선택의 후속 자료를 여세요.</p>
          <ScreenLink href="/enterprise/demo">합성 시연으로 돌아가기</ScreenLink>
        </ScreenPanel>
      </EnterpriseShell>
    )
  return (
    <DecisionFollowupPageClient
      organizationId={route.organizationId.toLowerCase()}
      caseId={route.caseId.toLowerCase()}
      decisionRecordId={query.decisionRecordId.toLowerCase()}
      initialComparisonId={
        typeof query.comparisonId === 'string' ? query.comparisonId.toLowerCase() : undefined
      }
    />
  )
}
