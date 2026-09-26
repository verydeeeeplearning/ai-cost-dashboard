import type { CostValue } from '@/domain/value-objects/cost-value'
import type { Money } from '@/domain/value-objects/money'
import { compareQualityTiers, type QualityTier } from '@/domain/value-objects/quality-tier'

export interface DominanceCandidate {
  readonly optionId: string
  readonly qualityTier: QualityTier
  /** 이 대안을 선택했을 때의 비용이다. 같은 업무의 대안끼리 같은 기준으로 계산한 값이어야 한다. */
  readonly cost: CostValue
  /**
   * 충족 여부를 확인하지 못한 조건의 코드다. 예를 들어 응답 속도 자료가 없는 대안은 'RESPONSE_SPEED_UNCONFIRMED'를
   * 가진다. 없으면 모든 조건을 확인했다.
   */
  readonly unconfirmed?: readonly string[]
}

export interface DominanceJudgment {
  readonly optionId: string
  /** 이 대안보다 우위인 대안이다. 우위를 잃지 않았거나 판정에서 제외했으면 값이 없다. */
  readonly dominatedBy?: string
  /** 우위 대안만 표시할 때 이 대안을 표시하는지 여부다. */
  readonly shown: boolean
}

interface PricedCandidate {
  readonly optionId: string
  readonly qualityTier: QualityTier
  readonly amount: Money
  readonly unconfirmed: readonly string[]
}

/**
 * 같은 업무의 대안 중 우위를 잃은 대안을 찾는다. 다른 대안의 비용이 같거나 낮고 품질 등급이 같거나 높으며,
 * 비용이나 품질 등급 중 하나가 더 좋으면 우위를 잃는다. 우위인 대안이 여럿이면 비용이 가장 낮은 대안을 기록하고,
 * 비용도 같으면 입력 순서가 앞선 대안을 기록한다. 비용이 산정 값이 아닌 대안은 판정에서 제외하고 표시한다.
 * 확인하지 못한 조건이 있는 대안은 그 조건을 모두 확인하지 못한 대안에 대해서만 우위일 수 있다. 조건을 충족하지
 * 못할 수 있는 대안 때문에 그 조건의 충족을 확인한 대안을 숨기지 않기 위해서다. 예를 들어 사용량 한도를 확인하지
 * 못한 좌석형 대안은 응답 속도만 확인하지 못한 API 대안보다 우위로 판정하지 않는다.
 * 고정 대안(선택 대안과 기준안 대안)은 우위를 잃어도 표시한다. 결과는 입력 순서를 따른다.
 */
export function judgeDominance(
  candidates: readonly DominanceCandidate[],
  pinned: ReadonlySet<string>,
): DominanceJudgment[] {
  const priced = candidates.flatMap(
    ({ optionId, qualityTier, cost, unconfirmed = [] }): PricedCandidate[] =>
      cost.status === 'calculated'
        ? [{ optionId, qualityTier, amount: cost.value, unconfirmed }]
        : [],
  )
  return candidates.map(({ optionId }) => {
    const own = priced.find((item) => item.optionId === optionId)
    const dominator =
      own === undefined
        ? undefined
        : cheapest(priced.filter((other) => other.optionId !== optionId && dominates(other, own)))
    const judgment: DominanceJudgment =
      dominator === undefined
        ? { optionId, shown: true }
        : { optionId, dominatedBy: dominator.optionId, shown: pinned.has(optionId) }
    return Object.freeze(judgment)
  })
}

function dominates(other: PricedCandidate, own: PricedCandidate): boolean {
  if (!other.unconfirmed.every((code) => own.unconfirmed.includes(code))) {
    return false
  }
  const cost = other.amount.compare(own.amount)
  const tier = compareQualityTiers(other.qualityTier, own.qualityTier)
  return cost <= 0 && tier >= 0 && (cost < 0 || tier > 0)
}

function cheapest(items: readonly PricedCandidate[]): PricedCandidate | undefined {
  return items.reduce<PricedCandidate | undefined>(
    (best, item) => (best === undefined || item.amount.compare(best.amount) < 0 ? item : best),
    undefined,
  )
}
