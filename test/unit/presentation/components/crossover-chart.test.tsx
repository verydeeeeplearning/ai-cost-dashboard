import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { CrossoverChart } from '@/presentation/components/crossover-chart'
import { compactNumber, formatMoney } from '@/presentation/view-models/format'
import { crossoverFixture } from '../../../support/presentation'

async function renderChart(settings = {}) {
  const { overview, view } = await crossoverFixture(settings)
  const optionName = (optionId: string) =>
    overview.options.find((option) => option.optionId === optionId)?.name ?? optionId
  const { container } = render(<CrossoverChart view={view} optionName={optionName} width={720} />)
  return { view, container }
}

describe('CrossoverChart', () => {
  it('곡선 끝 이름표 앞에 곡선과 같은 색의 표지를 둔다', async () => {
    // Act
    const { container } = await renderChart()

    // Assert
    const swatches = [...container.querySelectorAll('[data-end-swatch]')]
    expect(swatches.map((node) => node.getAttribute('data-end-swatch')).toSorted()).toEqual(
      [...container.querySelectorAll('[data-end-label]')]
        .map((node) => node.getAttribute('data-end-label'))
        .toSorted(),
    )
    expect(swatches.length).toBeGreaterThan(0)
    for (const swatch of swatches) {
      const optionId = swatch.getAttribute('data-end-swatch')
      const path = container.querySelector(`path[data-series="${optionId}"]`) as SVGElement
      expect((swatch as SVGElement).style.fill).toBe(path.style.stroke)
    }
  })

  it('사용량 축과 금액 축을 로그 눈금으로 표시한다', async () => {
    // Act
    const { container } = await renderChart()

    // Assert
    const labels = (axis: string) =>
      [...container.querySelectorAll(`[data-axis="${axis}"] text`)].map((node) => node.textContent)
    expect(labels('x')).toEqual(['1M', '3M', '10M', '30M', '100M', '300M', '1B', '3B', '10B'])
    expect(labels('y')).toEqual(['$0.1', '$1', '$10', '$100', '$1K', '$10K', '$100K'])
    expect(screen.getByRole('img', { name: /로그 척도/ })).toBeInTheDocument()
  })

  it('같은 등급의 API 대안 2개와 자체 운영 대안의 곡선 3개를 범례와 함께 그린다', async () => {
    // Act
    const { container } = await renderChart()

    // Assert
    const series = [...container.querySelectorAll('path[data-series]')].map((path) =>
      path.getAttribute('data-series'),
    )
    expect(series).toEqual(['api-balanced', 'api-premium', 'gpu-rental'])
    const legend = screen.getByRole('list', { name: '범례' })
    expect(
      within(legend)
        .getAllByRole('listitem')
        .map((item) => item.textContent),
    ).toEqual(['API api-balanced', 'API 프리미엄', 'GPU 임대'])
  })

  it('선택 사용량에 세로선과 대안별 점을 표시한다', async () => {
    // Act
    const { container } = await renderChart()

    // Assert
    const marker = container.querySelector('[data-testid="usage-marker"]')
    expect(marker?.getAttribute('data-monthly-tokens')).toBe('500000000')
    expect(marker?.querySelectorAll('circle')).toHaveLength(3)
    expect(marker?.textContent).toContain('500M')
  })

  it('전환 지점과 연차 사용량을 표시한다', async () => {
    // Act
    const { container } = await renderChart()

    // Assert
    expect(
      [...container.querySelectorAll('[data-crossover]')].map((node) =>
        node.getAttribute('data-crossover'),
      ),
    ).toEqual(['api-premium'])
    expect(
      [...container.querySelectorAll('[data-preset] text')].map((node) => node.textContent),
    ).toEqual(['1년차', '2년차'])
  })

  it('전환 지점 옆에 전환 사용량을 표시한다', async () => {
    // Act
    const { view, container } = await renderChart()

    // Assert
    const found = view.crossovers.find(({ apiOptionId }) => apiOptionId === 'api-premium')
    const tokens = found?.result.status === 'found' ? found.result.monthlyTokens : ''
    expect(container.querySelector('[data-crossover-label="api-premium"]')?.textContent).toBe(
      `전환 ${compactNumber(tokens)}`,
    )
  })

  it('표 보기는 차트와 같은 사용량과 금액을 표로 보여준다', async () => {
    // Arrange
    const { view } = await renderChart()

    // Act
    await userEvent.click(screen.getByRole('button', { name: '표' }))

    // Assert
    expect(screen.getByRole('button', { name: '표' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.queryByRole('img', { name: /로그 척도/ })).not.toBeInTheDocument()
    const table = screen.getByRole('table', { name: '사용량별 월 비용' })
    const rows = within(table).getAllByRole('row').slice(1)
    expect(rows).toHaveLength(view.series[0]?.points.length ?? 0)
    view.series.forEach((series, column) => {
      series.points.forEach((point, row) => {
        const cell = within(rows[row] as HTMLElement).getAllByRole('cell')[column]
        expect(cell).toHaveTextContent(
          point.cost.status === 'calculated' ? formatMoney(point.cost.value) : '미산정',
        )
      })
    })
  })

  it('미산정 금액은 표에서 0이 아니라 미산정으로 표시한다', async () => {
    // Arrange: 1년 예약 단가가 없는 인스턴스 대안
    await renderChart({ selfHostOptionId: 'gpu-instance' })

    // Act
    await userEvent.click(screen.getByRole('button', { name: '표' }))

    // Assert
    const table = screen.getByRole('table', { name: '사용량별 월 비용' })
    const gpuCells = within(table)
      .getAllByRole('row')
      .slice(1)
      .map((row) => within(row).getAllByRole('cell')[2])
    for (const cell of gpuCells) {
      expect(cell).toHaveTextContent('미산정')
      expect(cell).not.toHaveTextContent('$0')
    }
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
    await renderChart()
    expect(
      screen.getByRole('region', { name: '월 토큰 사용량에 따른 대안별 월 비용 차트' }),
    ).toHaveAttribute('tabindex', '0')

    // Act
    await userEvent.click(screen.getByRole('button', { name: '표' }))

    // Assert
    expect(
      screen.getByRole('region', { name: '월 토큰 사용량에 따른 대안별 월 비용 표' }),
    ).toHaveAttribute('tabindex', '0')
    expect(
      screen.queryByRole('region', { name: '월 토큰 사용량에 따른 대안별 월 비용 차트' }),
    ).not.toBeInTheDocument()
  })
})
