import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ExperimentEffectChart } from '@/presentation/components/experiment-effect-chart'
import { experimentsFixture, OVERLAPPING_EXPERIMENTS } from '../../../support/presentation'

describe('ExperimentEffectChart', () => {
  it('계산한 실험이 없으면 막대 대신 안내를 표시한다', async () => {
    // Arrange
    const { view } = await experimentsFixture()

    // Act
    render(<ExperimentEffectChart view={view} rangeLabel="1년차~3년차" width={720} />)

    // Assert
    expect(
      screen.getByText('계산한 실험이 없다. 실험을 켜고 값을 입력하면 절감액을 표시한다.'),
    ).toBeInTheDocument()
    expect(screen.queryByRole('group', { name: /누적 기준으로/ })).not.toBeInTheDocument()
    expect(screen.queryByText(/실험 간 중복 효과/)).not.toBeInTheDocument()
  })

  it('실험별 차이, 실험별 차이 합계, 결합 결과를 막대로 그리고 실험 간 중복 효과를 설명한다', async () => {
    // Arrange
    const { view } = await experimentsFixture(OVERLAPPING_EXPERIMENTS)

    // Act
    render(<ExperimentEffectChart view={view} rangeLabel="1년차~3년차" width={720} />)

    // Assert
    const chart = screen.getByRole('group', { name: /1년차~3년차 누적 기준으로/ })
    const rows = [...chart.querySelectorAll('[data-row]')]
    expect(rows.map((row) => row.getAttribute('data-row'))).toEqual([
      'prompt_caching',
      'batch_processing',
      'sum',
      'combined',
    ])
    expect(rows.map((row) => row.querySelector('text:last-of-type')?.textContent)).toEqual([
      '$1.53K 절감',
      '$1.8K 절감',
      '$3.33K 절감',
      '$2.95K 절감',
    ])
    expect(chart.querySelector('[data-row="sum"]')).toHaveAttribute('data-reference', 'true')
    expect(
      screen.getByText(
        /^모든 실험을 함께 적용한 비용이 실험별 차이를 더해 예상한 비용보다 \$383 많다\(실험 간 중복 효과\)\./,
      ),
    ).toBeInTheDocument()
  })

  it.each<[string, string, RegExp]>([
    [
      '결합 결과의 비용이 합계보다 적으면 상승 효과',
      '-89100',
      /^모든 실험을 함께 적용한 비용이 실험별 차이를 더해 예상한 비용보다 \$89\.1K 적다\(실험 간 상승 효과\)\./,
    ],
    [
      '차이가 없으면 같다는 사실만',
      '0',
      /^모든 실험을 함께 적용한 비용이 실험별 차이를 더해 예상한 비용과 같다\.$/,
    ],
  ])('실험 간 중복 효과 문장: %s', async (_case, amount, expected) => {
    // Arrange
    const { view } = await experimentsFixture(OVERLAPPING_EXPERIMENTS)
    const combined = view.combined
    if (combined === undefined) throw new Error('결합 결과가 없다')

    // Act
    render(
      <ExperimentEffectChart
        view={{
          ...view,
          combined: {
            ...combined,
            overlap: { status: 'calculated', value: { amount, currency: 'USD' } },
          },
        }}
        rangeLabel="1년차~3년차"
        width={720}
      />,
    )

    // Assert: 차이가 0이어도 실험을 적용한 업무가 겹치지 않는다고 단정하지 않는다.
    expect(screen.getByText(expected)).toBeInTheDocument()
    expect(screen.queryByText(/겹치지 않는다/)).not.toBeInTheDocument()
  })

  it('표 보기로 바꾸면 실험별 차이, 변화율, 적용 업무 수를 표로 표시한다', async () => {
    // Arrange
    const { view } = await experimentsFixture(OVERLAPPING_EXPERIMENTS)
    render(<ExperimentEffectChart view={view} rangeLabel="1년차~3년차" width={720} />)

    // Act
    await userEvent.click(screen.getByRole('button', { name: '표' }))

    // Assert
    const table = screen.getByRole('table', { name: '실험별 기준 대비 차이' })
    const batch = within(table).getByRole('row', { name: /배치 처리/ })
    expect(
      within(batch)
        .getAllByRole('cell')
        .map((cell) => cell.textContent),
    ).toEqual(['-$1.8K', '5.07% 낮음', '1개', '0개'])
    const sum = within(table).getByRole('row', { name: /실험별 차이 합계/ })
    expect(within(sum).getAllByRole('cell')[0]).toHaveTextContent('-$3.33K')
  })
})

/** jsdom은 배치를 계산하지 않으므로, 차트 영역의 내용이 영역보다 넓다고 정한다. */
function mockOverflow() {
  vi.spyOn(Element.prototype, 'scrollWidth', 'get').mockReturnValue(900)
  vi.spyOn(Element.prototype, 'clientWidth', 'get').mockReturnValue(360)
}

describe('키보드 스크롤 영역', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('넘치는 차트 영역은 보기 방식에 맞는 이름으로 초점 순서에 추가하고, 표 보기에서는 표 영역으로 알린다', async () => {
    // Arrange
    mockOverflow()
    const { view } = await experimentsFixture(OVERLAPPING_EXPERIMENTS)
    render(<ExperimentEffectChart view={view} rangeLabel="1년차~3년차" width={720} />)
    expect(screen.getByRole('region', { name: '실험별 비용 절감액 차트' })).toHaveAttribute(
      'tabindex',
      '0',
    )

    // Act
    await userEvent.click(screen.getByRole('button', { name: '표' }))

    // Assert
    expect(screen.getByRole('region', { name: '실험별 비용 절감액 표' })).toHaveAttribute(
      'tabindex',
      '0',
    )
    expect(
      screen.queryByRole('region', { name: '실험별 비용 절감액 차트' }),
    ).not.toBeInTheDocument()
  })
})
