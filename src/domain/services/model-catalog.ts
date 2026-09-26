import { InvalidArgumentError } from '@/domain/errors/domain-error'
import type { Decimal } from '@/domain/value-objects/decimal'

export interface NamedModel {
  readonly id: string
  readonly name: string
}

/** 워크북의 다른 표기를 모델에 연결하는 별칭이다. 검토한 별칭만 등록한다. */
export interface ModelAlias {
  readonly name: string
  readonly modelId: string
}

/**
 * 모델 이름 사전이다. 이름이 모델 이름과 정확히 같거나 별칭으로 등록한 이름만 모델에 연결한다. 대소문자, 공백,
 * 하이픈 문자가 다른 이름이나 버전 표기가 비슷한 이름은 같은 모델로 보지 않는다. 예를 들어 'Qwen3.6'은
 * 'Qwen3.6-Flash'에 연결하지 않는다.
 */
export class ModelNameIndex {
  private constructor(private readonly ids: ReadonlyMap<string, string>) {}

  /** 같은 ID의 모델, 같은 이름이 두 모델을 가리키는 경우, 없는 모델을 가리키는 별칭을 거부한다. */
  static of(models: readonly NamedModel[], aliases: readonly ModelAlias[]): ModelNameIndex {
    const modelIds = new Set<string>()
    const ids = new Map<string, string>()
    const register = (name: string, modelId: string) => {
      if (ids.has(name)) {
        throw new InvalidArgumentError(`같은 이름이 여러 번 등록되었다: ${name}`)
      }
      ids.set(name, modelId)
    }
    for (const { id, name } of models) {
      if (modelIds.has(id)) {
        throw new InvalidArgumentError(`같은 ID의 모델이 있다: ${id}`)
      }
      modelIds.add(id)
      register(name, id)
    }
    for (const { name, modelId } of aliases) {
      if (!modelIds.has(modelId)) {
        throw new InvalidArgumentError(`별칭이 없는 모델을 가리킨다: ${name} → ${modelId}`)
      }
      register(name, modelId)
    }
    return new ModelNameIndex(ids)
  }

  /** 연결한 모델 ID다. 연결할 수 없는 이름이면 undefined다. */
  resolve(name: string): string | undefined {
    return this.ids.get(name)
  }
}

export interface TokenPriceRecord {
  readonly inputPerMillion: Decimal
  readonly outputPerMillion: Decimal
}

/**
 * 한 모델의 토큰 단가 기록이 서로 일치하는지 판정한다. 기록이 없으면 none, 하나면 single, 입력과 출력 단가가 모두
 * 같으면 consistent, 하나라도 다르면 inconsistent다. 표기가 달라도 값이 같으면 같은 단가다(예: 0.10과 0.1).
 */
export type PriceAgreement = 'none' | 'single' | 'consistent' | 'inconsistent'

export function priceAgreementOf(records: readonly TokenPriceRecord[]): PriceAgreement {
  const [first, ...rest] = records
  if (first === undefined) {
    return 'none'
  }
  if (rest.length === 0) {
    return 'single'
  }
  return rest.every(
    (record) =>
      record.inputPerMillion.equals(first.inputPerMillion) &&
      record.outputPerMillion.equals(first.outputPerMillion),
  )
    ? 'consistent'
    : 'inconsistent'
}
