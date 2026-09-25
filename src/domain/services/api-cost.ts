import {
  validateTokenPricing,
  type ApiDeploymentOption,
  type TokenPricing,
} from '@/domain/entities/deployment-option'
import { requirePositive } from '@/domain/shared/input-guards'
import { REASON_CODES } from '@/domain/shared/reason-codes'
import {
  calculatedCost,
  sumCosts,
  unknownCost,
  type CostValue,
} from '@/domain/value-objects/cost-value'
import { Decimal } from '@/domain/value-objects/decimal'
import {
  createEvidence,
  evidenceInput,
  type CostCalculation,
} from '@/domain/value-objects/evidence'
import { Money } from '@/domain/value-objects/money'
import type { TokenVolume } from '@/domain/value-objects/token-volume'
import { TOKENS_PER_MILLION } from '@/domain/value-objects/units'
import { FORMULA_IDS } from './formula-ids'
import { calculateRecurringComponents, type ComponentCosts } from './recurring-cost'

/** API 대안을 사용하는 주체의 토큰 사용량이다. key는 업무 ID 같은 사용 주체의 ID다. */
export interface ApiUsage {
  readonly key: string
  readonly volume: TokenVolume
}

export interface ApiUsageCost {
  readonly key: string
  readonly calculation: CostCalculation
}

export interface ApiOptionCost {
  /** 사용량별 토큰 비용이다. 사용량 입력 순서를 따른다. */
  readonly usageCosts: readonly ApiUsageCost[]
  /** 대안 단위로 한 번 계산하는 반복 비용(고정비)의 요소별 계산이다. */
  readonly fixedComponents: ComponentCosts
  /** 반복 비용 합계다. 반복 비용이 없으면 적용 불가다. */
  readonly fixedCost: CostValue
  /** 토큰 비용 합계 + 반복 비용이다. */
  readonly total: CostValue
}

/**
 * API 비용 = 입력 토큰 ÷ 100만 × 입력 단가 + 출력 토큰 ÷ 100만 × 출력 단가다.
 * 단가가 없으면 해당 항목은 미산정이며 0원으로 대체하지 않는다. 다만 사용량이 0인 항목은 단가와 관계없이 0이다.
 */
export function calculateApiCost(
  volume: TokenVolume,
  pricing: TokenPricing,
  currency: string,
): CostCalculation {
  validateTokenPricing(pricing)
  const priceUnit = `${currency}/1M tokens`
  const result: CostCalculation = {
    cost: sumCosts([
      tokenLineCost('inputPrice', volume.input, pricing.inputPerMillion, currency),
      tokenLineCost('outputPrice', volume.output, pricing.outputPerMillion, currency),
    ]),
    evidence: createEvidence(FORMULA_IDS.apiTokenCost, [
      evidenceInput('inputTokens', volume.input, 'tokens'),
      evidenceInput('outputTokens', volume.output, 'tokens'),
      evidenceInput('inputPrice', pricing.inputPerMillion ?? null, priceUnit, pricing.sourceRef),
      evidenceInput('outputPrice', pricing.outputPerMillion ?? null, priceUnit, pricing.sourceRef),
    ]),
  }
  return Object.freeze(result)
}

/**
 * API 대안의 기간 비용을 계산한다. 토큰 비용은 사용량마다 산정하고, 반복 비용은 사용량과 관계없이
 * 대안 단위로 한 번 산정한다. 따라서 여러 업무가 같은 대안을 사용해도 고정비를 중복 합산하지 않는다.
 */
export function calculateApiOptionCost(
  option: ApiDeploymentOption,
  usages: readonly ApiUsage[],
  months: Decimal,
): ApiOptionCost {
  requirePositive(months, 'months')
  const usageCosts = usages.map(({ key, volume }) =>
    Object.freeze({ key, calculation: calculateApiCost(volume, option.pricing, option.currency) }),
  )
  const fixedComponents = calculateRecurringComponents(
    option.recurringCosts,
    months,
    option.currency,
  )
  const fixedCost = sumCosts(Object.values(fixedComponents).map(({ cost }) => cost))
  const result: ApiOptionCost = {
    usageCosts: Object.freeze(usageCosts),
    fixedComponents,
    fixedCost,
    total: sumCosts([...usageCosts.map(({ calculation }) => calculation.cost), fixedCost]),
  }
  return Object.freeze(result)
}

function tokenLineCost(
  priceField: string,
  tokens: Decimal,
  pricePerMillion: Decimal | undefined,
  currency: string,
): CostValue {
  if (tokens.isZero()) {
    return calculatedCost(Money.zero(currency))
  }
  if (pricePerMillion === undefined) {
    return unknownCost(REASON_CODES.missingPrice, [priceField])
  }
  return calculatedCost(
    Money.of(tokens.times(pricePerMillion).dividedBy(TOKENS_PER_MILLION), currency),
  )
}
