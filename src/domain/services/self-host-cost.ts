import type {
  GpuDeploymentOption,
  GpuPurchase,
  GpuRental,
} from '@/domain/entities/deployment-option'
import { requirePositive } from '@/domain/shared/input-guards'
import {
  buildCostBoundary,
  type CostBoundary,
  type CostComponent,
} from '@/domain/value-objects/cost-boundary'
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
import { sizeGpus, type GpuSizing, type UnknownGpuSizing } from './gpu-sizing'
import { calculateRecurringCost, type ActiveGpus } from './recurring-cost'

export interface CapacityPeriod {
  readonly periodId: string
  readonly months: Decimal
  /** 이 배포 방식을 선택한 업무의 월 평균 토큰 합계다. */
  readonly monthlyTokens: Decimal
}

export type ComponentCosts = Readonly<Partial<Record<CostComponent, CostCalculation>>>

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
  const boundary = buildCostBoundary(
    ['compute', ...option.recurringCosts.map((item) => item.component)],
    option.bundledComponents,
  )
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
  const sizing = sizeGpus({ monthlyTokens: period.monthlyTokens, capacity: option.capacity })
  const plan =
    acquisition.kind === 'rental'
      ? planRental(acquisition, sizing, period.months, currency)
      : planPurchase(acquisition, sizing, ownedGpus, currency)
  const recurring = option.recurringCosts.map((item) => ({
    component: item.component,
    calculation: calculateRecurringCost(item, period.months, currency, plan.activeGpus),
  }))
  const components: Partial<Record<CostComponent, CostCalculation>> = { compute: plan.compute }
  for (const { component, calculation } of recurring) {
    components[component] = calculation
  }
  const costs = [plan.compute, ...recurring.map(({ calculation }) => calculation)].map(
    ({ cost }) => cost,
  )
  const periodCost: SelfHostPeriodCost = {
    periodId: period.periodId,
    sizing,
    ...(plan.activeGpus.status === 'calculated' ? { activeGpus: plan.activeGpus.count } : {}),
    ...(plan.purchasedGpus === undefined ? {} : { purchasedGpus: plan.purchasedGpus }),
    components: Object.freeze(components),
    total: sumCosts(costs),
  }
  return Object.freeze(periodCost)
}

function planRental(
  rental: GpuRental,
  sizing: GpuSizing,
  months: Decimal,
  currency: string,
): GpuPlan {
  const isHourly = rental.billingUnit === 'gpu_hour'
  const evidence = createEvidence(
    FORMULA_IDS.gpuRent,
    [
      evidenceInput('provisionedGpus', provisionedOrNull(sizing), 'GPUs'),
      evidenceInput(
        'pricePerGpu',
        rental.pricePerGpu,
        isHourly ? `${currency}/GPU-hour` : `${currency}/GPU-month`,
        rental.sourceRef,
      ),
      evidenceInput('months', months, 'months'),
    ],
    [
      ...(isHourly
        ? [{ code: ASSUMPTION_CODES.hoursPerMonth, value: HOURS_PER_MONTH.toString() }]
        : []),
      { code: ASSUMPTION_CODES.pricingCondition, value: rental.pricingCondition },
    ],
  )
  if (sizing.status === 'unknown') {
    return unknownPlan(sizing, evidence)
  }
  const monthlyPrice = isHourly ? rental.pricePerGpu.times(HOURS_PER_MONTH) : rental.pricePerGpu
  const gpus = sizing.provisionedGpus
  return {
    activeGpus: { status: 'calculated', count: gpus },
    compute: {
      cost: calculatedCost(Money.of(gpus.times(monthlyPrice).times(months), currency)),
      evidence,
    },
  }
}

function planPurchase(
  purchase: GpuPurchase,
  sizing: GpuSizing,
  ownedGpus: Decimal,
  currency: string,
): GpuPlan {
  if (sizing.status === 'unknown') {
    return unknownPlan(sizing, purchaseEvidence(purchase, sizing, ownedGpus, null, currency))
  }
  const shortfall = sizing.provisionedGpus.minus(ownedGpus)
  const purchasedGpus = shortfall.isNegative() ? Decimal.ZERO : shortfall
  return {
    activeGpus: { status: 'calculated', count: ownedGpus.plus(purchasedGpus) },
    purchasedGpus,
    compute: {
      cost: calculatedCost(Money.of(purchasedGpus.times(purchase.pricePerGpu), currency)),
      evidence: purchaseEvidence(purchase, sizing, ownedGpus, purchasedGpus, currency),
    },
  }
}

function purchaseEvidence(
  purchase: GpuPurchase,
  sizing: GpuSizing,
  ownedGpus: Decimal,
  purchasedGpus: Decimal | null,
  currency: string,
): Evidence {
  return createEvidence(
    FORMULA_IDS.gpuPurchase,
    [
      evidenceInput('provisionedGpus', provisionedOrNull(sizing), 'GPUs'),
      evidenceInput('previouslyOwnedGpus', ownedGpus, 'GPUs'),
      evidenceInput('purchasedGpus', purchasedGpus, 'GPUs'),
      evidenceInput('pricePerGpu', purchase.pricePerGpu, `${currency}/GPU`, purchase.sourceRef),
    ],
    [{ code: ASSUMPTION_CODES.pricingCondition, value: 'purchase' }],
  )
}

function unknownPlan(sizing: UnknownGpuSizing, evidence: Evidence): GpuPlan {
  return {
    activeGpus: {
      status: 'unknown',
      reasonCode: sizing.reasonCode,
      missingFields: sizing.missingFields,
    },
    compute: { cost: unknownCost(sizing.reasonCode, sizing.missingFields), evidence },
  }
}

function provisionedOrNull(sizing: GpuSizing): Decimal | null {
  return sizing.status === 'calculated' ? sizing.provisionedGpus : null
}
