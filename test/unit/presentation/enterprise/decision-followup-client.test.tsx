import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, it, vi } from 'vitest'
import { DecisionFollowupClient } from '@/app/enterprise/decision-followup-client'
import {
  PlatformApiClient,
  PlatformApiError,
} from '@/infrastructure/api-client/platform-api-client'
import { decisionFollowupUiFixture } from '../../../support/decision-followup-ui'
import { uid } from '../../domain/enterprise/decision-fixtures'

it('같은 선택과 평가 링크를 복원하고 현재 권한을 잃으면 이전 상태를 지웁니다', async () => {
  const view = await decisionFollowupUiFixture(),
    api = new PlatformApiClient({ getToken: async () => null }),
    user = userEvent.setup()
  api.request = vi
    .fn()
    .mockResolvedValueOnce(view)
    .mockRejectedValueOnce(new PlatformApiError(403, { code: 'FORBIDDEN', message: '권한 회수' }))
  render(
    <DecisionFollowupClient
      api={api}
      scope={view}
      caseId={view.caseId}
      decisionRecordId={view.selection.id}
      identityKey="session"
    />,
  )
  const link = await screen.findByRole('link', { name: '같은 결정의 검토 근거' })
  expect(link.getAttribute('href')).toContain(`fingerprint=${view.evaluationFingerprint}`)
  await user.click(screen.getByRole('button', { name: '현재 권한으로 다시 조회' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('권한 회수')
  expect(screen.queryByRole('table', { name: '결정 이후의 진행 단계' })).toBeNull()
})

it.each(['selection', 'comparison'] as const)(
  '다른 %s 고정 자료가 반환되면 렌더링하지 않습니다',
  async (kind) => {
    const view = await decisionFollowupUiFixture(),
      api = new PlatformApiClient({ getToken: async () => null })
    api.request = vi.fn().mockResolvedValue(view)
    render(
      <DecisionFollowupClient
        api={api}
        scope={view}
        caseId={view.caseId}
        decisionRecordId={kind === 'selection' ? uid(777) : view.selection.id}
        initialComparisonId={kind === 'comparison' ? uid(778) : undefined}
        identityKey="session"
      />,
    )
    expect(await screen.findByRole('alert')).toBeInTheDocument()
    expect(screen.queryByRole('table')).toBeNull()
  },
)

it('선택한 비교 없이 끼워 넣은 합성 계획 금액은 표시하지 않습니다', async () => {
  const view = await decisionFollowupUiFixture(),
    api = new PlatformApiClient({ getToken: async () => null })
  api.request = vi.fn().mockResolvedValue({ ...view, usagePlanBasis: { monthlyAmount: '999999' } })
  render(
    <DecisionFollowupClient
      api={api}
      scope={view}
      caseId={view.caseId}
      decisionRecordId={view.selection.id}
      identityKey="unbound-plan"
    />,
  )
  expect(await screen.findByRole('alert')).toBeInTheDocument()
  expect(screen.queryByText(/999999/)).toBeNull()
})
