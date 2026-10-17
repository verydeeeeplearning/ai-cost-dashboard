import type {
  DecisionApiDriverGroup,
  DecisionCostGraphPin,
} from '@/domain/enterprise/decision-cost-drivers'
import { PlatformError } from '@/application/platform/platform-errors'
export interface DecisionModelApiDriverBasis {
  readonly scopeKey: string
  readonly interpretation: 'conditional_model_api_cost'
  readonly model: {
    readonly modelId: string
    readonly provider: string
    readonly channel: string
    readonly region: string | null
  }
  readonly key: string
  readonly requests: string
  readonly retryRequests: string
  readonly inputTokensPerRequest: string
  readonly outputTokensPerRequest: string
  readonly inputPerMillion: string
  readonly outputPerMillion: string
  readonly currency: string
  readonly publicSnapshotKey: string
  readonly publicObservedAt: string
  readonly fixedAt: string
  readonly pins: readonly DecisionCostGraphPin[]
  readonly cacheBasis: 'not_in_fixed_model'
  readonly unit: string
  readonly populationId: string
}
/** 고정 모델의 API 부분만 기존 순차 대체 입력으로 옮깁니다. 총액 차이를 요인에 배분하지 않습니다. */
export function pairDecisionModelApiDrivers(
  before: DecisionModelApiDriverBasis | null,
  after: DecisionModelApiDriverBasis | null,
): DecisionApiDriverGroup[] {
  if (
    !before ||
    !after ||
    ![before.fixedAt, before.publicObservedAt, after.publicObservedAt].every((value) =>
      Number.isFinite(Date.parse(value)),
    ) ||
    before.scopeKey !== after.scopeKey ||
    before.currency !== after.currency ||
    before.unit !== after.unit ||
    before.populationId !== after.populationId ||
    before.publicSnapshotKey !== after.publicSnapshotKey ||
    Date.parse(after.publicObservedAt) > Date.parse(before.fixedAt)
  )
    return []
  const unique = new Map([
    [before.key, before],
    [after.key, after],
  ])
  // 같은 모델의 새 단가·token profile은 기준값을 유지하여 미설명 잔차에 남깁니다.
  unique.set(before.key, before)
  const keys = [...unique.keys()].sort()
  // 0은 기존 uncached projection 식을 재현하는 내부 항입니다. cache 기여는 원천이 없어 null입니다.
  const state = (basis: DecisionModelApiDriverBasis) => ({
    requests: basis.requests,
    modelShares: Object.fromEntries(keys.map((key) => [key, key === basis.key ? '1' : '0'])),
    retryRequests: Object.fromEntries(
      keys.map((key) => [key, key === basis.key ? basis.retryRequests : '0']),
    ),
    cachedInputTokens: Object.fromEntries(keys.map((key) => [key, '0'])),
  })
  const fixedPins = new Map<string, DecisionCostGraphPin>()
  for (const pin of [...before.pins, ...after.pins]) {
    const key = `${pin.kind}:${pin.id}`
    if (fixedPins.has(key) && fixedPins.get(key)!.payloadHash !== pin.payloadHash)
      throw new PlatformError('INTEGRITY_VIOLATION')
    fixedPins.set(key, pin)
  }
  const pins = [...fixedPins.values()]
  return [
    {
      key: 'fixed-model-api',
      fixedCost: '0',
      retryRepresentation: 'separate',
      cacheRepresentation: 'separate',
      models: keys.map((key) => {
        const basis = unique.get(key)!
        return {
          key,
          inputTokensPerRequest: basis.inputTokensPerRequest,
          outputTokensPerRequest: basis.outputTokensPerRequest,
          inputPerMillion: basis.inputPerMillion,
          outputPerMillion: basis.outputPerMillion,
          cacheReadPerMillion: null,
        }
      }),
      before: state(before),
      after: state(after),
      factorSources: { throughput: pins, model_mix: pins, retry: pins, cache: [] },
    },
  ]
}
