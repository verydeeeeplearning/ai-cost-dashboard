import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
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

  it('실험별 절감액, 실험별 절감액 합계, 결합 결과를 막대로 그리고 실험 간 중복 효과를 설명한다', async () => {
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
    expect(screen.getByText(/^실험 간 중복 효과 \$383:/)).toBeInTheDocument()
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
    const sum = within(table).getByRole('row', { name: /실험별 절감액 합계/ })
    expect(within(sum).getAllByRole('cell')[0]).toHaveTextContent('-$3.33K')
  })
})
