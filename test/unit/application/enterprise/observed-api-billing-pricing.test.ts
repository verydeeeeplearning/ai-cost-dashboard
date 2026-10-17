import { beforeAll, describe, expect, it } from 'vitest'
import { observedApiBillingPricing } from '@/application/enterprise/mappers/observed-api-billing-pricing'
import { PublishedPublicEconomicRegistry } from '@/infrastructure/enterprise/published-public-economic-registry'
import type { PublicEconomicCalculationInput } from '@/application/enterprise/ports/public-economic-references'
import { calculateApiCost } from '@/domain/services/api-cost'
import { Decimal } from '@/domain/value-objects/decimal'
import { tokenVolume } from '@/domain/value-objects/token-volume'

type Snapshot = Extract<PublicEconomicCalculationInput, { kind: 'api_price' }>
describe('고정 시점 공개 가격의 조건부 API 과금 연결', () => {
  let prices: Record<string, Snapshot>
  beforeAll(async () => {
    const reader = new PublishedPublicEconomicRegistry({ findSourceRevision: async () => null })
    prices = {}
    for (const [key, item] of Object.entries({
      input: 'input_token:standard',
      output: 'output_token:standard',
      read: 'cache_read:standard',
      write: 'cache_write:standard:ttl300',
      hourWrite: 'cache_write:standard:ttl3600',
      batchInput: 'input_token:batch',
      batchOutput: 'output_token:batch',
    })) {
      const value = await reader.readInput({
        kind: 'api_price',
        revisionId: 'claude-api-2026-10-16',
        itemId: `claude-haiku-4-5:${item}`,
      })
      if (value?.kind !== 'api_price') throw new Error('가격 없음')
      prices[key] = value
    }
  })
  const base = () => ({
    input: prices.input!,
    output: prices.output!,
    policy: 'observed_snapshot/1' as const,
  })
  const cache = () => ({ read: prices.read!, write: prices.write!, ttlSeconds: 300 })
  const batch = () => ({ input: prices.batchInput!, output: prices.batchOutput! })
  const calculate = (
    pricing: ReturnType<typeof observedApiBillingPricing>,
    read = '0',
    write = '0',
    batchShare = '0',
  ) =>
    calculateApiCost(
      tokenVolume(Decimal.parse('1000000'), Decimal.parse('2000000')),
      pricing,
      'USD',
      {
        cacheReadShare: Decimal.parse(read),
        cacheWriteShare: Decimal.parse(write),
        batchShare: Decimal.parse(batchShare),
      },
    ).cost
  it('일반·캐시 읽기·5분 쓰기의 입력 비중을 합계 1로 계산한다', () => {
    expect(
      calculate(observedApiBillingPricing({ ...base(), cache: cache() }), '0.6', '0.1'),
    ).toMatchObject({ status: 'calculated' })
    const result = calculate(observedApiBillingPricing({ ...base(), cache: cache() }), '0.6', '0.1')
    expect(result.status === 'calculated' && result.value.amount.toString()).toBe('10.485')
  })
  it('1시간 쓰기를 별도 단가로 계산한다', () => {
    const result = calculate(
      observedApiBillingPricing({
        ...base(),
        cache: { ...cache(), write: prices.hourWrite!, ttlSeconds: 3600 },
      }),
      '0.6',
      '0.1',
    )
    expect(result.status === 'calculated' && result.value.amount.toString()).toBe('10.56')
  })
  it('배치 입력·출력 가격과 혼합 비중을 기존 엔진에 전달한다', () => {
    const result = calculate(
      observedApiBillingPricing({ ...base(), batch: batch() }),
      '0',
      '0',
      '0.4',
    )
    expect(result.status === 'calculated' && result.value.amount.toString()).toBe('8.8')
  })
  it('일반 입력에 배치 단가를 끼워 넣지 않는다', () => {
    expect(() => observedApiBillingPricing({ ...base(), input: prices.batchInput! })).toThrow()
  })
  it('TTL이 다른 쓰기와 읽기/쓰기 차원 교환을 거부한다', () => {
    expect(() =>
      observedApiBillingPricing({ ...base(), cache: { ...cache(), write: prices.hourWrite! } }),
    ).toThrow()
    expect(() =>
      observedApiBillingPricing({ ...base(), cache: { ...cache(), read: prices.write! } }),
    ).toThrow()
  })
  it.each(['modelId', 'provider', 'channel', 'region'] as const)(
    '다른 %s의 단가를 섞지 않는다',
    (key) => {
      expect(() =>
        observedApiBillingPricing({
          ...base(),
          output: { ...prices.output!, price: { ...prices.output!.price, [key]: 'different' } },
        }),
      ).toThrow()
    },
  )
  it('다른 개정·hash와 미지원 가격 조건을 거부한다', () => {
    expect(() =>
      observedApiBillingPricing({
        ...base(),
        cache: {
          ...cache(),
          read: {
            ...prices.read!,
            fixed: { ...prices.read!.fixed, normalizedHash: '0'.repeat(64) },
          },
        },
      }),
    ).toThrow()
    expect(() =>
      observedApiBillingPricing({
        ...base(),
        output: {
          ...prices.output!,
          price: { ...prices.output!.price, conditions: { batch: false, minimumSeats: 10 } },
        },
      }),
    ).toThrow()
  })
  it('고정 시점 자료에 없는 캐시·배치 결합 단가를 만들지 않는다', () => {
    expect(() => observedApiBillingPricing({ ...base(), cache: cache(), batch: batch() })).toThrow()
  })
})
