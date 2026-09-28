import {
  validateTokenPricing,
  type ApiDeploymentOption,
  type TokenPricing,
} from '@/domain/entities/deployment-option'
import { InvalidInputError } from '@/domain/errors/domain-error'
import { requireBetween, requirePositive } from '@/domain/shared/input-guards'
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

/**
 * API 요청의 과금 구성이다. 캐시 읽기 비중과 캐시 쓰기 비중은 입력 토큰에 대한 비중이고, 배치 비중은 요청에 대한
 * 비중이다. 모든 비중은 0 이상 1 이하이며, 캐시 읽기 비중과 캐시 쓰기 비중의 합은 1 이하다.
 */
export interface ApiBillingMix {
  readonly cacheReadShare: Decimal
  readonly cacheWriteShare: Decimal
  readonly batchShare: Decimal
}

/** API 대안을 사용하는 주체의 토큰 사용량이다. key는 업무 ID 같은 사용 주체의 ID다. */
export interface ApiUsage {
  readonly key: string
  readonly volume: TokenVolume
  /** 과금 구성이다. 없으면 모든 요청을 캐시와 배치 할인 없이 처리한다. */
  readonly billing?: ApiBillingMix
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
 * 과금 구성에 0보다 큰 비중이 있으면 캐시와 배치 조건을 적용하는 산식(calculateConditionedApiCost)을 사용한다.
 */
export function calculateApiCost(
  volume: TokenVolume,
  pricing: TokenPricing,
  currency: string,
  billing?: ApiBillingMix,
): CostCalculation {
  validateTokenPricing(pricing)
  if (billing !== undefined) {
    validateBillingMix(billing)
    if (!isPlainBilling(billing)) {
      return calculateConditionedApiCost(volume, pricing, currency, billing)
    }
  }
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
 * 캐시와 배치 조건을 적용한 API 비용이다. 공통 할인율 또는 항목별 배치 단가를 구분한다.
 * API 비용 = (입력 토큰 × {(1 − 읽기 비중 − 쓰기 비중) × 입력 단가 + 읽기 비중 × 캐시 읽기 단가
 * + 쓰기 비중 × 캐시 쓰기 단가} + 출력 토큰 × 출력 단가) ÷ 100만 × (1 − 배치 비중 × 배치 할인율)이다.
 * 캐시 단가나 배치 할인율이 없으면 해당 부분은 미산정이며, 확인된 부분은 부분합으로 보존한다.
 * 항목별 배치 가격이면 일반 요청 비용 × (1 − 배치 비중) + 배치 요청 비용 × 배치 비중이다.
 */
function calculateConditionedApiCost(
  volume: TokenVolume,
  pricing: TokenPricing,
  currency: string,
  billing: ApiBillingMix,
): CostCalculation {
  const { cacheReadShare, cacheWriteShare, batchShare } = billing
  const { cache, batch } = pricing
  const explicit = batch?.kind === 'prices' ? batch : undefined
  const priceUnit = `${currency}/1M tokens`
  const result: CostCalculation = {
    cost: discountedTokenCost(volume, pricing, currency, billing),
    evidence: createEvidence(
      explicit === undefined
        ? FORMULA_IDS.apiTokenCostDiscounted
        : FORMULA_IDS.apiTokenCostBatchPrices,
      [
        evidenceInput('inputTokens', volume.input, 'tokens'),
        evidenceInput('outputTokens', volume.output, 'tokens'),
        evidenceInput('inputPrice', pricing.inputPerMillion ?? null, priceUnit, pricing.sourceRef),
        evidenceInput(
          'outputPrice',
          pricing.outputPerMillion ?? null,
          priceUnit,
          pricing.sourceRef,
        ),
        evidenceInput('cacheReadShare', cacheReadShare, 'ratio'),
        evidenceInput('cacheWriteShare', cacheWriteShare, 'ratio'),
        evidenceInput('cacheReadPrice', cache?.readPerMillion ?? null, priceUnit, cache?.sourceRef),
        evidenceInput(
          'cacheWritePrice',
          cache?.writePerMillion ?? null,
          priceUnit,
          cache?.sourceRef,
        ),
        evidenceInput('batchShare', batchShare, 'ratio'),
        ...(explicit === undefined
          ? [
              evidenceInput(
                'batchDiscountRate',
                batch?.discountRate ?? null,
                'ratio',
                batch?.sourceRef,
              ),
            ]
          : [
              evidenceInput(
                'batchInputPrice',
                explicit.inputPerMillion ?? null,
                priceUnit,
                explicit.sourceRef,
              ),
              evidenceInput(
                'batchOutputPrice',
                explicit.outputPerMillion ?? null,
                priceUnit,
                explicit.sourceRef,
              ),
              evidenceInput(
                'batchCacheReadPrice',
                explicit.cache?.readPerMillion ?? null,
                priceUnit,
                explicit.cache?.sourceRef ?? explicit.sourceRef,
              ),
              evidenceInput(
                'batchCacheWritePrice',
                explicit.cache?.writePerMillion ?? null,
                priceUnit,
                explicit.cache?.sourceRef ?? explicit.sourceRef,
              ),
            ]),
      ],
    ),
  }
  return Object.freeze(result)
}

function discountedTokenCost(
  volume: TokenVolume,
  pricing: TokenPricing,
  currency: string,
  billing: ApiBillingMix,
): CostValue {
  const { cacheReadShare, cacheWriteShare, batchShare } = billing
  const lines = (factor: Decimal, selected: TokenPricing = pricing, batchPrices = false) => [
    tokenLineCost(
      batchPrices ? 'batchInputPrice' : 'inputPrice',
      volume.input.times(Decimal.ONE.minus(cacheReadShare).minus(cacheWriteShare)).times(factor),
      selected.inputPerMillion,
      currency,
    ),
    tokenLineCost(
      batchPrices ? 'batchCacheReadPrice' : 'cacheReadPrice',
      volume.input.times(cacheReadShare).times(factor),
      selected.cache?.readPerMillion,
      currency,
    ),
    tokenLineCost(
      batchPrices ? 'batchCacheWritePrice' : 'cacheWritePrice',
      volume.input.times(cacheWriteShare).times(factor),
      selected.cache?.writePerMillion,
      currency,
    ),
    tokenLineCost(
      batchPrices ? 'batchOutputPrice' : 'outputPrice',
      volume.output.times(factor),
      selected.outputPerMillion,
      currency,
    ),
  ]
  if (batchShare.isZero()) {
    return sumCosts(lines(Decimal.ONE))
  }
  if (pricing.batch === undefined) {
    // 배치 할인율을 모르면 배치 처리분 비용은 미산정이다. 배치하지 않은 요청의 비용은 부분합으로 보존한다.
    return sumCosts([
      ...lines(Decimal.ONE.minus(batchShare)),
      unknownCost(REASON_CODES.missingPrice, ['batchDiscountRate']),
    ])
  }
  if (pricing.batch.kind === 'prices')
    return sumCosts([
      ...lines(Decimal.ONE.minus(batchShare)),
      ...lines(batchShare, pricing.batch, true),
    ])
  return sumCosts(lines(Decimal.ONE.minus(batchShare.times(pricing.batch.discountRate))))
}

function validateBillingMix(billing: ApiBillingMix): void {
  requireBetween(billing.cacheReadShare, Decimal.ZERO, Decimal.ONE, 'cacheReadShare')
  requireBetween(billing.cacheWriteShare, Decimal.ZERO, Decimal.ONE, 'cacheWriteShare')
  requireBetween(billing.batchShare, Decimal.ZERO, Decimal.ONE, 'batchShare')
  if (billing.cacheReadShare.plus(billing.cacheWriteShare).compare(Decimal.ONE) > 0) {
    throw new InvalidInputError(
      'cacheShares',
      `캐시 읽기 비중과 쓰기 비중의 합은 1 이하여야 한다: ${billing.cacheReadShare}, ${billing.cacheWriteShare}`,
    )
  }
}

/** 모든 비중이 0이면 할인 조건이 없는 요청과 같다. */
function isPlainBilling(billing: ApiBillingMix): boolean {
  return (
    billing.cacheReadShare.isZero() &&
    billing.cacheWriteShare.isZero() &&
    billing.batchShare.isZero()
  )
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
  const usageCosts = usages.map(({ key, volume, billing }) =>
    Object.freeze({
      key,
      calculation: calculateApiCost(volume, option.pricing, option.currency, billing),
    }),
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
