import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, it, vi } from 'vitest'
import { DecisionReviewClient } from '@/app/enterprise/decision-review-client'
import {
  PlatformApiClient,
  PlatformApiError,
} from '@/infrastructure/api-client/platform-api-client'
import { decisionReviewUiFixture } from '../../../support/decision-review-ui'

vi.mock('@/app/enterprise/decision-workspace-record', () => ({
  DecisionWorkspaceRecord: () => <p>검토 기록</p>,
}))
vi.mock('@/app/enterprise/decision-workspace-review-requests', () => ({
  DecisionWorkspaceReviewRequests: () => <p>검토 요청</p>,
}))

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
  expect(screen.getByText('초기 지출: 미확인')).toBeInTheDocument()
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
