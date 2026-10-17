import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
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
  it('고정 근거를 별도로 표시해도 현재 실행의 지문·엔진 개정을 표시하고 미확인 상태에서는 숨긴다', () => {
    const current: TcaEvaluationView = {
      ...view,
      document: {
        ...document,
        inputManifest: { ...document.inputManifest, engineArtifactHash: '6'.repeat(64) },
      },
    }
    const props = {
      initial: scenario,
      view: current,
      preview: null,
      file: null,
      busy: false,
      actions,
      fixedResult: <p>현재 권한 근거</p>,
    }
    const { rerender } = render(<ServerTcaPanel {...props} />)
    expect(screen.getByTestId('tca-fingerprint')).toHaveTextContent(view.fingerprint)
    expect(screen.getByTestId('engine-artifact-hash')).toHaveTextContent('6'.repeat(64))
    rerender(
      <ServerTcaPanel {...props} view={{ ...current, access: 'restricted', document: null }} />,
    )
    expect(screen.getByTestId('tca-fingerprint')).toHaveTextContent(view.fingerprint)
    expect(screen.queryByTestId('engine-artifact-hash')).not.toBeInTheDocument()
    for (const changed of [{ view: null }, { busy: true }]) {
      rerender(<ServerTcaPanel {...props} {...changed} />)
      expect(screen.queryByTestId('tca-fingerprint')).not.toBeInTheDocument()
      expect(screen.queryByTestId('engine-artifact-hash')).not.toBeInTheDocument()
    }
  })
  it('고정 근거를 별도로 표시해도 현재 경계의 CSV 차단·다운로드·서버 파일 표시를 유지한다', async () => {
    const exportCsv = vi.fn().mockResolvedValue(undefined)
    const props = {
      initial: scenario,
      view,
      preview: null,
      file: null,
      busy: false,
      actions: { ...actions, exportCsv },
      fixedResult: <p>현재 권한으로 읽은 고정 근거</p>,
    }
    const { rerender } = render(
      <ServerTcaPanel {...props} exportBlockedReason="새 경계를 먼저 고정하세요." />,
    )
    expect(screen.getByRole('button', { name: '서버 전체 CSV 받기' })).toBeDisabled()
    rerender(<ServerTcaPanel {...props} />)
    await userEvent.setup().click(screen.getByRole('button', { name: '서버 전체 CSV 받기' }))
    expect(exportCsv).toHaveBeenCalledExactlyOnceWith('full')
    rerender(
      <ServerTcaPanel
        {...props}
        file={{ fileName: 'fixed.csv', mimeType: 'text/csv', content: view.fingerprint }}
        fileReference={{ runId: view.runId, fingerprint: view.fingerprint, projection: 'full' }}
      />,
    )
    expect(screen.getByLabelText('서버 CSV 본문')).toHaveValue(view.fingerprint)
  })
  it('다른 실행·지문·권한·처리 상태의 이전 CSV는 고정 근거 표시에서 숨긴다', () => {
    const reference = {
      runId: view.runId,
      fingerprint: view.fingerprint,
      projection: 'full' as const,
    }
    const props = {
      initial: scenario,
      view,
      preview: null,
      file: { fileName: 'fixed.csv', mimeType: 'text/csv', content: view.fingerprint },
      fileReference: reference,
      busy: false,
      actions,
      fixedResult: <p>현재 권한 근거</p>,
    }
    const { rerender } = render(<ServerTcaPanel {...props} />)
    expect(screen.getByLabelText('서버 CSV 본문')).toHaveValue(view.fingerprint)
    for (const changed of [
      { fileReference: undefined },
      { fileReference: { ...reference, runId: 'another-run' } },
      { fileReference: { ...reference, fingerprint: 'f'.repeat(64) } },
      { view: null },
      { view: { ...view, access: 'restricted' as const, document: null } },
      { busy: true },
      { exportBlockedReason: '새 경계를 고정해야 합니다.' },
    ]) {
      rerender(<ServerTcaPanel {...props} {...changed} />)
      expect(screen.queryByLabelText('서버 CSV 본문')).not.toBeInTheDocument()
      expect(screen.queryByText(/fixed.csv/)).not.toBeInTheDocument()
    }
    rerender(<ServerTcaPanel {...props} />)
    expect(screen.getByLabelText('서버 CSV 본문')).toHaveValue(view.fingerprint)
  })
  it('현재 제한 projection에 맞춰 서버가 내보낸 메타 CSV는 표시한다', () => {
    render(
      <ServerTcaPanel
        initial={scenario}
        view={{ ...view, access: 'restricted', document: null }}
        preview={null}
        file={{ fileName: 'restricted.csv', mimeType: 'text/csv', content: 'RESTRICTED_METADATA' }}
        fileReference={{
          runId: view.runId,
          fingerprint: view.fingerprint,
          projection: 'restricted',
        }}
        busy={false}
        actions={actions}
        fixedResult={<p>현재 제한 근거</p>}
      />,
    )
    expect(screen.getByLabelText('서버 CSV 본문')).toHaveValue('RESTRICTED_METADATA')
    expect(screen.getByRole('button', { name: '서버 전체 CSV 받기' })).toBeDisabled()
  })
  it('새 경계의 고정 결과를 기다리는 동안 전체 CSV 동작과 차단 이유를 표시한다', () => {
    render(
      <ServerTcaPanel
        initial={scenario}
        view={null}
        preview={null}
        file={null}
        busy={false}
        actions={actions}
      />,
    )
    expect(screen.getByRole('button', { name: '서버 전체 CSV 받기' })).toBeDisabled()
    expect(
      screen.getByText('현재 권한으로 고정 계산을 확인한 뒤 파일을 받을 수 있습니다.'),
    ).toBeVisible()
  })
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
