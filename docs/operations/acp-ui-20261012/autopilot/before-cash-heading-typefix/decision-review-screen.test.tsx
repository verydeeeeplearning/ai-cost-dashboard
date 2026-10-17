import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, it } from 'vitest'
import { DecisionReviewScreen } from '@/presentation/enterprise/decision-review-screen'
import { decisionReviewUiFixture } from '../../../support/decision-review-ui'

it('각 대안의 현금 근거 영역에 해당 대안의 제목을 눈에 보이게 표시합니다', async () => {
  const view = await decisionReviewUiFixture()
  const first = view.g06.alternatives[0]!
  const rows = view.alternatives.map((alternative) => ({
    ...first,
    alternativeRevisionId: alternative.id,
  }))
  render(
    <DecisionReviewScreen
      view={{ ...view, g06: { ...view.g06, alternatives: rows } }}
      workspaceHref="/same-fixed-evaluation"
    />,
  )
  for (const alternative of view.alternatives) {
    const section = screen.getByRole('region', { name: `${alternative.name} 현금 근거` })
    expect(
      within(section).getByRole('heading', { name: alternative.name, level: 3, exact: true }),
    ).toBeVisible()
  }
})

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

it('초기 단계와 자본 성격의 같은 지급액을 합산하지 않고 독립적으로 표시합니다', async () => {
  const view = await decisionReviewUiFixture(),
    row = view.g06.alternatives[0]!
  const value = { status: 'calculated' as const, value: { amount: '2000000', currency: 'KRW' } }
  const classified = {
    ...row,
    paymentClassification: {
      ...row.paymentClassification,
      initialExpenditure: value,
      capitalExpenditure: value,
      missingPhaseEventRefs: [],
      missingNatureEventRefs: [],
    },
  }
  render(
    <DecisionReviewScreen
      view={{ ...view, g06: { ...view.g06, alternatives: [classified] } }}
      workspaceHref="/fixed"
    />,
  )
  const table = screen.getByRole('table', { name: '현행 상담 지원 지급 분류' })
  expect(within(table).getByRole('row', { name: /초기 지급/ })).toHaveTextContent('₩200만')
  expect(within(table).getByRole('row', { name: /자본 지급/ })).toHaveTextContent('₩200만')
  expect(within(table).queryByText('₩400만')).toBeNull()
})

it('지급 자료가 없으면 미분류 건수를 0으로 표시하거나 빈 그래프를 만들지 않습니다', async () => {
  const view = await decisionReviewUiFixture(),
    row = view.g06.alternatives[0]!
  const empty = {
    ...row,
    contracts: [],
    timeline: null,
    paymentClassification: {
      ...row.paymentClassification,
      events: [],
      missingPhaseEventRefs: [],
      missingNatureEventRefs: [],
    },
  }
  render(
    <DecisionReviewScreen
      view={{ ...view, g06: { ...view.g06, alternatives: [empty] } }}
      workspaceHref="/fixed"
    />,
  )
  const table = screen.getByRole('table', { name: '현행 상담 지원 지급 분류' })
  expect(within(table).getAllByText('지급 자료 미확인')).toHaveLength(2)
  expect(within(table).queryByText('0건')).toBeNull()
  expect(screen.queryByRole('figure')).toBeNull()
})
