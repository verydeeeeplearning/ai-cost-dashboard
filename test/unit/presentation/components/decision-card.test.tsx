import { render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { FORBIDDEN_EXPRESSIONS } from '@/domain/services/decision-statement'
import { DecisionCard } from '@/presentation/components/decision-card'
import { statementContextOf } from '@/presentation/view-models/statement-text'
import { syntheticScenario, verifiedRelease, withWorkload } from '../../../support/application'
import { summaryFixture } from '../../../support/presentation'

async function renderCard(index: number, scenario = syntheticScenario()) {
  const { overview, summary } = await summaryFixture(scenario, verifiedRelease())
  const statement = summary.statements[index]
  if (statement === undefined) throw new Error('결론 항목이 없다')
  const { container } = render(
    <DecisionCard statement={statement} context={statementContextOf(summary, overview)} />,
  )
  return container
}

describe('DecisionCard', () => {
  it('결론 표시 조건을 충족하면 결론 상태, 결론 문장, 업무별 선택을 표시한다', async () => {
    // Act
    await renderCard(1)

    // Assert
    expect(screen.getByText('결론', { selector: '[data-status]' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 3 })).toHaveTextContent(
      '업무별로 선택한 배포 방식 조합의 1년차~2년차 누적 예상 비용은 $35.5K이며, 지정한 기준안보다 $16.4K(86.2%) 높다.',
    )
    const selection = screen.getByRole('list', { name: '업무별 선택' })
    expect(within(selection).getAllByRole('listitem')).toHaveLength(3)
  })

  it('결론 표시 조건을 충족하지 않으면 비교 결과 상태와 사유를 표시하고 선택을 권하지 않는다', async () => {
    // Act
    await renderCard(1, withWorkload(syntheticScenario(), 'chat', { requiredTier: null }))

    // Assert
    expect(screen.getByText('비교 결과', { selector: '[data-status]' })).toBeInTheDocument()
    expect(screen.getByRole('list', { name: '결론을 표시하지 않는 사유' })).toHaveTextContent(
      '품질 조건을 설정하지 않은 업무: 업무 chat',
    )
    expect(screen.queryByRole('list', { name: '업무별 선택' })).not.toBeInTheDocument()
  })

  it('렌더링한 결론에는 금지 표현이 없다', async () => {
    // Act
    const containers = [await renderCard(0), await renderCard(1), await renderCard(2)]

    // Assert
    for (const container of containers) {
      for (const expression of FORBIDDEN_EXPRESSIONS) {
        expect(container.textContent).not.toContain(expression)
      }
    }
  })
})
