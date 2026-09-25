import { render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { AssumptionList } from '@/presentation/components/assumption-list'
import { syntheticScenario } from '../../../support/application'
import { summaryFixture } from '../../../support/presentation'

describe('AssumptionList', () => {
  it('확인이 필요한 가정을 변화 폭이 큰 순서로 보여준다', async () => {
    // Arrange
    const { summary } = await summaryFixture(syntheticScenario())

    // Act
    render(<AssumptionList assumptions={summary.assumptions} />)

    // Assert
    const items = within(screen.getByRole('list', { name: '확인이 필요한 가정' })).getAllByRole(
      'listitem',
    )
    expect(items).toHaveLength(2)
    expect(items[0]).toHaveTextContent('직원 수')
    expect(items[0]).toHaveTextContent('변화 폭 $18K')
    expect(items[0]).toHaveTextContent('낮음 $26.5K · 높음 $44.5K')
    expect(items[1]).toHaveTextContent('GPU당 월 처리량')
    expect(items[1]).not.toHaveTextContent('결론이 달라진다')
  })

  it('가정이 없으면 안내만 표시한다', () => {
    // Act
    render(<AssumptionList assumptions={[]} />)

    // Assert
    expect(screen.getByText('기준정보에 가정 범위가 없다.')).toBeInTheDocument()
  })
})
