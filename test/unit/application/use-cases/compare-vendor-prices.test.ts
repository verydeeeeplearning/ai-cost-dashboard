import { describe, expect, it } from 'vitest'
import {
  CompareVendorPrices,
  type VendorPriceInput,
} from '@/application/use-cases/compare-vendor-prices'

const MODEL = 'gpt-oss-120b'

function price(
  id: string,
  provider: string,
  dimension: VendorPriceInput['dimension'],
  ratePerMillionUsd: string,
  overrides: Partial<VendorPriceInput> = {},
): VendorPriceInput {
  return {
    priceRevisionId: id,
    modelId: MODEL,
    provider,
    region: null,
    dimension,
    ratePerMillionUsd,
    checkedOn: '2026-09-20',
    ...overrides,
  }
}

/** 공급업체 3곳의 입력·출력 단가다. 혼합 단가(입력 3 : 출력 1)는 A 0.3, B 0.25, C 0.5다. */
const PRICES: VendorPriceInput[] = [
  price('a-in', 'Provider A', 'input_token', '0.2'),
  price('a-out', 'Provider A', 'output_token', '0.6'),
  price('b-in', 'Provider B', 'input_token', '0.1'),
  price('b-out', 'Provider B', 'output_token', '0.7'),
  price('c-in', 'Provider C', 'input_token', '0.4'),
  price('c-out', 'Provider C', 'output_token', '0.8'),
]

const compare = (
  prices: readonly VendorPriceInput[],
  currentRevisionIds: readonly string[] = ['a-in', 'a-out'],
) =>
  new CompareVendorPrices().execute({
    modelId: MODEL,
    prices,
    currentRevisionIds,
    today: '2026-09-30',
  })

describe('공급업체별 가격 비교(2D 6-3)', () => {
  it('같은 비교 키의 입력·출력 단가를 한 행으로 합치고, 혼합 단가가 낮은 순서로 정렬한다', () => {
    // Act
    const result = compare(PRICES)

    // Assert
    expect(result.rows.map((row) => [row.provider, row.blendedPerMillion])).toEqual([
      ['Provider B', '0.25'],
      ['Provider A', '0.3'],
      ['Provider C', '0.5'],
    ])
    expect(result.rows[0]).toMatchObject({
      inputPerMillion: '0.1',
      outputPerMillion: '0.7',
      vendorChannel: 'direct',
      serviceTier: 'standard',
      priceKind: 'list',
      quantization: null,
    })
  })

  it('최저가 행과 현재 계산 가격 행을 표시한다', () => {
    // Act
    const result = compare(PRICES)

    // Assert
    expect(result.rows.filter((row) => row.isLowest).map((row) => row.provider)).toEqual([
      'Provider B',
    ])
    expect(result.rows.filter((row) => row.isCurrent).map((row) => row.provider)).toEqual([
      'Provider A',
    ])
    expect(result.currentKey).toBe(result.rows[1]!.key)
    expect(result.lowestKey).toBe(result.rows[0]!.key)
  })

  it('양자화, 서비스 등급, 리전이 다르면 같은 공급업체라도 다른 행이다', () => {
    // Arrange
    const variants = [
      ...PRICES,
      price('a-fp8-in', 'Provider A', 'input_token', '0.05', { market: { quantization: 'fp8' } }),
      price('a-fp8-out', 'Provider A', 'output_token', '0.1', { market: { quantization: 'fp8' } }),
      price('a-batch-in', 'Provider A', 'input_token', '0.1', {
        market: { serviceTier: 'batch' },
      }),
      price('a-eu-in', 'Provider A', 'input_token', '0.3', { region: 'eu-west-1' }),
    ]

    // Act
    const rows = compare(variants).rows.filter((row) => row.provider === 'Provider A')

    // Assert
    expect(rows).toHaveLength(4)
    expect(rows.map((row) => [row.quantization, row.serviceTier, row.region])).toEqual(
      expect.arrayContaining([
        [null, 'standard', null],
        ['fp8', 'standard', null],
        [null, 'batch', null],
        [null, 'standard', 'eu-west-1'],
      ]),
    )
  })

  it('집계기 기준 가격과 OpenRouter 경유 가격을 구분하고, 최저가 판단에서 제외한다', () => {
    // Arrange
    const withAggregators = [
      ...PRICES,
      price('agg-in', 'models.dev', 'input_token', '0.01', { market: { priceKind: 'aggregator' } }),
      price('agg-out', 'models.dev', 'output_token', '0.01', {
        market: { priceKind: 'aggregator' },
      }),
      price('or-in', 'OpenRouter', 'input_token', '0.02', {
        market: { vendorChannel: 'aggregator' },
      }),
      price('or-out', 'OpenRouter', 'output_token', '0.02', {
        market: { vendorChannel: 'aggregator' },
      }),
    ]

    // Act
    const result = compare(withAggregators)

    // Assert
    const labelOf = (provider: string) =>
      result.rows.find((row) => row.provider === provider)!.label
    expect(labelOf('models.dev')).toBe('aggregator')
    expect(labelOf('OpenRouter')).toBe('openrouter')
    expect(labelOf('Provider B')).toBe('list')
    expect(result.rows.find((row) => row.isLowest)!.provider).toBe('Provider B')
  })

  it('입력이나 출력 단가가 없는 행은 혼합 단가를 산정하지 않고 마지막에 둔다', () => {
    // Arrange
    const partial = [...PRICES, price('d-in', 'Provider D', 'input_token', '0.01')]

    // Act
    const rows = compare(partial).rows

    // Assert
    expect(rows.at(-1)).toMatchObject({
      provider: 'Provider D',
      outputPerMillion: null,
      blendedPerMillion: null,
      isLowest: false,
    })
  })

  it('행의 확인일은 가장 오래된 단가의 확인일이고, 신선도를 함께 반환한다', () => {
    // Arrange
    const dated = [
      price('a-in', 'Provider A', 'input_token', '0.2', { checkedOn: '2026-06-01' }),
      price('a-out', 'Provider A', 'output_token', '0.6', { checkedOn: '2026-09-29' }),
      price('b-in', 'Provider B', 'input_token', '0.1', { checkedOn: null }),
      price('b-out', 'Provider B', 'output_token', '0.7', { checkedOn: '2026-09-01' }),
    ]

    // Act
    const rows = compare(dated).rows

    // Assert
    expect(rows.find((row) => row.provider === 'Provider A')).toMatchObject({
      checkedOn: '2026-06-01',
      freshness: 'stale',
    })
    expect(rows.find((row) => row.provider === 'Provider B')).toMatchObject({
      checkedOn: '2026-09-01',
      freshness: 'fresh',
    })
  })

  it('같은 행의 같은 항목에 단가가 여러 개이면 확인일이 늦은 단가를 사용한다', () => {
    // Arrange
    const repeated = [
      ...PRICES,
      price('a-in-new', 'Provider A', 'input_token', '0.15', { checkedOn: '2026-09-28' }),
    ]

    // Act
    const row = compare(repeated).rows.find((item) => item.provider === 'Provider A')!

    // Assert
    expect(row.inputPerMillion).toBe('0.15')
    expect(row.revisionIds).toEqual(expect.arrayContaining(['a-in-new', 'a-out']))
  })

  it('다른 모델의 단가는 비교하지 않고, 현재 계산 가격이 없으면 현재 행이 없다', () => {
    // Arrange
    const mixed = [...PRICES, price('x-in', 'Provider X', 'input_token', '0.01', { modelId: 'x' })]

    // Act
    const result = compare(mixed, [])

    // Assert
    expect(result.rows.map((row) => row.provider)).not.toContain('Provider X')
    expect(result.currentKey).toBeNull()
    expect(result.rows.some((row) => row.isCurrent)).toBe(false)
  })

  it('확인일이 없는 단가는 가장 오래된 것으로 보고, 행의 모든 단가에 확인일이 없으면 신선도를 표시하지 않는다', () => {
    // Arrange
    const undated = [
      price('e-in-old', 'Provider E', 'input_token', '0.3', { checkedOn: null }),
      price('e-in', 'Provider E', 'input_token', '0.2', { checkedOn: null }),
      price('e-out', 'Provider E', 'output_token', '0.6', { checkedOn: null }),
      price('f-in', 'Provider F', 'input_token', '0.5', { checkedOn: '2026-09-20' }),
      price('f-in-undated', 'Provider F', 'input_token', '0.1', { checkedOn: null }),
    ]

    // Act
    const rows = compare(undated).rows

    // Assert
    expect(rows.find((row) => row.provider === 'Provider E')).toMatchObject({
      inputPerMillion: '0.3',
      checkedOn: null,
      freshness: null,
    })
    expect(rows.find((row) => row.provider === 'Provider F')?.inputPerMillion).toBe('0.5')
  })

  it('OpenRouter가 아닌 집계 채널은 가격 종류를 그대로 표시하고, 혼합 단가가 없는 행끼리는 입력 순서를 유지한다', () => {
    // Arrange
    const channels = [
      price('g-in', 'Reseller G', 'input_token', '0.2', {
        market: { vendorChannel: 'aggregator' },
      }),
      price('g-out', 'Reseller G', 'output_token', '0.2', {
        market: { vendorChannel: 'aggregator' },
      }),
      price('h-in', 'Provider H', 'input_token', '0.1'),
      price('i-in', 'Provider I', 'input_token', '0.1'),
    ]

    // Act
    const result = compare(channels, [])

    // Assert
    expect(result.rows.map((row) => [row.provider, row.label])).toEqual([
      ['Reseller G', 'list'],
      ['Provider H', 'list'],
      ['Provider I', 'list'],
    ])
    expect(result.lowestKey).toBe(result.rows[0]!.key)
  })

  it('단가가 없으면 빈 비교 결과다', () => {
    // Act
    const result = compare([])

    // Assert
    expect(result).toEqual({ modelId: MODEL, rows: [], lowestKey: null, currentKey: null })
  })
})
