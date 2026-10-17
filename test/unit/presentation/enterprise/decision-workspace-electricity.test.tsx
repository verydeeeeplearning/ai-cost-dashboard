import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, it, vi } from 'vitest'
import { DecisionWorkspaceElectricity } from '@/app/enterprise/decision-workspace-electricity'
import {
  PlatformApiClient,
  PlatformApiError,
} from '@/infrastructure/api-client/platform-api-client'
import { decisionWorkspaceScreenFixture } from '../../../support/decision-workspace-screen'

async function fixture() {
  const view = await decisionWorkspaceScreenFixture()
  const candidate = view.decisionCase.alternatives[1]!
  return {
    ...view,
    decisionCase: {
      ...view.decisionCase,
      alternatives: [
        view.decisionCase.alternatives[0]!,
        { ...candidate, changeType: 'self_hosted' as const, name: '자체 GPU 설비' },
      ],
    },
  }
}
const saved = (view: Awaited<ReturnType<typeof fixture>>) => ({
  organizationId: view.context.organizationId,
  dataMode: view.context.dataMode,
  caseId: view.context.caseId,
  evaluationRunId: view.context.evaluationRunId,
  evaluationFingerprint: view.basis.fingerprint,
  alternativeRevisionId: view.decisionCase.alternatives[1]!.id,
  syntheticDependency: true,
  currentTariffConfirmed: false,
  actualInvoiceConfirmed: false,
  workflowEvaluationRunId: '00000000-0000-4000-8000-000000076543',
  workflowFingerprint: 'a'.repeat(64),
})

it('회사 설정만 전송하고 실패 후 같은 멱등 키로 재시도해 새 평가를 엽니다', async () => {
  const view = await fixture(),
    api = new PlatformApiClient({ getToken: async () => null }),
    onEvaluation = vi.fn()
  api.request = vi
    .fn()
    .mockRejectedValueOnce(
      new PlatformApiError(503, { code: 'TEMPORARY_FAILURE', retryable: true }),
    )
    .mockResolvedValue(saved(view)) as typeof api.request
  render(
    <DecisionWorkspaceElectricity
      api={api}
      view={view}
      canEvaluate
      onEvaluation={onEvaluation}
      onDenied={vi.fn()}
    />,
  )
  expect(screen.queryByRole('textbox')).toBeNull()
  await userEvent.click(screen.getByRole('button', { name: '회사 전력 설정으로 새 평가' }))
  await screen.findByRole('alert')
  await userEvent.click(screen.getByRole('button', { name: '회사 전력 설정으로 새 평가' }))
  await waitFor(() =>
    expect(onEvaluation).toHaveBeenCalledWith('00000000-0000-4000-8000-000000076543'),
  )
  const calls = vi.mocked(api.request).mock.calls
  expect(calls[0]![1]?.body).toEqual({
    dataMode: 'demo',
    evaluationFingerprint: view.basis.fingerprint,
    alternativeRevisionId: view.decisionCase.alternatives[1]!.id,
  })
  expect(calls[1]![1]?.idempotencyKey).toBe(calls[0]![1]?.idempotencyKey)
})

it('조회 후 권한이 회수되면 이전 전력 가정과 금액을 지웁니다', async () => {
  const view = await fixture(),
    api = new PlatformApiClient({ getToken: async () => null }),
    denied = vi.fn()
  api.request = vi
    .fn()
    .mockResolvedValueOnce({
      ...saved(view),
      prepared: true,
      source: { adoption: { reason: '2024년 공개요금을 참고한 합성 시나리오' } },
      cost: {
        status: 'unknown',
        reasonCode: 'PARTIAL',
        missingFields: ['tax'],
        knownPartial: { amount: '1000', currency: 'KRW' },
      },
    })
    .mockRejectedValueOnce(
      new PlatformApiError(403, { code: 'FORBIDDEN', message: '권한 회수' }),
    ) as typeof api.request
  render(
    <DecisionWorkspaceElectricity
      api={api}
      view={view}
      canEvaluate={false}
      onEvaluation={vi.fn()}
      onDenied={denied}
    />,
  )
  expect(screen.getByRole('button', { name: '회사 전력 설정으로 새 평가' })).toBeDisabled()
  await userEvent.click(screen.getByRole('button', { name: '국내 전력 가정 확인' }))
  expect(await screen.findByText('2024년 공개요금을 참고한 합성 시나리오')).toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: '국내 전력 가정 확인' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('권한 회수')
  expect(screen.queryByText('2024년 공개요금을 참고한 합성 시나리오')).toBeNull()
  expect(denied).toHaveBeenCalledOnce()
})

it('과거 추정을 현재 확정 요금으로 바꾼 응답은 새 평가 이동 전에 거부합니다', async () => {
  const view = await fixture(),
    api = new PlatformApiClient({ getToken: async () => null }),
    onEvaluation = vi.fn()
  api.request = vi
    .fn()
    .mockResolvedValue({ ...saved(view), currentTariffConfirmed: true }) as typeof api.request
  render(
    <DecisionWorkspaceElectricity
      api={api}
      view={view}
      canEvaluate
      onEvaluation={onEvaluation}
      onDenied={vi.fn()}
    />,
  )
  await userEvent.click(screen.getByRole('button', { name: '회사 전력 설정으로 새 평가' }))
  await screen.findByRole('alert')
  expect(onEvaluation).not.toHaveBeenCalled()
})

it('이미 비용을 고정한 대안은 근거만 조회하고 추가 전력비를 별도 저장하지 않습니다', async () => {
  const value = await fixture(),
    alternativeId = value.decisionCase.alternatives[1]!.id
  const view = {
    ...value,
    table: value.table.map((point) =>
      point.alternativeRevisionId === alternativeId
        ? {
            ...point,
            tcaInputs: [
              {
                alternativeRevisionId: alternativeId,
                runId: '00000000-0000-4000-8000-000000078901',
                fingerprint: 'c'.repeat(64),
                inputHash: 'd'.repeat(64),
                resultHash: 'e'.repeat(64),
                engineVersion: 'fixture-tca',
                engineArtifactHash: 'f'.repeat(64),
                policyVersion: 'fixture-policy',
                boundaryRevisionId: '00000000-0000-4000-8000-000000078902',
                boundaryHash: 'a'.repeat(64),
              },
            ],
          }
        : point,
    ),
  }
  const api = new PlatformApiClient({ getToken: async () => null })
  api.request = vi.fn()
  render(
    <DecisionWorkspaceElectricity
      api={api}
      view={view}
      canEvaluate
      onEvaluation={vi.fn()}
      onDenied={vi.fn()}
    />,
  )
  expect(screen.getByRole('button', { name: '회사 전력 설정으로 새 평가' })).toBeDisabled()
  expect(screen.getByRole('button', { name: '국내 전력 가정 확인' })).toBeEnabled()
  expect(screen.getByText(/이미 비용을 고정한 대안/)).toBeInTheDocument()
  expect(api.request).not.toHaveBeenCalled()
})

it('화면을 떠나면 요청을 취소하고 늦게 도착한 결과를 반영하지 않습니다', async () => {
  const view = await fixture(),
    api = new PlatformApiClient({ getToken: async () => null }),
    onEvaluation = vi.fn(),
    denied = vi.fn()
  let finish!: (value: unknown) => void
  api.request = vi.fn(
    () =>
      new Promise((resolve) => {
        finish = resolve
      }),
  ) as typeof api.request
  const ui = render(
    <DecisionWorkspaceElectricity
      api={api}
      view={view}
      canEvaluate
      onEvaluation={onEvaluation}
      onDenied={denied}
    />,
  )
  await userEvent.click(screen.getByRole('button', { name: '회사 전력 설정으로 새 평가' }))
  ui.unmount()
  expect(vi.mocked(api.request).mock.calls[0]![1]?.signal?.aborted).toBe(true)
  finish(saved(view))
  await Promise.resolve()
  expect(onEvaluation).not.toHaveBeenCalled()
  expect(denied).not.toHaveBeenCalled()
})

it('서버가 현재 공개 자료의 계산 권리를 거부하면 조회 뒤 새 평가 버튼을 잠급니다', async () => {
  const view = await fixture(),
    api = new PlatformApiClient({ getToken: async () => null })
  api.request = vi.fn().mockResolvedValue({
    ...saved(view),
    prepared: false,
    source: null,
    cost: null,
    canCreateEvaluation: false,
    reasonCode: 'FORBIDDEN',
  })
  render(
    <DecisionWorkspaceElectricity
      api={api}
      view={view}
      canEvaluate
      onEvaluation={vi.fn()}
      onDenied={vi.fn()}
    />,
  )
  await userEvent.click(screen.getByRole('button', { name: '국내 전력 가정 확인' }))
  await screen.findByText(/이 평가에는 아직 고정한 전력 설정이 없습니다/)
  expect(screen.getByRole('button', { name: '회사 전력 설정으로 새 평가' })).toBeDisabled()
})
