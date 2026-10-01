import { describe, expect, it } from 'vitest'
import {
  resolveProviderModel,
  type ProviderModelIdentity,
  type ProviderModelMapping,
} from '@/domain/platform/catalog/model-mapping'

const identity: ProviderModelIdentity = {
  sourceId: 'openai-prices',
  providerModelId: 'gpt-4.1-2025-04-14',
  channel: 'native_api',
  region: null,
}
const mapping: ProviderModelMapping = { ...identity, modelId: 'gpt-4-1' }

describe('출처별 정확한 모델 대응', () => {
  it('같은 모델 ID라도 서로 다른 고정 개정을 가리키면 모호한 대응으로 보류한다', () => {
    expect(() =>
      resolveProviderModel(identity, [
        { ...mapping, modelRevisionId: 'model-revision-1' },
        { ...mapping, modelRevisionId: 'model-revision-2' },
      ]),
    ).toThrow(expect.objectContaining({ code: 'MODEL_AMBIGUOUS' }))
  })

  it('공급업체의 전체 ID와 출처·채널·리전이 일치한 모델만 반환한다', () => {
    expect(resolveProviderModel(identity, [mapping])).toBe('gpt-4-1')
  })

  it.each([
    { providerModelId: 'gpt-4.1' },
    { providerModelId: 'GPT-4.1-2025-04-14' },
    { providerModelId: 'gpt-4.1-2025-04-14-mini' },
    { providerModelId: ' gpt-4.1-2025-04-14' },
    { sourceId: 'other-prices' },
    { channel: 'openrouter' },
    { region: 'us-east-1' },
  ])('부분 이름·버전·대소문자·다른 출처를 자동 대응하지 않는다: %j', (overrides) => {
    expect(() => resolveProviderModel({ ...identity, ...overrides }, [mapping])).toThrow(
      expect.objectContaining({ code: 'MODEL_UNRESOLVED' }),
    )
  })

  it('리전 null은 모든 리전에 적용하는 대응이 아니다', () => {
    const regional = { ...mapping, region: 'us-east-1' }
    expect(() => resolveProviderModel(identity, [regional])).toThrow(
      expect.objectContaining({ code: 'MODEL_UNRESOLVED' }),
    )
    expect(resolveProviderModel({ ...identity, region: 'us-east-1' }, [regional])).toBe('gpt-4-1')
  })

  it('같은 정체성이 서로 다른 내부 모델을 가리키면 모호한 대응으로 보류한다', () => {
    expect(() =>
      resolveProviderModel(identity, [mapping, { ...mapping, modelId: 'other-model' }]),
    ).toThrow(expect.objectContaining({ code: 'MODEL_AMBIGUOUS' }))
  })

  it('같은 내부 모델의 중복 근거는 다른 모델 후보로 계산하지 않는다', () => {
    expect(resolveProviderModel(identity, [mapping, { ...mapping }])).toBe('gpt-4-1')
  })
})
