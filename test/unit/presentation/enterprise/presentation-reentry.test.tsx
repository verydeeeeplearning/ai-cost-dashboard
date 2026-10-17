import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { PresentationFollowupEditor } from '@/app/enterprise/presentation/followup-editor'
import { PresentationReviewClient } from '@/app/enterprise/presentation/review-client'
import { EnterpriseFollowupComparisonApiClient } from '@/infrastructure/api-client/enterprise-followup-comparison-api-client'
import { EnterpriseTcaLedgerApiClient } from '@/infrastructure/api-client/enterprise-tca-ledger-api-client'
import { EnterpriseDecisionApiClient } from '@/infrastructure/api-client/enterprise-decision-api-client'
import { serverWorkspaceApi } from '@/app/enterprise/server/server-workspace-session'
import g04Plan from '../../../fixtures/presentation-g04-plan.json'
vi.mock('@/app/enterprise/server/server-persistent-command-key', () => ({
  serverPersistentCommandKey: async () => '00000000-0000-4000-8000-000000000998',
}))
vi.mock('@/app/enterprise/presentation/cost-editor', () => ({
  PresentationCostEditor: () => <p>관측 비용 편집 준비</p>,
}))
vi.mock('@/app/enterprise/presentation/measurement-editor', () => ({
  PresentationMeasurementEditor: () => null,
}))
vi.mock('@/presentation/enterprise/decision-followup-screen', () => ({
  DecisionFollowupComparison: () => <p>과거 고정 비교</p>,
}))
vi.mock('@/presentation/enterprise/decision-preview-summary', () => ({
  DecisionPreviewSummary: () => <p>현재 선택의 고정 평가</p>,
}))
vi.mock('@/app/enterprise/decision-workspace-record', () => ({
  DecisionWorkspaceRecord: () => <p>선택 기록 준비</p>,
}))
vi.mock('@/app/enterprise/decision-workspace-review-requests', () => ({
  DecisionWorkspaceReviewRequests: () => <p>검토 요청 준비</p>,
}))
const id = (n: number) => '00000000-0000-4000-8000-' + String(n).padStart(12, '0')
const scope = { organizationId: id(201), dataMode: 'demo' as const }
const original = {
  id: id(1),
  caseId: id(2),
  selection: { actualCostLedgerRevisionId: id(3), actualOutcomeDatasetRevisionId: null },
  sourcePins: [{ kind: 'cost_ledger', id: id(3), payloadHash: 'a'.repeat(64) }],
  result: {},
} as never
afterEach(() => {
  vi.restoreAllMocks()
  sessionStorage.clear()
  window.history.replaceState(null, '', '/')
})
it('관측 원가가 없는 비교는 계획 금액을 복사하지 않고 빈 금액에서 새 원가를 저장합니다', async () => {
  const missing = {
    id: id(11),
    caseId: id(12),
    selection: {
      adjustedPlanLedgerRevisionId: g04Plan.revision.id,
      actualCostLedgerRevisionId: null,
      actualOutcomeDatasetRevisionId: null,
    },
    sourcePins: [
      { kind: 'cost_ledger', id: g04Plan.revision.id, payloadHash: g04Plan.revision.payloadHash },
    ],
    result: {},
  } as never
  vi.spyOn(EnterpriseFollowupComparisonApiClient.prototype, 'read').mockResolvedValue({
    document: missing,
    currentRestrictions: [],
  })
  vi.spyOn(serverWorkspaceApi, 'request').mockResolvedValue(g04Plan)
  const save = vi.spyOn(EnterpriseTcaLedgerApiClient.prototype, 'save').mockResolvedValue({
    ...g04Plan,
    ledgerId: id(15),
    revision: { ...g04Plan.revision, id: id(16), entityId: id(15) },
  } as never)
  render(<PresentationFollowupEditor scope={scope} initial={missing} />)
  const amount = await screen.findByLabelText('월간 API 비용 가정')
  expect(amount).toHaveValue('')
  expect(save).not.toHaveBeenCalled()
  fireEvent.change(amount, { target: { value: '550000' } })
  fireEvent.click(screen.getByRole('button', { name: '비용 가정 원장 개정 저장' }))
  await screen.findByText('관측 비용 편집 준비')
  expect(save).toHaveBeenCalledWith(
    scope,
    expect.objectContaining({
      boundary: expect.objectContaining({
        target: g04Plan.boundary.target,
        period: g04Plan.boundary.period,
      }),
      lines: [
        expect.objectContaining({
          originalAmount: { status: 'calculated', value: { amount: '550000', currency: 'KRW' } },
          quantity: null,
          rate: null,
          cashDate: null,
        }),
      ],
    }),
    null,
    expect.any(String),
    expect.any(AbortSignal),
  )
  expect(g04Plan.revision.lines[0]!.originalAmount.value.amount).toBe('600000')
})
it.each([true, false])(
  '새 관측 원가의 직접 주소 복원은 같은 기간만 허용합니다: %s',
  async (samePeriod) => {
    window.history.replaceState(
      null,
      '',
      '/?organizationId=' +
        scope.organizationId +
        '&dataMode=demo&presentationSession=' +
        id(20) +
        '&dataset=qa&presentationCase=CS-G04&followupMissingCostLedger=' +
        id(15),
    )
    const missing = {
      id: id(11),
      caseId: id(12),
      selection: {
        adjustedPlanLedgerRevisionId: g04Plan.revision.id,
        actualCostLedgerRevisionId: null,
        actualOutcomeDatasetRevisionId: null,
      },
      sourcePins: [
        { kind: 'cost_ledger', id: g04Plan.revision.id, payloadHash: g04Plan.revision.payloadHash },
      ],
      result: {},
    } as never
    vi.spyOn(EnterpriseFollowupComparisonApiClient.prototype, 'read').mockResolvedValue({
      document: missing,
      currentRestrictions: [],
    })
    vi.spyOn(serverWorkspaceApi, 'request').mockResolvedValue(g04Plan)
    const read = vi.spyOn(EnterpriseTcaLedgerApiClient.prototype, 'read').mockResolvedValue({
      ...g04Plan,
      ledgerId: id(15),
      boundary: {
        ...g04Plan.boundary,
        period: {
          ...g04Plan.boundary.period,
          end: samePeriod ? g04Plan.boundary.period.end : '2026-10-01T00:00:00+09:00',
        },
      },
    } as never)
    const save = vi.spyOn(EnterpriseTcaLedgerApiClient.prototype, 'save')
    render(<PresentationFollowupEditor scope={scope} initial={missing} />)
    if (samePeriod) await screen.findByText('관측 비용 편집 준비')
    else {
      await screen.findByText('현재 비교와 다른 업무·기간의 관측 원가입니다.')
      expect(screen.queryByText('관측 비용 편집 준비')).toBeNull()
    }
    expect(read).toHaveBeenCalledWith(scope, id(15), undefined, expect.any(AbortSignal))
    expect(save).not.toHaveBeenCalled()
  },
)
it('정정으로 교체된 원장의 과거 비교를 보존하면서 현재 원장 편집을 복원합니다', async () => {
  vi.spyOn(EnterpriseFollowupComparisonApiClient.prototype, 'read').mockResolvedValue({
    document: original,
    currentRestrictions: ['ACTUAL_COST_LEDGER_REPLACED'],
  })
  vi.spyOn(serverWorkspaceApi, 'request').mockResolvedValue({ ledgerId: id(4) })
  const head = vi
    .spyOn(EnterpriseTcaLedgerApiClient.prototype, 'read')
    .mockResolvedValue({ ledgerId: id(4), revision: { id: id(5) } } as never)
  render(<PresentationFollowupEditor scope={scope} initial={original} />)
  await screen.findByText('관측 비용 편집 준비')
  expect(head).toHaveBeenCalledWith(scope, id(4), undefined, expect.any(AbortSignal))
  expect(screen.getByText('과거 고정 비교')).toBeVisible()
  expect(screen.getByText(/실적 원장의 새 개정/)).toBeVisible()
})
it('취소·충돌한 원천 상태를 단순 정정으로 간주해 편집을 열지 않습니다', async () => {
  vi.spyOn(EnterpriseFollowupComparisonApiClient.prototype, 'read').mockResolvedValue({
    document: original,
    currentRestrictions: ['COST_SOURCE_NOT_CURRENT'],
  })
  const head = vi.spyOn(EnterpriseTcaLedgerApiClient.prototype, 'read')
  render(<PresentationFollowupEditor scope={scope} initial={original} />)
  await screen.findByText(/현재.*비교 입력/)
  expect(head).not.toHaveBeenCalled()
  expect(screen.queryByText('관측 비용 편집 준비')).toBeNull()
})
it('평가 ID 없는 기본 주소도 실제 현재 선택의 고정 평가와 검토 기록을 복원합니다', async () => {
  const view = {
    currentDecisionRecordId: id(6),
    decisionCase: { id: id(2) },
    revision: {
      name: '저장한 안건',
      purpose: '입력 보완 후 선택',
      period: { start: '2026-10-01', end: '2027-01-01' },
    },
  }
  vi.spyOn(EnterpriseDecisionApiClient.prototype, 'read').mockResolvedValue(view as never)
  vi.spyOn(EnterpriseDecisionApiClient.prototype, 'readRecord').mockResolvedValue({
    evaluationRunId: id(7),
  } as never)
  const evaluation = vi
    .spyOn(EnterpriseDecisionApiClient.prototype, 'readEvaluation')
    .mockResolvedValue({
      id: id(7),
      caseRevisionId: id(8),
      document: { fingerprint: 'b'.repeat(64), result: { alternativeResults: [] } },
    } as never)
  render(
    <PresentationReviewClient
      bootstrap={{ ...scope, caseId: id(2), catalogKey: 'CS-J01', evaluationRunId: null } as never}
      identityKey="qa-current"
      caseHref="/enterprise/presentation?workspace=1"
    />,
  )
  await screen.findByText('현재 선택의 고정 평가')
  await waitFor(() =>
    expect(evaluation).toHaveBeenCalledWith(scope, id(2), id(7), expect.any(AbortSignal)),
  )
  expect(screen.getByText('검토 요청 준비')).toBeVisible()
  expect(screen.queryByText('초안 입력')).toBeNull()
})
