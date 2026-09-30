import { describe, expect, it } from 'vitest'
import { normalizePriceRow } from '@/application/platform/catalog/normalize-price-record'
import {
  PRICE_FILE_FIELDS,
  type PriceFileField,
  type SourcePriceRow,
} from '@/application/platform/ports/reference-file-parser'

function rowOf(
  values: Partial<Record<PriceFileField, string>> = {},
  extras: Omit<SourcePriceRow, 'rowNumber' | 'values'> = {},
): SourcePriceRow {
  const base = Object.fromEntries(PRICE_FILE_FIELDS.map((field) => [field, ''])) as Record<
    PriceFileField,
    string
  >
  return {
    rowNumber: 1,
    values: {
      ...base,
      provider: 'Microsoft Azure',
      channel: 'azure_vm',
      modelId: 'h100',
      dimension: 'gpu_hour',
      unitQuantity: '1',
      rate: '98.32',
      currency: 'USD',
      effectiveFrom: '2026-09-01',
      billingPeriod: 'hour',
      sourceRef: 'azure-retail-prices:meter-1',
      ...values,
    },
    ...extras,
  }
}
const codes = (row: SourcePriceRow) =>
  normalizePriceRow(row).issues.map((issue) => `${issue.severity}:${issue.code}:${issue.field}`)

describe('수집 행의 구조화 값 정규화(2C 4-2, UC46)', () => {
  it('구성 단위당 GPU 수와 선납액을 가격 조건에 기록하고, 논리 키를 구분한다', () => {
    // Act
    const candidate = normalizePriceRow(
      rowOf(
        { rate: '0', commitmentMonths: '12' },
        { gpusPerUnit: '8', upfrontAmount: '551221.4400' },
      ),
    )

    // Assert
    expect(candidate.payload.conditions).toEqual({
      commitmentMonths: 12,
      billingPeriod: 'hour',
      gpusPerUnit: 8,
      upfrontAmount: '551221.44',
    })
    expect(candidate.logicalKey).toBe('azure_vm:h100:gpu_hour:commit12:hour:gpu8:upfront')
    expect(candidate.issues).toEqual([])
  })

  it('선납액이 없는 0원 가격만 확인 경고를 기록한다', () => {
    // Act and Assert
    expect(codes(rowOf({ rate: '0' }))).toEqual(['warning:ZERO_PRICE_UNVERIFIED:rate'])
    expect(codes(rowOf({ rate: '0' }, { upfrontAmount: '10' }))).toEqual([])
  })

  it.each([
    ['0', 'gpusPerUnit', 'PRICE_CONDITION_UNSUPPORTED'],
    ['1.5', 'gpusPerUnit', 'PRICE_CONDITION_UNSUPPORTED'],
    ['-1', 'upfrontAmount', 'INVALID_DECIMAL'],
    ['1e3', 'upfrontAmount', 'INVALID_DECIMAL'],
  ] as const)('%s 같은 잘못된 %s는 발행을 막는다', (value, field, code) => {
    // Act and Assert
    expect(codes(rowOf({}, { [field]: value }))).toContain(`blocking:${code}:${field}`)
  })

  it('시장 차원은 원래 입력만 원문에 기록하고, 기본값이 아닌 차원을 논리 키에 덧붙인다', () => {
    // Act
    const candidate = normalizePriceRow(
      rowOf(
        { provider: 'OpenRouter', channel: 'openrouter', dimension: 'input_token' },
        { market: { vendorChannel: 'aggregator', quantization: 'fp8' } },
      ),
    )

    // Assert
    expect(candidate.payload.market).toEqual({ vendorChannel: 'aggregator', quantization: 'fp8' })
    expect(candidate.logicalKey).toBe('openrouter:h100:input_token:hour:aggregator:fp8')
  })

  it('시장 차원이 없는 행의 원문에는 market 필드가 없다', () => {
    // Act and Assert
    expect('market' in normalizePriceRow(rowOf()).payload).toBe(false)
  })

  it('해석할 수 없는 시장 차원은 발행을 막는다', () => {
    // Act and Assert
    expect(codes(rowOf({}, { market: { vendorChannel: 'reseller' as 'direct' } }))).toContain(
      'blocking:PRICE_MARKET_UNSUPPORTED:market',
    )
  })

  it('커넥터가 원문 구조에서 확인한 문제를 행 문제와 함께 기록한다', () => {
    // Act
    const issues = codes(
      rowOf(
        { rate: '' },
        {
          sourceIssues: [
            { code: 'SOURCE_CURRENCY_UNEXPECTED', severity: 'blocking', field: 'currency' },
          ],
        },
      ),
    )

    // Assert
    expect(issues).toEqual([
      'blocking:MISSING_VALUE:rate',
      'blocking:SOURCE_CURRENCY_UNEXPECTED:currency',
    ])
  })
})
