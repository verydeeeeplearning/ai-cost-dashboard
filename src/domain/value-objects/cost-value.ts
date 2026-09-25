import { InvalidArgumentError } from '@/domain/errors/domain-error'
import type { Money } from './money'

export interface CalculatedCost {
  readonly status: 'calculated'
  readonly value: Money
}

export interface UnknownCost {
  readonly status: 'unknown'
  readonly reasonCode: string
  readonly missingFields: readonly string[]
  /** 확인된 구성 요소의 합계다. 확인된 금액이 없으면 이 필드가 없다. */
  readonly knownPartial?: Money
}

export interface NotApplicableCost {
  readonly status: 'not_applicable'
  readonly reasonCode: string
}

/**
 * 비용 값의 상태다. 미산정(unknown)과 적용 불가(not_applicable)는 숫자 0으로 변환하지 않는다.
 * 실제 0원은 근거가 있는 산정 값(calculated)으로 표현한다.
 */
export type CostValue = CalculatedCost | UnknownCost | NotApplicableCost

export interface CostEntry<K> {
  readonly key: K
  readonly cost: CostValue
}

export interface RankedCostEntry<K> {
  readonly key: K
  readonly amount: Money
  readonly rank: number
}

export interface ExcludedCostEntry<K> {
  readonly key: K
  readonly cost: UnknownCost | NotApplicableCost
}

export interface CostRanking<K> {
  readonly ranked: readonly RankedCostEntry<K>[]
  readonly excluded: readonly ExcludedCostEntry<K>[]
}

/** 합계를 구할 때 구성 요소의 사유가 하나로 정해지지 않으면 사용하는 사유 코드다. */
export const COST_AGGREGATE_REASON = Object.freeze({
  noComponents: 'NO_COMPONENTS',
  allComponentsNotApplicable: 'ALL_COMPONENTS_NOT_APPLICABLE',
  incompleteComponents: 'INCOMPLETE_COMPONENTS',
} as const)

const REASON_CODE_PATTERN = /^[A-Z][A-Z0-9_]*$/

export function calculatedCost(value: Money): CalculatedCost {
  const cost: CalculatedCost = { status: 'calculated', value }
  return Object.freeze(cost)
}

export function unknownCost(
  reasonCode: string,
  missingFields: readonly string[],
  knownPartial?: Money,
): UnknownCost {
  assertReasonCode(reasonCode)
  const cost: UnknownCost = {
    status: 'unknown',
    reasonCode,
    missingFields: Object.freeze([...missingFields]),
    ...(knownPartial === undefined ? {} : { knownPartial }),
  }
  return Object.freeze(cost)
}

export function notApplicableCost(reasonCode: string): NotApplicableCost {
  assertReasonCode(reasonCode)
  const cost: NotApplicableCost = { status: 'not_applicable', reasonCode }
  return Object.freeze(cost)
}

export function isCalculated(cost: CostValue): cost is CalculatedCost {
  return cost.status === 'calculated'
}

/**
 * 비용 값을 합산한다.
 * 미산정 값이 하나라도 있으면 합계는 미산정이며, 확인된 금액의 합을 knownPartial로 보존한다.
 * 적용 불가 값은 합계에서 제외하고, 모든 값이 적용 불가이면 합계도 적용 불가다.
 */
export function sumCosts(values: readonly CostValue[]): CostValue {
  if (values.length === 0) {
    return notApplicableCost(COST_AGGREGATE_REASON.noComponents)
  }
  const unknowns = values.filter((cost) => cost.status === 'unknown')
  const knownTotal = addAll(values.flatMap(knownAmountOf))
  if (unknowns.length > 0) {
    return unknownCost(
      commonReason(unknowns, COST_AGGREGATE_REASON.incompleteComponents),
      [...new Set(unknowns.flatMap((cost) => cost.missingFields))],
      knownTotal,
    )
  }
  if (knownTotal === undefined) {
    const notApplicables = values.filter((cost) => cost.status === 'not_applicable')
    return notApplicableCost(
      commonReason(notApplicables, COST_AGGREGATE_REASON.allComponentsNotApplicable),
    )
  }
  return calculatedCost(knownTotal)
}

/**
 * 산정 값만 금액 오름차순으로 순위를 부여한다. 미산정 값은 부분 금액이 낮아도 순위에서 제외한다.
 * 금액이 같으면 같은 순위를 부여하고, 다음 순위는 같은 순위의 개수만큼 건너뛴다(1, 1, 3).
 */
export function rankByCost<K>(entries: readonly CostEntry<K>[]): CostRanking<K> {
  const candidates: { key: K; amount: Money }[] = []
  const excluded: ExcludedCostEntry<K>[] = []
  for (const { key, cost } of entries) {
    if (cost.status === 'calculated') {
      candidates.push({ key, amount: cost.value })
    } else {
      excluded.push({ key, cost })
    }
  }
  const ranked: RankedCostEntry<K>[] = []
  candidates
    .toSorted((left, right) => left.amount.compare(right.amount))
    .forEach((candidate, index) => {
      const previous = ranked[index - 1]
      const tiesPrevious = previous !== undefined && previous.amount.equals(candidate.amount)
      ranked.push({ ...candidate, rank: tiesPrevious ? previous.rank : index + 1 })
    })
  return { ranked, excluded }
}

function knownAmountOf(cost: CostValue): Money[] {
  if (cost.status === 'calculated') {
    return [cost.value]
  }
  if (cost.status === 'unknown' && cost.knownPartial !== undefined) {
    return [cost.knownPartial]
  }
  return []
}

function addAll(amounts: readonly Money[]): Money | undefined {
  const [first, ...rest] = amounts
  return first === undefined ? undefined : rest.reduce((total, amount) => total.plus(amount), first)
}

function commonReason(costs: readonly { readonly reasonCode: string }[], fallback: string): string {
  const [first, ...rest] = costs
  if (first === undefined || rest.some((cost) => cost.reasonCode !== first.reasonCode)) {
    return fallback
  }
  return first.reasonCode
}

function assertReasonCode(reasonCode: string): void {
  if (!REASON_CODE_PATTERN.test(reasonCode)) {
    throw new InvalidArgumentError(`사유 코드는 대문자 스네이크 표기여야 한다: '${reasonCode}'`)
  }
}
