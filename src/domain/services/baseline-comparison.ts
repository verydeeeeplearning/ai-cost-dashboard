import { mergeMissingReasons } from '@/domain/shared/missing-reasons'
import { REASON_CODES } from '@/domain/shared/reason-codes'
import {
  calculatedCost,
  notApplicableCost,
  unknownCost,
  type CostValue,
  type NotApplicableCost,
  type UnknownCost,
} from '@/domain/value-objects/cost-value'
import type { Decimal } from '@/domain/value-objects/decimal'

/** 비율 값의 상태다. 비용 값과 같은 규칙으로 미산정과 적용 불가를 숫자 0으로 변환하지 않는다. */
export type RatioValue =
  | { readonly status: 'calculated'; readonly value: Decimal }
  | { readonly status: 'unknown'; readonly reasonCode: string }
  | { readonly status: 'not_applicable'; readonly reasonCode: string }

export interface BaselineComparison {
  /** 비교 대상 - 기준안이다. 음수이면 비교 대상이 기준안보다 저렴하다. */
  readonly difference: CostValue
  /** 절대 차이 ÷ 기준안이다. 기준안이 0이면 적용 불가다. */
  readonly changeRate: RatioValue
}

/**
 * 비교 대상과 기준안의 절대 차이와 증감률을 계산한다. 어느 한쪽이 적용 불가이면 비교도 적용 불가이고,
 * 미산정이면 비교도 미산정이다. 미산정 값의 부분합으로 차이를 계산하지 않는다.
 */
export function compareWithBaseline(target: CostValue, baseline: CostValue): BaselineComparison {
  if (target.status === 'calculated' && baseline.status === 'calculated') {
    const difference = target.value.minus(baseline.value)
    return comparison(
      calculatedCost(difference),
      baseline.value.isZero()
        ? { status: 'not_applicable', reasonCode: REASON_CODES.zeroBaseline }
        : { status: 'calculated', value: difference.amount.dividedBy(baseline.value.amount) },
    )
  }
  const notApplicable = [target, baseline].find(
    (cost): cost is NotApplicableCost => cost.status === 'not_applicable',
  )
  if (notApplicable !== undefined) {
    return comparison(notApplicableCost(notApplicable.reasonCode), {
      status: 'not_applicable',
      reasonCode: notApplicable.reasonCode,
    })
  }
  const merged = mergeMissingReasons(
    [target, baseline].filter((cost): cost is UnknownCost => cost.status === 'unknown'),
  )
  return comparison(unknownCost(merged.reasonCode, merged.missingFields), {
    status: 'unknown',
    reasonCode: merged.reasonCode,
  })
}

function comparison(difference: CostValue, changeRate: RatioValue): BaselineComparison {
  return Object.freeze({ difference, changeRate: Object.freeze(changeRate) })
}
