import { describe, expect, it } from 'vitest'
import {
  validateCatalogChanges,
  priceChangesOf,
  throughputChangesOf,
} from '@/domain/platform/publication/catalog-changes'
import { priceChangeValueOf } from '@/domain/platform/publication/price-changes'
import { priceRevisionInput } from '../../../../support/price-revision'

const model = {
  action: 'upsert_model' as const,
  logicalKey: 'model:new-model',
  candidateId: 'model-candidate',
  reason: null,
  evidenceIds: ['model-evidence'],
  model: {
    id: 'new-model',
    name: 'New Model',
    company: 'Lab',
    qualityTier: 'balanced' as const,
    weights: 'closed' as const,
    sourceRef: 'https://example.com/models/new-model',
  },
}
const option = {
  action: 'upsert_api_option' as const,
  logicalKey: 'api_option:new-api',
  candidateId: 'price-candidate',
  reason: null,
  evidenceIds: ['price-evidence'],
  option: {
    id: 'new-api',
    name: 'New Model API',
    modelId: 'new-model',
    provider: 'Lab',
    channel: 'native_api',
    region: null,
  },
}
const price = {
  action: 'upsert' as const,
  logicalKey: 'new-input',
  candidateId: 'price-candidate',
  reason: null,
  price: priceChangeValueOf(
    priceRevisionInput({
      modelId: 'new-model',
      optionId: 'new-api',
      provider: 'Lab',
      evidenceIds: ['price-evidence'],
    }),
  ),
}
const validate = (changes: readonly unknown[]) =>
  validateCatalogChanges({
    scope: { kind: 'public' },
    base: [],
    throughputBase: [],
    knownModelIds: new Set<string>(),
    valuationDate: '2026-10-01',
    changes: changes as Parameters<typeof validateCatalogChanges>[0]['changes'],
  })

describe('신규 모델·공급 대안의 변경 계약', () => {
  it('등록하지 않은 모델의 가격만 추가하면 계속 차단한다', () => {
    expect(validate([price]).issues).toContainEqual(
      expect.objectContaining({ code: 'MODEL_UNKNOWN' }),
    )
  })

  it('같은 변경 세트에서 검증한 모델과 대안의 가격을 허용한다', () => {
    expect(
      validate([model, option, price]).issues.filter(({ severity }) => severity === 'blocking'),
    ).toEqual([])
    expect(priceChangesOf([model, option, price])).toEqual([price])
    expect(throughputChangesOf([model, option, price])).toEqual([])
  })

  it('가격과 등급이 없는 모델도 탐색용으로 등록할 수 있다', () => {
    expect(
      validate([{ ...model, model: { ...model.model, qualityTier: null, weights: null } }]).issues,
    ).toEqual([])
  })

  it('다른 모델이 같은 외부 정체성을 선언하면 자동 선택하지 않고 검증을 차단한다', () => {
    const mapping = {
      sourceId: 'source',
      providerModelId: 'raw-model',
      channel: 'native_api',
      region: null,
      evidenceIds: ['evidence'],
    }
    const result = validate([
      { ...model, providerMappings: [mapping] },
      {
        ...model,
        logicalKey: 'model:other-model',
        model: { ...model.model, id: 'other-model', name: 'Other Model' },
        providerMappings: [mapping],
      },
    ])
    expect(result.issues).toContainEqual(
      expect.objectContaining({ code: 'MODEL_MAPPING_AMBIGUOUS', severity: 'blocking' }),
    )
  })

  it.each([
    [model, { ...model }],
    [model, option, { ...option }],
    [{ ...model, model: { ...model.model, id: '' } }],
    [{ ...model, evidenceIds: [] }],
    [{ ...model, model: { ...model.model, name: '' } }],
    [{ ...model, model: { ...model.model, qualityTier: 'unknown' } }],
    [{ ...model, model: { ...model.model, weights: 'unknown' } }],
    [{ ...model, model: { ...model.model, releasedAt: '2026-02-30' } }],
    [{ ...model, logicalKey: 'model:wrong' }],
    [
      {
        ...model,
        providerMappings: [
          {
            sourceId: 'source',
            providerModelId: 'raw',
            channel: 'native_api',
            region: null,
            evidenceIds: [],
          },
        ],
      },
    ],
    [
      {
        ...model,
        providerMappings: [
          {
            sourceId: 'source',
            providerModelId: 'raw',
            channel: '',
            region: null,
            evidenceIds: ['evidence'],
          },
        ],
      },
    ],
    [model, { ...option, option: { ...option.option, modelId: 'unknown' } }],
    [model, option, { ...price, price: { ...price.price, modelId: 'wrong-model' } }],
    [{ ...model, model: { ...model.model, qualityTier: null } }, option],
    [model, { ...option, logicalKey: 'api_option:wrong' }],
    [model, { ...option, evidenceIds: [] }],
    [model, { ...option, option: { ...option.option, channel: '' } }],
    [model, { ...option, option: { ...option.option, region: ' ' } }],
    [model, { ...option, option: { ...option.option, market: { vendorChannel: 'unknown' } } }],
  ])('중복 ID·근거 누락·미확인 등급·잘못된 소유자 %j를 거부한다', (...changes) => {
    expect(validate(changes).issues.some(({ severity }) => severity === 'blocking')).toBe(true)
  })
})
