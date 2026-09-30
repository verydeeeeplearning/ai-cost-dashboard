import { render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { AssumptionList } from '@/presentation/components/assumption-list'
import { syntheticScenario } from '../../../support/application'
import { summaryFixture } from '../../../support/presentation'

describe('AssumptionList', () => {
  it('확인이 필요한 가정을 변화 폭이 큰 순서로 표에 보여준다', async () => {
    // Arrange
    const { summary } = await summaryFixture(syntheticScenario())

    // Act
    render(<AssumptionList assumptions={summary.assumptions} />)

    // Assert
    const table = screen.getByRole('table', { name: '확인이 필요한 가정' })
    const [header, first, second] = within(table).getAllByRole('row')
    expect(header).toHaveTextContent('가정설명낮음 값높음 값변화 폭배포 방식 결론 변경')
    expect(first).toHaveTextContent('직원 수')
    expect(first).toHaveTextContent('$26.5K$44.5K$18K')
    expect(second).toHaveTextContent('GPU당 월 처리량')
    // 워크북 셀 주소는 워크북이 없는 사용자에게 의미가 없으므로, 요약 화면에 표시하지 않고 보고서에 표시한다.
    expect(second).not.toHaveTextContent('Sheet!T1')
    expect(second).toHaveTextContent('변경 없음')
    expect(
      screen.getByText(
        '변화 폭은 가정을 낮음, 기준, 높음 값으로 바꿔 다시 계산한 선택 조합 누적 금액 중 가장 큰 값과 가장 작은 값의 차이다.',
      ),
    ).toBeInTheDocument()
  })

  it('선택 조합이나 기준안 금액을 산정하지 못해 우열을 판단할 수 없으면 결론 변경 여부를 변경 없음으로 단정하지 않는다', async () => {
    // Arrange
    const { summary } = await summaryFixture(
      syntheticScenario({
        selection: { chat: 'api-basic', analysis: 'gpu-instance', agent: 'api-flagship' },
      }),
    )

    // Act
    render(<AssumptionList assumptions={summary.assumptions} />)

    // Assert
    const rows = within(screen.getByRole('table', { name: '확인이 필요한 가정' }))
      .getAllByRole('row')
      .slice(1)
    expect(rows.length).toBeGreaterThan(0)
    for (const row of rows) {
      expect(within(row).getAllByRole('cell').at(-1)).toHaveTextContent('판단할 수 없음')
    }
  })

  it('가정이 없으면 안내만 표시한다', () => {
    // Act
    render(<AssumptionList assumptions={[]} />)

    // Assert
    expect(screen.getByText('기준정보에 가정 범위가 없다.')).toBeInTheDocument()
  })
})
