import { validateTokenPricing, type TokenPricing } from '@/domain/entities/deployment-option'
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
import { FORMULA_IDS, REASON_CODES } from './formula-ids'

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
