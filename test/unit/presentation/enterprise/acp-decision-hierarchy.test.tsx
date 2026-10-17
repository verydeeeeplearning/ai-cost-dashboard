import { render, screen, within } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { DecisionHomeScreen } from '@/presentation/enterprise/decision-home-screen'
import { decisionHomeFixture } from '../../../support/decision-home-screen'
import { DecisionReviewScreen } from '@/presentation/enterprise/decision-review-screen'
import { DecisionFollowupScreen } from '@/presentation/enterprise/decision-followup-screen'
import { decisionReviewUiFixture } from '../../../support/decision-review-ui'
import { decisionFollowupUiFixture } from '../../../support/decision-followup-ui'

it('고정 검토의 선택 이유를 비용 상세 전에 읽고 승인과 적용을 구분합니다', async () => {
  const view = await decisionReviewUiFixture()
  render(<DecisionReviewScreen view={view} workspaceHref="/fixed" />)
  const summary = screen.getByRole('region', { name: '이번 결정의 대상과 조건' })
  expect(within(summary).getByText(view.caseRevision.purpose)).toBeInTheDocument()
  expect(within(summary).getByText(/선택 기록과 투자 한도 승인/)).toBeInTheDocument()
})

it('적용 증거가 없는 후속 검토를 승인만으로 완료 표시하지 않습니다', async () => {
  const view = await decisionFollowupUiFixture()
  render(
    <DecisionFollowupScreen
      view={{ ...view, executionPlans: [], comparisons: { candidates: [], selected: null } }}
      reviewHref="/review"
      homeHref="/home"
    />,
  )
  const summary = screen.getByRole('region', { name: '현재 적용과 관측 상태' })
  expect(within(summary).getByText('적용 증거 대기')).toBeInTheDocument()
  expect(within(summary).getByText('고정 비교 대기')).toBeInTheDocument()
  expect(within(summary).getByText(/승인 기록만으로 실제 적용/)).toBeInTheDocument()
})

it('작업의 발생 이유와 기한·담당을 비용 추이 전에 표시합니다', () => {
  const dto = decisionHomeFixture(),
    noop = vi.fn()
  render(
    <DecisionHomeScreen
      dto={dto}
      filter="all"
      busy={false}
      locked={false}
      canManage={false}
      detail={null}
      conflict={false}
      uncertain={false}
      editorVersion={0}
      message=""
      onFilter={noop}
      onNext={noop}
      onRefresh={noop}
      onOpen={noop}
      onReadCurrent={noop}
      onRetry={noop}
      onManage={noop}
      onCheckGraphAccess={async () => {}}
    />,
  )
  expect(screen.getByRole('region', { name: '지금 검토할 작업' })).toBeInTheDocument()
  const table = screen.getByRole('table', { name: '우선 작업' })
  expect(within(table).getAllByText(dto.workItems.items[0]!.reason)[0]).toBeInTheDocument()
  expect(
    table.compareDocumentPosition(screen.getByRole('region', { name: '비용 추이 미확인' })) &
      Node.DOCUMENT_POSITION_FOLLOWING,
  ).toBeTruthy()
})
