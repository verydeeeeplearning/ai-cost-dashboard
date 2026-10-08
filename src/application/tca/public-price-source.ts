import { PlatformError } from '@/application/platform/platform-errors'
import type { TcaAssumptionLineFields } from './ledger-fields'
import type { CostLineRevision } from '@/domain/tca/cost-line'
import type { EnterpriseEvidenceRef, EnterprisePeriod } from '@/domain/enterprise/context'
import {
  assertEnterpriseUuid,
  assertEnterprisePeriod,
  parseEnterpriseDecimal,
} from '@/domain/enterprise/context'
import { priceRevisionOf, type PriceRevision } from '@/domain/platform/catalog/price-revision'
import { Money } from '@/domain/value-objects/money'
import { calculatedCost, unknownCost } from '@/domain/value-objects/cost-value'
import {
  decimalRational,
  multiplyRational,
  rational,
  roundRational12,
} from '@/domain/enterprise/discount-factor'

export interface TcaPublicRateInput {
  readonly evidence: EnterpriseEvidenceRef
  readonly quantity: string
  readonly servicePeriod: EnterprisePeriod
  readonly cashDate: string | null
  readonly recognitionPolicy: CostLineRevision['recognitionPolicy']
  readonly ownerRole: string
  readonly scope: Extract<CostLineRevision['scope'], { kind: 'unallocated' | 'direct_workload' }>
  readonly taxRecoverable: boolean | null
}
export type TcaProjectedPublicRateLine = TcaAssumptionLineFields &
  Pick<CostLineRevision, 'origin' | 'provenance' | 'evidenceLevel' | 'unitCharge'>

/** 공개 단가만 고정된 사실이다. 수량은 계획 가정이며 원천 구매·관측 사건을 만들지 않는다. */
export function projectPublicPriceLine(
  raw: PriceRevision,
  input: TcaPublicRateInput,
): TcaProjectedPublicRateLine {
  const price = priceRevisionOf(raw)
  assertEnterprisePeriod(input.servicePeriod)
  assertEnterpriseUuid(input.evidence.revisionId, 'revisionId')
  assertEnterpriseUuid(input.evidence.applicabilityRevisionId, 'applicabilityRevisionId')
  if (
    price.scope.kind !== 'public' ||
    input.evidence.scope !== 'public' ||
    input.evidence.dataType !== 'official_price' ||
    price.dimension === 'purchase'
  )
    throw new PlatformError(
      'VALIDATION_FAILED',
      '고정 공개 단가 근거와 지원하는 과금 단위가 필요합니다.',
    )
  const quantity = parseEnterpriseDecimal(input.quantity)
  if (quantity.isNegative()) throw new PlatformError('VALIDATION_FAILED')
  const unit = decimalRational(price.unitQuantity)
  const amount = Money.of(
    roundRational12(
      multiplyRational(
        multiplyRational(decimalRational(price.rate), decimalRational(quantity)),
        rational(unit.denominator, unit.numerator),
      ),
    ),
    price.currency,
  )
  const date = (instant: number) =>
    new Intl.DateTimeFormat('en-CA', {
      timeZone: input.servicePeriod.timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date(instant))
  const start = date(Date.parse(input.servicePeriod.start)),
    end = date(Date.parse(input.servicePeriod.end) - 1)
  const conditional = Object.keys(price.conditions).some(
    (key) => !['billingPeriod', 'gpusPerUnit'].includes(key),
  )
  const reason =
    price.effectiveDateStatus === 'unknown'
      ? 'PRICE_EFFECTIVE_DATE_UNCONFIRMED'
      : (price.effectiveFrom !== null && start < price.effectiveFrom) ||
          (price.effectiveUntil !== null && end >= price.effectiveUntil)
        ? 'PRICE_PERIOD_OUTSIDE_EFFECTIVITY'
        : conditional
          ? 'PRICE_CONDITIONS_UNCONFIRMED'
          : null
  const categoryId =
    price.dimension === 'seat_month'
      ? 'ai_seats'
      : price.dimension.startsWith('gpu_')
        ? 'compute'
        : 'model_api'
  return {
    sourceLineKey: `public_price:${price.id.toLowerCase()}`,
    categoryId,
    legacyComponent: categoryId === 'ai_seats' ? 'software' : 'compute',
    tags: [`price:${price.logicalKey}`],
    origin: 'public_rate_estimate',
    provenance: { sourceKind: 'official_price', syntheticDependency: true },
    evidenceLevel: 'mixed',
    chargeType: 'charge',
    originalAmount:
      reason === null
        ? calculatedCost(amount)
        : unknownCost(reason, [`price.${price.id}.applicability`], amount),
    fx: null,
    quantity: { value: quantity.toString(), unit: price.dimension },
    rate: Money.of(parseEnterpriseDecimal(price.rate), price.currency),
    rateUnitQuantity: price.unitQuantity,
    servicePeriod: input.servicePeriod,
    cashDate: input.cashDate,
    recognitionPolicy: input.recognitionPolicy,
    recurrence: 'metered',
    inclusion: 'separate',
    includedInLineKey: null,
    scope: input.scope,
    ownerRole: input.ownerRole,
    taxRecoverable: input.taxRecoverable,
    evidence: [input.evidence],
    assumptions: [
      '수량은 선언한 시연 계획 가정이며 공개 단가 곱은 실제 고객 청구·관측 금액이 아닙니다.',
    ],
  }
}
