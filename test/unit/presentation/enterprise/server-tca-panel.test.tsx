import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { ScenarioInput7, ResultDocument3 } from '@/application/tca/documents'
import type { TcaEvaluationView } from '@/application/tca/evaluations'
import { ServerTcaPanel } from '@/presentation/enterprise/server-tca-panel'
const scenario = { workloadSetId: 'PRIVATE-SYNTHETIC-TCA', schemaVersion: 7 } as ScenarioInput7
const document = {
  scenario,
  fingerprint: 'a'.repeat(64),
  result: {
    total: { status: 'calculated', value: { amount: '54500000', currency: 'KRW' } },
    rows: [],
  },
} as unknown as ResultDocument3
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
    expect(screen.getByText(/총비용 54500000 KRW/)).toBeVisible()
    rerender(
      <ServerTcaPanel
        {...props}
        view={{ ...view, access: 'restricted', document: null, restrictionCodes: ['FORBIDDEN'] }}
      />,
    )
    expect(screen.queryByText(/총비용 54500000/)).not.toBeInTheDocument()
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
    expect(screen.getByText(/미산정 · TRAINING_UNCONFIRMED · 확인 부분 54000000 KRW/)).toBeVisible()
  })
})
