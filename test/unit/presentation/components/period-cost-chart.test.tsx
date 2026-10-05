import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { PeriodCostChart } from '@/presentation/components/period-cost-chart'
import { syntheticScenario } from '../../../support/application'
import { mixFixture } from '../../../support/presentation'

async function renderChart(scenario = syntheticScenario()) {
  const { overview, view } = await mixFixture(scenario)
  const onShowEvidence = vi.fn()
  render(
    <PeriodCostChart
      view={view}
      periods={overview.periods}
      optionName={(optionId) =>
        overview.options.find((option) => option.optionId === optionId)?.name ?? optionId
      }
      budgets={[
        { periodId: 'Y1', budget: { amount: '15000', currency: 'USD' } },
        { periodId: 'Y2', budget: { amount: '20000', currency: 'USD' } },
      ]}
      onShowEvidence={onShowEvidence}
      width={640}
    />,
  )
  return { onShowEvidence }
}

/** 차트 막대 조각의 이름(기간 · 대안 금액)이다. */
const segmentTitles = () =>
  Array.from(document.querySelectorAll('[data-segment] > title')).map((node) => node.textContent)

describe('PeriodCostChart', () => {
  it('기간별 막대를 선택 대안별로 쌓고, 표 보기는 같은 값을 보여준다', async () => {
    // Arrange
    await renderChart()
    const titles = segmentTitles()

    // Act
    await userEvent.click(screen.getByRole('button', { name: '표' }))

    // Assert
    expect(titles).toEqual([
      '1년차 · API api-basic $3.6K',
      '1년차 · API api-flagship $2.4K',
      '1년차 · GPU 임대 $8.76K',
      '2년차 · API api-basic $7.2K',
      '2년차 · API api-flagship $4.8K',
      '2년차 · GPU 임대 $8.76K',
    ])
    const table = screen.getByRole('table', { name: '기간별 선택 조합 비용 구성' })
    const [header, first, second] = within(table).getAllByRole('row')
    expect(header).toHaveTextContent(
      '기간API api-basicAPI api-flagshipGPU 임대선택 조합 합계기준안 합계예산',
    )
    expect(first).toHaveTextContent('1년차$3.6K$2.4K$8.76K$14.8K$6.36K$15K')
    expect(second).toHaveTextContent('2년차$7.2K$4.8K$8.76K$20.8K$12.7K$20K')
  })

  it('기간마다 기준안 합계와 예산을 함께 표시한다', async () => {
    // Act
    await renderChart()

    // Assert
    const chart = screen.getByRole('group', { name: /기간별 선택 조합 비용/ })
    expect(within(chart).getByText('기준안 $6.36K')).toBeInTheDocument()
    expect(within(chart).getByText('기준안 $12.7K')).toBeInTheDocument()
    expect(chart.querySelectorAll('[data-budget-marker]')).toHaveLength(2)
  })

  it('미산정 대안이 있는 기간은 합계를 미산정으로 표시하고 그 대안을 막대에 그리지 않는다', async () => {
    // Act
    await renderChart(
      syntheticScenario({
        selection: { chat: 'api-basic', analysis: 'gpu-instance', agent: 'api-flagship' },
      }),
    )

    // Assert
    expect(segmentTitles().some((title) => title?.includes('GPU 인스턴스'))).toBe(false)
    expect(screen.getAllByText('미산정 포함')).toHaveLength(2)
  })

  it('막대의 근거 보기를 누르면 그 기간의 근거를 연다', async () => {
    // Arrange
    const { onShowEvidence } = await renderChart()

    // Act
    await userEvent.click(screen.getByRole('button', { name: '2년차 선택 조합 비용 근거 보기' }))

    // Assert
    expect(onShowEvidence).toHaveBeenCalledWith('Y2')
  })

  it('키보드의 Enter와 Space로도 막대의 근거를 연다', async () => {
    // Arrange
    const { onShowEvidence } = await renderChart()
    screen.getByRole('button', { name: '1년차 선택 조합 비용 근거 보기' }).focus()

    // Act
    await userEvent.keyboard('{Enter}')
    await userEvent.keyboard(' ')
    await userEvent.keyboard('a')

    // Assert
    expect(onShowEvidence.mock.calls).toEqual([['Y1'], ['Y1']])
  })

  it('표 보기의 근거 버튼도 그 기간의 근거를 연다', async () => {
    // Arrange
    const { onShowEvidence } = await renderChart()
    await userEvent.click(screen.getByRole('button', { name: '표' }))
    const table = screen.getByRole('table', { name: '기간별 선택 조합 비용 구성' })

    // Act
    await userEvent.click(
      within(table).getByRole('button', { name: '2년차 선택 조합 비용 근거 보기' }),
    )

    // Assert
    expect(onShowEvidence).toHaveBeenCalledWith('Y2')
  })

  it('근거 보기와 예산이 없으면 막대를 버튼으로 두지 않고 표에 근거 열과 예산 열을 두지 않는다', async () => {
    // Arrange
    const { overview, view } = await mixFixture()
    render(
      <PeriodCostChart
        view={view}
        periods={overview.periods}
        optionName={(optionId) => optionId}
        budgets={[]}
        width={640}
      />,
    )

    // Act
    await userEvent.click(screen.getByRole('button', { name: '표' }))

    // Assert
    const table = screen.getByRole('table', { name: '기간별 선택 조합 비용 구성' })
    expect(screen.queryByRole('button', { name: /근거 보기/ })).toBeNull()
    expect(within(table).queryByRole('columnheader', { name: '근거' })).toBeNull()
    expect(within(table).queryByRole('columnheader', { name: '예산' })).toBeNull()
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
    // 근거 보기 버튼이 없는 발표 보기다. 버튼이 있으면 버튼으로 초점을 옮겨 스크롤하므로 영역을 추가하지 않는다.
    const { overview, view } = await mixFixture(syntheticScenario())
    render(
      <PeriodCostChart
        view={view}
        periods={overview.periods}
        optionName={(optionId) => optionId}
        budgets={[]}
        width={640}
      />,
    )
    expect(screen.getByRole('region', { name: '기간별 선택 조합 비용 차트' })).toHaveAttribute(
      'tabindex',
      '0',
    )

    // Act
    await userEvent.click(screen.getByRole('button', { name: '표' }))

    // Assert
    expect(screen.getByRole('region', { name: '기간별 선택 조합 비용 표' })).toHaveAttribute(
      'tabindex',
      '0',
    )
    expect(
      screen.queryByRole('region', { name: '기간별 선택 조합 비용 차트' }),
    ).not.toBeInTheDocument()
  })
  it('그래프 제목을 3단계 제목으로 표시해, 제목 탐색으로 그래프에 이동할 수 있다', async () => {
    // Act
    await renderChart()

    // Assert
    expect(screen.getByRole('heading', { level: 3 })).toHaveTextContent('기간별 선택 조합 비용')
  })
})
