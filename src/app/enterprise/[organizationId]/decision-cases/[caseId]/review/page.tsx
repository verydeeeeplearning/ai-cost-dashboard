import { notFound } from 'next/navigation'
import { EnterpriseCustomerPage } from '@/app/enterprise-customer-page'
import { DecisionReviewPageClient } from '@/app/enterprise/decision-review-page-client'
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
  readonly params: Promise<{ organizationId: string; caseId: string }>
  readonly searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const route = await params,
    query = await searchParams
  if (
    !uuid.test(route.organizationId) ||
    !uuid.test(route.caseId) ||
    typeof query.evaluationRunId !== 'string' ||
    !uuid.test(query.evaluationRunId) ||
    typeof query.fingerprint !== 'string' ||
    !/^[a-f0-9]{64}$/.test(query.fingerprint) ||
    (query.dataMode !== undefined && query.dataMode !== 'demo' && query.dataMode !== 'customer') ||
    (query.contractVersion !== undefined && query.contractVersion !== 'token-supply-chain/1') ||
    (query.paymentClassificationId !== undefined &&
      (typeof query.paymentClassificationId !== 'string' ||
        !uuid.test(query.paymentClassificationId))) ||
    (query.macroAlternativeId !== undefined &&
      (typeof query.macroAlternativeId !== 'string' || !uuid.test(query.macroAlternativeId))) ||
    (query.macroPolicyId !== undefined &&
      (typeof query.macroPolicyId !== 'string' ||
        !uuid.test(query.macroPolicyId) ||
        typeof query.macroAlternativeId !== 'string'))
  )
    notFound()
  if (query.dataMode === 'customer')
    return (
      <EnterpriseCustomerPage
        organizationId={route.organizationId}
        entityId={route.caseId}
        screen="decision"
      />
    )
  if (!getServerContainer().config.auth)
    return (
      <EnterpriseShell
        dto={{
          title: '결정 검토',
          periodLabel: '고정 검토 자료',
          dataMode: 'demo',
          actions: { freeze: { reason: '저장 공간에 로그인한 뒤 고정 평가를 엽니다.' } },
        }}
        tabs={[]}
        activeArea="case"
        statusLabel="연결 대기"
      >
        <ScreenPanel title="저장 공간 연결이 필요합니다">
          <p>로그인과 저장 공간이 연결된 환경에서 고정 평가를 여세요.</p>
          <ScreenLink href="/enterprise/demo">검토 공간으로 돌아가기</ScreenLink>
        </ScreenPanel>
      </EnterpriseShell>
    )
  const capabilities = getEnterpriseCapabilities()
  return (
    <DecisionReviewPageClient
      organizationId={route.organizationId.toLowerCase()}
      caseId={route.caseId.toLowerCase()}
      evaluationRunId={query.evaluationRunId.toLowerCase()}
      fingerprint={query.fingerprint}
      {...(query.contractVersion === 'token-supply-chain/1'
        ? { contractVersion: query.contractVersion }
        : {})}
      writerEnabled={capabilities.tca && capabilities.decision_evaluations}
      initialPaymentClassificationId={
        typeof query.paymentClassificationId === 'string'
          ? query.paymentClassificationId.toLowerCase()
          : undefined
      }
      initialMacroSelection={
        typeof query.macroAlternativeId === 'string'
          ? {
              alternativeRevisionId: query.macroAlternativeId.toLowerCase(),
              policyId:
                typeof query.macroPolicyId === 'string'
                  ? query.macroPolicyId.toLowerCase()
                  : undefined,
            }
          : undefined
      }
    />
  )
}
