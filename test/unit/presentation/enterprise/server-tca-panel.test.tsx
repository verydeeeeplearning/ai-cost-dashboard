import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { ScenarioInput7, ResultDocument3 } from '@/application/tca/documents'
import type { TcaEvaluationView } from '@/application/tca/evaluations'
import { ServerTcaPanel } from '@/presentation/enterprise/server-tca-panel'
import { syntheticScenario } from '../../../support/application'
const scenario: ScenarioInput7 = {
  ...syntheticScenario(),
  schemaVersion: 7,
  workloadSetId: 'PRIVATE-SYNTHETIC-TCA',
  tca: {
    organizationId: '00000000-0000-4000-8000-000000000201',
    dataMode: 'demo',
    boundaryRevisionId: '00000000-0000-4000-8000-000000000401',
    boundaryHash: 'b'.repeat(64),
    ledgerRevisionId: '00000000-0000-4000-8000-000000000501',
    ledgerHash: 'c'.repeat(64),
    policyVersion: 'tca-recognition/1',
    outcomeDefinitionRevisionId: null,
    outcome: { status: 'unknown', reasonCode: 'OUTCOME_NOT_MEASURED' },
  },
}
const document: ResultDocument3 = {
  format: 'ai-cost-dashboard/result',
  version: 3,
  engineVersion: 'tca-1.0.0',
  policyVersion: 'tca-recognition/1',
  scenario,
  inputHash: 'd'.repeat(64),
  resultHash: 'e'.repeat(64),
  fingerprint: 'a'.repeat(64),
  inputManifest: {
    scenarioHash: 'd'.repeat(64),
    boundaryRevisionId: scenario.tca.boundaryRevisionId,
    boundaryHash: scenario.tca.boundaryHash,
    ledgerRevisionId: scenario.tca.ledgerRevisionId,
    ledgerHash: scenario.tca.ledgerHash,
    costLineRevisions: [],
    evidenceBindings: [],
    outcomeDefinition: null,
    policyVersion: 'tca-recognition/1',
  },
  result: {
    total: { status: 'calculated', value: { amount: '54500000', currency: 'KRW' } },
    rows: [],
    recognitionBasis: 'period_cost',
    completeness: { status: 'complete', requiredCount: 0, resolvedCount: 0, missingFields: [] },
    syntheticDependency: true,
    evidenceLevels: ['assumed'],
    excludedCategories: [],
    unallocated: { status: 'calculated', value: { amount: '0', currency: 'KRW' } },
    claimEligibility: { boundaryTotal: true, realizedSavings: false },
    outcome: scenario.tca.outcome,
    unitCost: { status: 'unknown', reasonCode: 'OUTCOME_NOT_MEASURED', missingFields: ['outcome'] },
  },
}
const view: TcaEvaluationView = {
  organizationId: '00000000-0000-4000-8000-000000000201',
  dataMode: 'demo',
  runId: '00000000-0000-4000-8000-000000000301',
  createdAt: '2026-10-07T00:00:00Z',
  fingerprint: document.fingerprint,
  schemaVersion: 3,
  projectionPolicyVersion: 'enterprise-tca-1',
  access: 'available',
  restrictionCodes: [],
  document,
  sourceWarnings: [],
}
const actions = {
  preview: vi.fn(),
  invalidatePreview: vi.fn(),
  freeze: vi.fn(),
  read: vi.fn(),
  exportCsv: vi.fn(),
}
describe('서버 TC 현재 접근 projection', () => {
  it('역할 회수 projection은 과거 금액·이름·근거를 즉시 제거한다', () => {
    const props = { initial: scenario, view, preview: null, file: null, busy: false, actions }
    const { rerender } = render(<ServerTcaPanel {...props} />)
    expect(screen.getByTestId('tc-fixed-total')).toHaveTextContent('총비용 54,500,000 KRW')
    rerender(
      <ServerTcaPanel
        {...props}
        view={{ ...view, access: 'restricted', document: null, restrictionCodes: ['FORBIDDEN'] }}
      />,
    )
    expect(screen.queryAllByText(/총비용 54,500,000/)).toHaveLength(0)
    expect(screen.queryByRole('table', { name: '서버 고정 TC 비용 행' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: '서버 전체 CSV 받기' })).toBeDisabled()
    expect(screen.getByRole('button', { name: '서버 제한 메타 CSV 받기' })).toBeEnabled()
    expect(screen.getByTestId('tca-fingerprint')).toHaveTextContent(view.fingerprint)
  })
  it('부분 미확인 비용을 0으로 표시하지 않는다', () => {
    render(
      <ServerTcaPanel
        initial={scenario}
        view={{
          ...view,
          document: {
            ...document,
            result: {
              ...document.result,
              total: {
                status: 'unknown',
                reasonCode: 'TRAINING_UNCONFIRMED',
                missingFields: ['training'],
                knownPartial: { amount: '54000000', currency: 'KRW' },
              },
            },
          },
        }}
        preview={null}
        file={null}
        busy={false}
        actions={actions}
      />,
    )
    expect(screen.getByTestId('tc-fixed-total')).toHaveTextContent(
      '미산정 · TRAINING_UNCONFIRMED · 확인 부분 54,000,000 KRW',
    )
  })
})
