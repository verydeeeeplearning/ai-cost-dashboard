import { randomUUID } from 'node:crypto'
import type { CreatePaymentClassificationInput } from '@/application/enterprise/dtos/payment-classification'
import type { PaymentClassificationDocument } from '@/domain/enterprise/payment-classification'
import { createPaymentClassificationRoutes } from '@/infrastructure/http/routes/enterprise-payment-classification-api'
import { callRoute } from './http'
import type { createDecisionReviewCashFixture } from './decision-review-cash'

/** 합성 구매 원천의 고정 단계·성격을 정상 API로 저장합니다. 이름·가격에서 자본 여부를 추정하지 않습니다. */
export async function recordSyntheticPaymentClassification(
  f: Awaited<ReturnType<typeof createDecisionReviewCashFixture>>,
  parentClassificationId: string | null = null,
) {
  const sourceFacts = [
    {
      contractRevisionId: f.cashContracts[0]!.id,
      cashEventId: 'prepaid',
      phase: 'initial' as const,
      nature: 'operating' as const,
      reason: '합성 기존 서비스 계약의 시작 시점 선납입니다. 운영 비용이며 자본 구매가 아닙니다.',
    },
    {
      contractRevisionId: f.cashContracts[0]!.id,
      cashEventId: 'future',
      phase: 'ongoing' as const,
      nature: 'operating' as const,
      reason: '합성 기존 계약의 운영 기간 지급입니다.',
    },
    {
      contractRevisionId: f.cashContracts[1]!.id,
      cashEventId: 'prepaid',
      phase: 'initial' as const,
      nature: 'capital' as const,
      reason:
        '합성 구매 원천에 기록한 초기 자산 취득 지급입니다. 초기와 자본 성격이 동시에 적용됩니다.',
    },
    {
      contractRevisionId: f.cashContracts[1]!.id,
      cashEventId: 'future',
      phase: 'ongoing' as const,
      nature: 'operating' as const,
      reason: '합성 전환 계약의 운영 유지 지급입니다. 감가상각비를 현금으로 사용하지 않습니다.',
    },
  ]
  const input: CreatePaymentClassificationInput = {
    scope: f.bootstrap.scope,
    caseId: f.reviewCase.decisionCase.id,
    evaluationRunId: f.reviewEvaluation.id,
    evaluationFingerprint: f.reviewEvaluation.document.fingerprint,
    parentClassificationId,
    lines: sourceFacts.map((source) => ({
      ...source,
      evidence: [
        {
          scope: 'public',
          dataType: 'synthetic_fixture',
          revisionId: 'synthetic-purchasing-phase-nature-source-v1',
          applicabilityRevisionId: 'synthetic-purchasing-phase-nature-source-scope-v1',
        },
      ],
    })),
  }
  const { scope, caseId, ...fields } = input,
    path = `/api/organizations/${scope.organizationId}/enterprise/decision-cases/${caseId}/payment-classifications`,
    key = randomUUID()
  const routes = createPaymentClassificationRoutes(f.deps)
  const body = { ...fields, dataMode: scope.dataMode }
  const response = await callRoute(routes.create, f.f.request(path, 'POST', body, key), {
    organizationId: scope.organizationId,
    caseId,
  })
  if (response.status !== 201)
    throw new Error(
      `synthetic payment classification API ${response.status}: ${JSON.stringify(response.body)}`,
    )
  return {
    document: response.body as PaymentClassificationDocument,
    input,
    body,
    key,
    path,
    routes,
  }
}
