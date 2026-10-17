import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, it, vi } from 'vitest'
import { DecisionReviewClient } from '@/app/enterprise/decision-review-client'
import {
  PlatformApiClient,
  PlatformApiError,
} from '@/infrastructure/api-client/platform-api-client'
import { decisionReviewUiFixture } from '../../../support/decision-review-ui'
import { uid } from '../../domain/enterprise/decision-fixtures'

vi.mock('@/app/enterprise/decision-workspace-record', () => ({
  DecisionWorkspaceRecord: () => <p>검토 기록</p>,
}))
vi.mock('@/app/enterprise/decision-workspace-review-requests', () => ({
  DecisionWorkspaceReviewRequests: () => <p>검토 요청</p>,
}))
vi.mock('@/app/enterprise/decision-macro-investment', () => ({
  DecisionMacroInvestment: () => <p>투자 가정</p>,
}))

it('투자 정책 URL만 바뀌면 같은 평가의 검토 내용과 조회를 유지합니다', async () => {
  const dto = await decisionReviewUiFixture(),
    api = new PlatformApiClient({ getToken: async () => null })
  api.request = vi.fn().mockResolvedValue(dto)
  const props = {
    api,
    scope: dto,
    caseId: dto.caseId,
    evaluationRunId: dto.evaluation.id,
    fingerprint: dto.evaluation.document.fingerprint,
    identityKey: 'session',
    writerEnabled: true,
  }
  const ui = render(<DecisionReviewClient {...props} />)
  const table = await screen.findByRole('table', { name: '현행 상담 지원 지급 분류' })
  ui.rerender(
    <DecisionReviewClient
      {...props}
      initialMacroSelection={{ alternativeRevisionId: uid(810), policyId: uid(811) }}
    />,
  )
  expect(screen.getByRole('table', { name: '현행 상담 지원 지급 분류' })).toBe(table)
  expect(api.request).toHaveBeenCalledOnce()
})

it('고정 평가 링크를 유지하고 권한 재조회 실패 때 금액과 검토 내용을 지웁니다', async () => {
  const dto = await decisionReviewUiFixture(),
    user = userEvent.setup()
  const api = new PlatformApiClient({ getToken: async () => null })
  api.request = vi
    .fn()
    .mockResolvedValueOnce(dto)
    .mockRejectedValueOnce(new PlatformApiError(403, { code: 'FORBIDDEN', message: '권한 회수' }))
  render(
    <DecisionReviewClient
      api={api}
      scope={dto}
      caseId={dto.caseId}
      evaluationRunId={dto.evaluation.id}
      fingerprint={dto.evaluation.document.fingerprint}
      identityKey="session"
      writerEnabled
    />,
  )
  const link = await screen.findByRole('link', { name: '같은 평가의 비용·품질 근거' })
  expect(link.getAttribute('href')).toContain(`fingerprint=${dto.evaluation.document.fingerprint}`)
  expect(
    screen.getByRole('figure', { name: 'G06 고정 지급 일정 · 현행 상담 지원' }),
  ).toBeInTheDocument()
  expect(screen.getByRole('table', { name: '현행 상담 지원 지급 분류' })).toHaveTextContent(
    '초기 지급',
  )
  await user.click(screen.getByRole('button', { name: '현재 권한으로 다시 조회' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('권한 회수')
  expect(screen.queryByRole('figure')).not.toBeInTheDocument()
  expect(screen.queryByText('검토 요청')).not.toBeInTheDocument()
})

it('같은 평가 ID의 다른 지문은 표시하지 않습니다', async () => {
  const dto = await decisionReviewUiFixture()
  const api = new PlatformApiClient({ getToken: async () => null })
  api.request = vi.fn().mockResolvedValue(dto)
  render(
    <DecisionReviewClient
      api={api}
      scope={dto}
      caseId={dto.caseId}
      evaluationRunId={dto.evaluation.id}
      fingerprint={'f'.repeat(64)}
      identityKey="session"
      writerEnabled
    />,
  )
  expect(await screen.findByRole('alert')).toBeInTheDocument()
  expect(screen.queryByRole('figure')).not.toBeInTheDocument()
})

it('저장된 지급 분류를 명시 선택하고 같은 평가의 URL 문맥으로 전달합니다', async () => {
  const dto = await decisionReviewUiFixture(),
    user = userEvent.setup()
  const api = new PlatformApiClient({ getToken: async () => null }),
    onPaymentClassification = vi.fn()
  const candidate = {
    id: uid(610),
    title: '합성 고정 분류',
    payloadHash: 'a'.repeat(64),
    createdAt: dto.evaluation.createdAt,
    lineCount: 2,
    syntheticDependency: true,
  }
  const source = {
    ...dto,
    g06: { ...dto.g06, paymentClassifications: { selected: null, candidates: [candidate] } },
  }
  const selected = {
    ...candidate,
    organizationId: dto.organizationId,
    dataMode: dto.dataMode,
    schemaVersion: 1,
    policyVersion: 'fixed-payment-classification/1',
    caseRevisionId: dto.caseRevision.id,
    evaluationRunId: dto.evaluation.id,
    evaluationFingerprint: dto.evaluation.document.fingerprint,
    parentClassificationId: null,
    createdBy: uid(101),
    lines: [],
  }
  api.request = vi
    .fn()
    .mockResolvedValueOnce(source)
    .mockResolvedValue({
      ...source,
      g06: {
        ...source.g06,
        paymentClassifications: { ...source.g06.paymentClassifications, selected },
      },
    })
  render(
    <DecisionReviewClient
      api={api}
      scope={dto}
      caseId={dto.caseId}
      evaluationRunId={dto.evaluation.id}
      fingerprint={dto.evaluation.document.fingerprint}
      identityKey="session"
      writerEnabled
      onPaymentClassification={onPaymentClassification}
    />,
  )
  const select = await screen.findByRole('combobox', { name: '고정 지급 분류' })
  expect(select).toHaveValue('')
  await user.selectOptions(select, candidate.id)
  expect(onPaymentClassification).toHaveBeenCalledWith(candidate.id)
  expect(api.request).toHaveBeenLastCalledWith(
    expect.stringContaining(`paymentClassificationId=${candidate.id}`),
    expect.anything(),
  )
  expect(await screen.findByRole('combobox', { name: '고정 지급 분류' })).toHaveValue(candidate.id)
})

it('명시한 분류 대신 다른 분류가 반환되면 이전 지급 금액을 남기지 않습니다', async () => {
  const dto = await decisionReviewUiFixture(),
    api = new PlatformApiClient({ getToken: async () => null })
  api.request = vi.fn().mockResolvedValue(dto)
  render(
    <DecisionReviewClient
      api={api}
      scope={dto}
      caseId={dto.caseId}
      evaluationRunId={dto.evaluation.id}
      fingerprint={dto.evaluation.document.fingerprint}
      identityKey="session"
      writerEnabled
      initialPaymentClassificationId={uid(610)}
    />,
  )
  expect(await screen.findByRole('alert')).toBeInTheDocument()
  expect(screen.queryByRole('figure')).not.toBeInTheDocument()
})
