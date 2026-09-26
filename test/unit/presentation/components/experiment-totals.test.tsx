import { render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { ExperimentsViewDto } from '@/application/dtos/experiments-view'
import { ExperimentTotals } from '@/presentation/components/experiment-totals'
import { experimentsFixture, OVERLAPPING_EXPERIMENTS } from '../../../support/presentation'

const tile = (name: string) => screen.getByRole('group', { name })

describe('ExperimentTotals', () => {
  it('계산한 실험이 없으면 결합 결과 대신 안내를 표시한다', async () => {
    // Arrange
    const { view } = await experimentsFixture()

    // Act
    render(<ExperimentTotals view={view} rangeLabel="1년차~2년차" />)

    // Assert
    expect(within(tile('기준 시나리오')).getByText('$35.5K')).toBeInTheDocument()
    expect(within(tile('모든 실험 적용')).getByText('계산한 실험 없음')).toBeInTheDocument()
    expect(within(tile('결합 차이')).getByText('계산 전')).toBeInTheDocument()
    expect(within(tile('실험 간 중복 효과')).getByText('계산 전')).toBeInTheDocument()
  })

  it('결합 차이를 부호와 함께 표시하고, 실험별 차이 합계의 절감액이 결합 절감액보다 크면 중복 효과로 표시한다', async () => {
    // Arrange
    const { view } = await experimentsFixture(OVERLAPPING_EXPERIMENTS)

    // Act
    render(<ExperimentTotals view={view} rangeLabel="1년차~2년차" />)

    // Assert
    expect(within(tile('모든 실험 적용')).getByText('$32.6K')).toBeInTheDocument()
    const difference = tile('결합 차이')
    expect(within(difference).getByText('-$2.95K')).toBeInTheDocument()
    expect(within(difference).getByText('기준 시나리오 대비 8.3% 낮음')).toBeInTheDocument()
    const overlap = tile('실험 간 중복 효과')
    expect(within(overlap).getByText('$383')).toBeInTheDocument()
    expect(
      within(overlap).getByText(
        '실험별 차이의 합계는 $3.33K 절감이고, 결합 차이는 $2.95K 절감이다. 실험별 차이를 더해 결합 결과로 쓰지 않는다.',
      ),
    ).toBeInTheDocument()
  })

  it('결합 절감액이 실험별 차이 합계의 절감액보다 크면 상승 효과로 이름을 바꾸고 금액을 양수로 표시한다', async () => {
    // Arrange
    const { view } = await experimentsFixture(OVERLAPPING_EXPERIMENTS)
    const combined = view.combined
    if (combined === undefined) throw new Error('결합 결과가 없다')
    const synergy: ExperimentsViewDto = {
      ...view,
      combined: {
        ...combined,
        overlap: { status: 'calculated', value: { amount: '-89100', currency: 'USD' } },
      },
    }

    // Act
    render(<ExperimentTotals view={synergy} rangeLabel="1년차~2년차" />)

    // Assert
    expect(screen.queryByRole('group', { name: '실험 간 중복 효과' })).not.toBeInTheDocument()
    expect(within(tile('실험 간 상승 효과')).getByText('$89.1K')).toBeInTheDocument()
  })

  it('비용이 늘어나는 실험이 있으면 지표 설명에서 절감과 증가를 구분해 표시한다', async () => {
    // Arrange
    const { view } = await experimentsFixture(OVERLAPPING_EXPERIMENTS)
    const combined = view.combined
    if (combined === undefined) throw new Error('결합 결과가 없다')
    const usd = (amount: string) => ({
      status: 'calculated' as const,
      value: { amount, currency: 'USD' },
    })
    const increased: ExperimentsViewDto = {
      ...view,
      combined: {
        ...combined,
        sumOfIndividual: usd('945000'),
        difference: usd('1271000'),
        overlap: usd('326000'),
      },
    }

    // Act
    render(<ExperimentTotals view={increased} rangeLabel="1년차~2년차" />)

    // Assert
    expect(
      within(tile('실험 간 중복 효과')).getByText(
        '실험별 차이의 합계는 $945K 증가이고, 결합 차이는 $1.27M 증가이다. 실험별 차이를 더해 결합 결과로 쓰지 않는다.',
      ),
    ).toBeInTheDocument()
  })

  it('실험별 차이 합계와 결합 차이가 0이면 지표 설명에 변화 없음 대신 $0을 표기한다', async () => {
    // Arrange
    const { view } = await experimentsFixture(OVERLAPPING_EXPERIMENTS)
    const combined = view.combined
    if (combined === undefined) throw new Error('결합 결과가 없다')
    const zero = { status: 'calculated' as const, value: { amount: '0', currency: 'USD' } }
    const unchanged: ExperimentsViewDto = {
      ...view,
      combined: { ...combined, sumOfIndividual: zero, difference: zero, overlap: zero },
    }

    // Act
    render(<ExperimentTotals view={unchanged} rangeLabel="1년차~2년차" />)

    // Assert
    expect(
      within(tile('실험 간 중복 효과')).getByText(
        '실험별 차이의 합계는 $0이고, 결합 차이는 $0이다. 실험별 차이를 더해 결합 결과로 쓰지 않는다.',
      ),
    ).toBeInTheDocument()
  })
})
