import { describe, expect, it } from 'vitest'
import type { TokenPricing } from '@/domain/entities/deployment-option'
import { InvalidInputError } from '@/domain/errors/domain-error'
import { calculateApiCost } from '@/domain/services/api-cost'
import { calculatedCost } from '@/domain/value-objects/cost-value'
import { Decimal } from '@/domain/value-objects/decimal'
import { tokenVolume } from '@/domain/value-objects/token-volume'
import { captureError } from '../../../support/capture-error'
import { d, usd } from '../../../support/values'

const pricing = (overrides: Partial<TokenPricing> = {}): TokenPricing => ({
  inputPerMillion: d('1'),
  outputPerMillion: d('4'),
  ...overrides,
})

const volume = tokenVolume(d('2000000'), d('500000'))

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
