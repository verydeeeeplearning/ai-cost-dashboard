import { CurrencyMismatchError } from '@/domain/errors/domain-error'
import { REASON_CODES } from '@/domain/shared/reason-codes'
import { calculatedCost, unknownCost, type CostValue } from '@/domain/value-objects/cost-value'
import {
  costEvidenceInput,
  createEvidence,
  evidenceInput,
  type Evidence,
} from '@/domain/value-objects/evidence'
import type { Money } from '@/domain/value-objects/money'
import type { RatioValue } from './baseline-comparison'
import { FORMULA_IDS } from './formula-ids'

export interface BudgetComparison {
  /** 전망 − 예산이다. 양수이면 전망이 예산을 넘는다. */
  readonly variance: CostValue
  /** 차이 ÷ 예산이다. 예산이 0이면 적용 불가다. */
  readonly varianceRate: RatioValue
  readonly evidence: Evidence
}

/**
 * 비용 전망과 예산의 차이와 비율을 계산한다. 전망이 미산정이면 차이와 비율도 미산정이며, 확인된 부분합으로
 * 차이를 계산하지 않는다. 전망과 예산의 통화가 다르면 환산하지 않고 거부한다.
 */
export function compareWithBudget(forecast: CostValue, budget: Money): BudgetComparison {
  const evidence = createEvidence(FORMULA_IDS.budgetVariance, [
    costEvidenceInput('forecast', forecast),
    evidenceInput('budget', budget.amount, budget.currency),
  ])
  switch (forecast.status) {
    case 'calculated': {
      const variance = forecast.value.minus(budget)
      return Object.freeze({
        variance: calculatedCost(variance),
        varianceRate: Object.freeze<RatioValue>(
          budget.isZero()
            ? { status: 'not_applicable', reasonCode: REASON_CODES.zeroBudget }
            : { status: 'calculated', value: variance.amount.dividedBy(budget.amount) },
        ),
        evidence,
      })
    }
    case 'unknown': {
      const partial = forecast.knownPartial
      if (partial !== undefined && partial.currency !== budget.currency) {
        throw new CurrencyMismatchError(partial.currency, budget.currency)
      }
      return Object.freeze({
        variance: unknownCost(forecast.reasonCode, forecast.missingFields),
        varianceRate: Object.freeze<RatioValue>({
          status: 'unknown',
          reasonCode: forecast.reasonCode,
        }),
        evidence,
      })
    }
    case 'not_applicable':
      return Object.freeze({
        variance: forecast,
        varianceRate: Object.freeze<RatioValue>({
          status: 'not_applicable',
          reasonCode: forecast.reasonCode,
        }),
        evidence,
      })
  }
}
