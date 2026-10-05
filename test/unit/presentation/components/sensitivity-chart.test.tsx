import { render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { CostValueDto } from '@/application/dtos/common'
import type { AssumptionDto } from '@/application/dtos/decision-summary'
import { SensitivityChart } from '@/presentation/components/sensitivity-chart'

const usd = (amount: string): CostValueDto => ({
  status: 'calculated',
  value: { amount, currency: 'USD' },
})
const unknown: CostValueDto = { status: 'unknown', reasonCode: 'MISSING_PRICE', missingFields: [] }

function assumption(
  assumptionId: string,
  low: CostValueDto,
  high: CostValueDto,
  swing: CostValueDto,
  changesDecision = false,
): AssumptionDto {
  return {
    assumptionId,
    label: `가정 ${assumptionId}`,
    note: `${assumptionId} 설명`,
    low: { total: low, preferred: 'selection' },
    base: { total: usd('100'), preferred: 'selection' },
    high: { total: high, preferred: 'selection' },
    swing,
    changesDecision,
  }
}

const rows = () =>
  within(screen.getByRole('list', { name: '가정별 누적 비용 범위' })).getAllByRole('listitem')

describe('SensitivityChart', () => {
  it('가정을 변화 폭이 큰 순서로 정렬하고, 미산정 가정은 마지막에 둔다', () => {
    // Act
    render(
      <SensitivityChart
        base={usd('100')}
        assumptions={[
          assumption('small', usd('90'), usd('110'), usd('20')),
          assumption('missing', unknown, usd('120'), unknown),
          assumption('large', usd('180'), usd('60'), usd('120')),
        ]}
      />,
    )

    // Assert
    expect(rows().map((row) => within(row).getByRole('heading').textContent)).toEqual([
      '가정 large',
      '가정 small',
      '가정 missing',
    ])
  })

  it('낮음 값과 높음 값의 누적 금액을 기준 금액의 양쪽 막대로 표시한다', () => {
    // Act
    render(
      <SensitivityChart
        base={usd('100')}
        assumptions={[assumption('large', usd('180'), usd('60'), usd('120'))]}
      />,
    )

    // Assert
    const [row] = rows()
    expect(row).toHaveTextContent('낮음 값 $180')
    expect(row).toHaveTextContent('높음 값 $60')
    expect(row).toHaveTextContent('변화 폭 $120')
    const low = row?.querySelector('[data-side="low"]') as HTMLElement
    const high = row?.querySelector('[data-side="high"]') as HTMLElement
    expect(low.style.left).toBe('33.333%')
    expect(low.style.width).toBe('66.667%')
    expect(high.style.left).toBe('0%')
    expect(high.style.width).toBe('33.333%')
  })

  it('결론을 바꾸는 가정을 표시하고, 미산정 값은 막대 대신 미산정으로 표시한다', () => {
    // Act
    render(
      <SensitivityChart
        base={usd('100')}
        assumptions={[
          assumption('decisive', usd('150'), usd('70'), usd('80'), true),
          assumption('missing', unknown, usd('120'), unknown),
        ]}
      />,
    )

    // Assert
    const [decisive, missing] = rows()
    expect(decisive).toHaveTextContent('결론 변경')
    expect(missing).toHaveTextContent('미산정')
    expect(missing?.querySelector('[data-side]')).toBeNull()
  })

  it('가정이 없으면 안내 문장을 표시한다', () => {
    // Act
    render(<SensitivityChart base={usd('100')} assumptions={[]} />)

    // Assert
    expect(screen.getByText('기준정보에 가정 범위가 없다.')).toBeInTheDocument()
  })
  it('그래프 제목을 3단계 제목으로 표시해, 가정 행의 4단계 제목이 단계를 건너뛰지 않는다', () => {
    // Act
    render(<SensitivityChart base={usd('100')} assumptions={[]} />)

    // Assert
    expect(screen.getByRole('heading', { level: 3 })).toHaveTextContent('가정별 누적 비용 범위')
  })
})
