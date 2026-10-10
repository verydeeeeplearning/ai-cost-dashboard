import { describe, expect, it } from 'vitest'
import {
  PublishedPublicEconomicRegistry,
  preparePublishedPublicEconomicSources,
} from '@/infrastructure/enterprise/published-public-economic-registry'
import { observedApiTokenPricing } from '@/application/enterprise/mappers/observed-api-token-pricing'
import { calculateApiCost } from '@/domain/services/api-cost'
import { Decimal } from '@/domain/value-objects/decimal'
import { tokenVolume } from '@/domain/value-objects/token-volume'

describe('확인한 공개 가격과 환율의 고정 입력', () => {
  const registry = new PublishedPublicEconomicRegistry({ findSourceRevision: async () => null })
  const price = (dimension: string) =>
    registry.readInput({
      kind: 'api_price',
      revisionId: 'gemini-api-2026-10-11',
      itemId: `gemini-2.5-flash-lite:${dimension}`,
    })
  it('등록되지 않은 출처를 임의로 권리 승인하지 않고 효력일을 유지한다', async () => {
    const meta = await registry.readFixed({
      kind: 'api_price',
      revisionId: 'gemini-api-2026-10-11',
      itemId: 'gemini-2.5-flash-lite:input_token',
    })
    expect(meta).toMatchObject({
      sourceRevisionId: null,
      effectivePeriod: null,
      unit: 'USD/1M tokens',
      conditions: { model: 'gemini-2.5-flash-lite', billingMode: 'standard_paid_text' },
    })
    const input = await price('input_token')
    expect(input?.kind === 'api_price' && input.price).toMatchObject({
      effectiveFrom: null,
      effectiveDateStatus: 'unknown',
      rate: '0.10',
    })
  })
  it('명시한 snapshot 가정으로 기존 공통 산식에 실제 단가를 대입한다', async () => {
    const input = await price('input_token'),
      output = await price('output_token')
    if (input?.kind !== 'api_price' || output?.kind !== 'api_price')
      throw new Error('가격 자료 없음')
    const pricing = observedApiTokenPricing(input, output, 'observed_snapshot/1')
    const result = calculateApiCost(
      tokenVolume(Decimal.parse('1000000'), Decimal.parse('2000000')),
      pricing,
      'USD',
    )
    expect(result.cost.status === 'calculated' && result.cost.value.amount.toString()).toBe('0.9')
    expect(pricing.cache).toBeUndefined()
    expect(() => observedApiTokenPricing(input, output, 'effective_period' as never)).toThrow()
  })
  it('다른 모델·항목·hash를 묶어 가격 쌍으로 사용하지 않는다', async () => {
    const input = await price('input_token'),
      output = await price('output_token')
    if (input?.kind !== 'api_price' || output?.kind !== 'api_price')
      throw new Error('가격 자료 없음')
    expect(() =>
      observedApiTokenPricing(
        input,
        { ...output, price: { ...output.price, modelId: 'other' } },
        'observed_snapshot/1',
      ),
    ).toThrow()
    await expect(
      registry.readInput({
        kind: 'api_price',
        revisionId: 'gemini-api-2026-10-11',
        itemId: 'gemini-2.5-flash-lite:input_token',
        expectedNormalizedHash: '0'.repeat(64),
      }),
    ).rejects.toMatchObject({ code: 'INTEGRITY_VIOLATION' })
  })
  it('ECB 원문 EUR 두 인용값으로 exact cross ratio를 고정한다', async () => {
    const value = await registry.readInput({
      kind: 'exchange_rate',
      revisionId: 'ecb-fx-2026-10-09',
      itemId: 'USD-KRW',
    })
    expect(value?.kind === 'exchange_rate' && value.reference).toMatchObject({
      asOf: '2026-10-09',
      from: 'USD',
      to: 'KRW',
      baseUnits: '112060',
      quoteAmount: '150327000',
      syntheticDependency: false,
    })
  })
  it('실제 출처 writer용 입력에 라이선스와 hash binding을 보존한다', () => {
    const plans = preparePublishedPublicEconomicSources()
    expect(plans.map((plan) => plan.revisionId)).toEqual(
      expect.arrayContaining([
        'gemini-api-2026-10-11',
        'ecb-fx-2026-10-09',
        'moel-labor-2025-2026-02-26',
      ]),
    )
    for (const plan of plans) {
      expect(plan.source.fields.sourceSchemaVersion).toContain(plan.normalizedHash)
      expect(plan.rights.evidenceLocation).toMatch(/^(https:|document:)/)
      expect(plan.rights.attribution).toBeTruthy()
      expect(plan.rights.restrictions.length).toBeGreaterThan(0)
    }
  })
})
