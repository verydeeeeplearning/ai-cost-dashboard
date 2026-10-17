import { render, screen, within } from '@testing-library/react'
import { expect, it } from 'vitest'
import type { DecisionFollowupView } from '@/application/enterprise/dtos/decision-followup'
import { evaluateDecisionFollowupComparison } from '@/domain/enterprise/decision-followup-comparison'
import { projectUnobservedSupplyChainFollowup } from '@/domain/enterprise/supply-chain-followup'
import { DecisionFollowupScreen } from '@/presentation/enterprise/decision-followup-screen'
import { decisionFollowupFixture } from '../../../support/decision-followup-fixture'
import { supplyChainFollowupFixture } from '../../../support/supply-chain-followup-fixture'

async function fixture(
  reasonCode: string | null,
  withSupplyChain = reasonCode !== null,
): Promise<DecisionFollowupView> {
  const source = await supplyChainFollowupFixture()
  const view = source.legacyView
  const f = decisionFollowupFixture()
  const id = view.selection.id
  const hash = 'a'.repeat(64)
  const result = {
    ...evaluateDecisionFollowupComparison(f),
    redeployment: {
      status: 'calculated' as const,
      planRevisionId: id,
      planPayloadHash: hash,
      operatingRevisionId: id,
      operatingPayloadHash: hash,
      actualLaborDatasetRevisionId: f.actualLabor.dataset.id,
      unit: 'person_minute' as const,
      availableMinutes: '30',
      stageMinutes: { planned: '20', assignment_confirmed: '0', executed: '0', observed: '0' },
      sources: [],
      events: [],
      syntheticDependency: true,
      actualResultStatus: 'planned_or_synthetic' as const,
    },
  }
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
    producerEventKey: 'value-boundary',
    logicalCommandId: 'value-boundary',
  }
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
    decisionRecordId: id,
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
    logicalCommandId: 'value-boundary',
    commandHash: hash,
  }
  const stored: DecisionFollowupView = {
    ...view,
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
        result,
        samples: [],
      },
    },
    valueAttributions: [{ document, claim, currentClaim: null, currentRestrictions: [] }],
  }
  if (!withSupplyChain) return stored
  return {
    ...stored,
    supplyChain: {
      format: 'ai-cost-dashboard/token-supply-chain-followup-view',
      version: 1,
      expectedEvaluation: source.stored,
      alternativeRevisionId: source.request.alternativeRevisionId,
      result: {
        ...projectUnobservedSupplyChainFollowup({ result: null, providedCosts: null }, true),
        labor: reasonCode ? { status: 'unknown', reasonCode } : result.labor,
        redeployment: reasonCode ? { status: 'unknown', reasonCode } : result.redeployment,
        restrictionCodes: reasonCode ? [reasonCode] : [],
      },
      requiresCurrentAccessCheck: true,
    },
  }
}

it('기존 등록 공수·재배치·잠재 가치는 현금이나 매출로 합산하지 않고 그대로 읽습니다', async () => {
  render(
    <DecisionFollowupScreen view={await fixture(null)} reviewHref="/review" homeHref="/home" />,
  )
  const panel = within(screen.getByRole('region', { name: '운영 변화와 가치 확인' }))
  expect(panel.getByText(/같은 범위의 작업 시간 감소: 30/)).toBeInTheDocument()
  expect(panel.getByRole('table', { name: '재배치 단계별 시간' })).toHaveTextContent('20 인·분')
  expect(panel.getByRole('table', { name: '고정 가치 귀속과 현재 검토' })).toHaveTextContent(
    '300 KRW',
  )
  expect(panel.getByText('실현 현금과 재무 확정으로 계산하지 않습니다.')).toBeInTheDocument()
})

it('신형 등록 공수와 재배치도 기존 부모 패널 하나로 표시합니다', async () => {
  render(
    <DecisionFollowupScreen
      view={await fixture(null, true)}
      reviewHref="/review"
      homeHref="/home"
    />,
  )
  expect(screen.getAllByRole('table', { name: '재배치 단계별 시간' })).toHaveLength(1)
  const panel = within(screen.getByRole('region', { name: '운영 변화와 가치 확인' }))
  expect(panel.getByText(/같은 범위의 작업 시간 감소: 30/)).toBeInTheDocument()
  expect(panel.getByRole('table', { name: '고정 가치 귀속과 현재 검토' })).toHaveTextContent(
    '300 KRW',
  )
})

it.each(['ACTUAL_LABOR_REPLACED', 'APPLICATION_COVERAGE_UNFIXED'])(
  '신형 %s 제한에서 부모의 과거 공수·재배치·가치 금액으로 역산하지 않습니다',
  async (reasonCode) => {
    const view = await fixture(reasonCode)
    const before = JSON.stringify(view)
    render(<DecisionFollowupScreen view={view} reviewHref="/review" homeHref="/home" />)
    const panel = within(screen.getByRole('region', { name: '운영 변화와 가치 확인' }))
    expect(panel.queryByText(/같은 범위의 작업 시간 감소: 30/)).toBeNull()
    expect(panel.queryByRole('table', { name: '재배치 단계별 시간' })).toBeNull()
    expect(panel.queryByText('300 KRW')).toBeNull()
    expect(screen.getByRole('figure', { name: 'G07 사람 시간 비교' })).not.toHaveTextContent(
      /120|90|30/,
    )
    expect(panel.queryByText(/고정 검토:/)).toBeNull()
    expect(panel.getAllByText(/미확인/).length).toBeGreaterThan(0)
    expect(panel.getByText('실현 현금과 재무 확정으로 계산하지 않습니다.')).toBeInTheDocument()
    expect(JSON.stringify(view)).toBe(before)
  },
)
