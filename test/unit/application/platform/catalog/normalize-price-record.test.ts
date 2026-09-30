import { describe, expect, it } from 'vitest'
import { normalizePriceRow } from '@/application/platform/catalog/normalize-price-record'
import {
  PRICE_FILE_FIELDS,
  type PriceFileField,
  type RawPriceRow,
} from '@/application/platform/ports/reference-file-parser'

function rowOf(values: Partial<Record<PriceFileField, string>> = {}, rowNumber = 2): RawPriceRow {
  const base = Object.fromEntries(PRICE_FILE_FIELDS.map((field) => [field, ''])) as Record<
    PriceFileField,
    string
  >
  return {
    rowNumber,
    values: {
      ...base,
      provider: 'OpenAI',
      channel: 'native_api',
      modelId: 'gpt-5-4',
      dimension: 'input_token',
      unitQuantity: '1000000',
      rate: '2.50',
      currency: 'USD',
      effectiveFrom: '2026-09-01',
      sourceRef: 'https://developers.openai.com/api/docs/pricing',
      ...values,
    },
  }
}
const codes = (row: RawPriceRow) =>
  normalizePriceRow(row).issues.map((issue) => `${issue.severity}:${issue.code}`)

describe('normalizePriceRow', () => {
  it('정상 행을 가격 개정과 같은 형식의 후보로 바꾸고, 10진 값은 후행 0을 지운 정규 문자열로 기록한다', () => {
    // Act
    const candidate = normalizePriceRow(rowOf())

    // Assert
    expect(candidate).toEqual({
      rowNumber: 2,
      logicalKey: 'native_api:gpt-5-4:input_token',
      issues: [],
      payload: {
        provider: 'OpenAI',
        channel: 'native_api',
        modelId: 'gpt-5-4',
        optionId: 'native_api:gpt-5-4',
        region: null,
        dimension: 'input_token',
        unitQuantity: '1000000',
        rate: '2.5',
        currency: 'USD',
        conditions: {},
        effectiveFrom: '2026-09-01',
        effectiveUntil: null,
        effectiveDateStatus: 'confirmed',
        sourceRef: 'https://developers.openai.com/api/docs/pricing',
      },
    })
  })

  it('리전과 가격 조건은 논리 키를 구분하고, 조건 값을 확인한 형식으로 기록한다', () => {
    // Act
    const candidate = normalizePriceRow(
      rowOf({
        region: 'us-east-1',
        batch: 'true',
        contextFrom: '200000',
        contextUntil: '',
        commitmentMonths: '12',
        billingPeriod: 'month',
      }),
    )

    // Assert
    expect(candidate.logicalKey).toBe(
      'native_api:gpt-5-4:input_token@us-east-1:batch:ctx200000-:commit12:month',
    )
    expect(candidate.payload.conditions).toEqual({
      batch: true,
      contextTokens: { from: 200000, until: null },
      commitmentMonths: 12,
      billingPeriod: 'month',
    })
    expect(candidate.issues).toEqual([])
  })

  it('실제 무료 가격과 적용일 미확인은 경고이고, 근거 위치가 없으면 경고한다', () => {
    // Act and Assert
    expect(codes(rowOf({ rate: '0' }))).toEqual(['warning:ZERO_PRICE_UNVERIFIED'])
    expect(codes(rowOf({ effectiveFrom: '' }))).toEqual(['warning:EFFECTIVE_DATE_UNKNOWN'])
    expect(normalizePriceRow(rowOf({ effectiveFrom: '' })).payload.effectiveDateStatus).toBe(
      'unknown',
    )
    expect(codes(rowOf({ sourceRef: '' }))).toEqual(['warning:SOURCE_REF_MISSING'])
  })

  it.each([
    [{ provider: '' }, 'blocking:MISSING_VALUE'],
    [{ dimension: 'per_image' }, 'blocking:PRICE_UNIT_UNKNOWN'],
    [{ rate: '1,000' }, 'blocking:INVALID_DECIMAL'],
    [{ rate: '-1' }, 'blocking:INVALID_DECIMAL'],
    [{ rate: '1e-6' }, 'blocking:INVALID_DECIMAL'],
    [{ unitQuantity: '0.5' }, 'blocking:INVALID_DECIMAL'],
    [{ currency: 'usd' }, 'blocking:INVALID_CURRENCY'],
    [{ effectiveFrom: '2026-02-30' }, 'blocking:INVALID_DATE'],
    [{ effectiveUntil: '2026-08-01' }, 'blocking:EFFECTIVE_PERIOD_INVALID'],
    [{ batch: 'yes' }, 'blocking:PRICE_CONDITION_UNSUPPORTED'],
    [{ billingPeriod: 'week' }, 'blocking:PRICE_CONDITION_UNSUPPORTED'],
    [{ contextFrom: '100', contextUntil: '50' }, 'blocking:PRICE_CONDITION_UNSUPPORTED'],
    [{ modelId: 'x'.repeat(201) }, 'blocking:VALUE_TOO_LONG'],
    [{ sourceRef: 'x'.repeat(1_001) }, 'blocking:VALUE_TOO_LONG'],
    [{ region: 'us\neast' }, 'blocking:CONTROL_CHARACTER'],
  ])('%j는 발행을 막는 문제로 표시한다', (values, code) => {
    // Act and Assert
    expect(codes(rowOf(values))).toContain(code)
  })

  it('문제가 있는 행도 원래 값을 후보에 남겨, 검토자가 원문과 비교할 수 있다', () => {
    // Act
    const candidate = normalizePriceRow(rowOf({ rate: '1,000', dimension: 'per_image' }))

    // Assert
    expect(candidate.payload).toMatchObject({ rate: '1,000', dimension: 'per_image' })
    expect(candidate.issues.map((issue) => issue.field)).toEqual(['dimension', 'rate'])
  })

  it('틀린 종료일, 너무 긴 금액, 틀린 문맥 길이와 약정 개월은 발행을 막고, 지정한 선택지 ID를 유지한다', () => {
    // Arrange
    const invalid = rowOf({
      optionId: 'native-api-gpt-5-4',
      effectiveUntil: '2026-13-01',
      rate: '1'.repeat(60),
      contextUntil: '0',
      commitmentMonths: '0',
    })
    const openStart = rowOf({ contextUntil: '128000', effectiveUntil: '2026-12-31' })

    // Act
    const candidate = normalizePriceRow(invalid)
    const ranged = normalizePriceRow(openStart)

    // Assert
    expect(codes(invalid)).toEqual([
      'blocking:INVALID_DECIMAL',
      'blocking:INVALID_DATE',
      'blocking:PRICE_CONDITION_UNSUPPORTED',
      'blocking:PRICE_CONDITION_UNSUPPORTED',
    ])
    expect(candidate.issues.map((issue) => issue.field)).toEqual([
      'rate',
      'effectiveUntil',
      'contextUntil',
      'commitmentMonths',
    ])
    expect(candidate.payload).toMatchObject({
      optionId: 'native-api-gpt-5-4',
      effectiveUntil: '2026-13-01',
    })
    expect(ranged.payload.conditions).toEqual({ contextTokens: { from: 0, until: 128000 } })
    expect(ranged.payload.effectiveUntil).toBe('2026-12-31')
    expect(normalizePriceRow(rowOf({ contextFrom: '1e3' })).issues).toEqual([
      { code: 'PRICE_CONDITION_UNSUPPORTED', severity: 'blocking', field: 'contextFrom' },
    ])
  })
})
