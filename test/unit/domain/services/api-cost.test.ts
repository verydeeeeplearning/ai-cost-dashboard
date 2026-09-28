import { describe, expect, it } from 'vitest'
import { createApiOption, type TokenPricing } from '@/domain/entities/deployment-option'
import { InvalidInputError } from '@/domain/errors/domain-error'
import {
  calculateApiCost,
  calculateApiOptionCost,
  type ApiBillingMix,
} from '@/domain/services/api-cost'
import { calculatedCost, notApplicableCost } from '@/domain/value-objects/cost-value'
import { Decimal } from '@/domain/value-objects/decimal'
import { tokenVolume } from '@/domain/value-objects/token-volume'
import { apiOptionProps } from '../../../support/builders'
import { captureError } from '../../../support/capture-error'
import { d, usd } from '../../../support/values'

const pricing = (overrides: Partial<TokenPricing> = {}): TokenPricing => ({
  inputPerMillion: d('1'),
  outputPerMillion: d('4'),
  ...overrides,
})

const volume = tokenVolume(d('2000000'), d('500000'))

describe('배치 항목별 단가의 실제 비용', () => {
  const explicit = pricing({
    batch: {
      kind: 'prices',
      inputPerMillion: d('0.25'),
      outputPerMillion: d('2'),
      sourceRef: 'batch-price-revision',
    },
  })
  const billing = (batchShare: string): ApiBillingMix => ({
    cacheReadShare: Decimal.ZERO,
    cacheWriteShare: Decimal.ZERO,
    batchShare: d(batchShare),
  })

  it.each([
    ['1', '1.5'],
    ['0.5', '2.75'],
    ['0', '4'],
  ])('배치 비중 %s 값에서 항목별 단가로 %s USD를 계산한다', (share, expected) => {
    expect(calculateApiCost(volume, explicit, 'USD', billing(share)).cost).toEqual(
      calculatedCost(usd(expected)),
    )
  })

  it('배치 출력 가격 누락을 일반 출력 가격으로 대체하지 않고, 부분합을 보존한다', () => {
    const result = calculateApiCost(
      volume,
      pricing({ batch: { kind: 'prices', inputPerMillion: d('0.25') } }),
      'USD',
      billing('0.5'),
    )
    expect(result.cost.status).toBe('unknown')
    if (result.cost.status === 'unknown') {
      expect(result.cost.missingFields).toEqual(['batchOutputPrice'])
      expect(result.cost.knownPartial?.toString()).toBe('2.25 USD')
    }
  })

  it('배치 캐시 조합의 별도 가격을 사용하고, 일반 캐시 단가를 묵시적으로 적용하지 않는다', () => {
    const mix = { ...billing('1'), cacheReadShare: d('0.5'), cacheWriteShare: d('0.1') }
    const withCache = pricing({
      batch: {
        kind: 'prices',
        inputPerMillion: d('0.25'),
        outputPerMillion: d('2'),
        cache: { readPerMillion: d('0.05'), writePerMillion: d('0.75') },
      },
    })
    expect(calculateApiCost(volume, withCache, 'USD', mix).cost).toEqual(calculatedCost(usd('1.4')))
    const withoutBatchCache = pricing({
      cache: { readPerMillion: d('0.1'), writePerMillion: d('1.25') },
      batch: explicit.batch,
    })
    expect(calculateApiCost(volume, withoutBatchCache, 'USD', mix).cost).toMatchObject({
      status: 'unknown',
      missingFields: ['batchCacheReadPrice', 'batchCacheWritePrice'],
    })
  })

  it('배치의 실제 입력·출력 가격과 출처를 산정 근거에 기록한다', () => {
    const result = calculateApiCost(volume, explicit, 'USD', billing('1'))
    expect(result.evidence.formulaId).toBe('api.token_cost_batch_prices')
    expect(result.evidence.inputs).toContainEqual({
      name: 'batchInputPrice',
      value: '0.25',
      unit: 'USD/1M tokens',
      sourceRef: 'batch-price-revision',
    })
    expect(result.evidence.inputs).toContainEqual({
      name: 'batchOutputPrice',
      value: '2',
      unit: 'USD/1M tokens',
      sourceRef: 'batch-price-revision',
    })
    expect(result.evidence.inputs.some(({ name }) => name === 'batchDiscountRate')).toBe(false)
  })

  it('배치 무료 가격을 0으로 계산하고, 음수 가격은 거부한다', () => {
    expect(
      calculateApiCost(
        volume,
        pricing({
          batch: { kind: 'prices', inputPerMillion: Decimal.ZERO, outputPerMillion: Decimal.ZERO },
        }),
        'USD',
        billing('1'),
      ).cost,
    ).toEqual(calculatedCost(usd('0')))
    expect(() =>
      calculateApiCost(
        volume,
        pricing({ batch: { kind: 'prices', inputPerMillion: d('-1') } }),
        'USD',
        billing('1'),
      ),
    ).toThrow(InvalidInputError)
  })

  it('배치 캐시 가격을 불변으로 복사하며, 입력 객체를 동결하지 않는다', () => {
    const cache = { readPerMillion: d('0.05'), writePerMillion: d('0.75') }
    const option = createApiOption(
      apiOptionProps({ pricing: pricing({ batch: { kind: 'prices', cache } }) }),
    )
    expect(option.pricing.batch?.kind).toBe('prices')
    if (option.pricing.batch?.kind === 'prices') {
      expect(Object.isFrozen(option.pricing.batch.cache)).toBe(true)
      expect(option.pricing.batch.cache).not.toBe(cache)
    }
    expect(Object.isFrozen(cache)).toBe(false)
  })
})

describe('calculateApiCost', () => {
  it('입력 2,000,000 토큰 × 백만당 $1 + 출력 500,000 토큰 × 백만당 $4 = $4', () => {
    // Act
    const result = calculateApiCost(volume, pricing(), 'USD')

    // Assert
    expect(result.cost).toEqual(calculatedCost(usd('4')))
  })

  it('출력 단가가 없으면 미산정이며, 0원으로 대체하지 않고 입력 비용만 부분합으로 보존한다', () => {
    // Act
    const result = calculateApiCost(volume, pricing({ outputPerMillion: undefined }), 'USD')

    // Assert
    expect(result.cost.status).toBe('unknown')
    if (result.cost.status !== 'unknown') return
    expect(result.cost.reasonCode).toBe('MISSING_PRICE')
    expect(result.cost.missingFields).toEqual(['outputPrice'])
    expect(result.cost.knownPartial?.toString()).toBe('2 USD')
  })

  it('입력 단가와 출력 단가가 모두 없으면 확인된 부분 금액이 없다', () => {
    // Act
    const result = calculateApiCost(volume, {}, 'USD')

    // Assert
    expect(result.cost.status).toBe('unknown')
    if (result.cost.status !== 'unknown') return
    expect(result.cost.missingFields).toEqual(['inputPrice', 'outputPrice'])
    expect(result.cost.knownPartial).toBeUndefined()
  })

  it('토큰 수요가 0이면 비용은 $0 산정 값이다', () => {
    // Act
    const result = calculateApiCost(tokenVolume(Decimal.ZERO, Decimal.ZERO), pricing(), 'USD')

    // Assert
    expect(result.cost).toEqual(calculatedCost(usd('0')))
  })

  it('사용량이 0인 항목은 단가가 없어도 해당 항목 비용을 0으로 산정한다', () => {
    // Act
    const result = calculateApiCost(
      tokenVolume(d('2000000'), Decimal.ZERO),
      pricing({ outputPerMillion: undefined }),
      'USD',
    )

    // Assert
    expect(result.cost).toEqual(calculatedCost(usd('2')))
  })

  it.each<[string, Partial<TokenPricing>]>([
    ['inputPrice', { inputPerMillion: d('-1') }],
    ['outputPrice', { outputPerMillion: d('-0.1') }],
  ])('음수 단가를 거부한다: %s', (field, overrides) => {
    // Act
    const error = captureError(() => calculateApiCost(volume, pricing(overrides), 'USD'))

    // Assert
    expect(error).toBeInstanceOf(InvalidInputError)
    expect((error as InvalidInputError).field).toBe(field)
  })

  it('근거에 산식 ID, 토큰 수, 단가, 단가 출처를 기록하고, 누락 단가는 null로 표시한다', () => {
    // Act
    const result = calculateApiCost(
      volume,
      pricing({ outputPerMillion: undefined, sourceRef: 'Infra TCO!D37:E37' }),
      'USD',
    )

    // Assert
    expect(result.evidence.formulaId).toBe('api.token_cost')
    expect(result.evidence.inputs).toEqual([
      { name: 'inputTokens', value: '2000000', unit: 'tokens' },
      { name: 'outputTokens', value: '500000', unit: 'tokens' },
      {
        name: 'inputPrice',
        value: '1',
        unit: 'USD/1M tokens',
        sourceRef: 'Infra TCO!D37:E37',
      },
      {
        name: 'outputPrice',
        value: null,
        unit: 'USD/1M tokens',
        sourceRef: 'Infra TCO!D37:E37',
      },
    ])
  })
})

describe('calculateApiCost 캐시와 배치 조건', () => {
  // 입력 2,000,000 토큰, 출력 500,000 토큰이다. 단가는 백만 토큰당 입력 $1, 출력 $4, 캐시 읽기 $0.1,
  // 캐시 쓰기 $1.25이고, 배치 할인율은 50%다.
  const discounted = pricing({
    sourceRef: 'workbook',
    cache: { readPerMillion: d('0.1'), writePerMillion: d('1.25'), sourceRef: 'cache-docs' },
    batch: { discountRate: d('0.5'), sourceRef: 'batch-docs' },
  })
  const billing = (overrides: Partial<ApiBillingMix> = {}): ApiBillingMix => ({
    cacheReadShare: d('0'),
    cacheWriteShare: d('0'),
    batchShare: d('0'),
    ...overrides,
  })

  it('캐시 읽기·쓰기 비중만큼 입력 토큰에 캐시 단가를 적용한다: $0.8 + $0.1 + $0.25 + $2 = $3.15', () => {
    // Act
    const result = calculateApiCost(
      volume,
      discounted,
      'USD',
      billing({ cacheReadShare: d('0.5'), cacheWriteShare: d('0.1') }),
    )

    // Assert
    expect(result.cost).toEqual(calculatedCost(usd('3.15')))
  })

  it('배치 비중만큼 배치 할인율을 적용한다: $4 × (1 − 0.4 × 0.5) = $3.2', () => {
    // Act
    const result = calculateApiCost(volume, discounted, 'USD', billing({ batchShare: d('0.4') }))

    // Assert
    expect(result.cost).toEqual(calculatedCost(usd('3.2')))
  })

  it('캐시와 배치 할인을 함께 적용한다: $3.15 × 0.8 = $2.52', () => {
    // Act
    const result = calculateApiCost(
      volume,
      discounted,
      'USD',
      billing({ cacheReadShare: d('0.5'), cacheWriteShare: d('0.1'), batchShare: d('0.4') }),
    )

    // Assert
    expect(result.cost).toEqual(calculatedCost(usd('2.52')))
  })

  it('비중이 모두 0이면 할인 조건이 없는 산식과 근거를 사용한다', () => {
    // Act
    const result = calculateApiCost(volume, discounted, 'USD', billing())

    // Assert
    expect(result.cost).toEqual(calculatedCost(usd('4')))
    expect(result.evidence.formulaId).toBe('api.token_cost')
  })

  it('캐시 단가가 없는데 캐시 비중이 있으면 캐시 항목은 미산정이고, 나머지 항목을 부분합으로 보존한다', () => {
    // Act
    const result = calculateApiCost(
      volume,
      pricing(),
      'USD',
      billing({ cacheReadShare: d('0.5'), cacheWriteShare: d('0.1') }),
    )

    // Assert
    expect(result.cost.status).toBe('unknown')
    if (result.cost.status !== 'unknown') return
    expect(result.cost.reasonCode).toBe('MISSING_PRICE')
    expect(result.cost.missingFields).toEqual(['cacheReadPrice', 'cacheWritePrice'])
    expect(result.cost.knownPartial?.toString()).toBe('2.8 USD')
  })

  it('배치 할인율이 없는데 배치 비중이 있으면 배치 처리분은 미산정이고, 배치하지 않은 요청의 비용을 부분합으로 보존한다', () => {
    // Act
    const result = calculateApiCost(volume, pricing(), 'USD', billing({ batchShare: d('0.25') }))

    // Assert
    expect(result.cost.status).toBe('unknown')
    if (result.cost.status !== 'unknown') return
    expect(result.cost.missingFields).toEqual(['batchDiscountRate'])
    expect(result.cost.knownPartial?.toString()).toBe('3 USD')
  })

  it('근거에 할인 조건 산식 ID, 비중, 캐시 단가, 배치 할인율과 각 원본 위치를 기록한다', () => {
    // Act
    const result = calculateApiCost(
      volume,
      discounted,
      'USD',
      billing({ cacheReadShare: d('0.5'), batchShare: d('0.4') }),
    )

    // Assert
    expect(result.evidence.formulaId).toBe('api.token_cost_discounted')
    expect(result.evidence.inputs).toEqual([
      { name: 'inputTokens', value: '2000000', unit: 'tokens' },
      { name: 'outputTokens', value: '500000', unit: 'tokens' },
      { name: 'inputPrice', value: '1', unit: 'USD/1M tokens', sourceRef: 'workbook' },
      { name: 'outputPrice', value: '4', unit: 'USD/1M tokens', sourceRef: 'workbook' },
      { name: 'cacheReadShare', value: '0.5', unit: 'ratio' },
      { name: 'cacheWriteShare', value: '0', unit: 'ratio' },
      { name: 'cacheReadPrice', value: '0.1', unit: 'USD/1M tokens', sourceRef: 'cache-docs' },
      { name: 'cacheWritePrice', value: '1.25', unit: 'USD/1M tokens', sourceRef: 'cache-docs' },
      { name: 'batchShare', value: '0.4', unit: 'ratio' },
      { name: 'batchDiscountRate', value: '0.5', unit: 'ratio', sourceRef: 'batch-docs' },
    ])
  })

  it.each<[string, Partial<ApiBillingMix>]>([
    ['cacheReadShare', { cacheReadShare: d('1.2') }],
    ['cacheWriteShare', { cacheWriteShare: d('-0.1') }],
    ['batchShare', { batchShare: d('1.01') }],
    ['cacheShares', { cacheReadShare: d('0.7'), cacheWriteShare: d('0.4') }],
  ])('비중이 규칙에 맞지 않으면 거부한다: %s', (field, overrides) => {
    // Act
    const error = captureError(() =>
      calculateApiCost(volume, discounted, 'USD', billing(overrides)),
    )

    // Assert
    expect(error).toBeInstanceOf(InvalidInputError)
    expect((error as InvalidInputError).field).toBe(field)
  })
})

describe('calculateApiOptionCost', () => {
  // 백만 토큰당 입력 $1, 출력 $4이고 소프트웨어 비용이 월 $100인 API 대안
  const option = createApiOption(
    apiOptionProps({
      pricing: { inputPerMillion: d('1'), outputPerMillion: d('4') },
      recurringCosts: [{ component: 'software', basis: 'per_month', amount: d('100') }],
    }),
  )

  it('사용량별 토큰 비용과 대안 단위 고정비를 더해 대안 비용을 계산한다', () => {
    // Act
    const result = calculateApiOptionCost(
      option,
      [
        { key: 'productivity', volume },
        { key: 'research', volume: tokenVolume(d('1000000'), d('1000000')) },
      ],
      d('12'),
    )

    // Assert
    expect(result.usageCosts.map(({ key, calculation }) => [key, calculation.cost])).toEqual([
      ['productivity', calculatedCost(usd('4'))],
      ['research', calculatedCost(usd('5'))],
    ])
    expect(result.usageCosts[0]?.calculation.evidence.formulaId).toBe('api.token_cost')
    expect(result.fixedComponents.software?.cost).toEqual(calculatedCost(usd('1200')))
    expect(result.fixedCost).toEqual(calculatedCost(usd('1200')))
    expect(result.total).toEqual(calculatedCost(usd('1209')))
  })

  it('사용량에 과금 구성을 지정하면 해당 사용량의 토큰 비용에만 캐시와 배치 조건을 적용한다', () => {
    // Arrange
    const batchable = createApiOption(
      apiOptionProps({
        pricing: {
          inputPerMillion: d('1'),
          outputPerMillion: d('4'),
          batch: { discountRate: d('0.5') },
        },
      }),
    )

    // Act
    const result = calculateApiOptionCost(
      batchable,
      [
        {
          key: 'productivity',
          volume,
          billing: { cacheReadShare: d('0'), cacheWriteShare: d('0'), batchShare: d('1') },
        },
        { key: 'research', volume },
      ],
      d('1'),
    )

    // Assert
    expect(result.usageCosts.map(({ calculation }) => calculation.cost)).toEqual([
      calculatedCost(usd('2')),
      calculatedCost(usd('4')),
    ])
    expect(result.total).toEqual(calculatedCost(usd('6')))
  })

  it('고정비가 없으면 고정비는 적용 불가이고 대안 비용은 토큰 비용 합계다', () => {
    // Arrange
    const withoutFee = createApiOption(
      apiOptionProps({ pricing: { inputPerMillion: d('1'), outputPerMillion: d('4') } }),
    )

    // Act
    const result = calculateApiOptionCost(withoutFee, [{ key: 'productivity', volume }], d('1'))

    // Assert
    expect(result.fixedComponents).toEqual({})
    expect(result.fixedCost).toEqual(notApplicableCost('NO_COMPONENTS'))
    expect(result.total).toEqual(calculatedCost(usd('4')))
  })

  it('단가가 없는 사용량이 있으면 대안 비용은 미산정이고 고정비를 부분합에 포함한다', () => {
    // Arrange
    const unpriced = createApiOption(
      apiOptionProps({
        pricing: { inputPerMillion: d('1') },
        recurringCosts: [{ component: 'software', basis: 'per_month', amount: d('100') }],
      }),
    )

    // Act
    const result = calculateApiOptionCost(unpriced, [{ key: 'productivity', volume }], d('1'))

    // Assert
    expect(result.total.status).toBe('unknown')
    if (result.total.status !== 'unknown') return
    expect(result.total.missingFields).toEqual(['outputPrice'])
    expect(result.total.knownPartial?.toString()).toBe('102 USD')
  })

  it('기간이 0개월 이하이면 거부한다', () => {
    // Act
    const error = captureError(() => calculateApiOptionCost(option, [], d('0')))

    // Assert
    expect(error).toBeInstanceOf(InvalidInputError)
    expect((error as InvalidInputError).field).toBe('months')
  })
})
