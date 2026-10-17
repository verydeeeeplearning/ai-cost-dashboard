import { render, screen, within } from '@testing-library/react'
import { expect, it } from 'vitest'
import {
  DecisionFollowupScreen,
  DecisionFollowupComparison,
  DecisionFollowupRedeployment,
} from '@/presentation/enterprise/decision-followup-screen'
import { evaluateDecisionFollowupComparison } from '@/domain/enterprise/decision-followup-comparison'
import { decisionFollowupFixture } from '../../../support/decision-followup-fixture'
import { decisionFollowupUiFixture } from '../../../support/decision-followup-ui'

it('저장 비교를 다시 열면 합성 계획의 선언·채택 시각과 부분 범위를 함께 표시합니다', async () => {
  const view = await decisionFollowupUiFixture(),
    f = decisionFollowupFixture(),
    id = view.selection.id,
    hash = 'a'.repeat(64)
  const selection = {
    organizationId: view.organizationId,
    dataMode: view.dataMode,
    caseId: view.caseId,
    decisionRecordId: id,
    evaluationRunId: id,
    evaluationFingerprint: view.evaluationFingerprint,
    executionPlanRevisionId: id,
    executionObservationRevisionId: id,
    applicationCoverageRevisionId: null,
    adjustedPlanLedgerRevisionId: id,
    actualCostLedgerRevisionId: null,
    adjustedOutcomeDatasetRevisionId: null,
    actualOutcomeDatasetRevisionId: null,
    adjustedLaborDatasetRevisionId: null,
    actualLaborDatasetRevisionId: null,
    parentComparisonId: null,
    producerEventKey: 'ui-synthetic-plan',
    logicalCommandId: 'ui-synthetic-plan',
  }
  render(
    <DecisionFollowupScreen
      view={{
        ...view,
        usagePlanBasis: {
          sourceEvidenceRevisionId: id,
          sourceEvidenceHash: hash,
          ledgerRevisionId: id,
          declaredAt: '2026-03-01T00:00:00Z',
          adoptedAt: '2026-10-12T00:00:00Z',
          partialScope: 'model_api_usage_only',
          currency: 'USD',
          monthlyAmount: '1200',
          period: view.caseRevision.period,
          syntheticDependency: true,
        },
        comparisons: {
          candidates: [],
          selected: {
            ...selection,
            id,
            selection,
            caseRevisionId: view.caseRevision.id,
            schemaVersion: 1,
            policyVersion: 'decision-followup-comparison/1',
            sourcePins: [],
            commandHash: hash,
            inputManifestHash: hash,
            payloadHash: hash,
            createdAt: view.selection.recordedAt,
            createdBy: view.selection.recordedBy,
            syntheticDependency: true,
            result: evaluateDecisionFollowupComparison(f),
            samples: [],
          },
        },
      }}
      reviewHref="/review"
      homeHref="/home"
    />,
  )
  expect(screen.getByText(/월 API 사용료 계획 1,200 USD/)).toHaveTextContent(
    '사용료만 비교하는 부분 계획',
  )
  expect(screen.getByText(/계획 선언:/)).toHaveTextContent('2026. 3. 1.')
  expect(screen.getByText(/이 선택에 채택:/)).toHaveTextContent('2026. 10. 12.')
  expect(screen.getByText('계획의 고정 근거')).toBeInTheDocument()
})

it('선택만 있고 실행 증거가 없으면 성과 완료로 표시하지 않습니다', async () => {
  const view = await decisionFollowupUiFixture()
  render(
    <DecisionFollowupScreen view={view} reviewHref="/fixed-review" homeHref="/decision-home" />,
  )
  expect(screen.getByText('실행 계획이 아직 없습니다.')).toBeInTheDocument()
  expect(screen.getByText('비교 자료 선택 전 · 미확인')).toBeInTheDocument()
  expect(screen.queryByRole('figure')).toBeNull()
  expect(screen.getByRole('link', { name: '같은 결정의 검토 근거' })).toHaveAttribute(
    'href',
    '/fixed-review',
  )
})

it('원래 계획과 조정 기준을 구분하고 합성 비교를 실현 절감으로 표시하지 않습니다', async () => {
  const input = decisionFollowupFixture()
  const result = evaluateDecisionFollowupComparison(input)
  render(<DecisionFollowupComparison result={result} />)
  const costs = screen.getByRole('table', { name: 'G07 비용 비교' })
  expect(within(costs).getByRole('row', { name: /원래 계획/ })).toHaveTextContent('1,000')
  expect(within(costs).getByRole('row', { name: /조정 기준/ })).toHaveTextContent('900')
  expect(within(costs).getByRole('row', { name: /관측 비용/ })).toHaveTextContent('810')
  expect(
    screen.getByText(/비교 차이는 인과 효과나 실현 절감을 확정하지 않습니다/),
  ).toBeInTheDocument()
  expect(screen.getByText(/고정 품질 분모: 2건/)).toBeInTheDocument()
})

it('원래 계획의 통화와 부분 범위를 현재 비교 통화로 바꾸어 표시하지 않습니다', () => {
  const input = decisionFollowupFixture()
  const result = evaluateDecisionFollowupComparison({
    ...input,
    originalPlan: {
      ...input.originalPlan,
      cost: { ...input.originalPlan.cost, currency: 'USD', complete: false },
    },
  })
  render(<DecisionFollowupComparison result={result} />)
  const original = within(screen.getByRole('table', { name: 'G07 비용 비교' })).getByRole('row', {
    name: /원래 계획/,
  })
  expect(original).toHaveTextContent('1,000 USD')
  expect(original).toHaveTextContent('일부 자료 · 전체 미확인')
})

it('청구가 늦어도 같은 범위의 사람 시간은 남기고 비용 누락을 0으로 채우지 않습니다', () => {
  const input = decisionFollowupFixture()
  const result = evaluateDecisionFollowupComparison({
    ...input,
    actualCosts: [],
    actualCostObservedAt: null,
  })
  render(<DecisionFollowupComparison result={result} />)
  const cost = screen.getByRole('table', { name: 'G07 비용 비교' })
  expect(within(cost).queryByRole('row', { name: /관측 비용/ })).toBeNull()
  expect(
    screen.getByText(/같은 범위의 비용 자료가 아직 모두 도착하지 않았습니다/),
  ).toBeInTheDocument()
  const labor = screen.getByRole('table', { name: 'G07 사람 시간 비교' })
  expect(within(labor).getByRole('row', { name: /관측 시간/ })).toHaveTextContent('90 인·분')
})

it('합성 잠재 가치의 고정 검토와 현재 반려를 구분하고 실현 현금으로 합산하지 않습니다', async () => {
  const view = await decisionFollowupUiFixture(),
    f = decisionFollowupFixture()
  const id = view.selection.id,
    hash = 'a'.repeat(64)
  const claim = {
    ...f.basis,
    id,
    entityId: id,
    revisionNo: 1,
    parentRevisionId: null,
    schemaVersion: 1,
    payloadHash: hash,
    createdAt: view.selection.recordedAt,
    createdBy: view.selection.recordedBy,
    kind: 'potential_labor' as const,
    amount: '300',
    effectKey: 'labor-fixed',
    duplicateResolution: 'representative' as const,
    state: 'reviewed' as const,
    evidenceRevisionIds: [],
    adjustments: [],
    syntheticDependency: true,
  }
  const document = {
    ...f.basis,
    id,
    schemaVersion: 1 as const,
    policyVersion: 'decision-value-attribution/1' as const,
    caseId: view.caseId,
    caseRevisionId: view.caseRevision.id,
    decisionRecordId: view.selection.id,
    comparisonId: id,
    comparisonPayloadHash: hash,
    valueClaimRevisionId: id,
    valueClaimPayloadHash: hash,
    valueEntityId: id,
    effectKey: claim.effectKey,
    effectOrigin: { sourceEntityId: id, economicEventId: 'labor-event', kind: claim.kind },
    resolution: 'representative' as const,
    createdAt: claim.createdAt,
    createdBy: claim.createdBy,
    payloadHash: hash,
    syntheticDependency: true,
    logicalCommandId: 'one',
    commandHash: hash,
  }
  render(
    <DecisionFollowupScreen
      view={{
        ...view,
        valueAttributions: [
          {
            document,
            claim,
            currentClaim: {
              revisionId: id,
              payloadHash: hash,
              state: 'rejected',
              duplicateResolution: 'representative',
              isPinnedRevision: false,
            },
            currentRestrictions: ['VALUE_CLAIM_REJECTED'],
          },
        ],
      }}
      reviewHref="/review"
      homeHref="/home"
    />,
  )
  const table = screen.getByRole('table', { name: '고정 가치 귀속과 현재 검토' })
  const row = within(table).getByRole('row', { name: /잠재 인력 가치/ })
  expect(row).toHaveTextContent('300 KRW')
  expect(row).toHaveTextContent('검토 통과')
  expect(row).toHaveTextContent('반려')
  expect(screen.getByText('실현 현금과 재무 확정으로 계산하지 않습니다.')).toBeInTheDocument()
  expect(screen.getByText(/재배치 계획 미확인/)).toBeInTheDocument()
})

it('재배치 단계별 시간을 더하지 않고 계획·합성과 실제 현금 감소를 구분합니다', () => {
  render(
    <DecisionFollowupRedeployment
      result={{
        status: 'calculated',
        planRevisionId: 'plan',
        planPayloadHash: 'a'.repeat(64),
        operatingRevisionId: 'operating',
        operatingPayloadHash: 'b'.repeat(64),
        actualLaborDatasetRevisionId: 'labor',
        unit: 'person_minute',
        availableMinutes: '30',
        stageMinutes: { planned: '20', assignment_confirmed: '20', executed: '10', observed: '5' },
        sources: [],
        events: [],
        syntheticDependency: true,
        actualResultStatus: 'planned_or_synthetic',
      }}
    />,
  )
  const table = screen.getByRole('table', { name: '재배치 단계별 시간' })
  expect(within(table).getByRole('row', { name: '계획 20 인·분' })).toBeInTheDocument()
  expect(within(table).getByRole('row', { name: '관측 기록 5 인·분' })).toBeInTheDocument()
  expect(screen.queryByText(/55 인·분/)).toBeNull()
  expect(screen.getByText(/실제 고객 재배치 성과로 확정하지 않습니다/)).toBeInTheDocument()
  expect(screen.getByText(/단계별 시간을 더하지 않습니다/)).toBeInTheDocument()
})
