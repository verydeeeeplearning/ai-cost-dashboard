import {
  costBoundaryOf,
  type GpuDeploymentOption,
  type GpuPurchase,
  type GpuRental,
} from '@/domain/entities/deployment-option'
import { priceEvidenceInputs } from '@/domain/platform/catalog/price-evidence'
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
  type EvidenceAssumption,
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
  /** 비용을 부담하는 GPU 수다. 약정 임대는 기간 평균이고, 구매는 누적 보유 수다. */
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

interface RentalLease {
  readonly units: Decimal
  readonly expiresAfterMonths: Decimal
}
interface RentalState {
  elapsedMonths: Decimal
  leases: RentalLease[]
  uncertain: boolean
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
  const rentalState: RentalState = { elapsedMonths: Decimal.ZERO, leases: [], uncertain: false }
  for (const period of periods) {
    const periodCost = calculatePeriod(option, period, ownedGpus, rentalState)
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
  rentalState: RentalState,
): SelfHostPeriodCost {
  requirePositive(period.months, 'months')
  const { acquisition, currency } = option
  const sizing = sizeGpus({ loads: period.loads, capacity: option.capacity })
  const plan =
    acquisition.kind === 'rental'
      ? acquisition.commitmentMonths === undefined
        ? planRental(acquisition, sizing, period.months, currency)
        : planCommittedRental(
            acquisition,
            sizing,
            option.capacity.gpusPerUnit,
            period.months,
            currency,
            rentalState,
          )
      : planPurchase(acquisition, sizing, option.capacity.gpusPerUnit, ownedGpus, currency)
  const recurring = calculateRecurringComponents(
    option.recurringCosts,
    period.months,
    currency,
    plan.activeGpus,
  )
  let compute = plan.compute
  if (option.priceSelection !== undefined) {
    const resolution = acquisition.priceResolution
    compute = {
      ...plan.compute,
      evidence: createEvidence(
        plan.compute.evidence.formulaId,
        [
          ...plan.compute.evidence.inputs,
          evidenceInput('valuationDate', option.priceSelection.query.valuationDate),
          ...(resolution?.status === 'resolved'
            ? priceEvidenceInputs(resolution, option.priceSelection.query)
            : []),
        ],
        plan.compute.evidence.assumptions,
      ),
    }
  }
  const periodCost: SelfHostPeriodCost = {
    periodId: period.periodId,
    sizing,
    ...(plan.activeGpus.status === 'calculated' ? { activeGpus: plan.activeGpus.count } : {}),
    ...(plan.purchasedGpus === undefined ? {} : { purchasedGpus: plan.purchasedGpus }),
    components: Object.freeze({ compute, ...recurring }),
    total: sumCosts([compute, ...Object.values(recurring)].map(({ cost }) => cost)),
  }
  return Object.freeze(periodCost)
}

/** 약정 선납액은 시작·갱신 시 현금으로 계상하고, 만료 전에는 필요한 구성을 임의 반환하지 않는다. */
function planCommittedRental(
  rental: GpuRental,
  sizing: GpuSizing,
  gpusPerUnit: Decimal,
  months: Decimal,
  currency: string,
  state: RentalState,
): GpuPlan {
  const term = rental.commitmentMonths!
  const price = unitPriceOf(rental)
  const start = state.elapsedMonths
  const end = start.plus(months)
  state.elapsedMonths = end
  const previous = state.leases
    .filter(({ expiresAfterMonths }) => expiresAfterMonths.compare(start) > 0)
    .sort((a, b) => a.expiresAfterMonths.compare(b.expiresAfterMonths))
  const confirmedUnitMonths = previous.reduce((sum, lease) => {
    const until = lease.expiresAfterMonths.compare(end) < 0 ? lease.expiresAfterMonths : end
    return sum.plus(lease.units.times(until.minus(start)))
  }, Decimal.ZERO)
  let unitMonths: Decimal | null = null
  let newUnits: Decimal | null = null
  if (sizing.status === 'unknown') state.uncertain = true
  if (!state.uncertain && sizing.status === 'calculated') {
    let activeUnits = previous.reduce((sum, { units }) => sum.plus(units), Decimal.ZERO)
    unitMonths = confirmedUnitMonths
    newUnits = Decimal.ZERO
    const renewed: RentalLease[] = []
    const renew = (at: Decimal) => {
      const shortage = sizing.units.minus(activeUnits)
      if (!shortage.isPositive()) return
      const duration = end.minus(at)
      let cycles = duration.dividedBy(term).ceil()
      if (cycles.times(term).compare(duration) < 0) cycles = cycles.plus(Decimal.ONE)
      newUnits = newUnits!.plus(shortage.times(cycles))
      unitMonths = unitMonths!.plus(shortage.times(duration))
      activeUnits = activeUnits.plus(shortage)
      renewed.push({ units: shortage, expiresAfterMonths: at.plus(term.times(cycles)) })
    }
    renew(start)
    for (const lease of previous) {
      if (lease.expiresAfterMonths.compare(end) >= 0) break
      activeUnits = activeUnits.minus(lease.units)
      renew(lease.expiresAfterMonths)
    }
    state.leases = [
      ...previous.filter(({ expiresAfterMonths }) => expiresAfterMonths.compare(end) >= 0),
      ...renewed,
    ]
  } else {
    state.leases = previous.filter(({ expiresAfterMonths }) => expiresAfterMonths.compare(end) >= 0)
  }
  const billedHours =
    unitMonths === null || rental.billedHoursPerMonth === undefined
      ? null
      : (price?.per === 'gpu' ? unitMonths.times(gpusPerUnit) : unitMonths).times(
          rental.billedHoursPerMonth,
        )
  const evidence = createEvidence(
    FORMULA_IDS.gpuRentCommitment,
    [
      evidenceInput('provisionedGpus', provisionedOrNull(sizing), 'GPUs'),
      evidenceInput('newRentalUnits', newUnits, 'units'),
      evidenceInput('rentalUnitMonths', unitMonths, 'unit-months'),
      ...(unitMonths === null && confirmedUnitMonths.isPositive()
        ? [evidenceInput('confirmedRentalUnitMonths', confirmedUnitMonths, 'unit-months')]
        : []),
      evidenceInput('gpusPerUnit', gpusPerUnit, 'GPUs/unit'),
      ...(rental.billingUnit === 'gpu_hour'
        ? [
            evidenceInput(
              price?.per === 'gpu' ? 'billedGpuHours' : 'billedUnitHours',
              billedHours,
              price?.per === 'gpu' ? 'GPU-hours' : 'unit-hours',
            ),
            evidenceInput(
              'billedHoursPerMonth',
              rental.billedHoursPerMonth ?? null,
              'hours/month',
              rental.billedHoursSourceRef ?? rental.sourceRef,
            ),
          ]
        : []),
      evidenceInput('commitmentMonths', term, 'months', rental.sourceRef),
      evidenceInput(
        'upfrontPerUnit',
        rental.upfrontPerUnit ?? null,
        `${currency}/unit`,
        rental.sourceRef,
      ),
      priceEvidenceInput(
        rental,
        price,
        currency,
        rental.billingUnit === 'gpu_hour' ? '-hour' : '-month',
      ),
      evidenceInput('months', months, 'months'),
    ],
    [
      { code: ASSUMPTION_CODES.pricingCondition, value: rental.pricingCondition },
      { code: ASSUMPTION_CODES.rentalRenewal, value: 'same_terms' },
      ...priceSourceOf(rental),
    ],
  )
  if (unitMonths === null || newUnits === null) {
    const missing = mergeMissingReasons([
      ...(sizing.status === 'unknown' ? [sizing] : []),
      {
        reasonCode: REASON_CODES.missingCommitmentHistory,
        missingFields: ['rentalCommitmentHistory'],
      },
    ])
    const hasConfirmedLease = confirmedUnitMonths.isPositive()
    return {
      activeGpus: {
        status: 'unknown',
        ...missing,
        ...(hasConfirmedLease ? { knownGpuMonths: confirmedUnitMonths.times(gpusPerUnit) } : {}),
      },
      compute: {
        cost: hasConfirmedLease
          ? sumCosts([
              committedRunningCost(rental, price, confirmedUnitMonths, gpusPerUnit, currency),
              unknownCost(missing.reasonCode, missing.missingFields),
            ])
          : unknownCost(missing.reasonCode, missing.missingFields),
        evidence,
      },
    }
  }
  const upfront = newUnits.isZero()
    ? calculatedCost(Money.zero(currency))
    : rental.upfrontPerUnit === undefined
      ? unknownCost(REASON_CODES.missingPrice, ['upfrontPerUnit'])
      : calculatedCost(Money.of(newUnits.times(rental.upfrontPerUnit), currency))
  const gpuMonths = unitMonths.times(gpusPerUnit)
  return {
    activeGpus: { status: 'calculated', count: gpuMonths.dividedBy(months), gpuMonths },
    compute: {
      cost: sumCosts([
        upfront,
        committedRunningCost(rental, price, unitMonths, gpusPerUnit, currency),
      ]),
      evidence,
    },
  }
}

function committedRunningCost(
  rental: GpuRental,
  price: UnitPrice | undefined,
  unitMonths: Decimal,
  gpusPerUnit: Decimal,
  currency: string,
): CostValue {
  const quantity = price?.per === 'gpu' ? unitMonths.times(gpusPerUnit) : unitMonths
  const timeQuantity =
    rental.billingUnit === 'gpu_month'
      ? quantity
      : rental.billedHoursPerMonth === undefined
        ? null
        : quantity.times(rental.billedHoursPerMonth)
  return quantity.isZero() || price?.amount.isZero()
    ? calculatedCost(Money.zero(currency))
    : price === undefined
      ? unknownCost(missingGpuPrice(rental).reasonCode, missingGpuPrice(rental).missingFields)
      : timeQuantity === null
        ? unknownCost(REASON_CODES.missingPrice, ['billedHoursPerMonth'])
        : calculatedCost(Money.of(price.amount.times(timeQuantity), currency))
}

function planRental(
  rental: GpuRental,
  sizing: GpuSizing,
  months: Decimal,
  currency: string,
): GpuPlan {
  const price = unitPriceOf(rental)
  const timeUnit = rental.billingUnit === 'gpu_hour' ? 'hour' : 'month'
  const hours = rental.billedHoursPerMonth ?? HOURS_PER_MONTH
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
      ...(timeUnit === 'hour' && rental.billedHoursPerMonth !== undefined
        ? [
            evidenceInput(
              'billedHoursPerMonth',
              hours,
              'hours/month',
              rental.billedHoursSourceRef ?? rental.sourceRef,
            ),
          ]
        : []),
    ],
    [
      ...(timeUnit === 'hour' &&
      rental.billedHoursPerMonth === undefined &&
      rental.priceResolution === undefined
        ? [{ code: ASSUMPTION_CODES.hoursPerMonth, value: HOURS_PER_MONTH.toString() }]
        : []),
      { code: ASSUMPTION_CODES.pricingCondition, value: rental.pricingCondition },
      ...priceSourceOf(rental),
    ],
  )
  if (sizing.status === 'unknown') {
    return unknownPlan(sizing, evidence, price === undefined ? [missingGpuPrice(rental)] : [])
  }
  const count = price?.per === 'unit' ? sizing.units : sizing.provisionedGpus
  return {
    activeGpus: { status: 'calculated', count: sizing.provisionedGpus },
    compute: {
      cost:
        price !== undefined &&
        timeUnit === 'hour' &&
        rental.priceResolution !== undefined &&
        rental.billedHoursPerMonth === undefined &&
        !price.amount.isZero() &&
        !count.isZero()
          ? unknownCost(REASON_CODES.missingPrice, ['billedHoursPerMonth'])
          : pricedCost(
              count,
              price,
              currency,
              (amount) => (timeUnit === 'hour' ? amount.times(hours) : amount).times(months),
              missingGpuPrice(rental),
            ),
      evidence,
    },
  }
}

/** 기준정보 밖에서 입력한 가격이면, 가격 출처를 근거의 가정으로 기록한다. */
function priceSourceOf(rental: GpuRental): EvidenceAssumption[] {
  return rental.priceSource === undefined
    ? []
    : [{ code: ASSUMPTION_CODES.priceSource, value: rental.priceSource }]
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
      price === undefined ? [missingGpuPrice(purchase)] : [],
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
        missingGpuPrice(purchase),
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
  missing: MissingReason = MISSING_GPU_PRICE,
): CostValue {
  if (price === undefined) {
    return count.isZero()
      ? calculatedCost(Money.zero(currency))
      : unknownCost(missing.reasonCode, missing.missingFields)
  }
  return calculatedCost(Money.of(count.times(periodPrice(price.amount)), currency))
}

function missingGpuPrice(acquisition: GpuRental | GpuPurchase): MissingReason {
  return acquisition.priceResolution?.status === 'incomplete'
    ? { reasonCode: acquisition.priceResolution.code, missingFields: ['priceRevisionId'] }
    : MISSING_GPU_PRICE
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
