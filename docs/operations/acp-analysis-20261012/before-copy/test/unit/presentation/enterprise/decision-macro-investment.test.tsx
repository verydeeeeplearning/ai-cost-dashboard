import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, it, vi } from 'vitest'
import { DecisionMacroInvestment } from '@/app/enterprise/decision-macro-investment'
import {
  PlatformApiClient,
  PlatformApiError,
} from '@/infrastructure/api-client/platform-api-client'
import { decisionWorkspaceScreenFixture } from '../../../support/decision-workspace-screen'
import { uid } from '../../domain/enterprise/decision-fixtures'

async function fixture() {
  const view = await decisionWorkspaceScreenFixture(),
    alternative = view.decisionCase.alternatives[0]!
  const preview = {
    organizationId: view.context.organizationId,
    dataMode: view.context.dataMode,
    caseId: view.context.caseId,
    evaluationRunId: view.context.evaluationRunId,
    evaluationFingerprint: view.basis.fingerprint,
    alternativeRevisionId: alternative.id,
    basis: 'fixed_cash_flow_and_adopted_macro',
    candidates: [
      {
        id: uid(810),
        title: '회사가 채택한 과거 금리 시나리오',
        policyEvidenceId: uid(810),
        policyEvidenceHash: 'a'.repeat(64),
        cashFlowInputHash: 'b'.repeat(64),
        available: true,
        reasonCode: null,
      },
    ],
    selectedPolicyId: null,
    policySourceContext: null,
    reference: null,
    cashFlowReady: false,
    npv: { status: 'unknown', reasonCode: 'CASH_FLOW_INPUT_MISSING', missingFields: ['cash_flow'] },
    reasonCode: 'CASH_FLOW_INPUT_MISSING',
    syntheticDependency: true,
    financeConfirmed: false,
  }
  return { view, alternative, preview }
}

it('고정 현금흐름이 없으면 투자 금액을 만들지 않고 서버 정책 선택만 전달합니다', async () => {
  const f = await fixture(),
    api = new PlatformApiClient({ getToken: async () => null }),
    onSelection = vi.fn()
  api.request = vi.fn().mockResolvedValue(f.preview)
  render(
    <DecisionMacroInvestment
      api={api}
      view={f.view}
      onDenied={vi.fn()}
      onSelection={onSelection}
    />,
  )
  await userEvent.click(screen.getByRole('button', { name: '투자 가정 확인' }))
  expect(await screen.findByText(/고정한 현금흐름과 회사의 할인율 정책/)).toBeInTheDocument()
  expect(screen.queryByRole('textbox')).toBeNull()
  await userEvent.selectOptions(screen.getByLabelText('회사의 고정 할인율 정책'), uid(810))
  expect(onSelection).toHaveBeenLastCalledWith({
    alternativeRevisionId: f.alternative.id,
    policyId: uid(810),
  })
  expect(
    vi.mocked(api.request).mock.calls.every((call) => !call[1]?.method && !call[1]?.body),
  ).toBe(true)
})

it('명시 URL 선택을 복원하고 과거 공개 금리와 회사 채택을 구분하며 권한 오류 때 지웁니다', async () => {
  const f = await fixture(),
    api = new PlatformApiClient({ getToken: async () => null }),
    onDenied = vi.fn()
  const source = {
    ...f.preview,
    selectedPolicyId: uid(810),
    policySourceContext: {
      evaluationRunId: f.view.context.evaluationRunId,
      evaluationFingerprint: f.view.basis.fingerprint,
      caseRevisionId: f.view.decisionCase.revision.id,
    },
    cashFlowReady: true,
    reasonCode: null,
    npv: { status: 'calculated', value: { amount: '750000', currency: 'KRW' } },
    reference: {
      seriesCode: '722Y001',
      itemCode: '0101000',
      frequency: 'daily',
      observationDate: '2024-11-28',
      publicationDate: '2024-11-28',
      sourceUnit: 'annual_percent',
      reportedValue: '3',
      adoptedFraction: '0.03',
      sourceLocation: 'https://ecos.bok.or.kr/',
      evidenceId: uid(811),
      evidenceHash: 'c'.repeat(64),
      currentRateConfirmed: false,
      companyWaccConfirmed: false,
    },
  }
  api.request = vi
    .fn()
    .mockResolvedValueOnce(source)
    .mockRejectedValueOnce(new PlatformApiError(403, { code: 'FORBIDDEN', message: '권한 회수' }))
  render(
    <DecisionMacroInvestment
      api={api}
      view={f.view}
      onDenied={onDenied}
      initialSelection={{ alternativeRevisionId: f.alternative.id, policyId: uid(810) }}
    />,
  )
  expect(await screen.findByTitle('₩750,000')).toBeInTheDocument()
  expect(screen.getByText(/관측일 2024-11-28/)).toHaveTextContent('3%')
  expect(screen.getByText(/현재 금리나 회사의 자본비용으로 확정하지 않습니다/)).toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: '투자 가정 확인' }))
  await waitFor(() => expect(onDenied).toHaveBeenCalledOnce())
  expect(screen.queryByTitle('₩750,000')).toBeNull()
})

it('다른 정책을 반환하거나 재무 확정을 주장하는 응답은 금액을 표시하지 않습니다', async () => {
  const f = await fixture(),
    api = new PlatformApiClient({ getToken: async () => null }),
    onDenied = vi.fn()
  api.request = vi.fn().mockResolvedValue({
    ...f.preview,
    selectedPolicyId: uid(999),
    financeConfirmed: true,
    npv: { status: 'calculated', value: { amount: '900000', currency: 'KRW' } },
  })
  render(
    <DecisionMacroInvestment
      api={api}
      view={f.view}
      onDenied={onDenied}
      initialSelection={{ alternativeRevisionId: f.alternative.id, policyId: uid(810) }}
    />,
  )
  await screen.findByRole('alert')
  expect(screen.queryByTitle('₩900,000')).toBeNull()
})

it('정책 조회 중 화면을 떠나면 요청을 취소하고 늦은 응답을 무시합니다', async () => {
  const f = await fixture(),
    api = new PlatformApiClient({ getToken: async () => null }),
    onDenied = vi.fn()
  let finish!: (value: unknown) => void
  api.request = vi.fn(
    () =>
      new Promise((resolve) => {
        finish = resolve
      }),
  ) as typeof api.request
  const ui = render(
    <DecisionMacroInvestment
      api={api}
      view={f.view}
      onDenied={onDenied}
      initialSelection={{ alternativeRevisionId: f.alternative.id }}
    />,
  )
  await waitFor(() => expect(api.request).toHaveBeenCalledOnce())
  ui.unmount()
  expect(vi.mocked(api.request).mock.calls[0]![1]?.signal?.aborted).toBe(true)
  finish(f.preview)
  await Promise.resolve()
  expect(onDenied).not.toHaveBeenCalled()
})

it('공개 근거 미준비는 투자 패널에서 안내하고 다른 고정 검토 자료를 지우지 않습니다', async () => {
  const f = await fixture(),
    api = new PlatformApiClient({ getToken: async () => null }),
    onDenied = vi.fn()
  api.request = vi.fn().mockRejectedValue(
    new PlatformApiError(422, {
      code: 'VALIDATION_BLOCKED',
      message: '공개 근거 준비가 필요합니다.',
    }),
  )
  render(
    <DecisionMacroInvestment
      api={api}
      view={f.view}
      onDenied={onDenied}
      initialSelection={{ alternativeRevisionId: f.alternative.id }}
    />,
  )
  expect(await screen.findByRole('alert')).toHaveTextContent('공개 근거 준비가 필요합니다.')
  expect(onDenied).not.toHaveBeenCalled()
})

it('회사 합성 정책을 정상 준비 명령으로 저장한 뒤 그 정책 UUID를 명시 선택합니다', async () => {
  const f = await fixture(),
    api = new PlatformApiClient({ getToken: async () => null }),
    onSelection = vi.fn()
  const prepared = { ...f.preview, selectedPolicyId: uid(810) }
  api.request = vi.fn().mockResolvedValue(prepared)
  render(
    <DecisionMacroInvestment
      api={api}
      view={f.view}
      canPrepare
      onDenied={vi.fn()}
      onSelection={onSelection}
    />,
  )
  await userEvent.click(screen.getByRole('button', { name: '회사 합성 투자 가정 준비' }))
  await waitFor(() =>
    expect(onSelection).toHaveBeenCalledWith({
      alternativeRevisionId: f.alternative.id,
      policyId: uid(810),
    }),
  )
  expect(vi.mocked(api.request).mock.calls[0]![1]).toMatchObject({
    method: 'POST',
    body: {
      dataMode: 'demo',
      evaluationFingerprint: f.view.basis.fingerprint,
      alternativeRevisionId: f.alternative.id,
    },
  })
})

it('직접 선택한 정책의 URL 반영은 선택란을 교체하지 않고 외부 탐색은 선택을 복원합니다', async () => {
  const f = await fixture(),
    api = new PlatformApiClient({ getToken: async () => null }),
    onDenied = vi.fn(),
    onSelection = vi.fn()
  api.request = vi.fn(async (path: string) => ({
    ...f.preview,
    selectedPolicyId: path.includes(`policyId=${uid(810)}`) ? uid(810) : null,
  })) as typeof api.request
  const props = { api, view: f.view, onDenied, onSelection }
  const ui = render(
    <DecisionMacroInvestment
      {...props}
      initialSelection={{ alternativeRevisionId: f.alternative.id }}
    />,
  )
  const select = await screen.findByLabelText('회사의 고정 할인율 정책')
  await userEvent.selectOptions(select, uid(810))
  await waitFor(() =>
    expect(onSelection).toHaveBeenCalledWith({
      alternativeRevisionId: f.alternative.id,
      policyId: uid(810),
    }),
  )
  await waitFor(() => expect(screen.getByLabelText('회사의 고정 할인율 정책')).not.toBeDisabled())
  const selected = screen.getByLabelText('회사의 고정 할인율 정책')
  selected.focus()
  ui.rerender(
    <DecisionMacroInvestment
      {...props}
      initialSelection={{ alternativeRevisionId: f.alternative.id, policyId: uid(810) }}
    />,
  )
  expect(screen.getByLabelText('회사의 고정 할인율 정책')).toBe(selected)
  expect(document.activeElement).toBe(selected)
  ui.rerender(
    <DecisionMacroInvestment
      {...props}
      initialSelection={{ alternativeRevisionId: f.alternative.id }}
    />,
  )
  expect(await screen.findByLabelText('회사의 고정 할인율 정책')).toHaveValue('')
  expect(onDenied).not.toHaveBeenCalled()
})
