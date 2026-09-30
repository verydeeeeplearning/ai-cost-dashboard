import { render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { VendorPriceComparisonDto, VendorPriceRowDto } from '@/application/dtos/vendor-prices'
import { VendorPriceTable } from '@/presentation/components/vendor-price-table'

function row(overrides: Partial<VendorPriceRowDto>): VendorPriceRowDto {
  return {
    key: overrides.provider ?? 'row',
    provider: 'OpenAI',
    vendorChannel: 'direct',
    quantization: null,
    serviceTier: 'standard',
    priceKind: 'list',
    region: null,
    inputPerMillion: '0.5',
    outputPerMillion: '1',
    blendedPerMillion: '0.625',
    checkedOn: '2026-09-28',
    freshness: 'fresh',
    label: 'list',
    isLowest: false,
    isCurrent: false,
    revisionIds: [],
    ...overrides,
  }
}

const COMPARISON: VendorPriceComparisonDto = {
  modelId: 'alpha',
  lowestKey: 'Groq',
  currentKey: 'OpenAI',
  rows: [
    row({
      provider: 'Groq',
      key: 'Groq',
      inputPerMillion: '0.1',
      outputPerMillion: '0.3',
      blendedPerMillion: '0.15',
      checkedOn: '2026-05-01',
      freshness: 'stale',
      isLowest: true,
      quantization: 'fp8',
    }),
    row({ provider: 'OpenAI', key: 'OpenAI', isCurrent: true }),
    row({
      provider: 'OpenRouter',
      key: 'OpenRouter',
      vendorChannel: 'aggregator',
      label: 'openrouter',
      outputPerMillion: null,
      blendedPerMillion: null,
      checkedOn: '2026-08-01',
      freshness: 'check',
    }),
    row({
      provider: 'models.dev',
      key: 'models.dev',
      priceKind: 'aggregator',
      label: 'aggregator',
      checkedOn: null,
      freshness: null,
      serviceTier: 'batch',
      region: 'us-east-1',
    }),
  ],
}

describe('공급업체별 가격 비교표(2D 6-3)', () => {
  it('공급업체별 행에 조건, 입력·출력·혼합 단가, 확인일과 신선도를 표시한다', () => {
    // Act
    render(<VendorPriceTable comparison={COMPARISON} />)

    // Assert
    const table = screen.getByRole('table', { name: '공급업체별 가격' })
    const rows = within(table).getAllByRole('row').slice(1)
    expect(rows[0]).toHaveTextContent('Groq')
    expect(rows[0]).toHaveTextContent('fp8')
    expect(rows[0]).toHaveTextContent('$0.15')
    expect(rows[0]).toHaveTextContent('2026-05-01')
    expect(rows[0]).toHaveTextContent('오래됨')
    expect(rows[2]).toHaveTextContent('확인 필요')
    expect(rows[3]).toHaveTextContent('확인일 없음')
    expect(rows[3]).toHaveTextContent('batch')
    expect(rows[3]).toHaveTextContent('us-east-1')
    expect(rows[1]).toHaveTextContent('30일 이내 확인')
  })

  it('최저가와 현재 계산 가격, 집계기 기준 가격, OpenRouter 경유 가격을 문구로 구분한다', () => {
    // Act
    render(<VendorPriceTable comparison={COMPARISON} />)

    // Assert
    const rows = within(screen.getByRole('table', { name: '공급업체별 가격' }))
      .getAllByRole('row')
      .slice(1)
    expect(rows[0]).toHaveTextContent('최저가')
    expect(rows[1]).toHaveTextContent('현재 계산 가격')
    expect(rows[2]).toHaveTextContent('OpenRouter 경유 가격')
    expect(rows[3]).toHaveTextContent('집계기 기준 가격')
  })

  it('혼합 단가를 산정하지 못한 행은 금액 0 대신 미산정으로 표시한다', () => {
    // Act
    render(<VendorPriceTable comparison={COMPARISON} />)

    // Assert
    const openRouter = within(screen.getByRole('table', { name: '공급업체별 가격' }))
      .getAllByRole('row')
      .slice(1)[2]!
    expect(openRouter).toHaveTextContent('미산정')
    expect(openRouter).not.toHaveTextContent('$0.00')
  })

  it('비교 행이 없으면 표를 표시하지 않는다', () => {
    // Act
    const { container } = render(
      <VendorPriceTable
        comparison={{ ...COMPARISON, rows: [], lowestKey: null, currentKey: null }}
      />,
    )

    // Assert
    expect(container).toBeEmptyDOMElement()
  })
})
