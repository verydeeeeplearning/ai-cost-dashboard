import { notFound } from 'next/navigation'
import { EnterpriseCustomerPage } from '@/app/enterprise-customer-page'
import { DecisionPortfolioPageClient } from '@/app/enterprise/decision-portfolio-page-client'
import { getServerContainer } from '@/infrastructure/config/server-container'
import { EnterpriseShell } from '@/presentation/enterprise/enterprise-shell'
import { ScreenLink, ScreenPanel } from '@/presentation/enterprise/screen-primitives'

const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i
const hash = /^[a-f0-9]{64}$/
export default async function Page({
  params,
  searchParams,
}: {
  readonly params: Promise<{ organizationId: string; portfolioId: string }>
  readonly searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const { organizationId, portfolioId } = await params,
    query = await searchParams
  if (
    !uuid.test(organizationId) ||
    !uuid.test(portfolioId) ||
    (query.dataMode !== undefined && query.dataMode !== 'demo' && query.dataMode !== 'customer')
  )
    notFound()
  const selection = (
    id: string | string[] | undefined,
    fingerprint: string | string[] | undefined,
  ) => {
    if (id === undefined && fingerprint === undefined) return undefined
    if (
      typeof id !== 'string' ||
      typeof fingerprint !== 'string' ||
      !uuid.test(id) ||
      !hash.test(fingerprint)
    )
      notFound()
    return { id: id.toLowerCase(), fingerprint }
  }
  const evaluation = selection(query.evaluationId, query.fingerprint),
    comparison = selection(query.comparisonEvaluationId, query.comparisonFingerprint)
  if (comparison && !evaluation) notFound()
  if (query.dataMode === 'customer')
    return (
      <EnterpriseCustomerPage
        organizationId={organizationId}
        screen="portfolio"
        entityId={portfolioId}
      />
    )
  if (!getServerContainer().config.auth)
    return (
      <EnterpriseShell
        dto={{
          title: '저장된 투자 조합',
          periodLabel: '합성 시연 자료',
          dataMode: 'demo',
          actions: { freeze: { reason: '저장 공간에 로그인한 뒤 고정 평가를 엽니다.' } },
        }}
        tabs={[]}
        activeArea="investment"
        statusLabel="연결 대기"
      >
        <ScreenPanel title="저장 공간 연결이 필요합니다">
          <p>고정 투자 조합을 보려면 로그인과 저장 공간이 연결된 환경에서 여세요.</p>
          <ScreenLink href="/enterprise/demo">합성 시연으로 돌아가기</ScreenLink>
        </ScreenPanel>
      </EnterpriseShell>
    )
  return (
    <DecisionPortfolioPageClient
      organizationId={organizationId.toLowerCase()}
      portfolioId={portfolioId.toLowerCase()}
      initialEvaluation={evaluation}
      initialComparison={comparison}
    />
  )
}
