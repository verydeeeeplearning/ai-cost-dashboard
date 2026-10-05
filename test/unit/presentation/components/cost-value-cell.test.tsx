import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { CostValueDto } from '@/application/dtos/common'
import { CostValueCell, MoneyAmount } from '@/presentation/components/cost-value-cell'

const usd = (amount: string) => ({ amount, currency: 'USD' })

/** 상태 기호의 종류다. 기호는 글자가 아니라 SVG 그림이므로, 종류는 data-icon 값으로 확인한다. */
function iconOf(container: HTMLElement): string | null | undefined {
  const icon = container.querySelector('[data-icon]')
  if (icon !== null) expect(icon.querySelector('svg')).not.toBeNull()
  return icon?.getAttribute('data-icon')
}

describe('CostValueCell', () => {
  it('산정 값은 줄인 금액을 표시하고 전체 금액을 제목으로 제공한다', () => {
    // Act
    render(<CostValueCell cost={{ status: 'calculated', value: usd('3600') }} />)

    // Assert
    expect(screen.getByText('$3.6K')).toHaveAttribute('title', '$3,600')
  })

  it('미산정 값은 $0이 아니라 미산정과 누락 사유를 표시한다', () => {
    // Act
    const { container } = render(
      <CostValueCell
        cost={{ status: 'unknown', reasonCode: 'MISSING_PRICE', missingFields: ['pricePerGpu'] }}
      />,
    )

    // Assert
    expect(screen.getByText('미산정')).toBeInTheDocument()
    expect(screen.getByText('단가 없음: GPU 단가')).toBeInTheDocument()
    expect(container).not.toHaveTextContent('$0')
  })

  it('미산정 값의 확인된 부분 금액은 합계가 아니라 부분 금액으로 표시한다', () => {
    // Act
    render(
      <CostValueCell
        cost={{
          status: 'unknown',
          reasonCode: 'MISSING_PRICE',
          missingFields: ['pricePerGpu'],
          knownPartial: usd('8760'),
        }}
      />,
    )

    // Assert
    expect(screen.getByText('확인된 부분 $8.76K')).toBeInTheDocument()
  })

  it('적용 불가 값은 적용 불가와 사유를 표시한다', () => {
    // Act
    render(
      <CostValueCell cost={{ status: 'not_applicable', reasonCode: 'ZERO_ALLOCATION_WEIGHT' }} />,
    )

    // Assert
    expect(screen.getByText('적용 불가')).toBeInTheDocument()
    expect(screen.getByText('배분할 사용량 없음')).toBeInTheDocument()
  })

  it('세 상태는 서로 다른 기호를 사용한다', () => {
    // Arrange
    const costs: CostValueDto[] = [
      { status: 'calculated', value: usd('1') },
      { status: 'unknown', reasonCode: 'MISSING_PRICE', missingFields: [] },
      { status: 'not_applicable', reasonCode: 'NO_COMPONENTS' },
    ]

    // Act
    const icons = costs.map((cost) => iconOf(render(<CostValueCell cost={cost} />).container))

    // Assert
    expect(new Set(icons).size).toBe(3)
  })

  it('간단히 표시하면 사유를 숨기고 상태만 표시한다', () => {
    // Act
    render(
      <CostValueCell
        compact
        cost={{ status: 'unknown', reasonCode: 'MISSING_PRICE', missingFields: ['pricePerGpu'] }}
      />,
    )

    // Assert
    expect(screen.getByText('미산정')).toHaveAttribute('title', '단가 없음: GPU 단가')
    expect(screen.queryByText('단가 없음: GPU 단가')).not.toBeInTheDocument()
  })

  it.each([
    ['23600', '+$23.6K'],
    ['-27200', '-$27.2K'],
    ['0', '$0'],
  ])('차이 금액으로 표시하면 증가에 + 부호를 붙인다: %s', (amount, text) => {
    // Act
    render(<CostValueCell signed cost={{ status: 'calculated', value: usd(amount) }} />)

    // Assert
    expect(screen.getByText(text)).toBeInTheDocument()
  })
})

describe('MoneyAmount', () => {
  it('금액을 산정 값과 같은 모양으로 표시하고 전체 금액을 제목으로 제공한다', () => {
    // Act
    render(<MoneyAmount money={usd('400000')} />)

    // Assert
    expect(screen.getByText('$400K')).toHaveAttribute('title', '$400,000')
  })
})
