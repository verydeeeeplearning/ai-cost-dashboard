import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, it } from 'vitest'
import { DecisionReviewScreen } from '@/presentation/enterprise/decision-review-screen'
import { decisionReviewUiFixture } from '../../../support/decision-review-ui'

it('지급과 기간 원가를 분리하고 사건별 고정 근거를 표에서 제공합니다', async () => {
  const view = await decisionReviewUiFixture(),
    user = userEvent.setup()
  render(<DecisionReviewScreen view={view} workspaceHref="/same-fixed-evaluation" />)
  const comparison = screen.getByRole('table', { name: '현행 상담 지원 유지·전환 비교' })
  expect(within(comparison).getByRole('row', { name: /잔여 현금 지출/ })).toBeInTheDocument()
  expect(within(comparison).getByRole('row', { name: /잔여 기간 원가/ })).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: '표로 보기' }))
  const events = screen.getByRole('table', { name: '현행 상담 지원 지급 사건' })
  expect(within(events).getAllByText('고정 근거')).toHaveLength(2)
  expect(within(events).getByText('-2,000,000 KRW')).toBeInTheDocument()
})

it('통화가 다른 지급은 환산한 듯한 막대 비교 없이 표로만 제공합니다', async () => {
  const view = await decisionReviewUiFixture(),
    row = view.g06.alternatives[0]!
  const contract = row.contracts[0]!
  const mixed = {
    ...row,
    timeline: null,
    contracts: [
      {
        ...contract,
        paymentEvents: contract.paymentEvents.map((event, index) =>
          index ? { ...event, amount: { amount: '-100', currency: 'USD' } } : event,
        ),
      },
    ],
  }
  render(
    <DecisionReviewScreen
      view={{ ...view, g06: { ...view.g06, alternatives: [mixed] } }}
      workspaceHref="/same-fixed-evaluation"
    />,
  )
  expect(screen.getByRole('button', { name: '그래프로 보기' })).toBeDisabled()
  expect(screen.getByRole('table', { name: '현행 상담 지원 지급 사건' })).toBeInTheDocument()
  expect(screen.getByText('-100 USD')).toBeInTheDocument()
})
