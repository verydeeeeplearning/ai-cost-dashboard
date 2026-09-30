import { describe, expect, it } from 'vitest'
import {
  DEFAULT_PRICE_MARKET,
  priceMarketOf,
  sameVendorPriceKey,
  vendorPriceKeyOf,
  vendorPriceKeyText,
} from '@/domain/value-objects/vendor-price-key'

const base = { modelId: 'gpt-5-4', provider: 'OpenAI', region: null }

describe('공급업체 가격 비교 키', () => {
  it('기존 가격 개정처럼 시장 차원이 없으면 직판·표준·목록가로 읽는다', () => {
    // Act
    const key = vendorPriceKeyOf(base)

    // Assert
    expect(key.market).toEqual({
      vendorChannel: 'direct',
      quantization: null,
      serviceTier: 'standard',
      priceKind: 'list',
    })
    expect(DEFAULT_PRICE_MARKET).toEqual(key.market)
    expect(sameVendorPriceKey(key, vendorPriceKeyOf({ ...base, market: {} }))).toBe(true)
    expect(
      sameVendorPriceKey(
        key,
        vendorPriceKeyOf({ ...base, market: { vendorChannel: 'direct', serviceTier: 'standard' } }),
      ),
    ).toBe(true)
  })

  it.each([
    ['공급업체', { provider: 'Azure' }],
    ['리전', { region: 'eastus' }],
    ['모델', { modelId: 'gpt-5-4-mini' }],
    ['채널', { market: { vendorChannel: 'csp_managed' } }],
    ['양자화', { market: { quantization: 'fp8' } }],
    ['서비스 등급', { market: { serviceTier: 'priority' } }],
    ['가격 종류', { market: { priceKind: 'aggregator' } }],
  ] as const)('%s이 다르면 다른 키다', (_, override) => {
    // Act
    const other = vendorPriceKeyOf({ ...base, ...override })

    // Assert
    expect(sameVendorPriceKey(vendorPriceKeyOf(base), other)).toBe(false)
    expect(vendorPriceKeyText(vendorPriceKeyOf(base))).not.toBe(vendorPriceKeyText(other))
  })

  it('정규 문자열은 필드 순서와 관계없이 같은 키에 같은 값을 반환한다', () => {
    // Arrange
    const left = vendorPriceKeyOf({
      ...base,
      market: { serviceTier: 'flex', vendorChannel: 'aggregator' },
    })
    const right = vendorPriceKeyOf({
      region: null,
      provider: 'OpenAI',
      modelId: 'gpt-5-4',
      market: { vendorChannel: 'aggregator', serviceTier: 'flex' },
    })

    // Act and Assert
    expect(vendorPriceKeyText(left)).toBe(vendorPriceKeyText(right))
  })

  it('알 수 없는 채널·등급·가격 종류와 형식이 틀린 양자화, 추가 필드는 거부한다', () => {
    // Act and Assert
    for (const market of [
      { vendorChannel: 'reseller' },
      { serviceTier: 'gold' },
      { priceKind: 'spot' },
      { quantization: '' },
      { quantization: 'fp8 with spaces' },
      { discount: 'yes' },
    ])
      expect(() => priceMarketOf(market as never), JSON.stringify(market)).toThrow()
  })
})
