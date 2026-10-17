import { notFound } from 'next/navigation'
import { EnterpriseCustomerPage } from '@/app/enterprise-customer-page'
import { DecisionWorkspacePageClient } from '@/app/enterprise/decision-workspace-page-client'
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
    (query.evaluationRunId !== undefined &&
      (typeof query.evaluationRunId !== 'string' || !uuid.test(query.evaluationRunId))) ||
    (query.dataMode !== undefined && query.dataMode !== 'demo' && query.dataMode !== 'customer') ||
    (query.contractVersion !== undefined && query.contractVersion !== 'token-supply-chain/1') ||
    (query.fingerprint !== undefined &&
      (typeof query.fingerprint !== 'string' ||
        !/^[a-f0-9]{64}$/.test(query.fingerprint) ||
        typeof query.evaluationRunId !== 'string')) ||
    (query.paymentClassificationId !== undefined &&
      (typeof query.paymentClassificationId !== 'string' ||
        !uuid.test(query.paymentClassificationId) ||
        typeof query.evaluationRunId !== 'string')) ||
    (query.macroAlternativeId !== undefined &&
      (typeof query.macroAlternativeId !== 'string' ||
        !uuid.test(query.macroAlternativeId) ||
        typeof query.evaluationRunId !== 'string' ||
        typeof query.fingerprint !== 'string')) ||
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
          title: '안건 검토',
          periodLabel: '고정 검토 자료',
          dataMode: 'demo',
          actions: { freeze: { reason: '저장 공간에 로그인한 뒤 고정 평가를 엽니다.' } },
        }}
        tabs={[]}
        activeArea="case"
        statusLabel="연결 대기"
      >
        <ScreenPanel title="저장 공간 연결이 필요합니다">
          <p>
            수집된 자료와 고정 평가를 보려면 로그인과 저장 공간이 연결된 환경에서 안건을 여세요.
          </p>
          <ScreenLink href="/enterprise/demo">검토 공간으로 돌아가기</ScreenLink>
        </ScreenPanel>
      </EnterpriseShell>
    )
  const capabilities = getEnterpriseCapabilities()
  return (
    <DecisionWorkspacePageClient
      organizationId={route.organizationId.toLowerCase()}
      caseId={route.caseId.toLowerCase()}
      evaluationRunId={
        typeof query.evaluationRunId === 'string' ? query.evaluationRunId.toLowerCase() : null
      }
      contractVersion={
        query.contractVersion === 'token-supply-chain/1' || query.evaluationRunId === undefined
          ? 'token-supply-chain/1'
          : undefined
      }
      writerEnabled={capabilities.tca && capabilities.decision_evaluations}
      expectedFingerprint={typeof query.fingerprint === 'string' ? query.fingerprint : undefined}
      paymentClassificationId={
        typeof query.paymentClassificationId === 'string'
          ? query.paymentClassificationId.toLowerCase()
          : undefined
      }
      macroSelection={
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
