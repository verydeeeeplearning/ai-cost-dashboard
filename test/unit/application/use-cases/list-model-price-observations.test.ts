import { describe, expect, it } from 'vitest'
import { valueOrThrow } from '@/application/errors'
import { ListModelCatalog } from '@/application/use-cases/list-model-catalog'
import { FakeReferenceDataRepository } from '../../../support/application'
import {
  catalogRelease,
  FakeModelCatalogRepository,
  syntheticCatalog,
} from '../../../support/catalog'
import { priceRevisionInput } from '../../../support/price-revision'

function observed(dimension: 'input_token' | 'output_token', rate: string, batch = false) {
  return {
    price: priceRevisionInput({
      id: dimension + (batch ? '-batch' : ''),
      modelId: 'ungraded',
      optionId: 'observed-option',
      provider: 'OpenRouter',
      channel: 'openrouter',
      dimension,
      rate,
      conditions: batch ? { batch: true } : {},
      effectiveFrom: null,
      effectiveDateStatus: 'unknown',
      market: { vendorChannel: 'aggregator' as const },
    }),
    evidence: [
      {
        id: 'evidence-one',
        sourceUrl: 'https://openrouter.ai/api/v1/models',
        observedAt: '2026-10-03T00:46:56.882Z',
        rawHash: 'b'.repeat(64),
      },
    ],
  }
}

async function list(priceObservations: ReturnType<typeof observed>[]) {
  const catalog = syntheticCatalog({
    schemaVersion: 3,
    models: [
      {
        id: 'ungraded',
        name: 'Latest model',
        company: 'Provider',
        qualityTier: null,
        weights: null,
        sourceRef: 'https://openrouter.ai/api/v1/models',
      },
    ],
    aliases: [],
    priceRecords: [],
    metrics: [],
    profiles: [],
    priceObservations,
  })
  const result = valueOrThrow(
    await new ListModelCatalog({
      referenceData: new FakeReferenceDataRepository(catalogRelease()),
      catalogs: new FakeModelCatalogRepository([catalog]),
    }).execute(),
  )
  return result.models[0]!
}

describe('모델에 연결한 수집 가격 표시', () => {
  it('미분류 모델의 적용일 미확정 단가를 출처·관측 시각과 표시하고 계산 가격은 생성하지 않는다', async () => {
    const model = await list([
      observed('input_token', '0.000002'),
      observed('output_token', '0.00001'),
    ])
    expect(model.observedPrices).toHaveLength(1)
    expect(model.observedPrices?.[0]).toMatchObject({
      provider: 'OpenRouter',
      channel: 'openrouter',
      inputPerMillion: { amount: '2', currency: 'USD' },
      outputPerMillion: { amount: '10', currency: 'USD' },
      observedAt: '2026-10-03T00:46:56.882Z',
      effectiveDateStatus: 'unknown',
      sourceUrls: ['https://openrouter.ai/api/v1/models'],
    })
    expect(model.listPrice).toBeUndefined()
    expect(model.options).toEqual([])
    expect(model.qualityTier).toBeNull()
    expect(model.channels).toEqual(['api'])
  })
  it('배치 조건이 다른 입력·출력 단가를 같은 가격으로 합치지 않는다', async () => {
    const model = await list([
      observed('input_token', '0.000002'),
      observed('output_token', '0.00001'),
      observed('input_token', '0.000001', true),
      observed('output_token', '0.000005', true),
    ])
    expect(model.observedPrices).toHaveLength(2)
    expect(model.observedPrices?.find((row) => row.conditions.batch)?.inputPerMillion?.amount).toBe(
      '1',
    )
    expect(
      model.observedPrices?.find((row) => !row.conditions.batch)?.outputPerMillion?.amount,
    ).toBe('10')
    expect(model.listPrice).toBeUndefined()
  })
  it('실제 입력 0과 누락된 출력 단가를 구분하고 다른 모델의 가격은 연결하지 않는다', async () => {
    const foreign = observed('output_token', '0.00001')
    foreign.price = { ...foreign.price, modelId: 'other-model' }
    const model = await list([observed('input_token', '0'), foreign])
    expect(model.observedPrices).toHaveLength(1)
    expect(model.observedPrices?.[0]?.inputPerMillion?.amount).toBe('0')
    expect(model.observedPrices?.[0]?.outputPerMillion).toBeUndefined()
  })
})
