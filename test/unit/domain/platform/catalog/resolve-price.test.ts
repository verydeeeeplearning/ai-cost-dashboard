import { describe, expect, it } from 'vitest'
import { resolvePrice, type PriceQuery } from '@/domain/platform/catalog/resolve-price'
import { priceRevisionOf } from '@/domain/platform/catalog/price-revision'
import { Decimal } from '@/domain/value-objects/decimal'
import { priceRevisionInput } from '../../../../support/price-revision'

const query: PriceQuery = {
  scope: { kind: 'public' },
  modelId: 'gpt-4-1',
  optionId: 'api-gpt-4-1',
  provider: 'OpenAI',
  channel: 'native_api',
  region: null,
  dimension: 'input_token',
  valuationDate: '2026-09-28',
}
const price = priceRevisionOf(priceRevisionInput())

describe('평가 조건별 가격 선택', () => {
  it('같은 모델·대안·공급업체·채널·리전·과금 항목의 가격만 선택한다', () => {
    expect(resolvePrice(query, [price])).toMatchObject({
      status: 'resolved',
      price,
      usedPublicFallback: false,
      unitQuantity: '1000000',
    })
    const result = resolvePrice(query, [price])
    if (result.status === 'resolved') expect(result.rateUsd.toString()).toBe('2')
  })

  it.each([
    { modelId: 'another-model' },
    { optionId: 'another-option' },
    { provider: 'another-provider' },
    { channel: 'openrouter' },
    { region: 'us-east-1' },
    { dimension: 'output_token' },
  ] as const)('다른 가격 정체성을 대체 가격으로 사용하지 않는다: %j', (override) => {
    expect(resolvePrice({ ...query, ...override }, [price])).toMatchObject({
      status: 'incomplete',
      code: 'PRICE_MISSING',
    })
  })

  it('서비스 등급·가격 종류가 다른 가격은 기본 조회에서 제외하고, 같은 시장 차원을 요청하면 선택한다', () => {
    // Arrange
    const priority = priceRevisionOf(
      priceRevisionInput({ id: 'priority', rate: '0.000004', market: { serviceTier: 'priority' } }),
    )

    // Act
    const standard = resolvePrice(query, [price, priority])
    const selected = resolvePrice({ ...query, market: { serviceTier: 'priority' } }, [
      price,
      priority,
    ])
    const aggregator = resolvePrice({ ...query, market: { priceKind: 'aggregator' } }, [
      price,
      priority,
    ])

    // Assert
    expect(standard).toMatchObject({ status: 'resolved', price })
    expect(selected).toMatchObject({ status: 'resolved', price: priority })
    expect(aggregator).toMatchObject({ status: 'incomplete', code: 'PRICE_MISSING' })
  })

  it('컨텍스트 구간의 시작은 포함하고, 종료는 다음 구간에 적용한다', () => {
    const short = priceRevisionOf(
      priceRevisionInput({
        id: 'short',
        conditions: { contextTokens: { from: 0, until: 200000 } },
      }),
    )
    const long = priceRevisionOf(
      priceRevisionInput({
        id: 'long',
        rate: '0.000004',
        conditions: { contextTokens: { from: 200000, until: null } },
      }),
    )
    expect(resolvePrice({ ...query, contextTokens: 199999 }, [short, long])).toMatchObject({
      status: 'resolved',
      price: { id: 'short' },
    })
    expect(resolvePrice({ ...query, contextTokens: 200000 }, [short, long])).toMatchObject({
      status: 'resolved',
      price: { id: 'long' },
    })
    expect(resolvePrice(query, [short, long])).toMatchObject({
      status: 'incomplete',
      code: 'PRICE_CONDITION_UNSUPPORTED',
    })
  })

  it('겹치는 컨텍스트 구간에서 가장 싼 가격을 임의 선택하지 않는다', () => {
    const first = priceRevisionOf(
      priceRevisionInput({ conditions: { contextTokens: { from: 0, until: 200000 } } }),
    )
    const second = priceRevisionOf(
      priceRevisionInput({
        id: 'overlap',
        rate: '0.000001',
        conditions: { contextTokens: { from: 100000, until: null } },
      }),
    )
    expect(resolvePrice({ ...query, contextTokens: 150000 }, [first, second])).toMatchObject({
      status: 'incomplete',
      code: 'PRICE_AMBIGUOUS',
    })
    expect(resolvePrice({ ...query, contextTokens: 300000 }, [first])).toMatchObject({
      status: 'incomplete',
      code: 'PRICE_MISSING',
    })
  })

  it('캐시 TTL이 다른 쓰기 가격을 합치거나 없는 TTL 가격을 0으로 대체하지 않는다', () => {
    const cacheQuery = { ...query, dimension: 'cache_write' as const }
    const fiveMinutes = priceRevisionOf(
      priceRevisionInput({
        id: 'five',
        dimension: 'cache_write',
        conditions: { cacheTtlSeconds: 300 },
      }),
    )
    const oneHour = priceRevisionOf(
      priceRevisionInput({
        id: 'hour',
        dimension: 'cache_write',
        rate: '0.000004',
        conditions: { cacheTtlSeconds: 3600 },
      }),
    )
    expect(
      resolvePrice({ ...cacheQuery, cacheTtlSeconds: 300 }, [fiveMinutes, oneHour]),
    ).toMatchObject({
      status: 'resolved',
      price: { id: 'five' },
    })
    expect(
      resolvePrice({ ...cacheQuery, cacheTtlSeconds: 600 }, [fiveMinutes, oneHour]),
    ).toMatchObject({
      status: 'incomplete',
      code: 'PRICE_MISSING',
    })
    expect(resolvePrice(cacheQuery, [fiveMinutes])).toMatchObject({
      status: 'incomplete',
      code: 'PRICE_CONDITION_UNSUPPORTED',
    })
  })

  it('배치 입력·출력의 서로 다른 단가를 각각 선택한다', () => {
    const batchInput = priceRevisionOf(
      priceRevisionInput({ id: 'batch-input', rate: '0.000001', conditions: { batch: true } }),
    )
    const batchOutput = priceRevisionOf(
      priceRevisionInput({
        id: 'batch-output',
        dimension: 'output_token',
        rate: '0.000006',
        conditions: { batch: true },
      }),
    )
    const input = resolvePrice({ ...query, batch: true }, [price, batchInput, batchOutput])
    const output = resolvePrice({ ...query, batch: true, dimension: 'output_token' }, [
      price,
      batchInput,
      batchOutput,
    ])
    expect(input.status).toBe('resolved')
    expect(output.status).toBe('resolved')
    if (input.status === 'resolved' && output.status === 'resolved') {
      expect(input.rateUsd.toString()).toBe('1')
      expect(output.rateUsd.toString()).toBe('6')
    }
    expect(resolvePrice(query, [price, batchInput])).toMatchObject({ status: 'resolved', price })
  })

  it('GPU 구성 가격과 선납액·실제 약정 기간을 보존하며, 임의 시간 단가를 만들지 않는다', () => {
    const gpu = priceRevisionOf(
      priceRevisionInput({
        modelId: null,
        dimension: 'gpu_month',
        rate: '800',
        conditions: { gpusPerUnit: 8, commitmentMonths: 12, upfrontAmount: '1200' },
      }),
    )
    const gpuQuery = {
      ...query,
      modelId: null,
      dimension: 'gpu_month' as const,
      commitmentMonths: 12,
      gpusPerUnit: 8,
    }
    const result = resolvePrice(gpuQuery, [gpu])
    expect(result).toMatchObject({
      status: 'resolved',
      unitQuantity: '1',
      price: { dimension: 'gpu_month', conditions: { gpusPerUnit: 8, commitmentMonths: 12 } },
    })
    if (result.status === 'resolved') {
      expect(result.rateUsd.toString()).toBe('800')
      expect(result.upfrontUsd?.toString()).toBe('1200')
    }
    expect(resolvePrice({ ...gpuQuery, commitmentMonths: 36 }, [gpu])).toMatchObject({
      status: 'incomplete',
      code: 'PRICE_MISSING',
    })
  })

  it('사용 시간 분포가 없으면 관측된 상수 가격 대신 UTC 조건을 미산정으로 표시한다', () => {
    const scheduled = priceRevisionOf(
      priceRevisionInput({
        id: 'scheduled',
        conditions: {
          utcWindows: [{ weekdays: [1], startMinute: 1320, endMinute: 120, priority: 1 }],
        },
      }),
    )
    expect(resolvePrice(query, [price, scheduled])).toMatchObject({
      status: 'incomplete',
      code: 'PRICE_CONDITION_UNSUPPORTED',
    })
  })

  it('시간 단위 환산으로 약정 전체의 구성 단위 선납액을 나누지 않는다', () => {
    const gpu = priceRevisionOf(
      priceRevisionInput({
        modelId: null,
        dimension: 'gpu_hour',
        unitQuantity: '60',
        rate: '60',
        conditions: { gpusPerUnit: 8, commitmentMonths: 12, upfrontAmount: '1200' },
      }),
    )
    const result = resolvePrice(
      { ...query, modelId: null, dimension: 'gpu_hour', commitmentMonths: 12, gpusPerUnit: 8 },
      [gpu],
    )
    expect(result.status).toBe('resolved')
    if (result.status === 'resolved') {
      expect(result.rateUsd.toString()).toBe('1')
      expect(result.upfrontUsd?.toString()).toBe('1200')
    }
  })

  it('정확하게 환산할 수 없는 단가는 미산정으로 반환한다', () => {
    const inexact = priceRevisionOf(priceRevisionInput({ rate: '1', unitQuantity: '3' }))
    expect(resolvePrice(query, [inexact])).toMatchObject({
      status: 'incomplete',
      code: 'PRICE_CONDITION_UNSUPPORTED',
    })
  })

  it('가격 적용일의 시작·종료·미래를 평가일로 구분한다', () => {
    const ending = priceRevisionOf(priceRevisionInput({ effectiveUntil: '2026-09-29' }))
    expect(resolvePrice({ ...query, valuationDate: '2026-09-27' }, [ending])).toMatchObject({
      status: 'incomplete',
      code: 'PRICE_MISSING',
    })
    expect(resolvePrice(query, [ending])).toMatchObject({ status: 'resolved' })
    expect(resolvePrice({ ...query, valuationDate: '2026-09-29' }, [ending])).toMatchObject({
      status: 'incomplete',
      code: 'PRICE_MISSING',
    })
  })

  it('공식 적용일을 확인하지 못한 가격을 평가일에 묵시적으로 적용하지 않는다', () => {
    const unknown = priceRevisionOf(
      priceRevisionInput({ effectiveFrom: null, effectiveDateStatus: 'unknown' }),
    )
    expect(resolvePrice(query, [unknown])).toMatchObject({
      status: 'incomplete',
      code: 'PRICE_EFFECTIVE_DATE_UNKNOWN',
    })
  })

  it('KRW 원문 가격은 고정한 환율 개정이 있어야 USD로 계산한다', () => {
    const krw = priceRevisionOf(
      priceRevisionInput({
        rate: '0.002',
        currency: 'KRW',
        conversionFxRevisionId: 'fx-one',
      }),
    )
    expect(resolvePrice(query, [krw])).toMatchObject({ status: 'incomplete', code: 'FX_REQUIRED' })
    const result = resolvePrice(
      {
        ...query,
        conversionRates: [{ revisionId: 'fx-one', currency: 'KRW', perUsd: Decimal.parse('1000') }],
      },
      [krw],
    )
    expect(result.status).toBe('resolved')
    if (result.status === 'resolved') expect(result.rateUsd.toString()).toBe('2')
    expect(
      resolvePrice(
        {
          ...query,
          conversionRates: [
            { revisionId: 'fx-latest', currency: 'KRW', perUsd: Decimal.parse('1000') },
          ],
        },
        [krw],
      ),
    ).toMatchObject({ status: 'incomplete', code: 'FX_REQUIRED' })
  })

  it('0과 잘못된 환율을 계산용으로 사용하지 않는다', () => {
    const krw = priceRevisionOf(
      priceRevisionInput({ currency: 'KRW', conversionFxRevisionId: 'fx-one' }),
    )
    expect(() =>
      resolvePrice(
        {
          ...query,
          conversionRates: [{ revisionId: 'fx-one', currency: 'KRW', perUsd: Decimal.ZERO }],
        },
        [krw],
      ),
    ).toThrow()
  })

  it('공개 가격 조회에 조직 계약 가격을 포함하지 않는다', () => {
    const privatePrice = priceRevisionOf(
      priceRevisionInput({
        id: 'private',
        scope: { kind: 'organization', organizationId: 'organization-a' },
      }),
    )
    expect(resolvePrice(query, [privatePrice])).toMatchObject({
      status: 'incomplete',
      code: 'PRICE_MISSING',
    })
    expect(resolvePrice(query, [privatePrice, price])).toMatchObject({ status: 'resolved', price })
  })

  it('계약 필수 정책은 공개 가격이나 다른 조직 계약을 누락 가격 대신 사용하지 않는다', () => {
    const other = priceRevisionOf(
      priceRevisionInput({ scope: { kind: 'organization', organizationId: 'organization-b' } }),
    )
    expect(
      resolvePrice(
        {
          ...query,
          scope: { kind: 'organization', organizationId: 'organization-a' },
          contractPolicy: 'contract_required',
        },
        [price, other],
      ),
    ).toMatchObject({ status: 'incomplete', code: 'PRICE_MISSING' })
  })

  it('계약 다음 공개 정책은 같은 조직 가격을 먼저 선택하고, 누락 때만 공개 대체를 표시한다', () => {
    const contractQuery: PriceQuery = {
      ...query,
      scope: { kind: 'organization', organizationId: 'organization-a' },
      contractPolicy: 'contract_then_public',
    }
    const privatePrice = priceRevisionOf(
      priceRevisionInput({
        id: 'private',
        scope: contractQuery.scope,
        rate: '0.000001',
      }),
    )
    expect(resolvePrice(contractQuery, [privatePrice, price])).toMatchObject({
      status: 'resolved',
      price: privatePrice,
      usedPublicFallback: false,
    })
    expect(resolvePrice(contractQuery, [price])).toMatchObject({
      status: 'resolved',
      price,
      usedPublicFallback: true,
    })
  })

  it('계약 가격의 미지원 조건을 공개 대체로 숨기지 않는다', () => {
    const scopedQuery: PriceQuery = {
      ...query,
      scope: { kind: 'organization', organizationId: 'organization-a' },
      contractPolicy: 'contract_then_public',
    }
    const unsupported = priceRevisionOf(
      priceRevisionInput({
        scope: scopedQuery.scope,
        conditions: { contextTokens: { from: 0, until: 200000 } },
      }),
    )
    expect(resolvePrice(scopedQuery, [unsupported, price])).toMatchObject({
      status: 'incomplete',
      code: 'PRICE_CONDITION_UNSUPPORTED',
    })
  })

  it('조직 계약 정책을 묵시적으로 정하지 않는다', () => {
    expect(() =>
      resolvePrice(
        { ...query, scope: { kind: 'organization', organizationId: 'organization-a' } },
        [price],
      ),
    ).toThrow()
  })

  it.each([
    { valuationDate: '2026-02-30' },
    { contextTokens: -1 },
    { contextTokens: 0.5 },
    { cacheTtlSeconds: 0 },
    { commitmentMonths: 0 },
    { billingPeriod: 'week' },
    { batch: 'yes' },
  ])('잘못된 평가 조건을 가격으로 해석하지 않는다: %j', (overrides) => {
    expect(() => resolvePrice({ ...query, ...overrides } as PriceQuery, [price])).toThrow()
  })
})
