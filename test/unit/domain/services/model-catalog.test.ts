import { describe, expect, it } from 'vitest'
import { InvalidArgumentError } from '@/domain/errors/domain-error'
import { ModelNameIndex, priceAgreementOf } from '@/domain/services/model-catalog'
import { Decimal } from '@/domain/value-objects/decimal'

const MODELS = [
  { id: 'qwen3-6-flash', name: 'Qwen3.6-Flash' },
  { id: 'qwen3-7-plus', name: 'Qwen3.7-Plus' },
  { id: 'nemotron-3-ultra', name: 'Nemotron 3 Ultra' },
  // 워크북은 이 이름에 줄바꿈하지 않는 하이픈(U+2011)을 사용한다.
  { id: 'deepseek-v4-flash', name: 'DeepSeek‑V4‑Flash' },
]
const ALIASES = [{ name: 'NVIDIA Nemotron 3 Ultra', modelId: 'nemotron-3-ultra' }]

describe('ModelNameIndex', () => {
  it('이름이 정확히 같거나 별칭으로 등록한 이름만 모델에 연결한다', () => {
    // Arrange
    const index = ModelNameIndex.of(MODELS, ALIASES)

    // Act & Assert
    expect(index.resolve('Qwen3.6-Flash')).toBe('qwen3-6-flash')
    expect(index.resolve('DeepSeek‑V4‑Flash')).toBe('deepseek-v4-flash')
    expect(index.resolve('NVIDIA Nemotron 3 Ultra')).toBe('nemotron-3-ultra')
  })

  it.each<[string, string]>([
    ['버전 표기가 짧은 이름', 'Qwen3.6'],
    ['대소문자가 다른 이름', 'qwen3.6-flash'],
    ['앞뒤에 공백이 있는 이름', ' Qwen3.6-Flash '],
    ['하이픈 문자가 다른 이름', 'DeepSeek-V4-Flash'],
    ['공급사 이름을 붙였지만 별칭으로 등록하지 않은 이름', 'Alibaba Qwen3.7-Plus'],
  ])('%s은 비슷해도 연결하지 않는다', (_case, name) => {
    // Act & Assert
    expect(ModelNameIndex.of(MODELS, ALIASES).resolve(name)).toBeUndefined()
  })

  it.each<[string, () => ModelNameIndex]>([
    [
      '다른 모델의 이름과 같은 별칭',
      () => ModelNameIndex.of(MODELS, [{ name: 'Qwen3.6-Flash', modelId: 'qwen3-7-plus' }]),
    ],
    [
      '없는 모델을 가리키는 별칭',
      () => ModelNameIndex.of(MODELS, [{ name: 'Qwen3.6', modelId: 'qwen3-6' }]),
    ],
    [
      '같은 이름을 두 번 등록한 별칭',
      () =>
        ModelNameIndex.of(MODELS, [
          { name: 'Qwen Flash', modelId: 'qwen3-6-flash' },
          { name: 'Qwen Flash', modelId: 'qwen3-7-plus' },
        ]),
    ],
    [
      '같은 이름의 모델',
      () => ModelNameIndex.of([...MODELS, { id: 'copy', name: 'Qwen3.6-Flash' }], []),
    ],
    [
      '같은 ID의 모델',
      () => ModelNameIndex.of([...MODELS, { id: 'qwen3-6-flash', name: 'Copy' }], []),
    ],
  ])('%s은 거부한다', (_case, create) => {
    // Act & Assert
    expect(create).toThrow(InvalidArgumentError)
  })
})

describe('priceAgreementOf', () => {
  const price = (input: string, output: string) => ({
    inputPerMillion: Decimal.parse(input),
    outputPerMillion: Decimal.parse(output),
  })

  it('단가 기록이 없으면 none, 하나면 single이다', () => {
    // Act & Assert
    expect(priceAgreementOf([])).toBe('none')
    expect(priceAgreementOf([price('1', '5')])).toBe('single')
  })

  it('표기만 다르고 값이 같은 단가 기록은 일치한다', () => {
    // Act & Assert
    expect(priceAgreementOf([price('0.10', '0.3'), price('0.1', '0.30')])).toBe('consistent')
  })

  it('입력이나 출력 단가가 하나라도 다르면 불일치다', () => {
    // Act & Assert
    expect(priceAgreementOf([price('5', '2.5'), price('0.6', '3.6'), price('0.5', '2.5')])).toBe(
      'inconsistent',
    )
    expect(priceAgreementOf([price('0.08', '0.45'), price('0.09', '0.45')])).toBe('inconsistent')
    expect(priceAgreementOf([price('1', '5'), price('1', '6')])).toBe('inconsistent')
  })
})
