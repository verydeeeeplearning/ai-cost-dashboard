import {
  costBoundaryOf,
  type GpuDeploymentOption,
  type GpuPurchase,
  type GpuRental,
} from '@/domain/entities/deployment-option'
import { requirePositive } from '@/domain/shared/input-guards'
import { mergeMissingReasons, type MissingReason } from '@/domain/shared/missing-reasons'
import { REASON_CODES } from '@/domain/shared/reason-codes'
import type { CostBoundary } from '@/domain/value-objects/cost-boundary'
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
  type Evidence,
} from '@/domain/value-objects/evidence'
import { Money } from '@/domain/value-objects/money'
import { HOURS_PER_MONTH } from '@/domain/value-objects/units'
import { ASSUMPTION_CODES, FORMULA_IDS } from './formula-ids'
import { sizeGpus, type GpuLoad, type GpuSizing, type UnknownGpuSizing } from './gpu-sizing'
import {
  calculateRecurringComponents,
  type ActiveGpus,
  type ComponentCosts,
} from './recurring-cost'

const MISSING_GPU_PRICE: MissingReason = Object.freeze({
  reasonCode: REASON_CODES.missingPrice,
  missingFields: Object.freeze(['pricePerGpu']),
})

export interface CapacityPeriod {
  readonly periodId: string
  readonly months: Decimal
  /** 이 배포 방식을 선택한 업무별 월 평균 토큰과 응답 속도 목표다. */
  readonly loads: readonly GpuLoad[]
}

export interface SelfHostPeriodCost {
  readonly periodId: string
  readonly sizing: GpuSizing
  /** 비용을 부담하는 GPU 수다. 임대는 임대 GPU 수이고, 구매는 누적 보유 GPU 수다. */
  readonly activeGpus?: Decimal
  /** 구매 대안에서 이번 기간에 새로 구매한 GPU 수다. */
  readonly purchasedGpus?: Decimal
  /** 포함 범위에서 산정하는 요소만 포함한다. 가격 포함 요소와 범위 밖 요소는 boundary로 확인한다. */
  readonly components: ComponentCosts
  readonly total: CostValue
}

export interface SelfHostCostResult {
  readonly optionId: string
  readonly boundary: CostBoundary
  readonly periods: readonly SelfHostPeriodCost[]
}

interface GpuPlan {
  readonly activeGpus: ActiveGpus
  readonly purchasedGpus?: Decimal
  readonly compute: CostCalculation
}

/**
 * GPU 기반 배포 방식의 기간별 비용을 비용 요소별로 계산한다.
 * 임대는 기간마다 필요한 GPU를 임대하고, 구매는 보유 GPU보다 부족한 수량만 새로 구매한다.
 */
export function calculateSelfHostCost(
  option: GpuDeploymentOption,
  periods: readonly CapacityPeriod[],
): SelfHostCostResult {
  const boundary = costBoundaryOf(option)
  const results: SelfHostPeriodCost[] = []
  // 구매 대안은 이전 기간까지 보유한 GPU 수를 다음 기간으로 넘긴다.
  let ownedGpus = Decimal.ZERO
  for (const period of periods) {
    const periodCost = calculatePeriod(option, period, ownedGpus)
    if (option.acquisition.kind === 'purchase' && periodCost.activeGpus !== undefined) {
      ownedGpus = periodCost.activeGpus
    }
    results.push(periodCost)
  }
  const result: SelfHostCostResult = {
    optionId: option.id,
    boundary,
    periods: Object.freeze(results),
  }
  return Object.freeze(result)
}

function calculatePeriod(
  option: GpuDeploymentOption,
  period: CapacityPeriod,
  ownedGpus: Decimal,
): SelfHostPeriodCost {
  requirePositive(period.months, 'months')
  const { acquisition, currency } = option
  const sizing = sizeGpus({ loads: period.loads, capacity: option.capacity })
  const plan =
    acquisition.kind === 'rental'
      ? planRental(acquisition, sizing, period.months, currency)
      : planPurchase(acquisition, sizing, option.capacity.gpusPerUnit, ownedGpus, currency)
  const recurring = calculateRecurringComponents(
    option.recurringCosts,
    period.months,
    currency,
    plan.activeGpus,
  )
  const periodCost: SelfHostPeriodCost = {
    periodId: period.periodId,
    sizing,
    ...(plan.activeGpus.status === 'calculated' ? { activeGpus: plan.activeGpus.count } : {}),
    ...(plan.purchasedGpus === undefined ? {} : { purchasedGpus: plan.purchasedGpus }),
    components: Object.freeze({ compute: plan.compute, ...recurring }),
    total: sumCosts([plan.compute, ...Object.values(recurring)].map(({ cost }) => cost)),
  }
  return Object.freeze(periodCost)
}

function planRental(
  rental: GpuRental,
  sizing: GpuSizing,
  months: Decimal,
  currency: string,
): GpuPlan {
  const price = unitPriceOf(rental)
  const timeUnit = rental.billingUnit === 'gpu_hour' ? 'hour' : 'month'
  const evidence = createEvidence(
    FORMULA_IDS.gpuRent,
    [
      evidenceInput('provisionedGpus', provisionedOrNull(sizing), 'GPUs'),
      ...(price?.per === 'unit'
        ? [
            evidenceInput(
              'rentalUnits',
              sizing.status === 'calculated' ? sizing.units : null,
              'units',
            ),
          ]
        : []),
      priceEvidenceInput(rental, price, currency, `-${timeUnit}`),
      evidenceInput('months', months, 'months'),
    ],
    [
      ...(timeUnit === 'hour'
        ? [{ code: ASSUMPTION_CODES.hoursPerMonth, value: HOURS_PER_MONTH.toString() }]
        : []),
      { code: ASSUMPTION_CODES.pricingCondition, value: rental.pricingCondition },
    ],
  )
  if (sizing.status === 'unknown') {
    return unknownPlan(sizing, evidence, price === undefined ? [MISSING_GPU_PRICE] : [])
  }
  const count = price?.per === 'unit' ? sizing.units : sizing.provisionedGpus
  return {
    activeGpus: { status: 'calculated', count: sizing.provisionedGpus },
    compute: {
      cost: pricedCost(count, price, currency, (amount) =>
        (timeUnit === 'hour' ? amount.times(HOURS_PER_MONTH) : amount).times(months),
      ),
      evidence,
    },
  }
}

function planPurchase(
  purchase: GpuPurchase,
  sizing: GpuSizing,
  gpusPerUnit: Decimal,
  ownedGpus: Decimal,
  currency: string,
): GpuPlan {
  const price = unitPriceOf(purchase)
  if (sizing.status === 'unknown') {
    return unknownPlan(
      sizing,
      purchaseEvidence(purchase, price, sizing, ownedGpus, null, null, currency),
      price === undefined ? [MISSING_GPU_PRICE] : [],
    )
  }
  const shortfall = sizing.provisionedGpus.minus(ownedGpus)
  const purchasedGpus = shortfall.isNegative() ? Decimal.ZERO : shortfall
  const purchasedUnits = purchasedGpus.dividedBy(gpusPerUnit)
  return {
    activeGpus: { status: 'calculated', count: ownedGpus.plus(purchasedGpus) },
    purchasedGpus,
    compute: {
      cost: pricedCost(
        price?.per === 'unit' ? purchasedUnits : purchasedGpus,
        price,
        currency,
        (amount) => amount,
      ),
      evidence: purchaseEvidence(
        purchase,
        price,
        sizing,
        ownedGpus,
        purchasedGpus,
        purchasedUnits,
        currency,
      ),
    },
  }
}

/** 단가가 있으면 수량 × 기간 단가이고, 단가가 없으면 미산정이다. 수량이 0이면 단가와 관계없이 0이다. */
function pricedCost(
  count: Decimal,
  price: UnitPrice | undefined,
  currency: string,
  periodPrice: (amount: Decimal) => Decimal,
): CostValue {
  if (price === undefined) {
    return count.isZero()
      ? calculatedCost(Money.zero(currency))
      : unknownCost(MISSING_GPU_PRICE.reasonCode, MISSING_GPU_PRICE.missingFields)
  }
  return calculatedCost(Money.of(count.times(periodPrice(price.amount)), currency))
}

function purchaseEvidence(
  purchase: GpuPurchase,
  price: UnitPrice | undefined,
  sizing: GpuSizing,
  ownedGpus: Decimal,
  purchasedGpus: Decimal | null,
  purchasedUnits: Decimal | null,
  currency: string,
): Evidence {
  return createEvidence(
    FORMULA_IDS.gpuPurchase,
    [
      evidenceInput('provisionedGpus', provisionedOrNull(sizing), 'GPUs'),
      evidenceInput('previouslyOwnedGpus', ownedGpus, 'GPUs'),
      evidenceInput('purchasedGpus', purchasedGpus, 'GPUs'),
      ...(price?.per === 'unit' ? [evidenceInput('purchasedUnits', purchasedUnits, 'units')] : []),
      priceEvidenceInput(purchase, price, currency, ''),
    ],
    [{ code: ASSUMPTION_CODES.pricingCondition, value: 'purchase' }],
  )
}

/** GPU 1개 단가 또는 임대·구매 단위 1개 단가다. */
interface UnitPrice {
  readonly per: 'gpu' | 'unit'
  readonly amount: Decimal
}

function unitPriceOf(acquisition: GpuRental | GpuPurchase): UnitPrice | undefined {
  if (acquisition.pricePerUnit !== undefined) {
    return { per: 'unit', amount: acquisition.pricePerUnit }
  }
  return acquisition.pricePerGpu === undefined
    ? undefined
    : { per: 'gpu', amount: acquisition.pricePerGpu }
}

/** 단가를 근거 입력으로 기록한다. 단가가 없으면 GPU 1개 단가 항목에 null을 기록한다. */
function priceEvidenceInput(
  acquisition: GpuRental | GpuPurchase,
  price: UnitPrice | undefined,
  currency: string,
  timeSuffix: string,
) {
  return price?.per === 'unit'
    ? evidenceInput(
        'pricePerUnit',
        price.amount,
        `${currency}/unit${timeSuffix}`,
        acquisition.sourceRef,
      )
    : evidenceInput(
        'pricePerGpu',
        price?.amount ?? null,
        `${currency}/GPU${timeSuffix}`,
        acquisition.sourceRef,
      )
}

function unknownPlan(
  sizing: UnknownGpuSizing,
  evidence: Evidence,
  otherMissing: readonly MissingReason[] = [],
): GpuPlan {
  const missing = mergeMissingReasons([sizing, ...otherMissing])
  return {
    activeGpus: {
      status: 'unknown',
      reasonCode: sizing.reasonCode,
      missingFields: sizing.missingFields,
    },
    compute: { cost: unknownCost(missing.reasonCode, missing.missingFields), evidence },
  }
}

function provisionedOrNull(sizing: GpuSizing): Decimal | null {
  return sizing.status === 'calculated' ? sizing.provisionedGpus : null
}
